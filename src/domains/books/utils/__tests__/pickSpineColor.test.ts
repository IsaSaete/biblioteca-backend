import pickSpineColor from "../pickSpineColor.js";

// Una imagen de `width` × `height` con un marco de `frame` y un centro de `center`.
const image = (
  frame: [number, number, number],
  center: [number, number, number],
  width = 40,
  height = 60,
) => {
  const data = new Uint8Array(width * height * 3);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isFrame = x < 6 || x >= width - 6 || y < 6 || y >= height - 6;
      const color = isFrame ? frame : center;
      data.set(color, (y * width + x) * 3);
    }
  }

  return { data, width, height };
};

const parse = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

describe("Given the spine color picked from a cover", () => {
  describe("When the border is blue and the middle is red", () => {
    it("Then it is a blue, not the red of the middle", () => {
      const [red, , blue] = parse(
        pickSpineColor(image([30, 60, 200], [220, 30, 30])) ?? "#000000",
      );

      expect(blue).toBeGreaterThan(red);
    });
  });

  describe("When the cover is plain white", () => {
    it("Then it is not white, so the title can be read", () => {
      const color = pickSpineColor(image([255, 255, 255], [255, 255, 255]));

      expect(color).toMatch(/^#[0-9a-f]{6}$/);
      expect(color).not.toBe("#ffffff");
    });
  });

  describe("When the cover is plain black", () => {
    it("Then it is not black", () => {
      const color = pickSpineColor(image([0, 0, 0], [0, 0, 0]));

      expect(color).toMatch(/^#[0-9a-f]{6}$/);
      expect(color).not.toBe("#000000");
    });
  });

  describe("When the border is a grey page with a thin colored band", () => {
    it("Then the saturated color wins over the grey", () => {
      const width = 40;
      const height = 60;
      const grey = image([200, 200, 200], [200, 200, 200], width, height);
      // Un filete verde en los 6 píxeles de más a la izquierda.
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < 6; x += 1) {
          grey.data.set([30, 160, 60], (y * width + x) * 3);
        }
      }

      const [red, green] = parse(pickSpineColor(grey) ?? "#000000");

      expect(green).toBeGreaterThan(red);
    });
  });

  describe("When the color is very light or very dark", () => {
    it("Then its lightness is brought into a readable range", () => {
      const [r, g, b] = parse(
        pickSpineColor(image([250, 240, 120], [250, 240, 120])) ?? "#000000",
      );

      // Un amarillo pálido se oscurece: ya no es casi blanco.
      expect((Math.max(r, g, b) + Math.min(r, g, b)) / 510).toBeLessThanOrEqual(
        0.63,
      );
    });
  });

  describe("When the image has no pixels", () => {
    it("Then there is no color", () => {
      expect(
        pickSpineColor({ data: new Uint8Array(0), width: 0, height: 0 }),
      ).toBeUndefined();
    });
  });
});
