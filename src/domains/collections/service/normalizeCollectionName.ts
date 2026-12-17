// El nombre de una colección sin mayúsculas, tildes ni espacios repetidos:
// «Política» y «politica  » son la misma.
const normalizeCollectionName = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es")
    .replace(/\s+/g, " ")
    .trim();

export default normalizeCollectionName;
