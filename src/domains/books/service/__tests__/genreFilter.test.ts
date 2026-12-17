import { Types } from "mongoose";
import {
  clearMemoryDatabase,
  connectToMemoryDatabase,
  disconnectMemoryDatabase,
} from "../../../../test/memoryDatabase.js";
import Book from "../../model/Book.js";
import Ejemplar from "../../model/Ejemplar.js";
import BooksService from "../BooksService.js";
import { buildManualBookDto } from "../../fixtures/books.fixtures.js";

beforeAll(async () => {
  await connectToMemoryDatabase();
  await Book.init();
  await Ejemplar.init();
});

afterEach(async () => {
  await clearMemoryDatabase();
});

afterAll(async () => {
  await disconnectMemoryDatabase();
});

const newUserId = (): string => new Types.ObjectId().toString();

interface BookOptions {
  categories?: string[];
  // Géneros que el usuario corrigió en su ejemplar.
  correctedCategories?: string[];
}

const addBook = async (
  userId: string,
  title: string,
  { categories, correctedCategories }: BookOptions = {},
): Promise<void> => {
  const { book } = await BooksService.createBook(
    userId,
    buildManualBookDto({ title, ...(categories && { categories }) }),
  );

  if (correctedCategories) {
    await BooksService.updateEjemplar(userId, book.id, {
      overrides: { categories: correctedCategories },
    });
  }
};

const listTitles = async (userId: string, query: object) => {
  const page = await BooksService.listLibrary(userId, query);

  return page.items.map((item) => item.book.title).sort();
};

describe("Given the BooksService.listLibrary function with genre", () => {
  describe("When the user filters by one genre", () => {
    it("Then it should return only the books of that genre, ignoring case", async () => {
      const userId = newUserId();
      await addBook(userId, "Dune", { categories: ["Ciencia ficción"] });
      await addBook(userId, "Odisea", { categories: ["Poesía"] });
      await addBook(userId, "Sin género");

      const titles = await listTitles(userId, { genre: "ciencia FICCIÓN" });

      expect(titles).toEqual(["Dune"]);
    });
  });

  describe("When the user filters by two genres", () => {
    it("Then it should return only the books that have both", async () => {
      const userId = newUserId();
      await addBook(userId, "Ambos", { categories: ["Terror", "Clásicos"] });
      await addBook(userId, "Solo terror", { categories: ["Terror"] });
      await addBook(userId, "Solo clásico", { categories: ["Clásicos"] });

      const titles = await listTitles(userId, {
        genre: ["Terror", "Clásicos"],
      });

      expect(titles).toEqual(["Ambos"]);
    });
  });

  describe("When the user corrected the genre of a book", () => {
    it("Then it should filter by the corrected genre, not the original one", async () => {
      const userId = newUserId();
      await addBook(userId, "Corregido", {
        categories: ["Ficción"],
        correctedCategories: ["Humor"],
      });

      const byOriginal = await listTitles(userId, { genre: "Ficción" });
      const byCorrected = await listTitles(userId, { genre: "Humor" });

      expect(byOriginal).toEqual([]);
      expect(byCorrected).toEqual(["Corregido"]);
    });
  });

  describe("When the genre filter is combined with search", () => {
    it("Then both conditions must be met", async () => {
      const userId = newUserId();
      await addBook(userId, "Dune", { categories: ["Ciencia ficción"] });
      await addBook(userId, "Solaris", { categories: ["Ciencia ficción"] });

      const titles = await listTitles(userId, {
        genre: "Ciencia ficción",
        search: "solaris",
      });

      expect(titles).toEqual(["Solaris"]);
    });
  });

  describe("When more than three genres are requested", () => {
    it("Then it should reject the query with a VALIDATION_ERROR on genre", async () => {
      const userId = newUserId();

      await expect(
        BooksService.listLibrary(userId, {
          genre: ["Terror", "Humor", "Poesía", "Teatro"],
        }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR", field: "genre" });
    });
  });

  describe("When the genre is empty", () => {
    it("Then it should not filter", async () => {
      const userId = newUserId();
      await addBook(userId, "Dune", { categories: ["Ciencia ficción"] });
      await addBook(userId, "Sin género");

      const titles = await listTitles(userId, { genre: "  " });

      expect(titles).toEqual(["Dune", "Sin género"]);
    });
  });
});

describe("Given the BooksService.listGenres function", () => {
  describe("When the user has no genres", () => {
    it("Then it should return no items", async () => {
      const userId = newUserId();
      await addBook(userId, "Sin género");

      const result = await BooksService.listGenres(userId);

      expect(result).toEqual({ items: [] });
    });
  });

  describe("When the user has books with genres, some corrected", () => {
    it("Then it should count the genres seen in the sheet, by count and then A-Z", async () => {
      const userId = newUserId();
      await addBook(userId, "Uno", { categories: ["Terror", "Clásicos"] });
      await addBook(userId, "Dos", { categories: ["Terror"] });
      await addBook(userId, "Tres", {
        categories: ["Ficción"],
        correctedCategories: ["Poesía"],
      });

      const result = await BooksService.listGenres(userId);

      expect(result.items).toEqual([
        { genre: "Terror", count: 2 },
        { genre: "Clásicos", count: 1 },
        { genre: "Poesía", count: 1 },
      ]);
    });
  });

  describe("When another user has books with genres", () => {
    it("Then it should not count them", async () => {
      const userId = newUserId();
      await addBook(newUserId(), "Ajeno", { categories: ["Humor"] });

      const result = await BooksService.listGenres(userId);

      expect(result.items).toEqual([]);
    });
  });
});
