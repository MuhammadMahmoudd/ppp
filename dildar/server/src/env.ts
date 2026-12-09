export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ROOMS: DurableObjectNamespace;
  ASSETS?: Fetcher;
  /** Accounts that may self-register (0 = sign-up closed; the two accounts are created by `npm run seed`). */
  MAX_USERS?: string;
}
