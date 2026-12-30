import request from "supertest";
import {
  clearMemoryDatabase,
  connectToMemoryDatabase,
  disconnectMemoryDatabase,
} from "../../../../test/memoryDatabase.js";
import createSessionCookie, {
  CSRF_TOKEN,
} from "../../../../test/createSessionCookie.js";
import app from "../../../../server/app.js";
import WishlistCollection from "../../model/WishlistCollection.js";

beforeAll(async () => {
  await connectToMemoryDatabase();
  await WishlistCollection.init();
});

afterEach(async () => {
  await clearMemoryDatabase();
});

afterAll(async () => {
  await disconnectMemoryDatabase();
});

describe("Given the /wishlist/collections endpoints", () => {
  describe("When there is no session", () => {
    it("Then GET responds 401", async () => {
      const response = await request(app).get("/wishlist/collections");

      expect(response.status).toBe(401);
    });
  });

  describe("When the user creates, lists, renames and deletes a collection", () => {
    it("Then each call answers with the contract shape", async () => {
      const { cookie } = createSessionCookie();
      const agent = request(app);
      const write = (method: "post" | "patch" | "delete", path: string) =>
        agent[method](path)
          .set("Cookie", cookie)
          .set("X-CSRF-Token", CSRF_TOKEN);

      const created = await write("post", "/wishlist/collections").send({
        name: "Política",
      });
      const listed = await request(app)
        .get("/wishlist/collections")
        .set("Cookie", cookie);
      const renamed = await write(
        "patch",
        `/wishlist/collections/${created.body.collection.id}`,
      ).send({ name: "Historia" });
      const deleted = await write(
        "delete",
        `/wishlist/collections/${created.body.collection.id}`,
      );

      expect(created.status).toBe(201);
      expect(created.body).toEqual({
        collection: {
          id: expect.any(String),
          name: "Política",
          count: 0,
          coverUrls: [],
        },
      });
      expect(listed.body).toEqual({
        items: [created.body.collection],
        uncollectedCount: 0,
      });
      expect(renamed.status).toBe(200);
      expect(renamed.body.collection.name).toBe("Historia");
      expect(deleted.status).toBe(204);
    });
  });

  describe("When a write arrives without the CSRF header", () => {
    it("Then it responds 403 CSRF_INVALID", async () => {
      const { cookie } = createSessionCookie();

      const response = await request(app)
        .post("/wishlist/collections")
        .set("Cookie", cookie)
        .send({ name: "Para regalar" });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("CSRF_INVALID");
    });
  });
});
