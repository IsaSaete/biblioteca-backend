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
import Collection from "../../model/Collection.js";

beforeAll(async () => {
  await connectToMemoryDatabase();
  await Collection.init();
});

afterEach(async () => {
  await clearMemoryDatabase();
});

afterAll(async () => {
  await disconnectMemoryDatabase();
});

describe("Given the /collections endpoints", () => {
  describe("When there is no session", () => {
    it("Then GET responds 401", async () => {
      const response = await request(app).get("/collections");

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

      const created = await write("post", "/collections").send({
        name: "Política",
      });
      const listed = await request(app)
        .get("/collections")
        .set("Cookie", cookie);
      const renamed = await write(
        "patch",
        `/collections/${created.body.collection.id}`,
      ).send({ name: "Historia" });
      const deleted = await write(
        "delete",
        `/collections/${created.body.collection.id}`,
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

  describe("When the name is repeated", () => {
    it("Then it responds 409 COLLECTION_NAME_TAKEN", async () => {
      const { cookie } = createSessionCookie();
      const create = () =>
        request(app)
          .post("/collections")
          .set("Cookie", cookie)
          .set("X-CSRF-Token", CSRF_TOKEN)
          .send({ name: "Política" });
      await create();

      const response = await create();

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("COLLECTION_NAME_TAKEN");
    });
  });

  describe("When a write has no CSRF token", () => {
    it("Then it responds 403", async () => {
      const { cookie } = createSessionCookie();

      const response = await request(app)
        .post("/collections")
        .set("Cookie", cookie)
        .send({ name: "Política" });

      expect(response.status).toBe(403);
    });
  });

  describe("When the collection does not exist", () => {
    it("Then DELETE responds 404 COLLECTION_NOT_FOUND", async () => {
      const { cookie } = createSessionCookie();

      const response = await request(app)
        .delete("/collections/64b8f0f0f0f0f0f0f0f0f0f0")
        .set("Cookie", cookie)
        .set("X-CSRF-Token", CSRF_TOKEN);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("COLLECTION_NOT_FOUND");
    });
  });
});
