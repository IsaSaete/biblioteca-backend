import type { NextFunction, Request, Response } from "express";
import UnauthorizedError from "../../../shared/errors/UnauthorizedError.js";
import CollectionsService from "../service/CollectionsService.js";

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
      .json(await CollectionsService.listCollections(getSessionUserId(req)));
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
    const collection = await CollectionsService.createCollection(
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
    const collection = await CollectionsService.renameCollection(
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
    await CollectionsService.deleteCollection(
      getSessionUserId(req),
      req.params.id,
    );

    res.status(204).send();
  } catch (error) {
    next(error);
  }
};

const CollectionsController = {
  listCollections,
  createCollection,
  renameCollection,
  deleteCollection,
};

export default CollectionsController;
