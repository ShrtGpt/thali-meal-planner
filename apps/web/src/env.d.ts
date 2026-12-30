/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin when it is not the same as the app's, e.g. http://localhost:8787. Usually unset. */
  readonly VITE_API_URL?: string;
}
