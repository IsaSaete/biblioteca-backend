import computeSpineColor from "./computeSpineColor.js";

const OPEN_LIBRARY_COVERS = "https://covers.openlibrary.org/b/isbn";

export interface FoundCover {
  coverUrl: string;
  coverSource: "open_library";
  spineColor: string;
}

// Busca la portada de un libro en Open Library por su ISBN, para los libros
// cuya portada no existe o es el «image not available» de Google (D-082). Solo
// devuelve algo si hay una imagen real: `computeSpineColor` descarta los
// «no disponible», y por eso un color confirma que la portada existe. Se guarda
// la medida mediana; el frontend pide la grande al abrir el libro.
const findCoverByIsbn = async (
  isbn: string,
  options?: { fetchFn?: typeof fetch },
): Promise<FoundCover | undefined> => {
  const coverUrl = `${OPEN_LIBRARY_COVERS}/${encodeURIComponent(isbn)}-M.jpg`;
  const spineColor = await computeSpineColor(coverUrl, options);

  return spineColor
    ? { coverUrl, coverSource: "open_library", spineColor }
    : undefined;
};

export default findCoverByIsbn;
