import { Types } from "mongoose";
import Ejemplar from "../../books/model/Ejemplar.js";
import Quote from "../../quotes/model/Quote.js";
import type { StatsDto } from "../types/types.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_DAYS = 30;

// Cifras de Perfil. Las citas cuentan todas, también las que no tienen libro.
// `addedLast30Days` y `quotesAddedLast30Days` cuentan los ejemplares y las citas
// creados desde hace 30 días (no el mes natural, que se reinicia el día 1).
const getStats = async (userId: string): Promise<StatsDto> => {
  const owner = new Types.ObjectId(userId);

  const since = new Date(Date.now() - RECENT_DAYS * DAY_MS);

  const [books, quotes, favorites, addedLast30Days, quotesAddedLast30Days] =
    await Promise.all([
      Ejemplar.countDocuments({ userId: owner }),
      Quote.countDocuments({ userId: owner }),
      Ejemplar.countDocuments({ userId: owner, favorite: true }),
      Ejemplar.countDocuments({ userId: owner, createdAt: { $gte: since } }),
      Quote.countDocuments({ userId: owner, createdAt: { $gte: since } }),
    ]);

  return { books, quotes, favorites, addedLast30Days, quotesAddedLast30Days };
};

const StatsService = { getStats };

export default StatsService;
