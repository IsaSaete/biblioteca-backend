import { Types } from "mongoose";
import {
  clearMemoryDatabase,
  connectToMemoryDatabase,
  disconnectMemoryDatabase,
} from "../../../../test/memoryDatabase.js";
import Book from "../../../books/model/Book.js";
import Ejemplar from "../../../books/model/Ejemplar.js";
import BooksService from "../../../books/service/BooksService.js";
import {
  OTHER_EDITION_ISBN_13,
  buildCreateBookDto,
} from "../../../books/fixtures/books.fixtures.js";
import Quote from "../../../quotes/model/Quote.js";
import QuotesService from "../../../quotes/service/QuotesService.js";
import { buildCreateQuoteDto } from "../../../quotes/fixtures/quotes.fixtures.js";
import StatsService from "../StatsService.js";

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

const DAY_MS = 24 * 60 * 60 * 1000;

const newUserId = (): string => new Types.ObjectId().toString();

describe("Given the StatsService.getStats function", () => {
  describe("When the user has no data", () => {
    it("Then it should return three zeros", async () => {
      expect(await StatsService.getStats(newUserId())).toEqual({
        books: 0,
        quotes: 0,
        favorites: 0,
        addedLast30Days: 0,
        quotesAddedLast30Days: 0,
      });
    });
  });

  describe("When the user has books, quotes and favorites", () => {
    it("Then it should count their Ejemplares, all their quotes and only the favorite Ejemplares", async () => {
      const userId = newUserId();
      const first = await BooksService.createBook(userId, buildCreateBookDto());
      await BooksService.createBook(
        userId,
        buildCreateBookDto({ isbn: OTHER_EDITION_ISBN_13, title: "Marina" }),
      );
      await BooksService.updateEjemplar(userId, first.book.id, {
        favorite: true,
      });
      await QuotesService.createQuote(
        userId,
        buildCreateQuoteDto(first.ejemplar.id),
      );
      await QuotesService.createQuote(
        userId,
        buildCreateQuoteDto(first.ejemplar.id),
      );

      expect(await StatsService.getStats(userId)).toEqual({
        books: 2,
        quotes: 2,
        favorites: 1,
        addedLast30Days: 2,
        quotesAddedLast30Days: 2,
      });
    });
  });

  describe("When the user has quotes without a book", () => {
    it("Then quotes should include them", async () => {
      const userId = newUserId();
      await QuotesService.createQuote(userId, buildCreateQuoteDto(undefined));
      await QuotesService.createQuote(userId, buildCreateQuoteDto(undefined));

      expect(await StatsService.getStats(userId)).toEqual({
        books: 0,
        quotes: 2,
        favorites: 0,
        addedLast30Days: 0,
        quotesAddedLast30Days: 2,
      });
    });
  });

  describe("When another user has data", () => {
    it("Then it should not add up to the user's numbers", async () => {
      const other = newUserId();
      const { book, ejemplar } = await BooksService.createBook(
        other,
        buildCreateBookDto(),
      );
      await BooksService.updateEjemplar(other, book.id, { favorite: true });
      await QuotesService.createQuote(other, buildCreateQuoteDto(ejemplar.id));
      await QuotesService.createQuote(other, buildCreateQuoteDto(undefined));

      expect(await StatsService.getStats(newUserId())).toEqual({
        books: 0,
        quotes: 0,
        favorites: 0,
        addedLast30Days: 0,
        quotesAddedLast30Days: 0,
      });
    });
  });

  describe("When a favorite Ejemplar is no longer favorite", () => {
    it("Then favorites should not count it", async () => {
      const userId = newUserId();
      const { book } = await BooksService.createBook(
        userId,
        buildCreateBookDto(),
      );
      await BooksService.updateEjemplar(userId, book.id, { favorite: true });
      await BooksService.updateEjemplar(userId, book.id, { favorite: false });

      expect((await StatsService.getStats(userId)).favorites).toBe(0);
    });
  });

  describe("When some books were added more than 30 days ago", () => {
    it("Then addedLast30Days should count only the recent ones, and books all of them", async () => {
      const userId = newUserId();
      await BooksService.createBook(userId, buildCreateBookDto());
      const old = await BooksService.createBook(
        userId,
        buildCreateBookDto({ isbn: OTHER_EDITION_ISBN_13, title: "Marina" }),
      );
      // `createdAt` no se puede cambiar con Mongoose (es inmutable): se hace
      // directo en la colección.
      await Ejemplar.collection.updateOne(
        { _id: new Types.ObjectId(old.ejemplar.id) },
        { $set: { createdAt: new Date(Date.now() - 31 * DAY_MS) } },
      );

      const stats = await StatsService.getStats(userId);

      expect(stats.books).toBe(2);
      expect(stats.addedLast30Days).toBe(1);
    });
  });

  describe("When a book was added just inside the 30 days", () => {
    it("Then it should still count", async () => {
      const userId = newUserId();
      const { ejemplar } = await BooksService.createBook(
        userId,
        buildCreateBookDto(),
      );
      await Ejemplar.collection.updateOne(
        { _id: new Types.ObjectId(ejemplar.id) },
        { $set: { createdAt: new Date(Date.now() - 29 * DAY_MS) } },
      );

      expect((await StatsService.getStats(userId)).addedLast30Days).toBe(1);
    });
  });
});

describe("Given the quotes added in the last 30 days", () => {
  describe("When some quotes are older than 30 days", () => {
    it("Then quotesAddedLast30Days should count only the recent ones, and quotes all of them", async () => {
      const userId = newUserId();
      await QuotesService.createQuote(userId, buildCreateQuoteDto(undefined));
      const old = await QuotesService.createQuote(
        userId,
        buildCreateQuoteDto(undefined),
      );
      await Quote.collection.updateOne(
        { _id: new Types.ObjectId(old.id) },
        { $set: { createdAt: new Date(Date.now() - 31 * DAY_MS) } },
      );

      const stats = await StatsService.getStats(userId);

      expect(stats.quotes).toBe(2);
      expect(stats.quotesAddedLast30Days).toBe(1);
    });
  });

  describe("When another user added quotes recently", () => {
    it("Then they should not count for this user", async () => {
      await QuotesService.createQuote(
        newUserId(),
        buildCreateQuoteDto(undefined),
      );

      const stats = await StatsService.getStats(newUserId());

      expect(stats.quotesAddedLast30Days).toBe(0);
    });
  });
});
