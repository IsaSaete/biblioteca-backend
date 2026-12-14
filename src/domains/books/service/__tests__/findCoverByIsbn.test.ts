import sharp from "sharp";
import findCoverByIsbn from "../findCoverByIsbn.js";

const buildCover = (): Promise<Buffer> =>
  sharp({
    create: {
      width: 300,
      height: 450,
      channels: 3,
      background: { r: 30, g: 120, b: 60 },
    },
  })
    .jpeg()
    .toBuffer();

describe("Given the findCoverByIsbn function", () => {
  describe("When Open Library has the cover", () => {
    it("Then it returns its url, the source and the spine color", async () => {
      const cover = await buildCover();
      let requested = "";
      const fetchFn: typeof fetch = async (input) => {
        requested = String(input);

        return new Response(new Uint8Array(cover), {
          headers: { "content-type": "image/jpeg" },
        });
      };

      const found = await findCoverByIsbn("9788490629871", { fetchFn });

      expect(found).toMatchObject({
        coverUrl: "https://covers.openlibrary.org/b/isbn/9788490629871-M.jpg",
        coverSource: "open_library",
      });
      expect(found?.spineColor).toMatch(/^#[0-9a-f]{6}$/);
      // Pide un error, no el GIF vacío, cuando no la tiene.
      expect(requested).toContain("default=false");
    });
  });

  describe("When Open Library does not have the cover", () => {
    it("Then it finds nothing", async () => {
      const fetchFn: typeof fetch = async () =>
        new Response("Not Found", { status: 404 });

      expect(
        await findCoverByIsbn("9788490629871", { fetchFn }),
      ).toBeUndefined();
    });
  });
});
