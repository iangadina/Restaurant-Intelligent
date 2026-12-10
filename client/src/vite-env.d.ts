/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_DISCOVERY_PROVIDER?: 'mock' | 'google';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
