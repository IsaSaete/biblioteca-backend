import { Types } from "mongoose";
import {
  clearMemoryDatabase,
  connectToMemoryDatabase,
  disconnectMemoryDatabase,
} from "../../../../test/memoryDatabase.js";
import Book from "../../../books/model/Book.js";
import Ejemplar from "../../../books/model/Ejemplar.js";
import { buildManualBookDto } from "../../../books/fixtures/books.fixtures.js";
import WishlistItem from "../../model/WishlistItem.js";
import WishlistCollection from "../../model/WishlistCollection.js";
import WishlistCollectionsService from "../WishlistCollectionsService.js";
import WishlistService, { WISHLIST_PAGE_SIZE } from "../WishlistService.js";

beforeAll(async () => {
  await connectToMemoryDatabase();
  await Book.init();
  await Ejemplar.init();
  await WishlistItem.init();
  await WishlistCollection.init();
});

afterEach(async () => {
  await clearMemoryDatabase();
});

afterAll(async () => {
  await disconnectMemoryDatabase();
});

const newUserId = () => new Types.ObjectId().toString();

const addManual = (userId: string, title: string, note?: string) =>
  WishlistService.addToWishlist(userId, {
    ...buildManualBookDto({ title }),
    ...(note && { note }),
  });

const create = (userId: string, name: string) =>
  WishlistCollectionsService.createCollection(userId, { name });

const titles = (page: { items: { book: { title: string } }[] }) =>
  page.items.map((item) => item.book.title);

describe("Given the collections of the wishlist", () => {
  describe("When the user files a saved book into one", () => {
    it("Then the collection counts it and the list can be filtered by it", async () => {
      const userId = newUserId();
      const gifts = await create(userId, "Para regalar");
      const first = await addManual(userId, "Regalo");
      await addManual(userId, "Para mí");

      const updated = await WishlistService.updateWishlistItem(
        userId,
        first.id,
        { collectionId: gifts.id },
      );
      const collections =
        await WishlistCollectionsService.listCollections(userId);
      const inside = await WishlistService.listWishlist(userId, {
        collection: gifts.id,
      });
      const outside = await WishlistService.listWishlist(userId, {
        uncollected: "true",
      });

      expect(updated.collectionId).toBe(gifts.id);
      expect(collections.items).toEqual([{ ...gifts, count: 1 }]);
      expect(collections.uncollectedCount).toBe(1);
      expect(titles(inside)).toEqual(["Regalo"]);
      expect(inside.total).toBe(1);
      expect(titles(outside)).toEqual(["Para mí"]);
    });
  });

  describe("When the book is saved straight into a collection", () => {
    it("Then it should be in it", async () => {
      const userId = newUserId();
      const gifts = await create(userId, "Para regalar");

      const item = await WishlistService.addToWishlist(userId, {
        ...buildManualBookDto({ title: "Regalo" }),
        collectionId: gifts.id,
      });

      expect(item.collectionId).toBe(gifts.id);
    });
  });

  describe("When the collection belongs to someone else", () => {
    it("Then it can neither be used nor filtered by", async () => {
      const userId = newUserId();
      const foreign = await create(newUserId(), "Ajena");
      const item = await addManual(userId, "Mío");
      const notFound = { code: "COLLECTION_NOT_FOUND" };

      await expect(
        WishlistService.updateWishlistItem(userId, item.id, {
          collectionId: foreign.id,
        }),
      ).rejects.toMatchObject(notFound);
      await expect(
        WishlistService.listWishlist(userId, { collection: foreign.id }),
      ).rejects.toMatchObject(notFound);
    });
  });

  describe("When a name is repeated", () => {
    it("Then it should be rejected regardless of case", async () => {
      const userId = newUserId();
      await create(userId, "Verano");

      await expect(create(userId, "verano")).rejects.toMatchObject({
        code: "COLLECTION_NAME_TAKEN",
      });
    });
  });

  describe("When a collection is renamed and then deleted", () => {
    it("Then its books stay in the wishlist without a collection", async () => {
      const userId = newUserId();
      const gifts = await create(userId, "Regalos");
      const item = await addManual(userId, "Regalo");
      await WishlistService.updateWishlistItem(userId, item.id, {
        collectionId: gifts.id,
      });

      const renamed = await WishlistCollectionsService.renameCollection(
        userId,
        gifts.id,
        { name: "Para regalar" },
      );
      await WishlistCollectionsService.deleteCollection(userId, gifts.id);
      const page = await WishlistService.listWishlist(userId, {});

      expect(renamed).toMatchObject({ name: "Para regalar", count: 1 });
      expect(page.items[0].collectionId).toBeUndefined();
      expect(page.total).toBe(1);
    });
  });

  describe("When the book is taken out of its collection", () => {
    it("Then the note it had is kept", async () => {
      const userId = newUserId();
      const gifts = await create(userId, "Regalos");
      const item = await addManual(userId, "Regalo", "Para Ana");
      await WishlistService.updateWishlistItem(userId, item.id, {
        collectionId: gifts.id,
      });

      const updated = await WishlistService.updateWishlistItem(
        userId,
        item.id,
        { collectionId: null },
      );

      expect(updated.collectionId).toBeUndefined();
      expect(updated.note).toBe("Para Ana");
    });
  });
});

describe("Given the order of the wishlist", () => {
  describe("When it is sorted by title or by date", () => {
    it("Then it should follow the order asked for, ignoring accents", async () => {
      const userId = newUserId();
      await addManual(userId, "Zorro");
      await addManual(userId, "árbol");
      await addManual(userId, "Mar");
      const sorted = async (sort: string) =>
        titles(await WishlistService.listWishlist(userId, { sort }));

      expect(await sorted("alpha")).toEqual(["árbol", "Mar", "Zorro"]);
      expect(await sorted("alpha_desc")).toEqual(["Zorro", "Mar", "árbol"]);
      expect(await sorted("oldest")).toEqual(["Zorro", "árbol", "Mar"]);
    });
  });

  describe("When an alphabetical list is longer than one page", () => {
    it("Then the next page continues where the first one ended", async () => {
      const userId = newUserId();
      const count = WISHLIST_PAGE_SIZE + 2;

      for (let index = 0; index < count; index += 1) {
        await addManual(userId, `Libro ${String(index).padStart(2, "0")}`);
      }

      const first = await WishlistService.listWishlist(userId, {
        sort: "alpha",
      });
      const second = await WishlistService.listWishlist(userId, {
        sort: "alpha",
        cursor: first.nextCursor,
      });

      expect(titles(second)).toEqual(["Libro 24", "Libro 25"]);
      expect(second.nextCursor).toBeNull();
    });
  });
});
