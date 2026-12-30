import { Types } from "mongoose";
import ConflictError from "../../../shared/errors/ConflictError.js";
import NotFoundError from "../../../shared/errors/NotFoundError.js";
import ValidationError from "../../../shared/errors/ValidationError.js";
import Book from "../../books/model/Book.js";
import Ejemplar from "../../books/model/Ejemplar.js";
import isDuplicateKeyError from "../../books/utils/isDuplicateKeyError.js";
import Collection from "../model/Collection.js";
import {
  COLLECTION_COVER_COUNT,
  MAX_COLLECTIONS,
  type CollectionDto,
  type CollectionsDto,
} from "../types/types.js";
import validateCollectionNameDto from "../validator/validateCollectionNameDto.js";
import normalizeCollectionName from "./normalizeCollectionName.js";

export const COLLECTION_NOT_FOUND = new NotFoundError(
  "COLLECTION_NOT_FOUND",
  "La colección no existe",
);

export const COLLECTION_NAME_TAKEN = new ConflictError(
  "COLLECTION_NAME_TAKEN",
  "Ya tienes una colección con ese nombre",
);

const toDto = (
  collection: { _id: Types.ObjectId; name: string },
  count: number,
  coverUrls: string[],
): CollectionDto => ({
  id: collection._id.toString(),
  name: collection.name,
  count,
  coverUrls,
});

interface CollectionStats {
  _id: Types.ObjectId;
  count: number;
  coverUrls: (string | null)[];
}

// Cuántos libros tiene cada colección y las portadas de los más recientes.
const getStats = async (
  userId: string,
): Promise<Map<string, { count: number; coverUrls: string[] }>> => {
  const rows = await Ejemplar.aggregate<CollectionStats>([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        collectionId: { $ne: null },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $lookup: {
        from: Book.collection.name,
        localField: "bookId",
        foreignField: "_id",
        as: "book",
      },
    },
    { $unwind: "$book" },
    {
      $group: {
        _id: "$collectionId",
        count: { $sum: 1 },
        coverUrls: { $push: "$book.coverUrl" },
      },
    },
  ]);

  return new Map(
    rows.map((row) => [
      row._id.toString(),
      {
        count: row.count,
        coverUrls: row.coverUrls
          .filter((url): url is string => Boolean(url))
          .slice(0, COLLECTION_COVER_COUNT),
      },
    ]),
  );
};

const listCollections = async (userId: string): Promise<CollectionsDto> => {
  const [collections, stats, uncollectedCount] = await Promise.all([
    Collection.find({ userId })
      .sort({ normalizedName: 1 })
      .collation({ locale: "es", strength: 1 })
      .lean(),
    getStats(userId),
    Ejemplar.countDocuments({ userId, collectionId: null }),
  ]);

  return {
    items: collections.map((collection) => {
      const entry = stats.get(collection._id.toString());

      return toDto(collection, entry?.count ?? 0, entry?.coverUrls ?? []);
    }),
    uncollectedCount,
  };
};

const createCollection = async (
  userId: string,
  body: unknown,
): Promise<CollectionDto> => {
  const { name } = validateCollectionNameDto(body);

  if ((await Collection.countDocuments({ userId })) >= MAX_COLLECTIONS) {
    throw new ValidationError(
      "COLLECTION_LIMIT_EXCEEDED",
      `Puedes tener como máximo ${MAX_COLLECTIONS} colecciones`,
    );
  }

  try {
    const collection = await Collection.create({
      userId,
      name,
      normalizedName: normalizeCollectionName(name),
    });

    return toDto(collection, 0, []);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw COLLECTION_NAME_TAKEN;
    }

    throw error;
  }
};

// Un id mal formado o de otro usuario es lo mismo para el cliente: esa
// colección no existe.
const renameCollection = async (
  userId: string,
  collectionId: string,
  body: unknown,
): Promise<CollectionDto> => {
  if (!Types.ObjectId.isValid(collectionId)) {
    throw COLLECTION_NOT_FOUND;
  }

  const { name } = validateCollectionNameDto(body);
  let collection;

  try {
    collection = await Collection.findOneAndUpdate(
      { _id: collectionId, userId },
      { $set: { name, normalizedName: normalizeCollectionName(name) } },
      { returnDocument: "after" },
    ).lean();
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw COLLECTION_NAME_TAKEN;
    }

    throw error;
  }

  if (!collection) {
    throw COLLECTION_NOT_FOUND;
  }

  const entry = (await getStats(userId)).get(collection._id.toString());

  return toDto(collection, entry?.count ?? 0, entry?.coverUrls ?? []);
};

// Sus libros no se borran: quedan sin colección.
const deleteCollection = async (
  userId: string,
  collectionId: string,
): Promise<void> => {
  if (!Types.ObjectId.isValid(collectionId)) {
    throw COLLECTION_NOT_FOUND;
  }

  const deleted = await Collection.findOneAndDelete({
    _id: collectionId,
    userId,
  }).lean();

  if (!deleted) {
    throw COLLECTION_NOT_FOUND;
  }

  await Ejemplar.updateMany(
    { userId, collectionId: deleted._id },
    { $unset: { collectionId: 1 } },
  );
};

// ¿Es esta colección del usuario? Lo usan el filtro de la biblioteca y la
// asignación de un libro a una colección.
export const assertCollectionBelongsTo = async (
  userId: string,
  collectionId: string,
): Promise<void> => {
  if (
    !Types.ObjectId.isValid(collectionId) ||
    !(await Collection.exists({ _id: collectionId, userId }))
  ) {
    throw COLLECTION_NOT_FOUND;
  }
};

const CollectionsService = {
  listCollections,
  createCollection,
  renameCollection,
  deleteCollection,
};

export default CollectionsService;
