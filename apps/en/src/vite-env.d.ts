/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MODEL_BASE_URL?: string;
  readonly VITE_EDITION_SWITCH_URL?: string;
  readonly VITE_EDITION_SWITCH_LABEL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
