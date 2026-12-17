import { z } from "zod";
import ValidationError from "../../../shared/errors/ValidationError.js";
import {
  MAX_COLLECTION_NAME_LENGTH,
  type CollectionNameDto,
} from "../types/types.js";

const collectionNameSchema = z.object({
  name: z
    .string("El nombre no es válido")
    .trim()
    .min(1, "Indica el nombre de la colección")
    .max(
      MAX_COLLECTION_NAME_LENGTH,
      `El nombre no puede tener más de ${MAX_COLLECTION_NAME_LENGTH} caracteres`,
    ),
});

const validateCollectionNameDto = (body: unknown): CollectionNameDto => {
  const result = collectionNameSchema.safeParse(body);

  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const field = firstIssue.path.join(".") || undefined;

    throw new ValidationError("VALIDATION_ERROR", firstIssue.message, field);
  }

  return result.data;
};

export default validateCollectionNameDto;
