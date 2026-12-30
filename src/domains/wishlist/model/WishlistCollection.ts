import { Schema, model, type InferSchemaType } from "mongoose";

// Carpeta con nombre para ordenar la lista de deseos (D-102). Es otra colección
// de la base de datos, no la de la biblioteca: así no pueden mezclarse.
const wishlistCollectionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true },
    normalizedName: { type: String, required: true },
  },
  { timestamps: true },
);

wishlistCollectionSchema.index(
  { userId: 1, normalizedName: 1 },
  { unique: true },
);

export type WishlistCollectionDocument = InferSchemaType<
  typeof wishlistCollectionSchema
>;

const WishlistCollection = model(
  "WishlistCollection",
  wishlistCollectionSchema,
);

export default WishlistCollection;
