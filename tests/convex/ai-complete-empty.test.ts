// The editor's ghost text (convex/aiComplete.ts): its prompt lets the model reply with nothing when nothing
// natural follows, and that empty reply is "no suggestion", not an error (FOLEVI-CONVEX-4 in Sentry).
import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { person, setup } from "./helpers";

const replyWith = (text: string) =>
  vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: text ? [{ text }] : [] }, finishReason: "STOP" }] }), { status: 200 }));

test("an empty completion is an empty suggestion; a real one is cleaned up", async () => {
  const t = setup();
  const a = await person(t, "ai-complete@example.com");
  const note = (await a.as.query(internal.ai.gather, { scope: a.scope, queries: ["coastal weekend"], limit: 5 }))[0]!;
  process.env.GEMINI_API_KEY = "test-key";
  try {
    vi.stubGlobal("fetch", replyWith(""));
    await expect(a.as.action(api.aiComplete.complete, { scope: a.scope, documentId: note.id, before: "The weekend plan is " })).resolves.toEqual({ text: "" });
    vi.stubGlobal("fetch", replyWith("to drive up the coast"));
    await expect(a.as.action(api.aiComplete.complete, { scope: a.scope, documentId: note.id, before: "The weekend plan is " })).resolves.toEqual({ text: "to drive up the coast" });
  } finally {
    vi.unstubAllGlobals();
    delete process.env.GEMINI_API_KEY;
  }
});
