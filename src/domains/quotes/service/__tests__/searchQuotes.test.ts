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
import Quote from "../../model/Quote.js";
import QuotesService from "../QuotesService.js";
import { buildCreateQuoteDto } from "../../fixtures/quotes.fixtures.js";

beforeAll(async () => {
  await connectToMemoryDatabase();
  await Book.init();
  await Ejemplar.init();
  await Quote.init();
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
  authors: string[] = ["Autora de prueba"],
) => {
  const { book, ejemplar } = await BooksService.createBook(
    userId,
    buildManualBookDto({ title, authors }),
  );

  return { bookId: book.id, ejemplarId: ejemplar.id };
};

const addQuote = (userId: string, ejemplarId: string, text: string) =>
  QuotesService.createQuote(userId, buildCreateQuoteDto(ejemplarId, { text }));

const texts = async (userId: string, query: object) =>
  (await QuotesService.listQuotes(userId, query)).items.map(
    (quote) => quote.text,
  );

describe("Given the QuotesService.listQuotes function with search", () => {
  describe("When the user searches a word", () => {
    it("Then it returns only the quotes whose text has it, ignoring case and accents", async () => {
      const userId = newUserId();
      const { ejemplarId } = await addBook(userId, "Libro");
      await addQuote(userId, ejemplarId, "El AMOR es una invención");
      await addQuote(userId, ejemplarId, "Sin tildes: canción de cuna");
      await addQuote(userId, ejemplarId, "Nada que ver");

      expect(await texts(userId, { search: "amor" })).toEqual([
        "El AMOR es una invención",
      ]);
      expect(await texts(userId, { search: "CANCION" })).toEqual([
        "Sin tildes: canción de cuna",
      ]);
    });

    it("Then the total counts only the quotes that match", async () => {
      const userId = newUserId();
      const { ejemplarId } = await addBook(userId, "Libro");
      await addQuote(userId, ejemplarId, "amor uno");
      await addQuote(userId, ejemplarId, "amor dos");
      await addQuote(userId, ejemplarId, "otra");

      const page = await QuotesService.listQuotes(userId, { search: "amor" });

      expect(page.total).toBe(2);
    });
  });

  describe("When the user searches several words", () => {
    it("Then each quote must have all of them", async () => {
      const userId = newUserId();
      const { ejemplarId } = await addBook(userId, "Libro");
      await addQuote(userId, ejemplarId, "El amor y la muerte");
      await addQuote(userId, ejemplarId, "Solo el amor");

      expect(await texts(userId, { search: "amor muerte" })).toEqual([
        "El amor y la muerte",
      ]);
    });
  });

  describe("When the word is in the title or the author of the book", () => {
    it("Then the quotes of that book are found, even if their text does not have it", async () => {
      const userId = newUserId();
      const woolf = await addBook(userId, "Una habitación propia", [
        "Virginia Woolf",
      ]);
      const other = await addBook(userId, "Otro libro", ["Alguien"]);
      await addQuote(userId, woolf.ejemplarId, "Un cuarto y dinero");
      await addQuote(userId, other.ejemplarId, "Otra cosa");

      expect(await texts(userId, { search: "woolf" })).toEqual([
        "Un cuarto y dinero",
      ]);
      expect(await texts(userId, { search: "habitacion" })).toEqual([
        "Un cuarto y dinero",
      ]);
    });

    it("Then a correction of the title made by the user is the one searched", async () => {
      const userId = newUserId();
      const { bookId, ejemplarId } = await addBook(userId, "Título original");
      await BooksService.updateEjemplar(userId, bookId, {
        overrides: { title: "Mi título corregido" },
      });
      await addQuote(userId, ejemplarId, "Una cita");

      expect(await texts(userId, { search: "corregido" })).toEqual([
        "Una cita",
      ]);
      expect(await texts(userId, { search: "original" })).toEqual([]);
    });
  });

  describe("When the quote has no book", () => {
    it("Then its text and its source are searched", async () => {
      const userId = newUserId();
      await Quote.create({
        userId,
        text: "Una cita suelta",
        source: "Paper de Historia",
      });

      expect(await texts(userId, { search: "historia" })).toEqual([
        "Una cita suelta",
      ]);
      expect(await texts(userId, { search: "suelta" })).toEqual([
        "Una cita suelta",
      ]);
    });
  });

  describe("When the search is combined with a book", () => {
    it("Then it only searches the quotes of that book", async () => {
      const userId = newUserId();
      const first = await addBook(userId, "Primero");
      const second = await addBook(userId, "Segundo");
      await addQuote(userId, first.ejemplarId, "amor en el primero");
      await addQuote(userId, second.ejemplarId, "amor en el segundo");

      expect(
        await texts(userId, { search: "amor", bookId: first.bookId }),
      ).toEqual(["amor en el primero"]);
    });
  });

  describe("When the results are ordered by book", () => {
    it("Then the search still applies", async () => {
      const userId = newUserId();
      const { ejemplarId } = await addBook(userId, "Libro");
      await addQuote(userId, ejemplarId, "amor aquí");
      await addQuote(userId, ejemplarId, "otra cosa");

      expect(await texts(userId, { search: "amor", sort: "book" })).toEqual([
        "amor aquí",
      ]);
    });
  });

  describe("When the search has special characters", () => {
    it("Then they are searched literally and do not break the query", async () => {
      const userId = newUserId();
      const { ejemplarId } = await addBook(userId, "Libro");
      await addQuote(userId, ejemplarId, "¿Qué (es) esto? [sí] $5");

      expect(await texts(userId, { search: "(es)" })).toEqual([
        "¿Qué (es) esto? [sí] $5",
      ]);
      expect(await texts(userId, { search: ".*" })).toEqual([]);
    });
  });

  describe("When the search is empty or only spaces", () => {
    it("Then it does not filter", async () => {
      const userId = newUserId();
      const { ejemplarId } = await addBook(userId, "Libro");
      await addQuote(userId, ejemplarId, "una");
      await addQuote(userId, ejemplarId, "otra");

      expect((await texts(userId, { search: "   " })).length).toBe(2);
    });
  });

  describe("When another user has matching quotes", () => {
    it("Then they never show up", async () => {
      const userId = newUserId();
      const other = newUserId();
      const { ejemplarId } = await addBook(other, "Ajeno");
      await addQuote(other, ejemplarId, "amor ajeno");

      expect(await texts(userId, { search: "amor" })).toEqual([]);
    });
  });

  describe("When the search is longer than the limit", () => {
    it("Then it throws a validation error on search", async () => {
      await expect(
        QuotesService.listQuotes(newUserId(), { search: "a".repeat(101) }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR", field: "search" });
    });
  });
});
