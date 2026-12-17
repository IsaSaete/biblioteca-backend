import { Router } from "express";
import authMiddleware from "../../../middleware/authMiddleware.js";
import handleCsrf from "../../../middleware/handleCsrf.js";
import CollectionsController from "../controller/CollectionsController.js";

const collectionsRouter = Router();

collectionsRouter.use(authMiddleware);

collectionsRouter.get("/", CollectionsController.listCollections);
collectionsRouter.post("/", handleCsrf, CollectionsController.createCollection);
collectionsRouter.patch(
  "/:id",
  handleCsrf,
  CollectionsController.renameCollection,
);
collectionsRouter.delete(
  "/:id",
  handleCsrf,
  CollectionsController.deleteCollection,
);

export default collectionsRouter;
