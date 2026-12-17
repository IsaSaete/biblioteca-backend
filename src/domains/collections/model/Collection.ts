import { Schema, model, type InferSchemaType } from "mongoose";

// Carpeta con nombre del usuario para ordenar su biblioteca (D-084). Un
// Ejemplar está en una sola colección (`collectionId`) o en ninguna.
// `normalizedName` es el nombre sin mayúsculas ni tildes: sirve para que no haya
// dos colecciones iguales y para ordenarlas.
const collectionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true },
    normalizedName: { type: String, required: true },
  },
  { timestamps: true },
);

collectionSchema.index({ userId: 1, normalizedName: 1 }, { unique: true });

export type CollectionDocument = InferSchemaType<typeof collectionSchema>;

const Collection = model("Collection", collectionSchema);

export default Collection;
