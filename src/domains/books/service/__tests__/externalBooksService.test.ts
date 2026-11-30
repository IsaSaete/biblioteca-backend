import { jest } from "@jest/globals";
import createExternalBooksService from "../ExternalBooksService.js";
import {
  ISBN_10_OF_ISBN_13,
  ISBN_13,
  buildExternalBook,
  buildFakeProvider,
} from "../../fixtures/books.fixtures.js";

const googleBook = buildExternalBook();
const openLibraryBook = buildExternalBook({
  publisher: undefined,
  coverSource: "open_library",
});

describe("Given a provider that returns raw categories", () => {
  describe("When the book is looked up by ISBN", () => {
    it("Then it returns a single genre from the catalog", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          book: buildExternalBook({
            categories: ["Fiction", "Fiction / Fantasy / General", "Spain"],
          }),
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book.categories).toEqual(["Fantasía"]);
    });

    it("Then it returns no categories when none is a genre", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("open_library", {
          book: buildExternalBook({
            categories: ["New York Times bestseller", "Large type books"],
          }),
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).not.toHaveProperty("categories");
    });
  });

  describe("When books are searched by text", () => {
    it("Then every result carries a single genre from the catalog", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          results: [buildExternalBook({ categories: ["History"] })],
        }),
      ]);

      const books = await service.searchExternal({ q: "historia" });

      expect(books[0]?.categories).toEqual(["Historia"]);
    });
  });
});

const SPANISH_SYNOPSIS =
  "Esta es la historia de un médico que llegó a un pequeño destacamento del desierto y que, durante años, cuidó de los soldados y de las gentes de la región.";
const ENGLISH_SYNOPSIS =
  "This is the story of a doctor who arrived at a small outpost in the desert and who, for years, took care of the soldiers and of the people of the region.";

describe("Given a book whose synopsis is not in the language of the book", () => {
  describe("When it is looked up by ISBN and another edition has it in the right language", () => {
    it("Then it returns the synopsis of that edition", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          book: buildExternalBook({ synopsis: ENGLISH_SYNOPSIS }),
          results: [buildExternalBook({ synopsis: SPANISH_SYNOPSIS })],
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book.synopsis).toBe(SPANISH_SYNOPSIS);
    });
  });

  describe("When it is looked up by ISBN and no edition has it in the right language", () => {
    it("Then it returns the book without synopsis", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          book: buildExternalBook({ synopsis: ENGLISH_SYNOPSIS }),
          results: [buildExternalBook({ synopsis: ENGLISH_SYNOPSIS })],
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).not.toHaveProperty("synopsis");
    });
  });

  describe("When the search for another edition fails", () => {
    it("Then it returns the book without synopsis", async () => {
      const failingSearch = buildFakeProvider("open_library", {
        failing: true,
      });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          book: buildExternalBook({ synopsis: ENGLISH_SYNOPSIS }),
        }),
        failingSearch,
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).not.toHaveProperty("synopsis");
    });
  });

  describe("When the synopsis is in the language of the book", () => {
    it("Then it keeps it", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          book: buildExternalBook({ synopsis: SPANISH_SYNOPSIS }),
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book.synopsis).toBe(SPANISH_SYNOPSIS);
    });
  });

  describe("When books are searched by text", () => {
    it("Then it drops the synopsis that is in another language", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          results: [buildExternalBook({ synopsis: ENGLISH_SYNOPSIS })],
        }),
      ]);

      const books = await service.searchExternal({ q: "medico" });

      expect(books[0]).not.toHaveProperty("synopsis");
    });
  });
});

describe("Given the ExternalBooksService.lookupByIsbn function", () => {
  describe("When the main provider knows the ISBN", () => {
    it("Then it should return its book and not ask the fallback", async () => {
      const fallback = buildFakeProvider("open_library", {
        book: openLibraryBook,
      });
      const findByIsbn = jest.spyOn(fallback, "findByIsbn");
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: googleBook }),
        fallback,
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual(googleBook);
      expect(findByIsbn).not.toHaveBeenCalled();
    });
  });

  describe("When the main provider knows the book but has no cover and the fallback has one", () => {
    it("Then it should return the main book with the fallback's cover", async () => {
      const withoutCover = buildExternalBook({
        coverUrl: undefined,
        coverSource: undefined,
      });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: withoutCover }),
        buildFakeProvider("open_library", { book: openLibraryBook }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual({
        ...withoutCover,
        coverUrl: openLibraryBook.coverUrl,
        coverSource: "open_library",
      });
    });
  });

  describe("When the main provider has no cover and the fallback fails", () => {
    it("Then it should still return the main book without cover", async () => {
      const withoutCover = buildExternalBook({
        coverUrl: undefined,
        coverSource: undefined,
      });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: withoutCover }),
        buildFakeProvider("open_library", { failing: true }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual(withoutCover);
    });
  });

  describe("When the main provider knows the book but has no publisher and the fallback has it", () => {
    it("Then it should complete the publisher and keep the rest of the main book", async () => {
      const withoutPublisher = buildExternalBook({ publisher: undefined });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: withoutPublisher }),
        buildFakeProvider("open_library", {
          book: buildExternalBook({
            publisher: "Booket",
            title: "Otro título",
            coverSource: "open_library",
          }),
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual({ ...withoutPublisher, publisher: "Booket" });
    });
  });

  describe("When the main provider knows the book but has no authors and the fallback has them", () => {
    it("Then it should complete the authors", async () => {
      const withoutAuthors = buildExternalBook({ authors: [] });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: withoutAuthors }),
        buildFakeProvider("open_library", {
          book: buildExternalBook({ authors: ["Carlos Ruiz Zafón"] }),
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book.authors).toEqual(["Carlos Ruiz Zafón"]);
    });
  });

  describe("When the main provider lacks the year and the pages and the fallback has them", () => {
    it("Then it should complete both without touching what the main book had", async () => {
      const sparse = buildExternalBook({
        publishedYear: undefined,
        pageCount: undefined,
      });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: sparse }),
        buildFakeProvider("open_library", {
          book: buildExternalBook({
            publishedYear: 1999,
            pageCount: 300,
            publisher: "Otra editorial",
          }),
        }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual({ ...sparse, publishedYear: 1999, pageCount: 300 });
    });
  });

  describe("When neither provider has the missing publisher", () => {
    it("Then it should return the main book as it was", async () => {
      const withoutPublisher = buildExternalBook({ publisher: undefined });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: withoutPublisher }),
        buildFakeProvider("open_library", { book: withoutPublisher }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual(withoutPublisher);
    });
  });

  describe("When the main provider lacks several fields and a third provider has the rest", () => {
    it("Then it should keep asking until nothing is missing", async () => {
      const sparse = buildExternalBook({ publisher: undefined, authors: [] });
      const second = buildFakeProvider("second", {
        book: buildExternalBook({ authors: ["Autora"], publisher: undefined }),
      });
      const third = buildFakeProvider("third", {
        book: buildExternalBook({ publisher: "Editorial" }),
      });
      const askThird = jest.spyOn(third, "findByIsbn");
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: sparse }),
        second,
        third,
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual({
        ...sparse,
        authors: ["Autora"],
        publisher: "Editorial",
      });
      expect(askThird).toHaveBeenCalled();
    });
  });

  describe("When the main provider does not know the ISBN but the fallback does", () => {
    it("Then it should return the fallback's book", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: null }),
        buildFakeProvider("open_library", { book: openLibraryBook }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual(openLibraryBook);
    });
  });

  describe("When the main provider fails but the fallback knows the ISBN", () => {
    it("Then it should return the fallback's book", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { failing: true }),
        buildFakeProvider("open_library", { book: openLibraryBook }),
      ]);

      const book = await service.lookupByIsbn({ isbn: ISBN_13 });

      expect(book).toEqual(openLibraryBook);
    });
  });

  describe("When no provider knows the ISBN", () => {
    it("Then it should fail with ISBN_NOT_FOUND (404)", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: null }),
        buildFakeProvider("open_library", { book: null }),
      ]);

      const result = service.lookupByIsbn({ isbn: ISBN_13 });

      await expect(result).rejects.toMatchObject({
        code: "ISBN_NOT_FOUND",
        httpStatus: 404,
      });
    });
  });

  describe("When one provider fails and the other does not find the book", () => {
    it.each([
      ["the main fails", true, false],
      ["the fallback fails", false, true],
    ])(
      "Then it should fail with BOOK_PROVIDER_UNAVAILABLE (502), not 404, when %s",
      async (_case, mainFails, fallbackFails) => {
        const service = createExternalBooksService([
          buildFakeProvider("google_books", {
            book: null,
            failing: mainFails,
          }),
          buildFakeProvider("open_library", {
            book: null,
            failing: fallbackFails,
          }),
        ]);

        const result = service.lookupByIsbn({ isbn: ISBN_13 });

        await expect(result).rejects.toMatchObject({
          code: "BOOK_PROVIDER_UNAVAILABLE",
          httpStatus: 502,
        });
      },
    );
  });

  describe("When every provider fails", () => {
    it("Then it should fail with BOOK_PROVIDER_UNAVAILABLE (502)", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { failing: true }),
        buildFakeProvider("open_library", { failing: true }),
      ]);

      const result = service.lookupByIsbn({ isbn: ISBN_13 });

      await expect(result).rejects.toMatchObject({
        code: "BOOK_PROVIDER_UNAVAILABLE",
      });
    });
  });

  describe("When the ISBN is invalid", () => {
    it.each([{}, { isbn: "123" }, { isbn: "9780306406158" }])(
      "Then it should fail with INVALID_ISBN before asking any provider (%j)",
      async (query) => {
        const provider = buildFakeProvider("google_books", {
          book: googleBook,
        });
        const findByIsbn = jest.spyOn(provider, "findByIsbn");
        const service = createExternalBooksService([provider]);

        const result = service.lookupByIsbn(query);

        await expect(result).rejects.toMatchObject({
          code: "INVALID_ISBN",
          field: "isbn",
          httpStatus: 400,
        });
        expect(findByIsbn).not.toHaveBeenCalled();
      },
    );
  });

  describe("When the ISBN is sent as an ISBN-10 with hyphens", () => {
    it("Then it should look it up and answer with the normalized ISBN-13", async () => {
      const provider = buildFakeProvider("google_books", {
        book: buildExternalBook({ isbn: undefined }),
      });
      const findByIsbn = jest.spyOn(provider, "findByIsbn");
      const service = createExternalBooksService([provider]);

      const book = await service.lookupByIsbn({ isbn: "0-306-40615-2" });

      expect(ISBN_10_OF_ISBN_13).not.toBe(ISBN_13);
      expect(findByIsbn).toHaveBeenCalledWith(ISBN_13);
      expect(book.isbn).toBe(ISBN_13);
    });
  });
});

describe("Given the ExternalBooksService.searchExternal function", () => {
  describe("When the main provider returns more than 10 results", () => {
    it("Then it should return at most 10", async () => {
      const results = Array.from({ length: 15 }, (_, index) =>
        buildExternalBook({ isbn: undefined, title: `Libro ${index}` }),
      );
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { results }),
      ]);

      const books = await service.searchExternal({ q: "libro" });

      expect(books).toHaveLength(10);
    });
  });

  describe("When both providers have results", () => {
    it("Then it should return the editions of both, without repeating an ISBN", async () => {
      const mainEdition = buildExternalBook({
        isbn: "9780306406157",
        title: "María República",
        publisher: undefined,
      });
      const sameEditionInFallback = buildExternalBook({
        isbn: "9780306406157",
        title: "María República",
        publisher: "Cabaret Voltaire",
        coverUrl: undefined,
        coverSource: undefined,
      });
      const otherEdition = buildExternalBook({
        isbn: "9782020065610",
        title: "Maria Republica",
        publisher: "Seuil",
      });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { results: [mainEdition] }),
        buildFakeProvider("open_library", {
          results: [sameEditionInFallback, otherEdition],
        }),
      ]);

      const books = await service.searchExternal({ q: "maria republica" });

      expect(books.map((book) => book.isbn)).toEqual([
        "9780306406157",
        "9782020065610",
      ]);
      expect(books[0]).toMatchObject({
        publisher: "Cabaret Voltaire",
        coverUrl: mainEdition.coverUrl,
      });
    });

    it("Then it should ask the providers without accents or capitals", async () => {
      const provider = buildFakeProvider("google_books", { results: [] });
      const search = jest.spyOn(provider, "search");
      const service = createExternalBooksService([provider]);

      await service.searchExternal({ q: "María República" });

      expect(search).toHaveBeenCalledWith("maria republica", 10);
    });

    it("Then it should leave out the books that only mention the text elsewhere", async () => {
      const mention = buildExternalBook({
        isbn: "9780000000002",
        title: "Littérature et anarchie",
        authors: ["Alain Pessin"],
        publisher: "Presses Univ. du Mirail",
      });
      const match = buildExternalBook({
        isbn: "9780000000019",
        title: "María República",
        authors: ["Agustín Gómez-Arcos"],
      });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { results: [mention] }),
        buildFakeProvider("open_library", { results: [match] }),
      ]);

      const books = await service.searchExternal({ q: "Maria republica" });

      expect(books.map((book) => book.title)).toEqual(["María República"]);
    });

    it("Then it should match by author, by prefix and ignoring accents", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          results: [
            buildExternalBook({
              isbn: undefined,
              title: "La sombra del viento",
              authors: ["Carlos Ruiz Zafón"],
            }),
          ],
        }),
      ]);

      const byAuthorAndTitle = await service.searchExternal({
        q: "ruiz zafon somb",
      });

      expect(byAuthorAndTitle).toHaveLength(1);
    });

    it("Then it should return every result when none matches the text", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          results: [buildExternalBook({ title: "La sombra del viento" })],
        }),
      ]);

      const books = await service.searchExternal({ q: "sonbra" });

      expect(books).toHaveLength(1);
    });

    it("Then it should put first the exact title and, within each group, the most complete", async () => {
      const poorExact = buildExternalBook({
        isbn: undefined,
        title: "María República",
        publisher: undefined,
        coverUrl: undefined,
        coverSource: undefined,
        publishedYear: 1976,
      });
      const completeExact = buildExternalBook({
        isbn: "9788494218514",
        title: "María República",
        publisher: "Cabaret Voltaire",
        coverUrl: undefined,
        coverSource: undefined,
        publishedYear: 2014,
      });
      const longerTitle = buildExternalBook({
        isbn: "9780000000019",
        title: "María República y otros relatos",
      });
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          results: [longerTitle, poorExact],
        }),
        buildFakeProvider("open_library", { results: [completeExact] }),
      ]);

      const books = await service.searchExternal({ q: "maria republica" });

      expect(books.map((book) => book.publishedYear)).toEqual([
        2014,
        1976,
        longerTitle.publishedYear,
      ]);
    });

    it("Then it should keep apart two books without ISBN that differ in year", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", {
          results: [
            buildExternalBook({ isbn: undefined, publishedYear: 1976 }),
            buildExternalBook({ isbn: undefined, publishedYear: 2014 }),
          ],
        }),
      ]);

      const books = await service.searchExternal({ q: "sombra" });

      expect(books).toHaveLength(2);
    });
  });

  describe("When a result has ISBN, author and publisher but no cover", () => {
    const withoutCover = buildExternalBook({
      coverUrl: undefined,
      coverSource: undefined,
    });

    it("Then it should complete the cover from another provider", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { book: googleBook }),
        buildFakeProvider("open_library", { results: [withoutCover] }),
      ]);

      const books = await service.searchExternal({ q: "sombra" });

      expect(books[0]).toMatchObject({
        coverUrl: googleBook.coverUrl,
        coverSource: "google_books",
      });
    });

    it("Then it should not look for the cover when the publisher is missing", async () => {
      const provider = buildFakeProvider("google_books", { book: googleBook });
      const findByIsbn = jest.spyOn(provider, "findByIsbn");
      const service = createExternalBooksService([
        buildFakeProvider("open_library", {
          results: [{ ...withoutCover, publisher: undefined }],
        }),
        provider,
      ]);

      const books = await service.searchExternal({ q: "sombra" });

      expect(findByIsbn).not.toHaveBeenCalled();
      expect(books[0]?.coverUrl).toBeUndefined();
    });

    it("Then it should look for at most 5 covers", async () => {
      const provider = buildFakeProvider("google_books", { book: googleBook });
      const findByIsbn = jest.spyOn(provider, "findByIsbn");
      const results = Array.from({ length: 8 }, (_, index) => ({
        ...withoutCover,
        isbn: `978000000000${index}`,
        title: `Sombra ${index}`,
      }));
      const service = createExternalBooksService([
        buildFakeProvider("open_library", { results }),
        provider,
      ]);

      await service.searchExternal({ q: "sombra" });

      expect(findByIsbn).toHaveBeenCalledTimes(5);
    });

    it("Then it should keep the result as it was when the providers fail", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("open_library", { results: [withoutCover] }),
        buildFakeProvider("google_books", { failing: true }),
      ]);

      const books = await service.searchExternal({ q: "sombra" });

      expect(books).toHaveLength(1);
      expect(books[0]?.coverUrl).toBeUndefined();
    });
  });

  describe("When the same search is repeated", () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("Then it should answer from memory, ignoring accents and capitals, without asking the providers again", async () => {
      const provider = buildFakeProvider("google_books", {
        results: [buildExternalBook({ title: "María República" })],
      });
      const search = jest.spyOn(provider, "search");
      const service = createExternalBooksService([provider]);

      const first = await service.searchExternal({ q: "María República" });
      const second = await service.searchExternal({ q: "maria republica" });

      expect(second).toEqual(first);
      expect(search).toHaveBeenCalledTimes(1);
    });

    it("Then it should ask again once ten minutes have passed", async () => {
      const provider = buildFakeProvider("google_books", {
        results: [buildExternalBook({ title: "María República" })],
      });
      const search = jest.spyOn(provider, "search");
      const now = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
      const service = createExternalBooksService([provider]);

      await service.searchExternal({ q: "maria republica" });
      now.mockReturnValue(1_000_000 + 10 * 60 * 1000 + 1);
      await service.searchExternal({ q: "maria republica" });

      expect(search).toHaveBeenCalledTimes(2);
    });

    it("Then it should not remember an answer given while a provider was down", async () => {
      const failing = buildFakeProvider("open_library", { failing: true });
      const working = buildFakeProvider("google_books", {
        results: [buildExternalBook({ title: "María República" })],
      });
      const search = jest.spyOn(working, "search");
      const service = createExternalBooksService([working, failing]);

      await service.searchExternal({ q: "maria republica" });
      await service.searchExternal({ q: "maria republica" });

      expect(search).toHaveBeenCalledTimes(2);
    });
  });

  describe("When the main provider has no results but the fallback does", () => {
    it("Then it should return the fallback's results", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { results: [] }),
        buildFakeProvider("open_library", { results: [openLibraryBook] }),
      ]);

      const books = await service.searchExternal({ q: "sombra" });

      expect(books).toEqual([openLibraryBook]);
    });
  });

  describe("When the main provider fails but the fallback has results", () => {
    it("Then it should return the fallback's results", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { failing: true }),
        buildFakeProvider("open_library", { results: [openLibraryBook] }),
      ]);

      const books = await service.searchExternal({ q: "sombra" });

      expect(books).toEqual([openLibraryBook]);
    });
  });

  describe("When no provider finds anything and none fails", () => {
    it("Then it should return an empty list", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books"),
        buildFakeProvider("open_library"),
      ]);

      const books = await service.searchExternal({ q: "zzzz" });

      expect(books).toEqual([]);
    });
  });

  describe("When one provider fails and the other finds nothing", () => {
    it("Then it should fail with BOOK_PROVIDER_UNAVAILABLE", async () => {
      const service = createExternalBooksService([
        buildFakeProvider("google_books", { failing: true }),
        buildFakeProvider("open_library"),
      ]);

      const result = service.searchExternal({ q: "sombra" });

      await expect(result).rejects.toMatchObject({
        code: "BOOK_PROVIDER_UNAVAILABLE",
        httpStatus: 502,
      });
    });
  });

  describe("When the search text is missing or blank", () => {
    it.each([{}, { q: "   " }])(
      "Then it should fail with VALIDATION_ERROR on q (%j)",
      async (query) => {
        const service = createExternalBooksService([
          buildFakeProvider("google_books"),
        ]);

        const result = service.searchExternal(query);

        await expect(result).rejects.toMatchObject({
          code: "VALIDATION_ERROR",
          field: "q",
        });
      },
    );
  });
});
