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

  const lightnessOf = (hex: string) => {
    const [r, g, b] = parse(hex);

    return (
      (Math.max(r ?? 0, g ?? 0, b ?? 0) + Math.min(r ?? 0, g ?? 0, b ?? 0)) /
      510
    );
  };

  describe("When the cover is white", () => {
    it("Then the spine is light, not a mid grey or another color", () => {
      const color = pickSpineColor(image([255, 255, 255], [30, 120, 60])) ?? "";

      expect(color).toMatch(/^#[0-9a-f]{6}$/);
      expect(lightnessOf(color)).toBeGreaterThan(0.7);
    });
  });

  describe("When the cover is black", () => {
    it("Then the spine is dark", () => {
      const color = pickSpineColor(image([0, 0, 0], [200, 60, 60])) ?? "";

      expect(lightnessOf(color)).toBeLessThan(0.2);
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

      // Un amarillo pálido se acota: ya no es casi blanco.
      expect((Math.max(r, g, b) + Math.min(r, g, b)) / 510).toBeLessThanOrEqual(
        0.83,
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
