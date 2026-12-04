// The door for the apps that read through TanStack Query (`@burrow/ui/query`); the main door never imports it.
export { createQueryClient, type QueryClientOptions, type ReadErrorHandler } from "./client";
export { catchUpOnShow, invalidate, invalidateEvent, refreshed, type InvalidationKeys, type Invalidations } from "./invalidate";
export type { ReadMeta } from "./meta";
