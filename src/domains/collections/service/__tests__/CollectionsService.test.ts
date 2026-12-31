import { Types } from "mongoose";
import {
  clearMemoryDatabase,
  connectToMemoryDatabase,
  disconnectMemoryDatabase,
} from "../../../../test/memoryDatabase.js";
import Book from "../../../books/model/Book.js";
import Ejemplar from "../../../books/model/Ejemplar.js";
import BooksService from "../../../books/service/BooksService.js";
import { buildManualBookDto } from "../../../books/fixtures/books.fixtures.js";
import Collection from "../../model/Collection.js";
import { MAX_COLLECTIONS } from "../../types/types.js";
import CollectionsService from "../CollectionsService.js";

beforeAll(async () => {
  await connectToMemoryDatabase();
  await Book.init();
  await Ejemplar.init();
  await Collection.init();
});

afterEach(async () => {
  await clearMemoryDatabase();
});

afterAll(async () => {
  await disconnectMemoryDatabase();
});

const newUserId = (): string => new Types.ObjectId().toString();

const addBook = async (
  userId: string,
  title: string,
  collectionId?: string,
) => {
  const { book } = await BooksService.createBook(
    userId,
    buildManualBookDto({ title }),
  );

  if (collectionId) {
    await BooksService.updateEjemplar(userId, book.id, { collectionId });
  }

  return book.id;
};

describe("Given the CollectionsService.createCollection function", () => {
  describe("When the user creates a collection", () => {
    it("Then it should return it empty, with a trimmed name", async () => {
      const userId = newUserId();

      const collection = await CollectionsService.createCollection(userId, {
        name: "  Política ",
      });

      expect(collection).toEqual({
        id: expect.any(String),
        name: "Política",
        count: 0,
        coverUrls: [],
      });
    });
  });

  describe("When the name is empty or too long", () => {
    it.each(["", "   ", "x".repeat(41)])(
      "Then it should throw a validation error for %j",
      async (name) => {
        await expect(
          CollectionsService.createCollection(newUserId(), { name }),
        ).rejects.toMatchObject({ code: "VALIDATION_ERROR", field: "name" });
      },
    );
  });

  describe("When the user already has a collection with that name", () => {
    it("Then it should throw COLLECTION_NAME_TAKEN, ignoring case and accents", async () => {
      const userId = newUserId();
      await CollectionsService.createCollection(userId, { name: "Política" });

      await expect(
        CollectionsService.createCollection(userId, { name: " politica " }),
      ).rejects.toMatchObject({ code: "COLLECTION_NAME_TAKEN" });
    });

    it("Then another user can use the same name", async () => {
      await CollectionsService.createCollection(newUserId(), {
        name: "Política",
      });

      await expect(
        CollectionsService.createCollection(newUserId(), { name: "Política" }),
      ).resolves.toMatchObject({ name: "Política" });
    });
  });

  describe("When the user already has the maximum number of collections", () => {
    it("Then it should throw COLLECTION_LIMIT_EXCEEDED", async () => {
      const userId = newUserId();
      await Collection.insertMany(
        Array.from({ length: MAX_COLLECTIONS }, (_, index) => ({
          userId,
          name: `Colección ${index}`,
          normalizedName: `coleccion ${index}`,
        })),
      );

      await expect(
        CollectionsService.createCollection(userId, { name: "Una más" }),
      ).rejects.toMatchObject({ code: "COLLECTION_LIMIT_EXCEEDED" });
    });
  });
});

describe("Given the CollectionsService.listCollections function", () => {
  describe("When the user has collections and books", () => {
    it("Then it should list them by name with their count, and count the books without one", async () => {
      const userId = newUserId();
      const historia = await CollectionsService.createCollection(userId, {
        name: "Historia",
      });
      const arte = await CollectionsService.createCollection(userId, {
        name: "Árte",
      });
      await addBook(userId, "Uno", historia.id);
      await addBook(userId, "Dos", historia.id);
      await addBook(userId, "Tres", arte.id);
      await addBook(userId, "Suelto");

      const { items, uncollectedCount } =
        await CollectionsService.listCollections(userId);

      expect(items.map(({ name, count }) => ({ name, count }))).toEqual([
        { name: "Árte", count: 1 },
        { name: "Historia", count: 2 },
      ]);
      expect(uncollectedCount).toBe(1);
    });

    it("Then it should not show collections or books of other users", async () => {
      const userId = newUserId();
      const other = newUserId();
      const theirs = await CollectionsService.createCollection(other, {
        name: "Ajena",
      });
      await addBook(other, "De otra", theirs.id);

      expect(await CollectionsService.listCollections(userId)).toEqual({
        items: [],
        uncollectedCount: 0,
      });
    });
  });

  describe("When the books have covers", () => {
    it("Then it should give up to four cover urls, the newest first", async () => {
      const userId = newUserId();
      const collection = await CollectionsService.createCollection(userId, {
        name: "Con portadas",
      });

      for (const index of [1, 2, 3, 4, 5]) {
        const { book } = await BooksService.createBook(
          userId,
          buildManualBookDto({
            title: `Libro ${index}`,
            coverUrl: `https://covers.openlibrary.org/b/id/${index}-M.jpg`,
            coverSource: "open_library",
          }),
        );
        await BooksService.updateEjemplar(userId, book.id, {
          collectionId: collection.id,
        });
      }

      const { items } = await CollectionsService.listCollections(userId);

      expect(items[0]?.count).toBe(5);
      expect(items[0]?.coverUrls).toHaveLength(4);
      expect(items[0]?.coverUrls[0]).toContain("/5-M.jpg");
    });
  });
});

describe("Given the CollectionsService.renameCollection function", () => {
  describe("When the user renames a collection", () => {
    it("Then it should keep its books and change the name", async () => {
      const userId = newUserId();
      const collection = await CollectionsService.createCollection(userId, {
        name: "Politica",
      });
      await addBook(userId, "Uno", collection.id);

      const renamed = await CollectionsService.renameCollection(
        userId,
        collection.id,
        { name: "Política" },
      );

      expect(renamed).toMatchObject({ name: "Política", count: 1 });
    });
  });

  describe("When the new name belongs to another of their collections", () => {
    it("Then it should throw COLLECTION_NAME_TAKEN", async () => {
      const userId = newUserId();
      await CollectionsService.createCollection(userId, { name: "A" });
      const b = await CollectionsService.createCollection(userId, {
        name: "B",
      });

      await expect(
        CollectionsService.renameCollection(userId, b.id, { name: "a" }),
      ).rejects.toMatchObject({ code: "COLLECTION_NAME_TAKEN" });
    });
  });

  describe("When the collection is not theirs or the id is wrong", () => {
    it.each([
      ["another user's", () => new Types.ObjectId().toString()],
      ["a malformed id", () => "no-es-un-id"],
    ])(
      "Then it should throw COLLECTION_NOT_FOUND for %s",
      async (_name, id) => {
        await expect(
          CollectionsService.renameCollection(newUserId(), id(), { name: "X" }),
        ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
      },
    );
  });
});

describe("Given the CollectionsService.deleteCollection function", () => {
  describe("When the user deletes a collection with books", () => {
    it("Then the books stay in the library, without collection", async () => {
      const userId = newUserId();
      const collection = await CollectionsService.createCollection(userId, {
        name: "Temporal",
      });
      const bookId = await addBook(userId, "Uno", collection.id);

      await CollectionsService.deleteCollection(userId, collection.id);

      const { ejemplar } = await BooksService.getBook(userId, bookId);

      expect(ejemplar.collectionId).toBeUndefined();
      expect(await Collection.countDocuments({ userId })).toBe(0);
    });
  });

  describe("When the collection is not theirs", () => {
    it("Then it should throw COLLECTION_NOT_FOUND and leave it alone", async () => {
      const owner = newUserId();
      const collection = await CollectionsService.createCollection(owner, {
        name: "Mía",
      });

      await expect(
        CollectionsService.deleteCollection(newUserId(), collection.id),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
      expect(await Collection.countDocuments({ userId: owner })).toBe(1);
    });
  });
});
