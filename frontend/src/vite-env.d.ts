/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PROD: boolean;
  readonly VITE_API_ENDPOINT: string;
  readonly VITE_APPLICATION_NAME: string;
  readonly VITE_APPLICATION_VERSION: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
