import type { NextFunction, Request, Response } from "express";
import UnauthorizedError from "../../../shared/errors/UnauthorizedError.js";
import WishlistCollectionsService from "../service/WishlistCollectionsService.js";

// authMiddleware garantiza userId; la comprobación estrecha el tipo.
const getSessionUserId = (req: Request): string => {
  if (!req.userId) {
    throw new UnauthorizedError(
      "AUTH_UNAUTHENTICATED",
      "Necesitas iniciar sesión para acceder a este recurso",
    );
  }

  return req.userId;
};

const listCollections = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    res
      .status(200)
      .json(
        await WishlistCollectionsService.listCollections(getSessionUserId(req)),
      );
  } catch (error) {
    next(error);
  }
};

const createCollection = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const collection = await WishlistCollectionsService.createCollection(
      getSessionUserId(req),
      req.body,
    );

    res.status(201).json({ collection });
  } catch (error) {
    next(error);
  }
};

const renameCollection = async (
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const collection = await WishlistCollectionsService.renameCollection(
      getSessionUserId(req),
      req.params.id,
      req.body,
    );

    res.status(200).json({ collection });
  } catch (error) {
    next(error);
  }
};

const deleteCollection = async (
  req: Request<{ id: string }>,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await WishlistCollectionsService.deleteCollection(
      getSessionUserId(req),
      req.params.id,
    );

    res.status(204).send();
  } catch (error) {
    next(error);
  }
};

const WishlistCollectionsController = {
  listCollections,
  createCollection,
  renameCollection,
  deleteCollection,
};

export default WishlistCollectionsController;
