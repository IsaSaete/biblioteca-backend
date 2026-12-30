import { Types, type PipelineStage } from "mongoose";
import ConflictError from "../../../shared/errors/ConflictError.js";
import NotFoundError from "../../../shared/errors/NotFoundError.js";
import Book from "../../books/model/Book.js";
import Ejemplar from "../../books/model/Ejemplar.js";
import mapBookToDto from "../../books/mapper/mapBookToDto.js";
import mapEjemplarToDto from "../../books/mapper/mapEjemplarToDto.js";
import type { LibraryItemDto } from "../../books/types/types.js";
import type { BookRecord } from "../../books/mapper/mapBookToDto.js";
import {
  decodeLibraryCursor,
  encodeLibraryCursor,
} from "../../books/utils/libraryCursor.js";
import findOrCreateBook from "../../books/service/findOrCreateBook.js";
import isDuplicateKeyError from "../../books/utils/isDuplicateKeyError.js";
import WishlistItem from "../model/WishlistItem.js";
import mapWishlistItemToDto, {
  type WishlistItemRecord,
} from "../mapper/mapWishlistItemToDto.js";
import validateAcquireWishlistItemDto from "../validator/validateAcquireWishlistItemDto.js";
import validateUpdateWishlistItemDto from "../validator/validateUpdateWishlistItemDto.js";
import validateListWishlistQuery from "../validator/validateListWishlistQuery.js";
import validateAddToWishlistDto from "../validator/validateAddToWishlistDto.js";
import { assertWishlistCollectionBelongsTo } from "./WishlistCollectionsService.js";
import type {
  WishlistItemDto,
  WishlistPageDto,
  WishlistSort,
} from "../types/types.js";

export const WISHLIST_PAGE_SIZE = 24;

const BOOK_ALREADY_IN_LIBRARY = new ConflictError(
  "BOOK_ALREADY_IN_LIBRARY",
  "Este libro ya está en tu biblioteca",
);

const WISHLIST_ITEM_NOT_FOUND = new NotFoundError(
  "WISHLIST_ITEM_NOT_FOUND",
  "El libro no está en tu lista de deseos",
);

const BOOK_ALREADY_IN_WISHLIST = new ConflictError(
  "BOOK_ALREADY_IN_WISHLIST",
  "Este libro ya está en tu lista de deseos",
);

// Si el Libro ya existe se enlaza tal cual: un deseado no tiene overrides, así
// que los datos que difieran se ignoran y las correcciones se hacen al pasarlo
// a la biblioteca.
const addToWishlist = async (
  userId: string,
  body: unknown,
): Promise<WishlistItemDto> => {
  const dto = validateAddToWishlistDto(body);

  // Antes de crear nada: una colección ajena no debe dejar un Libro huérfano.
  if (dto.collectionId) {
    await assertWishlistCollectionBelongsTo(userId, dto.collectionId);
  }

  const { book, isNew } = await findOrCreateBook(dto.book);

  if (!isNew && (await Ejemplar.exists({ userId, bookId: book._id }))) {
    throw BOOK_ALREADY_IN_LIBRARY;
  }

  try {
    const item = await WishlistItem.create({
      userId,
      bookId: book._id,
      ...(dto.note && { note: dto.note }),
      ...(dto.collectionId && { collectionId: dto.collectionId }),
    });

    return mapWishlistItemToDto(item.toObject(), book);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw BOOK_ALREADY_IN_WISHLIST;
    }

    throw error;
  }
};

// Cada orden recorre un campo en una dirección; el `_id` desempata. El cursor
// guarda el valor de ese campo del último deseado entregado.
const SORT_RULES: Record<
  WishlistSort,
  { path: "createdAt" | "book.title"; direction: 1 | -1 }
> = {
  recent: { path: "createdAt", direction: -1 },
  oldest: { path: "createdAt", direction: 1 },
  alpha: { path: "book.title", direction: 1 },
  alpha_desc: { path: "book.title", direction: -1 },
};

type WishlistRow = WishlistItemRecord & { book: BookRecord };

const listWishlist = async (
  userId: string,
  query: unknown,
): Promise<WishlistPageDto> => {
  const {
    sort,
    collection,
    uncollected,
    cursor: rawCursor,
  } = validateListWishlistQuery(query);

  if (collection) {
    await assertWishlistCollectionBelongsTo(userId, collection);
  }

  const cursor = rawCursor ? decodeLibraryCursor(rawCursor, sort) : undefined;
  const { path, direction } = SORT_RULES[sort];
  const match = {
    userId: new Types.ObjectId(userId),
    ...(collection && { collectionId: new Types.ObjectId(collection) }),
    // Sin colección: ausente o nula.
    ...(uncollected && { collectionId: null }),
  };

  const pipeline: PipelineStage[] = [
    { $match: match },
    {
      $lookup: {
        from: Book.collection.name,
        localField: "bookId",
        foreignField: "_id",
        as: "book",
      },
    },
    { $unwind: "$book" },
  ];

  if (cursor) {
    const value = path === "createdAt" ? new Date(cursor.value) : cursor.value;
    const after = direction === 1 ? "$gt" : "$lt";

    pipeline.push({
      $match: {
        $or: [
          { [path]: { [after]: value } },
          { [path]: value, _id: { [after]: new Types.ObjectId(cursor.id) } },
        ],
      },
    });
  }

  pipeline.push(
    { $sort: { [path]: direction, _id: direction } },
    { $limit: WISHLIST_PAGE_SIZE + 1 },
  );

  // La ordenación alfabética ignora mayúsculas y acentos (collation español).
  const [rows, total] = await Promise.all([
    WishlistItem.aggregate<WishlistRow>(pipeline).collation({
      locale: "es",
      strength: 1,
    }),
    WishlistItem.countDocuments(match),
  ]);

  const pageRows = rows.slice(0, WISHLIST_PAGE_SIZE);
  const lastRow = pageRows.at(-1);

  return {
    items: pageRows.map((row) => mapWishlistItemToDto(row, row.book)),
    nextCursor:
      rows.length > WISHLIST_PAGE_SIZE && lastRow
        ? encodeLibraryCursor({
            sort,
            id: lastRow._id.toString(),
            value:
              path === "createdAt"
                ? lastRow.createdAt.toISOString()
                : lastRow.book.title,
          })
        : null,
    total,
  };
};

// Solo se editan la nota y la colección. Un deseado ajeno o un id mal formado
// dan el mismo 404, para no revelar si existe para otro usuario.
const updateWishlistItem = async (
  userId: string,
  itemId: string,
  body: unknown,
): Promise<WishlistItemDto> => {
  if (!Types.ObjectId.isValid(itemId)) {
    throw WISHLIST_ITEM_NOT_FOUND;
  }

  const { note, collectionId } = validateUpdateWishlistItemDto(body);

  if (collectionId) {
    await assertWishlistCollectionBelongsTo(userId, collectionId);
  }

  const set = {
    ...(note && { note }),
    ...(collectionId && { collectionId }),
  };
  // Presente pero vacío (o nulo) borra el campo.
  const unset = {
    ...(note !== undefined && !note && { note: 1 as const }),
    ...(collectionId !== undefined &&
      !collectionId && { collectionId: 1 as const }),
  };
  const update = {
    ...(Object.keys(set).length > 0 && { $set: set }),
    ...(Object.keys(unset).length > 0 && { $unset: unset }),
  };

  const item = await WishlistItem.findOneAndUpdate(
    { _id: itemId, userId },
    update,
    { returnDocument: "after" },
  ).lean();

  const book = item && (await Book.findById(item.bookId).lean());

  if (!item || !book) {
    throw WISHLIST_ITEM_NOT_FOUND;
  }

  return mapWishlistItemToDto(item, book);
};

// Quita solo el deseado: el Libro es compartido y no se toca.
const removeFromWishlist = async (
  userId: string,
  itemId: string,
): Promise<void> => {
  if (!Types.ObjectId.isValid(itemId)) {
    throw WISHLIST_ITEM_NOT_FOUND;
  }

  const result = await WishlistItem.deleteOne({ _id: itemId, userId });

  if (result.deletedCount === 0) {
    throw WISHLIST_ITEM_NOT_FOUND;
  }
};

// «Ya lo tengo»: el libro pasa a la biblioteca con las mismas reglas que
// POST /books y el deseado desaparece. Si el usuario ya lo tenía en la
// biblioteca no es un error: se retira el deseado y se devuelve su Ejemplar.
// El Ejemplar se crea antes de borrar el deseado: si algo fallara entre los
// dos pasos, no se pierde el libro.
const acquireFromWishlist = async (
  userId: string,
  itemId: string,
  body: unknown,
): Promise<LibraryItemDto> => {
  if (!Types.ObjectId.isValid(itemId)) {
    throw WISHLIST_ITEM_NOT_FOUND;
  }

  const { status } = validateAcquireWishlistItemDto(body);

  const item = await WishlistItem.findOne({ _id: itemId, userId }).lean();
  const book = item && (await Book.findById(item.bookId).lean());

  if (!item || !book) {
    throw WISHLIST_ITEM_NOT_FOUND;
  }

  const existing = await Ejemplar.findOne({ userId, bookId: book._id }).lean();

  let ejemplar = existing;

  if (!ejemplar) {
    try {
      ejemplar = (
        await Ejemplar.create({ userId, bookId: book._id, status })
      ).toObject();
    } catch (error) {
      // Otra petición lo añadió a la biblioteca entre la comprobación y el alta.
      if (!isDuplicateKeyError(error)) {
        throw error;
      }

      ejemplar = await Ejemplar.findOne({ userId, bookId: book._id }).lean();
    }
  }

  if (!ejemplar) {
    throw WISHLIST_ITEM_NOT_FOUND;
  }

  await WishlistItem.deleteOne({ _id: item._id });

  return { book: mapBookToDto(book), ejemplar: mapEjemplarToDto(ejemplar) };
};

const WishlistService = {
  addToWishlist,
  listWishlist,
  updateWishlistItem,
  removeFromWishlist,
  acquireFromWishlist,
};

export default WishlistService;
