import sharp from "sharp";
import computeSpineColor, {
  buildAnalysisUrl,
  buildFallbackAnalysisUrl,
  isPlaceholderImage,
} from "../computeSpineColor.js";

const GOOGLE_URL =
  "https://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api";

// Una portada de verdad: un marco azul y el centro rojo.
const buildCover = async (width = 300, height = 464): Promise<Buffer> =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 30, g: 60, b: 200 },
    },
  })
    .composite([
      {
        input: {
          create: {
            width: Math.round(width * 0.7),
            height: Math.round(height * 0.7),
            channels: 3,
            background: { r: 220, g: 30, b: 30 },
          },
        },
      },
    ])
    .jpeg()
    .toBuffer();

const answer =
  (body: Buffer, init: { status?: number; type?: string } = {}): typeof fetch =>
  async () =>
    new Response(new Uint8Array(body), {
      status: init.status ?? 200,
      headers: { "content-type": init.type ?? "image/jpeg" },
    });

describe("Given the url a cover is analysed from", () => {
  describe("When the cover comes from Google Books", () => {
    it("Then it asks for zoom 2 without the curled corner", () => {
      const url = buildAnalysisUrl(GOOGLE_URL);

      expect(url?.searchParams.get("zoom")).toBe("2");
      expect(url?.searchParams.has("edge")).toBe(false);
      expect(url?.protocol).toBe("https:");
    });
  });

  describe("When the cover comes from Open Library", () => {
    it("Then it asks for an error instead of the empty picture", () => {
      expect(
        buildAnalysisUrl(
          "https://covers.openlibrary.org/b/id/1-M.jpg",
        )?.searchParams.get("default"),
      ).toBe("false");
    });
  });

  describe("When the host is not a known provider", () => {
    it("Then it is never downloaded", () => {
      expect(buildAnalysisUrl("https://example.com/cover.jpg")).toBeUndefined();
      expect(buildAnalysisUrl("http://169.254.169.254/latest")).toBeUndefined();
      expect(buildAnalysisUrl("not a url")).toBeUndefined();
    });
  });
});

describe("Given the check for pictures that are not a cover", () => {
  describe("When the picture has the proportion of the Google placeholder", () => {
    it.each([
      [575, 750],
      [300, 391],
    ])("Then %i x %i is a placeholder", (width, height) => {
      expect(isPlaceholderImage(width, height)).toBe(true);
    });
  });

  describe("When the picture is the empty 1 pixel one", () => {
    it("Then it is a placeholder", () => {
      expect(isPlaceholderImage(1, 1)).toBe(true);
    });
  });

  describe("When the picture is a normal cover", () => {
    it("Then it is not a placeholder", () => {
      expect(isPlaceholderImage(300, 464)).toBe(false);
    });
  });
});

describe("Given the computeSpineColor function", () => {
  describe("When the cover downloads and it is a real image", () => {
    it("Then it returns a color from its border", async () => {
      const fetchFn = answer(await buildCover());

      const color = await computeSpineColor(GOOGLE_URL, { fetchFn });

      expect(color).toMatch(/^#[0-9a-f]{6}$/);
      const [red, , blue] = [1, 3, 5].map((start) =>
        parseInt((color ?? "#000000").slice(start, start + 2), 16),
      );
      expect(blue).toBeGreaterThan(red);
    });
  });

  describe("When the book has no cover", () => {
    it("Then there is no color and nothing is downloaded", async () => {
      let calls = 0;
      const fetchFn: typeof fetch = () => {
        calls += 1;
        return Promise.reject(new Error("no se llama"));
      };

      expect(await computeSpineColor(undefined, { fetchFn })).toBeUndefined();
      expect(calls).toBe(0);
    });
  });

  describe("When the provider answers with its placeholder", () => {
    it("Then there is no color", async () => {
      const fetchFn = answer(await buildCover(575, 750));

      expect(await computeSpineColor(GOOGLE_URL, { fetchFn })).toBeUndefined();
    });
  });

  describe("When the download fails or the answer is not an image", () => {
    it("Then there is no color and it does not throw", async () => {
      const failing: typeof fetch = () => Promise.reject(new Error("red"));
      const notFound = answer(Buffer.from("no"), { status: 404 });
      const html = answer(Buffer.from("<html>"), { type: "text/html" });
      const broken = answer(Buffer.from("no es una imagen"));

      for (const fetchFn of [failing, notFound, html, broken]) {
        expect(
          await computeSpineColor(GOOGLE_URL, { fetchFn }),
        ).toBeUndefined();
      }
    });
  });

  describe("When the image is too big", () => {
    it("Then it is not read", async () => {
      const fetchFn: typeof fetch = async () =>
        new Response(new Uint8Array(10), {
          headers: {
            "content-type": "image/jpeg",
            "content-length": String(5 * 1024 * 1024),
          },
        });

      expect(await computeSpineColor(GOOGLE_URL, { fetchFn })).toBeUndefined();
    });
  });
});

describe("Given the fallback url a cover is analysed from", () => {
  describe("When the cover comes from Google Books at zoom 1", () => {
    it("Then it is the stored url without the curled corner, still at zoom 1", () => {
      const url = buildFallbackAnalysisUrl(GOOGLE_URL);

      expect(url?.searchParams.get("zoom")).toBe("1");
      expect(url?.searchParams.has("edge")).toBe(false);
      expect(url?.searchParams.get("id")).toBe("abc");
    });
  });

  describe("When the cover is already at zoom 2 or comes from another provider", () => {
    it("Then there is no other url to try", () => {
      expect(
        buildFallbackAnalysisUrl(GOOGLE_URL.replace("zoom=1", "zoom=2")),
      ).toBeUndefined();
      expect(
        buildFallbackAnalysisUrl("https://covers.openlibrary.org/b/id/1-M.jpg"),
      ).toBeUndefined();
      expect(
        buildFallbackAnalysisUrl("https://example.com/c.jpg"),
      ).toBeUndefined();
    });
  });
});

describe("Given a Google cover that only exists at the small size", () => {
  describe("When zoom 2 answers the placeholder", () => {
    it("Then the color comes from the stored size", async () => {
      const requested: string[] = [];
      const placeholder = await buildCover(300, 391);
      const real = await buildCover(128, 195);
      const fetchFn: typeof fetch = async (input) => {
        const url = new URL(String(input));
        requested.push(url.searchParams.get("zoom") ?? "");

        return new Response(
          new Uint8Array(
            url.searchParams.get("zoom") === "2" ? placeholder : real,
          ),
          { headers: { "content-type": "image/jpeg" } },
        );
      };

      const color = await computeSpineColor(GOOGLE_URL, { fetchFn });

      expect(color).toMatch(/^#[0-9a-f]{6}$/);
      expect(requested).toEqual(["2", "1"]);
    });
  });

  describe("When zoom 2 already gives a real cover", () => {
    it("Then the stored size is not downloaded", async () => {
      const requested: string[] = [];
      const real = await buildCover();
      const fetchFn: typeof fetch = async (input) => {
        requested.push(new URL(String(input)).searchParams.get("zoom") ?? "");

        return new Response(new Uint8Array(real), {
          headers: { "content-type": "image/jpeg" },
        });
      };

      await computeSpineColor(GOOGLE_URL, { fetchFn });

      expect(requested).toEqual(["2"]);
    });
  });

  describe("When neither size gives a cover", () => {
    it("Then there is no color", async () => {
      const fetchFn = answer(await buildCover(300, 391));

      expect(await computeSpineColor(GOOGLE_URL, { fetchFn })).toBeUndefined();
    });
  });
});
