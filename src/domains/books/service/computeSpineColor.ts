import sharp from "sharp";
import pickSpineColor from "../utils/pickSpineColor.js";

const GOOGLE_HOST = "books.google.com";
const OPEN_LIBRARY_HOST = "covers.openlibrary.org";
const FETCH_TIMEOUT_MS = 4000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_INPUT_PIXELS = 25_000_000;
// Se analiza una versión reducida (con la proporción de una portada).
const ANALYSIS_WIDTH = 90;
const ANALYSIS_HEIGHT = 135;
// El «image not available» de Google (575 × 750 y 300 × 391) tiene esta
// proporción, que casi ninguna portada real tiene.
const NOT_AVAILABLE_RATIO = 575 / 750;
const RATIO_TOLERANCE = 0.002;

interface ComputeSpineColorOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

// La URL desde la que se analiza la portada, o `undefined` si no es de un
// proveedor conocido (nunca se descarga una URL cualquiera: el servidor haría
// de intermediario). Sin `edge=curl` de Google, que dibuja una esquina doblada
// sobre el borde que se analiza.
export const buildAnalysisUrl = (coverUrl: string): URL | undefined => {
  let url: URL;

  try {
    url = new URL(coverUrl);
  } catch {
    return undefined;
  }

  url.protocol = "https:";

  if (url.hostname === GOOGLE_HOST) {
    url.searchParams.delete("edge");
    url.searchParams.set("zoom", "2");

    return url;
  }

  if (url.hostname === OPEN_LIBRARY_HOST) {
    url.searchParams.set("default", "false");

    return url;
  }

  return undefined;
};

// Google solo tiene la versión grande (`zoom=2`) de algunas portadas: de las
// demás devuelve el «image not available». Si la grande no sirve, se prueba con
// la que trae la URL guardada, sin la esquina doblada. Solo para Google: Open
// Library tiene una única versión.
export const buildFallbackAnalysisUrl = (coverUrl: string): URL | undefined => {
  const primary = buildAnalysisUrl(coverUrl);

  if (!primary || primary.hostname !== GOOGLE_HOST) {
    return undefined;
  }

  const url = new URL(coverUrl);

  url.protocol = "https:";
  url.searchParams.delete("edge");

  return url.href === primary.href ? undefined : url;
};

// ¿Es el «image not available» de Google o el GIF vacío de Open Library?
export const isPlaceholderImage = (width: number, height: number): boolean =>
  width <= 1 ||
  height <= 1 ||
  Math.abs(width / height - NOT_AVAILABLE_RATIO) <= RATIO_TOLERANCE;

const downloadCover = async (
  url: URL,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<Buffer | undefined> => {
  const response = await fetchFn(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  const declaredSize = Number(response.headers.get("content-length") ?? 0);

  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("image/") ||
    declaredSize > MAX_IMAGE_BYTES
  ) {
    return undefined;
  }

  const bytes = Buffer.from(await response.arrayBuffer());

  return bytes.length > MAX_IMAGE_BYTES ? undefined : bytes;
};

// El color de una URL de portada, o `undefined` si no se puede descargar, no es
// una imagen o es un «no disponible». Nunca lanza.
const colorFromUrl = async (
  url: URL,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<string | undefined> => {
  try {
    const bytes = await downloadCover(url, fetchFn, timeoutMs);

    if (!bytes) {
      return undefined;
    }

    const image = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS });
    const { width, height } = await image.metadata();

    if (!width || !height || isPlaceholderImage(width, height)) {
      return undefined;
    }

    const { data, info } = await image
      .resize(ANALYSIS_WIDTH, ANALYSIS_HEIGHT, { fit: "fill" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    return pickSpineColor({ data, width: info.width, height: info.height });
  } catch {
    return undefined;
  }
};

// El color del lomo de un libro a partir de su portada (D-082). Nunca falla: si
// la portada no se puede descargar, no es una imagen o es un «no disponible»,
// devuelve `undefined` y el frontend usa un color de respaldo. No debe impedir
// que se guarde el libro.
const computeSpineColor = async (
  coverUrl: string | undefined,
  {
    fetchFn = fetch,
    timeoutMs = FETCH_TIMEOUT_MS,
  }: ComputeSpineColorOptions = {},
): Promise<string | undefined> => {
  if (!coverUrl) {
    return undefined;
  }

  const candidates = [
    buildAnalysisUrl(coverUrl),
    buildFallbackAnalysisUrl(coverUrl),
  ].filter((url): url is URL => url !== undefined);

  for (const url of candidates) {
    const color = await colorFromUrl(url, fetchFn, timeoutMs);

    if (color) {
      return color;
    }
  }

  return undefined;
};

export default computeSpineColor;
