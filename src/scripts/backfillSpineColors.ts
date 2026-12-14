import "dotenv/config";
import mongoose from "mongoose";
import connectToDatabase from "../database/connectToDatabase.js";
import Book from "../domains/books/model/Book.js";
import computeSpineColor from "../domains/books/service/computeSpineColor.js";

// Calcula el color del lomo (D-082) de los libros compartidos que ya tienen
// portada y todavía no tienen `spineColor`. Por defecto es una PRUEBA: descarga
// las portadas y enseña el color que saldría, sin escribir nada. Solo con
// `--apply` escribe. Se puede repetir: salta los que ya tienen color.
//
//   npm run backfill:spine-colors             # prueba
//   npm run backfill:spine-colors -- --apply  # aplica (haz antes una copia en Atlas)
//   npm run backfill:spine-colors -- --all --apply  # recalcula también los que ya tienen
const shouldApply = process.argv.includes("--apply");
// Con `--all` recalcula también los libros que ya tienen color (por ejemplo,
// tras cambiar el algoritmo).
const shouldRecomputeAll = process.argv.includes("--all");
// Pausa entre portadas para no abusar de Google Books ni de Open Library.
const PAUSE_MS = 250;

const write = (line = ""): void => {
  process.stdout.write(`${line}\n`);
};

const pause = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, PAUSE_MS);
  });

const run = async (): Promise<void> => {
  await connectToDatabase();
  const { host, name } = mongoose.connection;

  write(
    shouldApply
      ? "=== APLICANDO CAMBIOS ==="
      : "=== PRUEBA: no se escribe nada ===",
  );
  write(`Base de datos: ${name} (${host})`);

  const books = await Book.find({
    coverUrl: { $type: "string" },
    ...(shouldRecomputeAll ? {} : { spineColor: null }),
  })
    .select("title coverUrl")
    .lean();

  write(`Libros con portada y sin color: ${books.length}`);
  write();

  let computed = 0;
  let failed = 0;

  for (const book of books) {
    const spineColor = await computeSpineColor(book.coverUrl ?? undefined);

    if (spineColor) {
      computed += 1;
      write(`- ${book.title}: ${spineColor}`);

      if (shouldApply) {
        await Book.updateOne({ _id: book._id }, { $set: { spineColor } });
      }
    } else {
      failed += 1;
      write(`- ${book.title}: sin color (la portada no se pudo analizar)`);
    }

    await pause();
  }

  write();
  write(`Con color: ${computed}`);
  write(`Sin color: ${failed}`);
  write(shouldApply ? "Cambios escritos." : "No se ha escrito nada.");

  await mongoose.disconnect();
};

run().catch((error: unknown) => {
  write(error instanceof Error ? error.message : "Error desconocido");
  process.exitCode = 1;
});
