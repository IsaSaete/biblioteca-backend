import "dotenv/config";
import mongoose from "mongoose";
import connectToDatabase from "../database/connectToDatabase.js";
import Book from "../domains/books/model/Book.js";
import findCoverByIsbn from "../domains/books/service/findCoverByIsbn.js";

// Busca en Open Library, por ISBN, la portada de los libros compartidos que no
// la tienen o cuya portada es el «image not available» de Google (D-082). Un
// libro con portada real nunca se toca. Por defecto es una PRUEBA: enseña qué
// encontraría, sin escribir nada. Solo con `--apply` escribe la portada y el
// color del lomo. Se puede repetir.
//
//   npm run backfill:covers             # prueba
//   npm run backfill:covers -- --apply  # aplica (haz antes una copia en Atlas)
//
// Va después de `backfill:spine-colors`: los libros con portada real ya tienen
// color, y los que siguen sin él son los que no tienen portada real.
const shouldApply = process.argv.includes("--apply");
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
    isbn: { $type: "string" },
    spineColor: null,
  })
    .select("title isbn")
    .lean();

  write(`Libros con ISBN y sin portada real: ${books.length}`);
  write();

  let found = 0;

  for (const book of books) {
    const cover = book.isbn ? await findCoverByIsbn(book.isbn) : undefined;

    if (cover) {
      found += 1;
      write(`- ${book.title}: portada encontrada (${cover.spineColor})`);

      if (shouldApply) {
        await Book.updateOne({ _id: book._id }, { $set: cover });
      }
    } else {
      write(`- ${book.title}: sin portada en Open Library`);
    }

    await pause();
  }

  write();
  write(`Portadas encontradas: ${found}`);
  write(`Siguen sin portada: ${books.length - found}`);
  write(shouldApply ? "Cambios escritos." : "No se ha escrito nada.");

  await mongoose.disconnect();
};

run().catch((error: unknown) => {
  write(error instanceof Error ? error.message : "Error desconocido");
  process.exitCode = 1;
});
