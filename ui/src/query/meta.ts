/** What a query may say about its failure in `meta`. A type, not an interface: TanStack takes it only as a
 *  string record, and an interface would lose every check, so a misspelt key fails to compile. */
export type ReadMeta = {
  /** The page shows this read's failure itself, so the client does not report it. */
  quiet?: boolean;
  /** Names what could not load ("Could not load the projects"), for the app's report. */
  failure?: string;
};

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: ReadMeta;
  }
}
