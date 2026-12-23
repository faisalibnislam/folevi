// Revision 7 through the bridge host: Foli AI's conversations, a conversation's messages, the answer streaming
// as a live view, and the chat commands (a send replies at once; the answer arrives through the views).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BridgeHost } from "@/lib/engine/host";
import { resetNoteHost } from "@/lib/engine/noteHost";
import { resetGates } from "@/lib/engine/gates";
import type { ChatConversationValue, ChatConversationsValue, ChatSendResult, Reply } from "@/lib/engine/protocol";
import { Posts, rig, type Rig } from "./fakes";

const PLACE = "acct:user_1";
let posts: Posts;
let host: BridgeHost;
let r: Rig;
let n = 0;
const send = async (m: Record<string, unknown>) => JSON.parse(await host.handle(JSON.stringify({ v: 1, id: String(++n), ...m }))) as Reply;
const ok = async (m: Record<string, unknown>) => {
  const reply = await send(m);
  if (!reply.ok) throw new Error(`${reply.error.code}: ${reply.error.message}`);
  return reply.value;
};
const query = (name: string, args: Record<string, unknown> = {}) => ok({ kind: "query", place: PLACE, name, args });
const command = (name: string, args: Record<string, unknown> = {}) => ok({ kind: "command", place: PLACE, name, args });
const settle = async () => {
  await new Promise((res) => setTimeout(res, 0));
  host.flush();
};

const message = (id: string, over: Record<string, unknown> = {}) => ({ id, role: "assistant", text: "Hi", citations: [{ n: 1, noteId: "d1", title: "Kyoto" }], webCitations: [], searchEntryPoints: [], suggestions: [], status: "done", live: false, phase: null, error: null, credits: 1, attachments: [], actions: null, actionsOutcome: null, agent: null, memory: null, createdAt: 1, ...over });

beforeEach(() => {
  posts = new Posts();
  host = new BridgeHost({ post: posts.post, schedule: () => undefined, marker: { platform: "ios", protocol: 1, place: PLACE }, queryTimeoutMs: 50 });
  r = rig(PLACE);
  host.attach(r.deps());
  n = 0;
});
afterEach(() => {
  host.dispose();
  resetNoteHost();
  resetGates();
});

describe("Foli AI chat", () => {
  it("conversations: pinned and recent, or one page of matches", async () => {
    const row = (id: string, pinned: boolean) => ({ id, title: id, pinned, context: "note", lastMessageAt: 1, createdAt: 1, shared: false, workspace: false });
    r.client.answer("aiChat:pinned", [row("p1", true)]);
    r.client.answer("aiChat:list", (args: Record<string, unknown>) => (args.search ? { page: [row("p1", true), row("r9", false)], isDone: true, continueCursor: "" } : { page: [row("r1", false)], isDone: false, continueCursor: "x" }));
    const v = (await query("ai.conversations")) as ChatConversationsValue;
    expect([v.pinned.map((c) => c.id), v.recent.map((c) => c.id), v.more]).toEqual([["p1"], ["r1"], true]);
    const s = (await query("ai.conversations", { search: "kyoto" })) as ChatConversationsValue;
    expect([s.pinned.map((c) => c.id), s.recent.map((c) => c.id), s.more]).toEqual([["p1"], ["r9"], false]);
  });

  it("a conversation's messages, and the answer streaming as a live view; nothing is kept on the device", async () => {
    r.client.answer("aiChat:get", { conversation: { id: "c1", title: "Trip", pinned: false, ephemeral: false, scope: { kind: "workspace", workspaceId: "ws1" }, context: { kind: "note", items: [] }, shared: false, canShare: true, createdAt: 1, lastMessageAt: 2 }, messages: [message("m1", { actions: [{ type: "createFolder", name: "Trips" }] }), message("m2", { status: "streaming", live: true, text: "" })] });
    const v = (await query("ai.conversation", { conversationId: "c1" })) as ChatConversationValue;
    expect(v.conversation).toMatchObject({ id: "c1", space: "ws1", context: "note" });
    expect(v.messages[0]).toMatchObject({ citations: [{ n: 1, noteId: "d1", title: "Kyoto", blockId: null }], actions: [{ type: "createFolder", title: "Trips", folderName: "Trips" }] });
    expect(v.messages[1]).toMatchObject({ live: true, status: "streaming" });

    r.client.answer("aiChat:streamText", { text: "Nov" });
    await ok({ kind: "watch", sub: "st", place: PLACE, name: "ai.stream", args: { messageId: "m2" } });
    await settle();
    r.client.answer("aiChat:streamText", { text: "November is mild" });
    await settle();
    r.client.answer("aiChat:streamText", null);
    await settle();
    expect(posts.updates("st").map((u) => (u.value as { text: string | null }).text)).toEqual(["Nov", "November is mild", null]);
    expect(r.kept.writes.filter((w) => w.name.startsWith("aiChat"))).toEqual([]);
    r.client.answer("aiChat:get", null);
    r.client.answer("aiSharing:get", null);
    expect(await query("ai.conversation", { conversationId: "gone" })).toEqual({ found: false, conversation: null, messages: [] });
  });

  it("a colleague's shared conversation opens read-only, with who shared it", async () => {
    r.client.answer("aiChat:get", null);
    r.client.answer("aiSharing:get", { conversation: { id: "c9", title: "Plans", by: "Maya Chen", scope: { kind: "workspace", workspaceId: "ws1" }, context: { kind: "workspace", items: [] }, sharedAt: 5, lastMessageAt: 6 }, messages: [message("m1")] });
    const v = (await query("ai.conversation", { conversationId: "c9" })) as ChatConversationValue;
    expect(v.conversation).toMatchObject({ id: "c9", by: "Maya Chen", canShare: false });
    expect(v.messages).toHaveLength(1);
  });

  it("research jobs come with the conversations, and not with a search", async () => {
    r.client.answer("aiChat:pinned", []);
    r.client.answer("aiChat:list", { page: [], isDone: true, continueCursor: "" });
    r.client.answer("aiResearch:list", [{ id: "j1", conversationId: "c3", question: "Heat pumps", status: "done", createdAt: 1, finishedAt: 4 }]);
    expect(((await query("ai.conversations")) as ChatConversationsValue).research).toEqual([{ id: "j1", conversationId: "c3", question: "Heat pumps", status: "done", at: 4 }]);
    expect(((await query("ai.conversations", { search: "x" })) as ChatConversationsValue).research).toBeUndefined();
  });

  it("ai.attach checks a file before it's read, with the web's words", async () => {
    r.client.answer("aiChat:capabilities", { vision: true, audioIn: true, searchGrounding: true, prefs: { history: true, attachments: true, webResearch: true } });
    const check = (args: Record<string, unknown>) => ok({ kind: "command", place: PLACE, name: "ai.attach", args }) as Promise<{ fileId: string | null; kind: string | null; problem: string | null }>;
    expect(await check({ name: "a.pdf", mimeType: "application/pdf", size: 100 })).toEqual({ fileId: null, kind: "pdf", problem: null });
    expect((await check({ name: "a.xlsx", mimeType: "", size: 100 })).problem).toContain("save it as a .docx, PDF or CSV");
    expect((await check({ name: "a.pdf", mimeType: "application/pdf", size: 15 * 1024 * 1024 })).problem).toContain("too large");
    expect((await check({ name: "a.txt", mimeType: "text/plain", size: 1, attached: Array(5).fill({ kind: "text", size: 1 }) })).problem).toBe("Attach up to 5 files to one message.");
  });

  it("ai.send replies at once with the conversation; a request to change notes goes to the agent", async () => {
    let release!: () => void;
    r.client.act = () => new Promise((res) => (release = () => res({ messageId: "m9", status: "done" })));
    const res = (await command("ai.send", { text: "What's due?", context: { kind: "folder", ids: ["f1"] }, web: true })) as ChatSendResult;
    expect(res.messageId).toBeNull();
    expect(res.conversationId).toMatch(/^[0-9A-Z]{26}$/);
    expect(r.client.actions[0]).toMatchObject({ name: "aiChat:send", args: { scope: { kind: "personal" }, conversationId: res.conversationId, text: "What's due?", context: { kind: "folder", ids: ["f1"] }, web: true } });
    release();
    await command("ai.send", { conversationId: "c1", text: "Rewrite the headings in this note" });
    expect(r.client.actions[1]!.name).toBe("aiAgent:send");
    await command("ai.send", { conversationId: "c1", text: "Rewrite the headings", mode: "ask" });
    expect(r.client.actions[2]!.name).toBe("aiChat:send");
  });

  it("a send that fails outright is a toast", async () => {
    const { ConvexError } = await import("convex/values");
    r.client.act = () => Promise.reject(new ConvexError({ code: "rate_limited", message: "Slow down a little." }));
    await command("ai.send", { text: "Hi" });
    await settle();
    expect(posts.events("toast")[0]!.data).toMatchObject({ message: "Slow down a little.", tone: "error" });
  });

  it("the other chat commands", async () => {
    r.client.mutate = (name) => (name === "aiChat:saveAsNote" ? { id: "d9" } : name === "aiActions:apply" ? { folders: [{ id: "f9", name: "Trips" }], notes: [], moved: 0 } : null);
    r.client.answer("aiChat:get", { conversation: { scope: { kind: "personal" } }, messages: [{ id: "m1", actions: [{ type: "createFolder", name: "Trips" }] }] });
    await command("ai.stop", { messageId: "m2" });
    await command("ai.rename", { conversationId: "c1", title: "Kyoto" });
    await command("ai.pin", { conversationId: "c1", pinned: true });
    expect(await command("ai.saveAsNote", { conversationId: "c1", messageId: "m1" })).toEqual({ id: "d9" });
    await command("ai.actions", { conversationId: "c1", messageId: "m1", apply: true });
    await command("ai.actions", { conversationId: "c1", messageId: "m1", apply: false });
    await command("ai.memory", { messageId: "m1", save: false });
    await command("ai.remove", { conversationId: "c1" });
    expect(r.client.mutations.map((m) => m.name)).toEqual(["aiChat:stop", "aiChat:rename", "aiChat:setPinned", "aiChat:saveAsNote", "aiActions:apply", "aiChat:setActionsOutcome", "aiChat:setActionsOutcome", "aiMemory:dismissProposal", "aiChat:remove"]);
    expect(r.client.mutations[5]!.args).toEqual({ messageId: "m1", outcome: { kind: "applied", folders: [{ id: "f9", name: "Trips" }], notes: [], moved: 0 } });
    await command("ai.regenerate", { conversationId: "c1" });
    await command("ai.edit", { conversationId: "c1", messageId: "m1", text: "Again?" });
    expect(r.client.actions.map((a) => a.name)).toEqual(["aiChat:regenerate", "aiChat:edit"]);
  });

  it("Settings' Ask Foli AI: the words and the offered settings go to ai.settingsSearch; its picks come back", async () => {
    r.client.act = (name) => (name === "ai:settingsSearch" ? { keys: ["appearance/Theme"], answer: "Pick Dark under Theme." } : null);
    const options = [{ key: "appearance/Theme", title: "Theme", section: "Appearance" }];
    const v = await command("ai.settingsSearch", { query: " dark mode please ", options });
    expect(v).toEqual({ keys: ["appearance/Theme"], answer: "Pick Dark under Theme." });
    expect(r.client.actions.at(-1)).toMatchObject({ name: "ai:settingsSearch", args: { query: "dark mode please", options } });
    const bad = await send({ kind: "command", place: PLACE, name: "ai.settingsSearch", args: { query: "x", options: [{ key: 1 }] } });
    expect(bad.ok).toBe(false);
  });

  it("Write: a prompt becomes a draft, a revision of the selection, or a change for the agent", async () => {
    r.client.act = () => ({ text: "Reserve the ryokan" });
    expect(await command("ai.write", { noteId: "doc_1", task: "prompt", instruction: "Fix the headings" })).toMatchObject({ task: "agent", text: "" });
    expect(r.client.actions).toEqual([]);
    const v = (await command("ai.write", { noteId: "doc_1", task: "prompt", text: "Book the ryokan", instruction: "Make this shorter", streamId: "st_1" })) as { task: string; changes: { kind: string }[] };
    expect(v.task).toBe("refine");
    expect(v.changes.some((c) => c.kind === "added")).toBe(true);
    expect(r.client.actions.at(-1)).toMatchObject({ name: "ai:write", args: { task: "refine", documentId: "doc_1", text: "Book the ryokan", streamId: "st_1" } });
    expect(await command("ai.write", { noteId: "doc_1", task: "prompt", instruction: "A haiku about rain" })).toMatchObject({ task: "draft", changes: null });
    expect((await send({ kind: "command", place: PLACE, name: "ai.write", args: { noteId: "doc_1", task: "prompt" } })).ok).toBe(false);
  });

  it("Write: a meeting summary comes with its people, and says it has to-dos", async () => {
    r.client.act = () => ({ text: "- [ ] Send the deck @Mia" });
    r.client.answer("comments:mentionable", [{ profileId: "p1", displayName: "Mia", avatar: null }]);
    expect(await command("ai.write", { noteId: "doc_1", task: "meetingSummary" })).toMatchObject({ todos: true, people: [{ profileId: "p1", displayName: "Mia" }] });
  });

  it("Translate gives the new note, or the translation to look at first", async () => {
    r.client.act = (_n, a) => ((a as { output: string }).output === "note" ? { id: "doc_2", title: "Kioto (Spanish)", untranslated: 1 } : { translations: [{ id: "b1" }], preview: "Hola", untranslated: 0 });
    expect(await command("ai.translate", { noteId: "doc_1", language: "Spanish", output: "note" })).toEqual({ noteId: "doc_2", title: "Kioto (Spanish)", preview: null, translations: null, untranslated: 1 });
    expect(await command("ai.translate", { noteId: "doc_1", language: "Spanish", output: "replace" })).toMatchObject({ noteId: null, preview: "Hola", translations: '[{"id":"b1"}]' });
  });

  it("an answer to a request to change the note offers to make the changes", async () => {
    const conv = (asked: string) => ({ conversation: { id: "c1", title: "", pinned: false, ephemeral: false, scope: { kind: "personal" }, context: { kind: "note" }, shared: false, canShare: true, createdAt: 1, lastMessageAt: 1 }, messages: [message("m0", { role: "user", text: asked }), message("m1")] });
    r.client.answer("aiChat:get", (a: { conversationId: string }) => conv(a.conversationId === "c1" ? "Fix the headings" : "What is this about?"));
    expect(((await query("ai.conversation", { conversationId: "c1" })) as ChatConversationValue).messages[1]!.offersFix).toBe(true);
    expect(((await query("ai.conversation", { conversationId: "c2" })) as ChatConversationValue).messages[1]!.offersFix).toBeUndefined();
  });
});
