// Valores ficticios para que `config` valide al importarse en los tests sin
// depender del .env real (mismos valores que inyecta el workflow de CI).
process.env.NODE_ENV = "test";
process.env.PORT = process.env.PORT ?? "4000";
process.env.MONGODB_URI =
  process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/test";
process.env.FRONTEND_URL = process.env.FRONTEND_URL ?? "http://localhost:5173";
process.env.ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET ?? "test-access-token-secret-0123456789";
process.env.REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET ?? "test-refresh-token-secret-0123456789";
process.env.RESEND = process.env.RESEND ?? "test-resend-key";
process.env.GOOGLE_BOOKS_API_KEY =
  process.env.GOOGLE_BOOKS_API_KEY ?? "test-google-books-key";

// Ningún test debe salir a internet: sin portada descargable, el color del lomo
// simplemente no se calcula. Los tests que lo prueban pasan su propio `fetch`.
globalThis.fetch = () =>
  Promise.reject(new Error("fetch no disponible en los tests"));
