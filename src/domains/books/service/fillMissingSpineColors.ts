import Book from "../model/Book.js";
import type { BookRecord } from "../mapper/mapBookToDto.js";
import computeSpineColor from "./computeSpineColor.js";

// Un libro cuyo color no se pudo calcular se vuelve a intentar pasado este
// tiempo, no en cada petición: una portada «no disponible» nunca tendrá color y
// no merece una descarga por consulta.
const RETRY_AFTER_MS = 10 * 60 * 1000;
// Tope de portadas por petición, para que una biblioteca grande sin colores no
// dispare cientos de descargas de golpe.
const MAX_PER_CALL = 6;

const lastAttempts = new Map<string, number>();

interface FillOptions {
  compute?: typeof computeSpineColor;
  now?: () => number;
}

// El color del lomo (D-082) se calcula al guardar el libro, pero descargar la
// portada puede fallar (tiempo agotado, límite del proveedor) y el libro queda
// sin color: la estantería lo pintaría con uno de respaldo al azar. Esto lo
// recalcula cuando el libro vuelve a consultarse. Nunca falla ni retrasa la
// respuesta: quien lo llama no lo espera, y el color llega en la siguiente
// consulta.
const fillMissingSpineColors = async (
  books: BookRecord[],
  { compute = computeSpineColor, now = Date.now }: FillOptions = {},
): Promise<void> => {
  const pending = books
    .filter((book) => {
      const lastAttempt = lastAttempts.get(book._id.toString());

      return (
        book.coverUrl &&
        !book.spineColor &&
        (lastAttempt === undefined || now() - lastAttempt >= RETRY_AFTER_MS)
      );
    })
    .slice(0, MAX_PER_CALL);

  for (const book of pending) {
    lastAttempts.set(book._id.toString(), now());

    try {
      const spineColor = await compute(book.coverUrl ?? undefined);

      if (spineColor) {
        // Solo rellena el hueco: un color ya calculado no se pisa.
        await Book.updateOne(
          { _id: book._id, spineColor: null },
          { $set: { spineColor } },
        );
      }
    } catch {
      // No debe afectar a nadie: se reintentará más tarde.
    }
  }
};

export const forgetSpineColorAttempts = (): void => {
  lastAttempts.clear();
};

export default fillMissingSpineColors;
