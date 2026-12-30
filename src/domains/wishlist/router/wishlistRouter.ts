import { Router } from "express";
import authMiddleware from "../../../middleware/authMiddleware.js";
import handleCsrf from "../../../middleware/handleCsrf.js";
import WishlistCollectionsController from "../controller/WishlistCollectionsController.js";
import WishlistController from "../controller/WishlistController.js";

const wishlistRouter = Router();

wishlistRouter.use(authMiddleware);

wishlistRouter.get(
  "/collections",
  WishlistCollectionsController.listCollections,
);
wishlistRouter.post(
  "/collections",
  handleCsrf,
  WishlistCollectionsController.createCollection,
);
wishlistRouter.patch(
  "/collections/:id",
  handleCsrf,
  WishlistCollectionsController.renameCollection,
);
wishlistRouter.delete(
  "/collections/:id",
  handleCsrf,
  WishlistCollectionsController.deleteCollection,
);
wishlistRouter.get("/", WishlistController.listWishlist);
wishlistRouter.post("/", handleCsrf, WishlistController.addToWishlist);
wishlistRouter.patch("/:id", handleCsrf, WishlistController.updateWishlistItem);
wishlistRouter.delete(
  "/:id",
  handleCsrf,
  WishlistController.removeFromWishlist,
);
wishlistRouter.post(
  "/:id/acquire",
  handleCsrf,
  WishlistController.acquireFromWishlist,
);

export default wishlistRouter;
