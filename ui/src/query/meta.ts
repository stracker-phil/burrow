/** What a query may say about its failure in `meta`; an interface, so an app can add its own fields by augmenting it. */
export interface ReadMeta extends Record<string, unknown> {
  /** The page shows this read's failure itself, so the client does not report it. */
  quiet?: boolean;
  /** Names what could not load ("Could not load the projects"), for the app's report. */
  failure?: string;
}

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: ReadMeta;
  }
}
