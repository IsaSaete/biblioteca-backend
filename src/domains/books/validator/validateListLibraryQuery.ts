import { z } from "zod";
import ValidationError from "../../../shared/errors/ValidationError.js";
import type { ListLibraryQuery } from "../types/types.js";

export const MAX_SEARCH_LENGTH = 100;
export const MAX_TAG_FILTERS = 5;
// Los géneros que admite un libro (el editor deja elegir hasta 3).
export const MAX_GENRE_FILTERS = 3;

const tagSchema = z
  .string("La etiqueta no es válida")
  .trim()
  .max(
    MAX_SEARCH_LENGTH,
    `La etiqueta no puede tener más de ${MAX_SEARCH_LENGTH} caracteres`,
  );

const genreSchema = z
  .string("El género no es válido")
  .trim()
  .max(
    MAX_SEARCH_LENGTH,
    `El género no puede tener más de ${MAX_SEARCH_LENGTH} caracteres`,
  );

const listLibraryQuerySchema = z
  .object({
    // Un texto vacío o solo de espacios equivale a no buscar.
    search: z
      .string("La búsqueda no es válida")
      .trim()
      .max(
        MAX_SEARCH_LENGTH,
        `La búsqueda no puede tener más de ${MAX_SEARCH_LENGTH} caracteres`,
      )
      .optional()
      .transform((value) => value || undefined),
    // Una etiqueta o varias (`tag=a&tag=b`): el libro debe tenerlas todas
    // (D-084). Un texto vacío o solo de espacios equivale a no filtrar.
    tag: z
      .union([tagSchema, z.array(tagSchema)], "La etiqueta no es válida")
      .optional()
      .transform((value) =>
        [value ?? []].flat().filter((tag): tag is string => Boolean(tag)),
      )
      .pipe(
        z
          .array(z.string())
          .max(
            MAX_TAG_FILTERS,
            `Puedes filtrar por ${MAX_TAG_FILTERS} etiquetas como máximo`,
          ),
      ),
    // Uno o varios géneros (`genre=a&genre=b`): el libro debe tenerlos todos
    // (D-097). Un texto vacío o solo de espacios equivale a no filtrar.
    genre: z
      .union([genreSchema, z.array(genreSchema)], "El género no es válido")
      .optional()
      .transform((value) =>
        [value ?? []].flat().filter((genre): genre is string => Boolean(genre)),
      )
      .pipe(
        z
          .array(z.string())
          .max(
            MAX_GENRE_FILTERS,
            `Puedes filtrar por ${MAX_GENRE_FILTERS} géneros como máximo`,
          ),
      ),
    // Libros sin ninguna etiqueta («Sin catalogar»); no se combina con `tag`.
    untagged: z
      .enum(["true", "false"], "El filtro de sin catalogar no es válido")
      .default("false")
      .transform((value) => value === "true"),
    // Solo los libros de esa colección (D-084).
    collection: z
      .string("La colección no es válida")
      .regex(/^[0-9a-f]{24}$/i, "La colección no es válida")
      .optional(),
    // Libros sin colección; no se combina con `collection`.
    uncollected: z
      .enum(["true", "false"], "El filtro de sin colección no es válido")
      .default("false")
      .transform((value) => value === "true"),
    // Solo `true` filtra; `false` o ausente equivale a no filtrar.
    favorite: z
      .enum(["true", "false"], "El filtro de favoritos no es válido")
      .default("false")
      .transform((value) => value === "true"),
    // Solo `true` filtra; `false` o ausente equivale a no filtrar.
    lent: z
      .enum(["true", "false"], "El filtro de prestados no es válido")
      .default("false")
      .transform((value) => value === "true"),
    sort: z
      .enum(
        ["recent", "oldest", "alpha", "alpha_desc"],
        "El orden no es válido",
      )
      .default("recent"),
    cursor: z.string().min(1, "El cursor no es válido").optional(),
  })
  .refine((query) => !query.untagged || query.tag.length === 0, {
    path: ["untagged"],
    message: "No se puede filtrar por etiqueta y por libros sin catalogar",
  })
  .refine((query) => !query.uncollected || !query.collection, {
    path: ["uncollected"],
    message: "No se puede filtrar por una colección y por libros sin colección",
  })
  .transform(({ tag, genre, ...query }) => ({
    ...query,
    tags: tag,
    genres: genre,
  }));

const validateListLibraryQuery = (query: unknown): ListLibraryQuery => {
  const result = listLibraryQuerySchema.safeParse(query);

  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const field = firstIssue.path.join(".") || undefined;

    throw new ValidationError("VALIDATION_ERROR", firstIssue.message, field);
  }

  return result.data;
};

export default validateListLibraryQuery;
