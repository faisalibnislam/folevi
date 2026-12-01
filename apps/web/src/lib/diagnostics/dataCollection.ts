// What the Sentry SDK may collect on its own (owner 2026-12-01: never a person's content). Everything off but the
// shape of a problem; lib/diagnostics/scrub.ts takes out the rest before anything is sent.
export const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { allow: ["user-agent"] },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
} as const;
