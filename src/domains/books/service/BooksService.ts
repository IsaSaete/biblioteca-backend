import { Types, type PipelineStage } from "mongoose";
import fillMissingSpineColors from "./fillMissingSpineColors.js";
import ConflictError from "../../../shared/errors/ConflictError.js";
import NotFoundError from "../../../shared/errors/NotFoundError.js";
import Book from "../model/Book.js";
import Ejemplar from "../model/Ejemplar.js";
import Quote from "../../quotes/model/Quote.js";
import WishlistItem from "../../wishlist/model/WishlistItem.js";
import mapBookToDto, { type BookRecord } from "../mapper/mapBookToDto.js";
import mapEjemplarToDto, {
  type EjemplarRecord,
} from "../mapper/mapEjemplarToDto.js";
import { assertCollectionBelongsTo } from "../../collections/service/CollectionsService.js";
import findOrCreateBook from "./findOrCreateBook.js";
import isDuplicateKeyError from "../utils/isDuplicateKeyError.js";
import validateCreateBookDto from "../validator/validateCreateBookDto.js";
import validateUpdateEjemplarDto from "../validator/validateUpdateEjemplarDto.js";
import validateListLibraryQuery from "../validator/validateListLibraryQuery.js";
import validateRandomBookQuery from "../validator/validateRandomBookQuery.js";
import buildSearchPattern, {
  escapeRegex,
} from "../utils/buildSearchPattern.js";
import {
  decodeLibraryCursor,
  encodeLibraryCursor,
} from "../utils/libraryCursor.js";
import type {
  BookEditableFields,
  BookGenresDto,
  BookTagsDto,
  CreateBookDto,
  EjemplarDto,
  LibraryItemDto,
  LibraryPageDto,
  LibrarySort,
  UpdateEjemplarDto,
} from "../types/types.js";

export const LIBRARY_PAGE_SIZE = 24;

const BOOK_ALREADY_IN_LIBRARY = new ConflictError(
  "BOOK_ALREADY_IN_LIBRARY",
  "Este libro ya está en tu biblioteca",
);

const BOOK_NOT_FOUND = new NotFoundError(
  "BOOK_NOT_FOUND",
  "El libro no está en tu biblioteca",
);

const isSameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

// Lo que el usuario ha cambiado respecto al Libro compartido en «Confirma los
// datos». Un campo que no envía no cuenta como corrección.
const buildOverrides = (
  book: BookRecord,
  dto: CreateBookDto,
): Partial<BookEditableFields> | undefined => {
  const overrides: Partial<BookEditableFields> = {};
  const editableKeys = [
    "title",
    "authors",
    "publisher",
    "publishedYear",
    "pageCount",
    "language",
    "synopsis",
    "categories",
  ] as const satisfies readonly (keyof BookEditableFields)[];

  for (const key of editableKeys) {
    if (dto[key] !== undefined && !isSameValue(dto[key], book[key])) {
      Object.assign(overrides, { [key]: dto[key] });
    }
  }

  return Object.keys(overrides).length > 0 ? overrides : undefined;
};

const createBook = async (
  userId: string,
  body: unknown,
): Promise<LibraryItemDto> => {
  const dto = validateCreateBookDto(body);
  const { book, isNew } = await findOrCreateBook(dto);

  if (!isNew) {
    const alreadyOwned = await Ejemplar.exists({ userId, bookId: book._id });

    if (alreadyOwned) {
      throw BOOK_ALREADY_IN_LIBRARY;
    }
  }

  const overrides = isNew ? undefined : buildOverrides(book, dto);
  let ejemplar;

  try {
    ejemplar = await Ejemplar.create({
      userId,
      bookId: book._id,
      status: dto.status,
      ...(overrides && { overrides }),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw BOOK_ALREADY_IN_LIBRARY;
    }

    throw error;
  }

  // Si el libro estaba en su lista de deseos, ya lo tiene: el deseado sobra (D-036).
  await WishlistItem.deleteOne({ userId, bookId: book._id });

  return {
    book: mapBookToDto(book),
    ejemplar: mapEjemplarToDto(ejemplar.toObject()),
  };
};

interface LibraryRow extends EjemplarRecord {
  book: BookRecord;
}

// Cada palabra del texto buscado debe aparecer en el título, los autores o las
// etiquetas, sin distinguir mayúsculas ni tildes. Título y autores son los que
// el usuario ve, con sus correcciones (overrides) ya aplicadas.
const buildSearchStages = (search: string): PipelineStage[] => {
  const joinWords = (words: unknown) => ({
    $reduce: {
      input: words,
      initialValue: "",
      in: { $concat: ["$$value", "\n", "$$this"] },
    },
  });

  return [
    {
      $addFields: {
        searchText: {
          $concat: [
            { $ifNull: ["$overrides.title", "$book.title"] },
            joinWords({ $ifNull: ["$overrides.authors", "$book.authors"] }),
            joinWords({ $ifNull: ["$tags", []] }),
          ],
        },
      },
    },
    {
      $match: {
        $and: search.split(/\s+/).map((word) => ({
          searchText: { $regex: buildSearchPattern(word), $options: "i" },
        })),
      },
    },
  ];
};

// Los géneros que se ven en la ficha: los que el usuario corrigió o, si no, los
// del libro.
const EFFECTIVE_GENRES = {
  $ifNull: ["$overrides.categories", "$book.categories"],
};

// Cada género pedido, completo y sin distinguir mayúsculas: el libro debe
// tenerlos todos (D-097).
const buildGenreStages = (genres: string[]): PipelineStage[] => [
  { $addFields: { effectiveGenres: EFFECTIVE_GENRES } },
  {
    $match: {
      $and: genres.map((genre) => ({
        effectiveGenres: { $regex: `^${escapeRegex(genre)}$`, $options: "i" },
      })),
    },
  },
];

interface LibraryFilters {
  search?: string;
  tags?: string[];
  genres?: string[];
  untagged?: boolean;
  collection?: string;
  uncollected?: boolean;
  favorite?: boolean;
  lent?: boolean;
}

interface LibraryPipelineOptions extends LibraryFilters {
  sort: LibrarySort;
  cursor?: ReturnType<typeof decodeLibraryCursor>;
}

// Los libros del usuario que cumplen los filtros, con su Libro unido. Es la
// base de la tanda y del recuento total, para que ambos coincidan siempre.
const buildFilteredLibraryStages = (
  userId: string,
  {
    search,
    tags,
    genres,
    untagged,
    collection,
    uncollected,
    favorite,
    lent,
  }: LibraryFilters,
): PipelineStage[] => [
  {
    $match: {
      userId: new Types.ObjectId(userId),
      ...(favorite && { favorite: true }),
      // Con `loan` el libro está prestado.
      ...(lent && { loan: { $exists: true } }),
      // Sin etiquetas: ausente, nulo o vacío.
      ...(untagged && { tags: { $in: [null, []] } }),
      // Cada etiqueta pedida, completa y sin distinguir mayúsculas: el libro
      // debe tenerlas todas.
      ...(tags &&
        tags.length > 0 && {
          $and: tags.map((tag) => ({
            tags: { $regex: `^${escapeRegex(tag)}$`, $options: "i" },
          })),
        }),
      ...(collection && { collectionId: new Types.ObjectId(collection) }),
      // Sin colección: ausente o nula.
      ...(uncollected && { collectionId: null }),
    },
  },
  {
    $lookup: {
      from: Book.collection.name,
      localField: "bookId",
      foreignField: "_id",
      as: "book",
    },
  },
  { $unwind: "$book" },
  ...(genres && genres.length > 0 ? buildGenreStages(genres) : []),
  ...(search ? buildSearchStages(search) : []),
];

// Cada orden recorre un campo en una dirección; el `_id` desempata. El cursor
// guarda el valor de ese campo del último libro entregado.
interface LibrarySortRule {
  path: "createdAt" | "book.title";
  direction: 1 | -1;
}

const LIBRARY_SORT_RULES: Record<LibrarySort, LibrarySortRule> = {
  recent: { path: "createdAt", direction: -1 },
  oldest: { path: "createdAt", direction: 1 },
  alpha: { path: "book.title", direction: 1 },
  alpha_desc: { path: "book.title", direction: -1 },
};

const buildLibraryPipeline = (
  userId: string,
  { sort, cursor, ...filters }: LibraryPipelineOptions,
): PipelineStage[] => {
  const { path, direction } = LIBRARY_SORT_RULES[sort];
  const pipeline = buildFilteredLibraryStages(userId, filters);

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

  pipeline.push({ $sort: { [path]: direction, _id: direction } });
  pipeline.push({ $limit: LIBRARY_PAGE_SIZE + 1 });

  return pipeline;
};

const listLibrary = async (
  userId: string,
  query: unknown,
): Promise<LibraryPageDto> => {
  const {
    search,
    tags,
    genres,
    untagged,
    collection,
    uncollected,
    favorite,
    lent,
    sort,
    cursor: rawCursor,
  } = validateListLibraryQuery(query);

  if (collection) {
    await assertCollectionBelongsTo(userId, collection);
  }

  const cursor = rawCursor ? decodeLibraryCursor(rawCursor, sort) : undefined;

  const filters = {
    search,
    tags,
    genres,
    untagged,
    collection,
    uncollected,
    favorite,
    lent,
  };

  // La ordenación alfabética ignora mayúsculas y acentos (collation español).
  const [rows, totals] = await Promise.all([
    Ejemplar.aggregate<LibraryRow>(
      buildLibraryPipeline(userId, { sort, cursor, ...filters }),
    ).collation({ locale: "es", strength: 1 }),
    // El total ignora el cursor: cuenta todos los libros que cumplen los filtros.
    Ejemplar.aggregate<{ total: number }>([
      ...buildFilteredLibraryStages(userId, filters),
      { $count: "total" },
    ]),
  ]);

  const pageRows = rows.slice(0, LIBRARY_PAGE_SIZE);
  // Sin esperarlo: los libros sin color de lomo lo recibirán en la próxima consulta.
  void fillMissingSpineColors(pageRows.map((row) => row.book));
  const lastRow = pageRows.at(-1);
  const hasMore = rows.length > LIBRARY_PAGE_SIZE;

  return {
    items: pageRows.map((row) => ({
      book: mapBookToDto(row.book),
      ejemplar: mapEjemplarToDto(row),
    })),
    nextCursor:
      hasMore && lastRow
        ? encodeLibraryCursor({
            sort,
            id: lastRow._id.toString(),
            value:
              LIBRARY_SORT_RULES[sort].path === "createdAt"
                ? lastRow.createdAt.toISOString()
                : lastRow.book.title,
          })
        : null,
    total: totals[0]?.total ?? 0,
  };
};

// Etiquetas en uso con el número de libros de cada una. "Sci-Fi" y "sci-fi" son
// la misma etiqueta: se muestra la grafía más usada (la primera si empatan).
const listTags = async (userId: string): Promise<BookTagsDto> => {
  const ejemplares = await Ejemplar.find({ userId }, { tags: 1 }).lean();

  const groups = new Map<string, Map<string, number>>();
  let untaggedCount = 0;

  for (const { tags } of ejemplares) {
    if (!tags || tags.length === 0) {
      untaggedCount += 1;
    }

    for (const tag of tags ?? []) {
      const key = tag.toLocaleLowerCase("es");
      const spellings = groups.get(key) ?? new Map<string, number>();

      spellings.set(tag, (spellings.get(tag) ?? 0) + 1);
      groups.set(key, spellings);
    }
  }

  const collator = new Intl.Collator("es", { sensitivity: "base" });

  const items = [...groups.values()].map((spellings) => {
    const [tag] = [...spellings.entries()].sort((a, b) => b[1] - a[1])[0];
    const count = [...spellings.values()].reduce((sum, uses) => sum + uses, 0);

    return { tag, count };
  });

  items.sort((a, b) => b.count - a.count || collator.compare(a.tag, b.tag));

  return { items, untaggedCount };
};

// Géneros en uso, los que se ven en la ficha, con el número de libros de cada
// uno. «Poesía» y «poesía» son el mismo género: se muestra la grafía más usada.
const listGenres = async (userId: string): Promise<BookGenresDto> => {
  const rows = await Ejemplar.aggregate<{ genres?: string[] }>([
    { $match: { userId: new Types.ObjectId(userId) } },
    {
      $lookup: {
        from: Book.collection.name,
        localField: "bookId",
        foreignField: "_id",
        as: "book",
      },
    },
    { $unwind: "$book" },
    { $project: { genres: EFFECTIVE_GENRES } },
  ]);

  const groups = new Map<string, Map<string, number>>();

  for (const { genres } of rows) {
    for (const genre of genres ?? []) {
      const key = genre.toLocaleLowerCase("es");
      const spellings = groups.get(key) ?? new Map<string, number>();

      spellings.set(genre, (spellings.get(genre) ?? 0) + 1);
      groups.set(key, spellings);
    }
  }

  const collator = new Intl.Collator("es", { sensitivity: "base" });

  const items = [...groups.values()].map((spellings) => {
    const [genre] = [...spellings.entries()].sort((a, b) => b[1] - a[1])[0];
    const count = [...spellings.values()].reduce((sum, uses) => sum + uses, 0);

    return { genre, count };
  });

  items.sort((a, b) => b.count - a.count || collator.compare(a.genre, b.genre));

  return { items };
};

// Un id mal formado o de otro usuario es lo mismo para el cliente: ese libro no
// está en su biblioteca.
const getBook = async (
  userId: string,
  bookId: string,
): Promise<LibraryItemDto> => {
  if (!Types.ObjectId.isValid(bookId)) {
    throw BOOK_NOT_FOUND;
  }

  const ejemplar = await Ejemplar.findOne({ userId, bookId }).lean();
  const book = ejemplar ? await Book.findById(ejemplar.bookId).lean() : null;

  if (!ejemplar || !book) {
    throw BOOK_NOT_FOUND;
  }

  void fillMissingSpineColors([book]);

  return { book: mapBookToDto(book), ejemplar: mapEjemplarToDto(ejemplar) };
};

// Un libro al azar de la biblioteca de la persona, para el huevo de Pascua de
// agitar el móvil. Nunca uno prestado (no está en la estantería) ni el que se
// pide excluir (el último sugerido).
const getRandomBook = async (
  userId: string,
  query: unknown,
): Promise<LibraryItemDto> => {
  const { exclude } = validateRandomBookQuery(query);
  const [ejemplar] = await Ejemplar.aggregate<EjemplarRecord>([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        loan: { $exists: false },
        ...(exclude && { bookId: { $ne: new Types.ObjectId(exclude) } }),
      },
    },
    { $sample: { size: 1 } },
  ]);
  const book = ejemplar ? await Book.findById(ejemplar.bookId).lean() : null;

  if (!ejemplar || !book) {
    throw BOOK_NOT_FOUND;
  }

  return { book: mapBookToDto(book), ejemplar: mapEjemplarToDto(ejemplar) };
};

const SCALAR_FIELDS = [
  "status",
  "location",
  "format",
  "provenance",
  "notes",
  "favorite",
] as const satisfies readonly (keyof UpdateEjemplarDto)[];

// `null` borra el campo ($unset); un valor lo guarda ($set). Los overrides se
// fusionan campo a campo con los que ya había.
const buildEjemplarUpdate = (dto: UpdateEjemplarDto, alreadyLent: boolean) => {
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, 1> = {};

  const assign = (path: string, value: unknown) => {
    if (value === null) {
      $unset[path] = 1;
    } else if (value !== undefined) {
      $set[path] = value;
    }
  };

  for (const key of SCALAR_FIELDS) {
    assign(key, dto[key]);
  }

  if (dto.acquisitionDate !== undefined) {
    assign(
      "acquisitionDate",
      dto.acquisitionDate && new Date(dto.acquisitionDate),
    );
  }

  // `null` saca el libro de su colección; un id lo mueve a esa.
  if (dto.collectionId !== undefined) {
    assign(
      "collectionId",
      dto.collectionId && new Types.ObjectId(dto.collectionId),
    );
  }

  if (dto.tags) {
    if (dto.tags.length > 0) {
      $set.tags = dto.tags;
    } else {
      $unset.tags = 1;
    }
  }

  // Prestar fija la fecha una vez; cambiar el nombre no la toca.
  if (dto.loan === null) {
    $unset.loan = 1;
  } else if (dto.loan && alreadyLent) {
    $set["loan.borrowerName"] = dto.loan.borrowerName;
  } else if (dto.loan) {
    $set.loan = { borrowerName: dto.loan.borrowerName, lentAt: new Date() };
  }

  for (const [key, value] of Object.entries(dto.overrides ?? {})) {
    assign(`overrides.${key}`, value);
  }

  return {
    ...(Object.keys($set).length > 0 && { $set }),
    ...(Object.keys($unset).length > 0 && { $unset }),
  };
};

// Nunca toca Libro: toda corrección va a Ejemplar.
const updateEjemplar = async (
  userId: string,
  bookId: string,
  body: unknown,
): Promise<EjemplarDto> => {
  if (!Types.ObjectId.isValid(bookId)) {
    throw BOOK_NOT_FOUND;
  }

  const dto = validateUpdateEjemplarDto(body);

  if (dto.collectionId) {
    await assertCollectionBelongsTo(userId, dto.collectionId);
  }

  const alreadyLent = dto.loan
    ? Boolean(
        await Ejemplar.exists({ userId, bookId, loan: { $exists: true } }),
      )
    : false;
  const update = buildEjemplarUpdate(dto, alreadyLent);

  const ejemplar =
    Object.keys(update).length > 0
      ? await Ejemplar.findOneAndUpdate({ userId, bookId }, update, {
          returnDocument: "after",
          runValidators: true,
        }).lean()
      : await Ejemplar.findOne({ userId, bookId }).lean();

  if (!ejemplar) {
    throw BOOK_NOT_FOUND;
  }

  return mapEjemplarToDto(ejemplar);
};

// Solo se elimina el Ejemplar del usuario (y sus citas): Libro es compartido y
// no se toca, aunque ya no lo tenga nadie.
const deleteBook = async (userId: string, bookId: string): Promise<void> => {
  if (!Types.ObjectId.isValid(bookId)) {
    throw BOOK_NOT_FOUND;
  }

  const deleted = await Ejemplar.findOneAndDelete({ userId, bookId }).lean();

  if (!deleted) {
    throw BOOK_NOT_FOUND;
  }

  await Quote.deleteMany({ ejemplarId: deleted._id });
};

const BooksService = {
  createBook,
  listLibrary,
  listTags,
  listGenres,
  getBook,
  getRandomBook,
  updateEjemplar,
  deleteBook,
};

export default BooksService;
