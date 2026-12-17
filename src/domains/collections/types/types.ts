export const MAX_COLLECTIONS = 50;
export const MAX_COLLECTION_NAME_LENGTH = 40;
// Cuántas portadas se devuelven por colección, para la carpeta.
export const COLLECTION_COVER_COUNT = 3;

export interface CollectionDto {
  id: string;
  name: string;
  // Número de libros que tiene.
  count: number;
  // Hasta `COLLECTION_COVER_COUNT` portadas de sus libros más recientes.
  coverUrls: string[];
}

export interface CollectionsDto {
  items: CollectionDto[];
  // Libros que no están en ninguna colección.
  uncollectedCount: number;
}

export interface CollectionNameDto {
  name: string;
}
