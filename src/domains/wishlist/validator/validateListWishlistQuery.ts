import { Types } from "mongoose";
import { z } from "zod";
import ValidationError from "../../../shared/errors/ValidationError.js";
import { WISHLIST_SORTS, type ListWishlistQuery } from "../types/types.js";

const listWishlistQuerySchema = z
  .object({
    sort: z.enum(WISHLIST_SORTS, "El orden no es válido").default("recent"),
    collection: z
      .string("La colección no es válida")
      .refine(
        (value) => Types.ObjectId.isValid(value),
        "La colección no es válida",
      )
      .optional(),
    uncollected: z
      .enum(["true", "false"], "El filtro no es válido")
      .transform((value) => value === "true")
      .optional(),
    cursor: z.string().min(1, "El cursor no es válido").optional(),
  })
  .refine((query) => !(query.collection && query.uncollected), {
    message: "No se puede pedir una colección y los que no tienen ninguna",
    path: ["uncollected"],
  });

const validateListWishlistQuery = (query: unknown): ListWishlistQuery => {
  const result = listWishlistQuerySchema.safeParse(query);

  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const field = firstIssue.path.join(".") || undefined;

    throw new ValidationError("VALIDATION_ERROR", firstIssue.message, field);
  }

  return result.data;
};

export default validateListWishlistQuery;
