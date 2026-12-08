/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL base del endpoint tRPC, p. ej. http://localhost:3000/trpc */
  readonly VITE_API_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
