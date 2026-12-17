import { Types } from "mongoose";
import {
  clearMemoryDatabase,
  connectToMemoryDatabase,
  disconnectMemoryDatabase,
} from "../../../../test/memoryDatabase.js";
import Collection from "../../../collections/model/Collection.js";
import CollectionsService from "../../../collections/service/CollectionsService.js";
import Book from "../../model/Book.js";
import Ejemplar from "../../model/Ejemplar.js";
import BooksService from "../BooksService.js";
import { buildManualBookDto } from "../../fixtures/books.fixtures.js";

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
  changes: { tags?: string[]; collectionId?: string } = {},
): Promise<string> => {
  const { book } = await BooksService.createBook(
    userId,
    buildManualBookDto({ title }),
  );

  if (changes.tags || changes.collectionId) {
    await BooksService.updateEjemplar(userId, book.id, changes);
  }

  return book.id;
};

const listTitles = async (userId: string, query: object) =>
  (await BooksService.listLibrary(userId, query)).items.map(
    (item) => item.book.title,
  );

describe("Given the BooksService.listLibrary function with several tags", () => {
  describe("When the user filters by two tags", () => {
    it("Then it should return only the books that have both", async () => {
      const userId = newUserId();
      await addBook(userId, "Las dos", { tags: ["política", "ensayo"] });
      await addBook(userId, "Solo una", { tags: ["política"] });
      await addBook(userId, "Otra", { tags: ["ensayo", "historia"] });

      expect(await listTitles(userId, { tag: ["Política", "ENSAYO"] })).toEqual(
        ["Las dos"],
      );
    });

    it("Then the total counts only the books that match", async () => {
      const userId = newUserId();
      await addBook(userId, "Las dos", { tags: ["a", "b"] });
      await addBook(userId, "Solo una", { tags: ["a"] });

      const page = await BooksService.listLibrary(userId, { tag: ["a", "b"] });

      expect(page.total).toBe(1);
    });
  });

  describe("When the user asks for one tag, as before", () => {
    it("Then it keeps working with a single value", async () => {
      const userId = newUserId();
      await addBook(userId, "Con", { tags: ["a"] });
      await addBook(userId, "Sin");

      expect(await listTitles(userId, { tag: "a" })).toEqual(["Con"]);
    });
  });

  describe("When the user asks for more than five tags", () => {
    it("Then it should throw a validation error", async () => {
      await expect(
        BooksService.listLibrary(newUserId(), {
          tag: ["a", "b", "c", "d", "e", "f"],
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR", field: "tag" });
    });
  });
});

describe("Given the BooksService.listLibrary function with collections", () => {
  describe("When the user filters by a collection", () => {
    it("Then it should return only the books in it", async () => {
      const userId = newUserId();
      const politica = await CollectionsService.createCollection(userId, {
        name: "Política",
      });
      await addBook(userId, "Dentro", { collectionId: politica.id });
      await addBook(userId, "Fuera");

      expect(await listTitles(userId, { collection: politica.id })).toEqual([
        "Dentro",
      ]);
    });

    it("Then it can be combined with a tag", async () => {
      const userId = newUserId();
      const politica = await CollectionsService.createCollection(userId, {
        name: "Política",
      });
      await addBook(userId, "Con etiqueta", {
        collectionId: politica.id,
        tags: ["ensayo"],
      });
      await addBook(userId, "Sin etiqueta", { collectionId: politica.id });

      expect(
        await listTitles(userId, { collection: politica.id, tag: "ensayo" }),
      ).toEqual(["Con etiqueta"]);
    });
  });

  describe("When the collection is not the user's", () => {
    it("Then it should throw COLLECTION_NOT_FOUND", async () => {
      const other = await CollectionsService.createCollection(newUserId(), {
        name: "Ajena",
      });

      await expect(
        BooksService.listLibrary(newUserId(), { collection: other.id }),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
    });
  });

  describe("When the collection id is malformed", () => {
    it("Then it should throw a validation error on collection", async () => {
      await expect(
        BooksService.listLibrary(newUserId(), { collection: "xx" }),
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        field: "collection",
      });
    });
  });

  describe("When the user filters by uncollected", () => {
    it("Then it should return only the books without a collection", async () => {
      const userId = newUserId();
      const politica = await CollectionsService.createCollection(userId, {
        name: "Política",
      });
      await addBook(userId, "Dentro", { collectionId: politica.id });
      await addBook(userId, "Suelto");

      expect(await listTitles(userId, { uncollected: "true" })).toEqual([
        "Suelto",
      ]);
    });

    it("Then it cannot be combined with a collection", async () => {
      const userId = newUserId();
      const politica = await CollectionsService.createCollection(userId, {
        name: "Política",
      });

      await expect(
        BooksService.listLibrary(userId, {
          collection: politica.id,
          uncollected: "true",
        }),
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        field: "uncollected",
      });
    });
  });
});

describe("Given the BooksService.updateEjemplar function with a collection", () => {
  describe("When the user assigns one of their collections", () => {
    it("Then the ejemplar has it, and null takes it out", async () => {
      const userId = newUserId();
      const politica = await CollectionsService.createCollection(userId, {
        name: "Política",
      });
      const bookId = await addBook(userId, "Libro");

      const assigned = await BooksService.updateEjemplar(userId, bookId, {
        collectionId: politica.id,
      });
      const removed = await BooksService.updateEjemplar(userId, bookId, {
        collectionId: null,
      });

      expect(assigned.collectionId).toBe(politica.id);
      expect(removed.collectionId).toBeUndefined();
    });

    it("Then moving it to another collection replaces the first", async () => {
      const userId = newUserId();
      const a = await CollectionsService.createCollection(userId, {
        name: "A",
      });
      const b = await CollectionsService.createCollection(userId, {
        name: "B",
      });
      const bookId = await addBook(userId, "Libro", { collectionId: a.id });

      const moved = await BooksService.updateEjemplar(userId, bookId, {
        collectionId: b.id,
      });

      expect(moved.collectionId).toBe(b.id);
    });
  });

  describe("When the collection is not the user's", () => {
    it("Then it should throw COLLECTION_NOT_FOUND and not change the book", async () => {
      const userId = newUserId();
      const other = await CollectionsService.createCollection(newUserId(), {
        name: "Ajena",
      });
      const bookId = await addBook(userId, "Libro");

      await expect(
        BooksService.updateEjemplar(userId, bookId, { collectionId: other.id }),
      ).rejects.toMatchObject({ code: "COLLECTION_NOT_FOUND" });
      expect(
        (await BooksService.getBook(userId, bookId)).ejemplar.collectionId,
      ).toBeUndefined();
    });
  });

  describe("When the collection id is malformed", () => {
    it("Then it should throw a validation error on collectionId", async () => {
      const userId = newUserId();
      const bookId = await addBook(userId, "Libro");

      await expect(
        BooksService.updateEjemplar(userId, bookId, { collectionId: "xx" }),
      ).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
        field: "collectionId",
      });
    });
  });
});
