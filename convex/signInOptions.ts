// What the sign-in and sign-up pages offer besides email and password (apps/web lib/auth/signInOptions.ts).
import { query } from "./_generated/server";
import { appleSignIn, googleSignIn } from "./auth";
import { isServerEdition } from "./lib/edition";
import { readServerSettings, serverGoogleKeys } from "./lib/serverSettings";

/**
 * { google, apple }: whether "Continue with Google" and "Continue with Apple" are set up on this deployment
 * (their keys are in the environment). On Folevi Server, Google follows the owner's settings (sign-in on, with
 * their keys or the environment's) and Apple also needs sign-in with Apple turned on.
 */
export const options = query({
  args: {},
  handler: async (ctx) => {
    if (!isServerEdition()) return { google: googleSignIn() !== null, apple: appleSignIn() !== null };
    const s = await readServerSettings(ctx);
    return { google: serverGoogleKeys(s) !== null, apple: s.signIn.apple && appleSignIn() !== null };
  },
});
