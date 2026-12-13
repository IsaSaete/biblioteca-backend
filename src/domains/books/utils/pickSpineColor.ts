// Elige el color del lomo de un libro a partir de su portada (D-082): el color
// predominante del borde, que es el que más se parece al lomo real. Se
// ignoran los casi blancos y casi negros (salvo que el borde sea casi todo
// blanco o negro) y se acota la luminosidad y la saturación.
export interface RawPixels {
  // Píxeles RGB seguidos (3 bytes cada uno), fila a fila.
  data: Uint8Array;
  width: number;
  height: number;
}

const FRAME_WIDTH_SHARE = 0.09;
const FRAME_HEIGHT_SHARE = 0.06;
const MIN_LIGHTNESS = 0.08;
const MAX_LIGHTNESS = 0.93;
// Si casi todo el borde es blanco o negro (una portada blanca, o negra), el
// lomo también lo es: solo se ignoran blancos y negros cuando el borde tiene
// color de verdad en una parte importante.
const MIN_KEPT_SHARE = 0.25;
const BASE_SCORE = 0.35;
// Rango en el que se deja el color: no tan oscuro que se pierda en una balda
// oscura ni tan claro que se pierda en una clara. El texto del lomo cambia a
// claro u oscuro según el contraste.
const MIN_OUTPUT_LIGHTNESS = 0.16;
const MAX_OUTPUT_LIGHTNESS = 0.82;
const MAX_OUTPUT_SATURATION = 0.9;

interface Bucket {
  count: number;
  saturation: number;
  red: number;
  green: number;
  blue: number;
}

type Rgb = [number, number, number];

const rgbToHsl = ([red, green, blue]: Rgb): Rgb => {
  const r = red / 255;
  const g = green / 255;
  const b = blue / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;

  if (max === min) {
    return [0, 0, lightness];
  }

  const delta = max - min;
  const saturation =
    lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let hue: number;

  if (max === r) {
    hue = (g - b) / delta + (g < b ? 6 : 0);
  } else if (max === g) {
    hue = (b - r) / delta + 2;
  } else {
    hue = (r - g) / delta + 4;
  }

  return [hue / 6, saturation, lightness];
};

const hueToChannel = (p: number, q: number, hue: number): number => {
  const t = (hue + 1) % 1;

  if (t < 1 / 6) {
    return p + (q - p) * 6 * t;
  }

  if (t < 1 / 2) {
    return q;
  }

  if (t < 2 / 3) {
    return p + (q - p) * (2 / 3 - t) * 6;
  }

  return p;
};

const hslToRgb = ([hue, saturation, lightness]: Rgb): Rgb => {
  if (saturation === 0) {
    const grey = lightness * 255;

    return [grey, grey, grey];
  }

  const q =
    lightness < 0.5
      ? lightness * (1 + saturation)
      : lightness + saturation - lightness * saturation;
  const p = 2 * lightness - q;

  return [
    hueToChannel(p, q, hue + 1 / 3) * 255,
    hueToChannel(p, q, hue) * 255,
    hueToChannel(p, q, hue - 1 / 3) * 255,
  ];
};

const harmonize = (color: Rgb): Rgb => {
  const [hue, saturation, lightness] = rgbToHsl(color);

  return hslToRgb([
    hue,
    Math.min(saturation, MAX_OUTPUT_SATURATION),
    Math.min(Math.max(lightness, MIN_OUTPUT_LIGHTNESS), MAX_OUTPUT_LIGHTNESS),
  ]);
};

const toHex = (color: Rgb): string =>
  `#${color
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

const collectFrame = ({ data, width, height }: RawPixels): Rgb[] => {
  const frameX = Math.max(1, Math.floor(width * FRAME_WIDTH_SHARE));
  const frameY = Math.max(1, Math.floor(height * FRAME_HEIGHT_SHARE));
  const pixels: Rgb[] = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isFrame =
        x < frameX || x >= width - frameX || y < frameY || y >= height - frameY;

      if (isFrame) {
        const offset = (y * width + x) * 3;
        pixels.push([
          data[offset] ?? 0,
          data[offset + 1] ?? 0,
          data[offset + 2] ?? 0,
        ]);
      }
    }
  }

  return pixels;
};

// `undefined` si la imagen no tiene píxeles.
const pickSpineColor = (image: RawPixels): string | undefined => {
  const frame = collectFrame(image);

  if (frame.length === 0) {
    return undefined;
  }

  const lightness = ([r, g, b]: Rgb) =>
    (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
  const kept = frame.filter((pixel) => {
    const value = lightness(pixel);

    return value > MIN_LIGHTNESS && value < MAX_LIGHTNESS;
  });
  const candidates =
    kept.length >= frame.length * MIN_KEPT_SHARE ? kept : frame;
  const buckets = new Map<number, Bucket>();

  for (const [red, green, blue] of candidates) {
    const key = (red >> 4) * 256 + (green >> 4) * 16 + (blue >> 4);
    const bucket = buckets.get(key) ?? {
      count: 0,
      saturation: 0,
      red: 0,
      green: 0,
      blue: 0,
    };

    bucket.count += 1;
    bucket.saturation +=
      (Math.max(red, green, blue) - Math.min(red, green, blue)) / 255;
    bucket.red += red;
    bucket.green += green;
    bucket.blue += blue;
    buckets.set(key, bucket);
  }

  let best: Bucket | undefined;
  let bestScore = -1;

  for (const bucket of buckets.values()) {
    // Pesa más lo que más se repite y lo más saturado: un borde gris con un
    // filete de color da el color, no el gris.
    const score = bucket.count * BASE_SCORE + bucket.saturation;

    if (score > bestScore) {
      bestScore = score;
      best = bucket;
    }
  }

  if (!best) {
    return undefined;
  }

  return toHex(
    harmonize([
      best.red / best.count,
      best.green / best.count,
      best.blue / best.count,
    ]),
  );
};

export default pickSpineColor;
