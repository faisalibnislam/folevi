// A connected app or API token changing a note's words (edit_note, rewrite_note). The changes themselves come from
// packages/editor-schema/src/noteEdits.ts; here they're checked against the note as it is, a version is saved, and
// they go through the sync engine as the app. When the person asked to see changes first they wait in Changes.
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { blocksFromApp, blocksToMarkdown, editLines, FILE_REF, flattenTree, LIMITS, NoteEditError, replaceText, rewriteNote, type LineEdit, type NoteChanges, type SyncOp, type WireBlock } from "@folevi/editor-schema";
import { latestBlockSeq, snapshot } from "../../documents";
import { applyAsApp, link, opId, queueWrite, tooManyLines, type Writer } from "../../mcp";
import { proposeEdit } from "../../proposals";
import { liveBlocks, toWireBlock } from "../documents";
import { isSealed, readableFor } from "../e2ee/state";
import { fail } from "../errors";
import { scopeOfRow } from "../scope";
import { MAX_LINE_CHANGES, MAX_NOTE_CHARS, withoutTitleHeading } from "../mcp/tools";
import { editable, fileFacts, filesOf, str, type AppHandler, type AppWrite } from "./types";

const STALE = "The note changed since you read it. Read it again and retry.";

/** What get_note says a note's version is: its newest change, or an encrypted note's readable copy. */
export async function versionOf(ctx: QueryCtx, doc: Doc<"documents">): Promise<string> {
  if (isSealed(doc)) return (await readableFor(ctx, doc, "apps"))?.contentHash ?? "";
  return String(await latestBlockSeq(ctx, doc._id));
}

/**
 * What a read that showed only part of a note gives as its version: enough to change what it showed (edit_note), not
 * to write the whole note back (rewrite_note), which would remove the part nobody read.
 */
const PART = ".part";
export const partOf = (version: string) => version + PART;
const wholeVersion = (version: string) => (version.endsWith(PART) ? version.slice(0, -PART.length) : version);

const TOO_LONG = "This note is too long to rewrite: it can't be read in one go, so parts of it would be lost. Change its lines with edit_note.";
const ONLY_PART = "You've read only part of this note, and a rewrite would remove the rest. Change its lines with edit_note.";

interface EditArg {
  action: "replace_text" | "replace_line" | "insert_lines" | "delete_line";
  find?: string;
  replace?: string;
  all?: boolean;
  lineId?: string;
  afterLineId?: string;
  markdown?: string;
}

const LINE_ACTION = { replace_line: "replace", insert_lines: "insert", delete_line: "delete" } as const;

/** Each edit has what its action needs (the schema can't say it), or a message naming the first that doesn't. */
export function editProblem(edits: readonly EditArg[]): string | null {
  for (const [i, e] of edits.entries()) {
    const needs = (key: keyof EditArg) => (e[key] === undefined ? `"edits[${i}].${key}" is required for ${e.action}.` : null);
    const problem = e.action === "replace_text" ? (needs("find") ?? needs("replace")) : e.action === "insert_lines" ? needs("markdown") : e.action === "replace_line" ? (needs("lineId") ?? needs("markdown")) : needs("lineId");
    if (problem) return problem;
    if (e.action === "replace_line" && !e.markdown!.trim()) return `"edits[${i}].markdown" can't be empty. Use delete_line to remove a line.`;
  }
  return null;
}

/** The blocks edit_note writes and removes, worked out against the note as it is. */
export function changesFor(rows: WireBlock[], edits: readonly EditArg[], parse: (markdown: string) => WireBlock[]): NoteChanges {
  const words = replaceText(
    rows,
    edits.filter((e) => e.action === "replace_text").map((e) => ({ find: e.find!, replace: e.replace!, all: e.all })),
  );
  const lines = editLines(
    rows,
    edits.flatMap((e): LineEdit[] => (e.action === "replace_text" ? [] : [{ action: LINE_ACTION[e.action], blockId: e.lineId, afterBlockId: e.afterLineId, markdown: e.markdown }])),
    parse,
  );
  // A line goes with what's nested under it, deepest first (the engine wants each named with what it was).
  const gone = new Set(lines.deletes);
  const deletes = flattenTree(rows)
    .map((e) => e.block)
    .filter((b) => gone.has(b.id) || (b.parentId !== null && gone.has(b.parentId) && gone.add(b.id)))
    .map((b) => b.id)
    .reverse();
  if (lines.writes.some((x) => x.block.parentId !== null && gone.has(x.block.parentId))) fail("invalid_argument", "One of these edits adds to a line another one deletes.");
  const twice = [...words.writes.map((w) => w.block.id), ...lines.writes.filter((w) => w.base !== null).map((w) => w.block.id), ...deletes];
  if (new Set(twice).size !== twice.length) fail("invalid_argument", "Two of these edits change the same line. Put them together, or send them one after the other.");
  return { writes: [...words.writes, ...lines.writes], deletes };
}

/** An edit the engine can't make, as Folevi's own error. */
export function asEdit<T>(make: () => T): T {
  try {
    return make();
  } catch (e) {
    if (e instanceof NoteEditError) fail(e.problem === "would_lose" ? "conflict" : "invalid_argument", e.message);
    throw e;
  }
}

/** Changes as sync operations. What they replace or remove must still be as it was (`revisions`), or they're refused. */
export function opsFor(noteId: string, changes: NoteChanges, revisions: Map<string, number>, id: (i: number) => string): SyncOp[] {
  let n = 0;
  return [
    ...changes.writes.map((w): SyncOp => ({ opId: id(n++), kind: "block.upsert", documentId: noteId, block: w.block, baseRevision: w.base, fields: w.fields })),
    ...changes.deletes.map((blockId): SyncOp => ({ opId: id(n++), kind: "block.delete", documentId: noteId, blockId, baseRevision: revisions.get(blockId) ?? null })),
  ];
}

/** What the change does in a few words, for the person and the app. */
function counts(changes: NoteChanges) {
  const added = changes.writes.filter((w) => w.base === null).length;
  return { changed: changes.writes.length - added, added, removed: changes.deletes.length };
}

/** Makes `changes` in `doc` as the app, or puts them before the person first. */
export async function makeChanges(w: Omit<AppWrite, "a">, doc: Doc<"documents">, rows: WireBlock[], changes: NoteChanges, addedFile?: string) {
  const { ctx, profile, writer, requestKey } = w;
  const title = doc.title || "Untitled";
  const { changed, added, removed } = counts(changes);
  const base = { noteId: doc.publicId, title, url: link(doc.publicId) };
  if (!changes.writes.length && !changes.deletes.length) return { ...base, changed: 0, added: 0, removed: 0, version: await versionOf(ctx, doc), message: "The note already says that." };
  const size = changes.writes.length + changes.deletes.length;
  if (size > MAX_LINE_CHANGES) fail("limit_exceeded", tooManyLines(size));
  if (rows.length + added - removed > LIMITS.maxBlocksPerDocument) fail("limit_exceeded", "The note would have too many lines.");
  if (profile.reviewAppEdits === true) return { ...base, ...(await proposeEdit(ctx, profile, doc, rows, changes, writer, requestKey, addedFile)) };
  await snapshot(ctx, doc, profile._id, writer.reason);
  await applyChanges(ctx, profile, writer, doc, rows, changes, (i) => opId(requestKey, i));
  return { ...base, changed, added, removed, version: await versionOf(ctx, doc) };
}

/** The changes through the sync engine, all or none. */
export async function applyChanges(ctx: MutationCtx, profile: Doc<"profiles">, writer: Pick<Writer, "device">, doc: Doc<"documents">, rows: WireBlock[], changes: NoteChanges, id: (i: number) => string): Promise<void> {
  const revisions = new Map(rows.map((r) => [r.id, r.revision ?? 0]));
  await applyAsApp(ctx, profile, writer.device, opsFor(doc.publicId, changes, revisions, id));
}

const wires = async (ctx: MutationCtx, doc: Doc<"documents">) => (await liveBlocks(ctx, doc._id)).map(toWireBlock);

export const editNote: AppHandler = async (w) => {
  const { ctx, a } = w;
  const edits = a.edits as EditArg[];
  const problem = editProblem(edits);
  if (problem) fail("invalid_argument", problem);
  const doc = await editable(ctx, w, str(a.noteId));
  const read = a.version === undefined ? null : str(a.version);
  if (read !== null && wholeVersion(read) !== (await versionOf(ctx, doc))) fail("conflict", STALE);
  if (isSealed(doc)) {
    if (edits.some((e) => e.action !== "replace_text")) fail("invalid_argument", "Lines of an encrypted note can't be changed by id. Use replace_text, or rewrite_note.");
    return { result: await queueWrite(ctx, w.profile, scopeOfRow(doc), { tool: "edit_note", args: read === null ? a : { ...a, version: wholeVersion(read) }, requestKey: w.requestKey, writer: w.writer, doc }), targets: [doc.publicId] };
  }
  const file = fileFacts(await filesOf(ctx, doc._id));
  const rows = await wires(ctx, doc);
  const changes = asEdit(() => changesFor(rows, edits, (md) => blocksFromApp(md, { file })));
  const result = await makeChanges(w, doc, rows, changes);
  // (Having read a part of it, the app still has after its own change.)
  return { result: read !== null && read !== wholeVersion(read) && "version" in result ? { ...result, version: partOf(result.version) } : result, targets: [doc.publicId] };
};

export const rewrite: AppHandler = async (w) => {
  const { ctx, a } = w;
  const doc = await editable(ctx, w, str(a.noteId));
  const read = str(a.version);
  if (wholeVersion(read) !== (await versionOf(ctx, doc))) fail("conflict", STALE);
  if (read !== wholeVersion(read)) fail("invalid_argument", ONLY_PART);
  const sealed = isSealed(doc) ? await readableFor(ctx, doc, "apps") : null;
  // An app's reads stop at so many characters, so it can't have seen all of a longer note (a script reads it whole).
  const cut = w.writer.reason === "mcp";
  if (cut && sealed && sealed.text.length > MAX_NOTE_CHARS) fail("invalid_argument", TOO_LONG);
  if (isSealed(doc)) return { result: await queueWrite(ctx, w.profile, scopeOfRow(doc), { tool: "rewrite_note", args: { ...a, markdown: withoutTitleHeading(str(a.markdown), sealed?.title ?? "") }, requestKey: w.requestKey, writer: w.writer, doc }), targets: [doc.publicId] };
  const file = fileFacts(await filesOf(ctx, doc._id));
  const rows = await wires(ctx, doc);
  if (cut && blocksToMarkdown(rows, { resolveFile: (id) => FILE_REF + id }).length > MAX_NOTE_CHARS) fail("invalid_argument", TOO_LONG);
  const changes = asEdit(() => rewriteNote(rows, withoutTitleHeading(str(a.markdown), doc.title), { file }));
  return { result: await makeChanges(w, doc, rows, changes), targets: [doc.publicId] };
};
