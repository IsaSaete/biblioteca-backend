export const QUOTE_ORIGINS = ["manual", "ocr"] as const;

export const MAX_QUOTE_LENGTH = 5000;

export const MAX_SOURCE_LENGTH = 120;

export type QuoteOrigin = (typeof QUOTE_ORIGINS)[number];

export interface CreateQuoteDto {
  ejemplarId?: string;
  text: string;
  page?: number;
  pageEnd?: number;
  source?: string;
  origin: QuoteOrigin;
}

// `page: null`, `pageEnd: null` y `source: null` borran el campo (y borrar
// `page` borra también `pageEnd`); `text` no admite `null`.
export interface UpdateQuoteDto {
  text?: string;
  page?: number | null;
  pageEnd?: number | null;
  source?: string | null;
}

export type QuotesSort = "recent" | "oldest" | "book" | "book_desc";

export interface ListQuotesQuery {
  bookId?: string;
  // Palabras que deben aparecer en el texto, la fuente, o el título o los autores
  // del libro de la cita.
  search?: string;
  sort: QuotesSort;
  unlinked: boolean;
  cursor?: string;
}

// Una cita sin libro no lleva `ejemplarId` ni `book` (así se distingue) y puede
// llevar `source`; una cita con libro nunca lleva `source`.
export interface QuoteDto {
  id: string;
  ejemplarId?: string;
  text: string;
  page?: number;
  pageEnd?: number;
  source?: string;
  createdAt: string;
  book?: {
    id: string;
    title: string;
    authors: string[];
  };
}

export interface QuotesPageDto {
  items: QuoteDto[];
  nextCursor: string | null;
  total: number;
}

export interface QuoteBooksDto {
  items: QuoteBookDto[];
  unlinkedCount: number;
}

export interface QuoteBookDto {
  bookId: string;
  title: string;
  count: number;
}
