import { jest } from "@jest/globals";
import { Types } from "mongoose";
import {
  clearMemoryDatabase,
  connectToMemoryDatabase,
  disconnectMemoryDatabase,
} from "../../../../test/memoryDatabase.js";
import Book from "../../model/Book.js";
import type { BookRecord } from "../../mapper/mapBookToDto.js";
import type computeSpineColor from "../computeSpineColor.js";
import fillMissingSpineColors, {
  forgetSpineColorAttempts,
} from "../fillMissingSpineColors.js";

beforeAll(async () => {
  await connectToMemoryDatabase();
  await Book.init();
});

afterEach(async () => {
  forgetSpineColorAttempts();
  await clearMemoryDatabase();
});

afterAll(async () => {
  await disconnectMemoryDatabase();
});

const createBook = async (
  fields: { coverUrl?: string; spineColor?: string } = {},
): Promise<BookRecord> => {
  const book = await Book.create({
    title: `Libro ${new Types.ObjectId().toString()}`,
    authors: ["Autora"],
    publisher: "Editorial",
    ...fields,
  });

  return book.toObject();
};

const readColor = async (book: BookRecord): Promise<string | undefined> =>
  (await Book.findById(book._id).lean())?.spineColor ?? undefined;

describe("Given the fillMissingSpineColors function", () => {
  describe("When a book has a cover but no spine color", () => {
    it("Then it computes the color from the cover and saves it", async () => {
      const book = await createBook({ coverUrl: "https://example.org/a.jpg" });
      const compute = jest
        .fn<typeof computeSpineColor>()
        .mockResolvedValue("#f42532");

      await fillMissingSpineColors([book], { compute });

      expect(compute).toHaveBeenCalledWith("https://example.org/a.jpg");
      expect(await readColor(book)).toBe("#f42532");
    });
  });

  describe("When a book already has a color or has no cover", () => {
    it("Then it does not compute anything", async () => {
      const colored = await createBook({
        coverUrl: "https://example.org/a.jpg",
        spineColor: "#112233",
      });
      const withoutCover = await createBook();
      const compute = jest
        .fn<typeof computeSpineColor>()
        .mockResolvedValue("#f42532");

      await fillMissingSpineColors([colored, withoutCover], { compute });

      expect(compute).not.toHaveBeenCalled();
      expect(await readColor(colored)).toBe("#112233");
    });
  });

  describe("When the color cannot be computed", () => {
    it("Then the book stays without color and the call does not fail", async () => {
      const book = await createBook({ coverUrl: "https://example.org/a.jpg" });
      const compute = jest
        .fn<typeof computeSpineColor>()
        .mockRejectedValue(new Error("timeout"));

      await expect(
        fillMissingSpineColors([book], { compute }),
      ).resolves.toBeUndefined();

      expect(await readColor(book)).toBeUndefined();
    });
  });

  describe("When the same book is asked again before the retry time", () => {
    it("Then it is not downloaded again, but it is after the retry time", async () => {
      const book = await createBook({ coverUrl: "https://example.org/a.jpg" });
      const compute = jest
        .fn<typeof computeSpineColor>()
        .mockResolvedValue(undefined);
      let time = 1_000;
      const now = () => time;

      await fillMissingSpineColors([book], { compute, now });
      time += 60_000;
      await fillMissingSpineColors([book], { compute, now });

      expect(compute).toHaveBeenCalledTimes(1);

      time += 11 * 60_000;
      await fillMissingSpineColors([book], { compute, now });

      expect(compute).toHaveBeenCalledTimes(2);
    });
  });

  describe("When another request filled the color meanwhile", () => {
    it("Then it does not overwrite it", async () => {
      const book = await createBook({ coverUrl: "https://example.org/a.jpg" });
      const compute = jest
        .fn<typeof computeSpineColor>()
        .mockImplementation(async () => {
          await Book.updateOne({ _id: book._id }, { spineColor: "#abcdef" });

          return "#f42532";
        });

      await fillMissingSpineColors([book], { compute });

      expect(await readColor(book)).toBe("#abcdef");
    });
  });

  describe("When many books lack a color", () => {
    it("Then it computes at most six per call", async () => {
      const books = await Promise.all(
        Array.from({ length: 9 }, (_, index) =>
          createBook({ coverUrl: `https://example.org/${index}.jpg` }),
        ),
      );
      const compute = jest
        .fn<typeof computeSpineColor>()
        .mockResolvedValue("#f42532");

      await fillMissingSpineColors(books, { compute });

      expect(compute).toHaveBeenCalledTimes(6);
    });
  });
});
