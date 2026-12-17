import { z } from "zod";
import ValidationError from "../../../shared/errors/ValidationError.js";
import type { ListQuotesQuery } from "../types/types.js";

export const MAX_SEARCH_LENGTH = 100;

const listQuotesQuerySchema = z
  .object({
    bookId: z.string("El libro no es válido").min(1).optional(),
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
    unlinked: z
      .enum(["true", "false"], "El filtro no es válido")
      .default("false")
      .transform((value) => value === "true"),
    sort: z
      .enum(["recent", "oldest", "book", "book_desc"], "El orden no es válido")
      .default("recent"),
    cursor: z.string().min(1, "El cursor no es válido").optional(),
  })
  .refine((query) => !query.unlinked || !query.bookId, {
    path: ["unlinked"],
    message: "No se puede filtrar por libro y por citas sin libro a la vez",
  });

const validateListQuotesQuery = (query: unknown): ListQuotesQuery => {
  const result = listQuotesQuerySchema.safeParse(query);

  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const field = firstIssue.path.join(".") || undefined;

    throw new ValidationError("VALIDATION_ERROR", firstIssue.message, field);
  }

  return result.data;
};

export default validateListQuotesQuery;
