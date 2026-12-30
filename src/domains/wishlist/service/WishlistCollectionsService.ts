import { Types } from "mongoose";
import ValidationError from "../../../shared/errors/ValidationError.js";
import Book from "../../books/model/Book.js";
import isDuplicateKeyError from "../../books/utils/isDuplicateKeyError.js";
import {
  COLLECTION_NAME_TAKEN,
  COLLECTION_NOT_FOUND,
} from "../../collections/service/CollectionsService.js";
import normalizeCollectionName from "../../collections/service/normalizeCollectionName.js";
import {
  COLLECTION_COVER_COUNT,
  MAX_COLLECTIONS,
  type CollectionDto,
  type CollectionsDto,
} from "../../collections/types/types.js";
import validateCollectionNameDto from "../../collections/validator/validateCollectionNameDto.js";
import WishlistCollection from "../model/WishlistCollection.js";
import WishlistItem from "../model/WishlistItem.js";

interface CollectionStats {
  _id: Types.ObjectId;
  count: number;
  coverUrls: (string | null)[];
}

const toDto = (
  collection: { _id: Types.ObjectId; name: string },
  stats?: CollectionStats,
): CollectionDto => ({
  id: collection._id.toString(),
  name: collection.name,
  count: stats?.count ?? 0,
  coverUrls: (stats?.coverUrls ?? [])
    .filter((url): url is string => Boolean(url))
    .slice(0, COLLECTION_COVER_COUNT),
});

// Cuántos deseados tiene cada colección y las portadas de los más recientes.
const getStats = async (
  userId: string,
): Promise<Map<string, CollectionStats>> => {
  const rows = await WishlistItem.aggregate<CollectionStats>([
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

  return new Map(rows.map((row) => [row._id.toString(), row]));
};

const listCollections = async (userId: string): Promise<CollectionsDto> => {
  const [collections, stats, uncollectedCount] = await Promise.all([
    WishlistCollection.find({ userId })
      .sort({ normalizedName: 1 })
      .collation({ locale: "es", strength: 1 })
      .lean(),
    getStats(userId),
    WishlistItem.countDocuments({ userId, collectionId: null }),
  ]);

  return {
    items: collections.map((collection) =>
      toDto(collection, stats.get(collection._id.toString())),
    ),
    uncollectedCount,
  };
};

const createCollection = async (
  userId: string,
  body: unknown,
): Promise<CollectionDto> => {
  const { name } = validateCollectionNameDto(body);

  if (
    (await WishlistCollection.countDocuments({ userId })) >= MAX_COLLECTIONS
  ) {
    throw new ValidationError(
      "COLLECTION_LIMIT_EXCEEDED",
      `Puedes tener como máximo ${MAX_COLLECTIONS} colecciones`,
    );
  }

  try {
    const collection = await WishlistCollection.create({
      userId,
      name,
      normalizedName: normalizeCollectionName(name),
    });

    return toDto(collection);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw COLLECTION_NAME_TAKEN;
    }

    throw error;
  }
};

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
    collection = await WishlistCollection.findOneAndUpdate(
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

  return toDto(
    collection,
    (await getStats(userId)).get(collection._id.toString()),
  );
};

// Sus deseados no se borran: quedan sin colección.
const deleteCollection = async (
  userId: string,
  collectionId: string,
): Promise<void> => {
  if (!Types.ObjectId.isValid(collectionId)) {
    throw COLLECTION_NOT_FOUND;
  }

  const deleted = await WishlistCollection.findOneAndDelete({
    _id: collectionId,
    userId,
  }).lean();

  if (!deleted) {
    throw COLLECTION_NOT_FOUND;
  }

  await WishlistItem.updateMany(
    { userId, collectionId: deleted._id },
    { $unset: { collectionId: 1 } },
  );
};

export const assertWishlistCollectionBelongsTo = async (
  userId: string,
  collectionId: string,
): Promise<void> => {
  if (
    !Types.ObjectId.isValid(collectionId) ||
    !(await WishlistCollection.exists({ _id: collectionId, userId }))
  ) {
    throw COLLECTION_NOT_FOUND;
  }
};

const WishlistCollectionsService = {
  listCollections,
  createCollection,
  renameCollection,
  deleteCollection,
};

export default WishlistCollectionsService;
