export const WORKER_BASE_URL = (import.meta.env?.VITE_WORKER_BASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
export const GOOGLE_CLIENT_ID = (import.meta.env?.VITE_GOOGLE_CLIENT_ID ?? '').trim();

export const IS_DEV_SANDBOX_ALLOWED =
  import.meta.env?.DEV === true && import.meta.env?.VITE_ENABLE_DEV_SANDBOX === 'true';

export const IS_PROD_CONFIG_MISSING =
  import.meta.env?.PROD === true && (!WORKER_BASE_URL || !GOOGLE_CLIENT_ID);

export const IS_GOOGLE_CONFIG_READY = Boolean(WORKER_BASE_URL && GOOGLE_CLIENT_ID);
