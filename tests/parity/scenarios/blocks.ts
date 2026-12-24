// Blocks: typing into a note goes through sync.push (block.upsert, block.delete), as the editor sends it.
import { api } from "../../../convex/_generated/api";
import { heading, para, todo } from "../kit";
import { scenario } from "../types";


export const scenarios = [
  scenario({
    name: "type blocks through sync.push",
    async run(b, k) {
      const note = await k.newNote("note", { title: "Shopping" });
      const h = k.id("heading");
      const p1 = k.id("p1");
      const p2 = k.id("p2");
      const t = k.id("todo");
      const first = await k.upsert(note, [heading(h, "This week", "a1"), para(p1, "Apples", "a2"), para(p2, "Pears", "a3"), todo(t, "Call the grocer", "a4")]);
      const afterTyping = await b.query(api.blocks.list, { documentId: note });
      // Edit a paragraph on top of the revision it was read at, then delete another.
      const revOf = (list: typeof afterTyping, id: string) => list?.blocks.find((x) => x.id === id)?.revision ?? null;
      const edit = await k.upsert(note, [para(p1, "Apples and plums", "a2")], revOf(afterTyping, p1));
      const del = await k.deleteBlock(note, p2, revOf(afterTyping, p2));
      const afterEdits = await b.query(api.blocks.list, { documentId: note });
      // The same op sent again (its answer was lost) is a duplicate, not a second change.
      const replayOp = { opId: k.id("replay"), kind: "block.upsert" as const, documentId: note, block: todo(t, "Call the grocer", "a4", true), baseRevision: revOf(afterEdits, t), fields: ["content" as const] };
      const [once] = await k.push([replayOp]);
      const [twice] = await k.push([replayOp]);
      const finalBlocks = await b.query(api.blocks.list, { documentId: note });
      return { first, afterTyping, edit, del, afterEdits, replay: { once: once?.status, twice: twice?.status }, finalBlocks };
    },
  }),
  scenario({
    name: "nested blocks keep their parent and order",
    async run(b, k) {
      const note = await k.newNote("note", { title: "Outline" });
      const top = k.id("top");
      const child1 = k.id("child1");
      const child2 = k.id("child2");
      await k.upsert(note, [para(top, "Top", "a1"), para(child2, "Second", "a3", top), para(child1, "First", "a2", top)]);
      const list = await b.query(api.blocks.list, { documentId: note });
      // Move the second child to the top level, before everything.
      await k.upsert(note, [para(child2, "Second", "Zz", null)]);
      const moved = await b.query(api.blocks.list, { documentId: note });
      return { list: list?.blocks, moved: moved?.blocks };
    },
  }),
  scenario({
    name: "an edit on top of an old revision is a conflict",
    async run(b, k) {
      const note = await k.newNote("note", { title: "Draft" });
      const p = k.id("p");
      const [made] = await k.upsert(note, [para(p, "Apples", "a1")]);
      await k.upsert(note, [para(p, "Apples and plums", "a1")], made!.revision ?? null);
      const [stale] = await k.push([{ opId: k.id("stale"), kind: "block.upsert", documentId: note, block: para(p, "Just apples", "a1"), baseRevision: made!.revision ?? null, fields: ["content"] }]);
      return { stale, blocks: (await b.query(api.blocks.list, { documentId: note }))?.blocks };
    },
  }),
  scenario({
    name: "two windows on one line: what conflicts, and what goes in beside the other's change",
    async run(b, k) {
      const note = await k.newNote("note", { title: "Draft" });
      const p = k.id("p");
      const t = k.id("t");
      const send = async (name: string, block: ReturnType<typeof para>, baseRevision: number | null, ...fields: ("content" | "position" | "collapsed")[]) =>
        (await k.push([{ opId: k.id(name), kind: "block.upsert", documentId: note, block, baseRevision, fields }]))[0];
      const toggle = (text: string, collapsed: boolean, rank = "a2") => ({ ...para(t, text, rank), type: "toggle", props: { collapsed } }) as ReturnType<typeof para>;
      await k.upsert(note, [para(p, "Apples", "a1"), toggle("Fruit", false)]);
      // One window writes; the other moves the line without having seen that: both stay.
      await send("write", para(p, "Apples and plums", "a1"), 1, "content");
      const moved = await send("move", para(p, "Apples", "a3"), 1, "position");
      // Written and moved, based on the old words: the move goes in, the words are a conflict.
      const both = await send("both", para(p, "Only apples", "a4"), 1, "content", "position");
      // The same words are no conflict, whatever they were based on.
      const same = await send("same", para(p, "Apples and plums", "a4"), 1, "content");
      // What was just answered is what the next edit goes on from.
      const next = await send("next", para(p, "Apples, plums and figs", "a4"), same!.revision ?? null, "content");
      // A line said to be new that is there already, with other words.
      const again = await send("again", para(p, "Someone else's line", "a4"), null, "content", "position");
      // Folding never meets the words, in either order.
      const folded = await send("fold", toggle("Fruit", true), 1, "collapsed");
      const worded = await send("word", toggle("Fresh fruit", false), 1, "content");
      const foldedAfter = await send("open", toggle("Fruit", false), 1, "collapsed");
      return { moved, both, same, next, again, folded, worded, foldedAfter, blocks: (await b.query(api.blocks.list, { documentId: note }))?.blocks };
    },
  }),
  scenario({
    name: "deleting a line another window changed, and writing in one it deleted",
    async run(b, k) {
      const note = await k.newNote("note", { title: "Draft" });
      const p = k.id("p");
      const parent = k.id("parent");
      const child = k.id("child");
      const gone = k.id("gone");
      await k.upsert(note, [para(p, "Apples", "a1"), para(parent, "Fruit", "a2"), para(gone, "Pears", "a4")]);
      const push1 = async (op: Parameters<typeof k.push>[0][number]) => (await k.push([op]))[0];
      const drop = (name: string, blockId: string, baseRevision: number | null) => push1({ opId: k.id(name), kind: "block.delete", documentId: note, blockId, baseRevision });
      // Its words changed since: kept, and asked. Asked again when the same delete is sent again.
      await k.upsert(note, [para(p, "Apples and plums", "a1")], 1);
      const op = { opId: k.id("stale-delete"), kind: "block.delete" as const, documentId: note, blockId: p, baseRevision: 1 };
      const stale = await push1(op);
      const staleAgain = await push1(op);
      // Moved since is no reason to keep it.
      await push1({ opId: k.id("move"), kind: "block.upsert", documentId: note, block: para(p, "Apples and plums", "a5"), baseRevision: 2, fields: ["position"] });
      const seen = await drop("seen-delete", p, 2);
      // A line written under it that the deleting window never saw keeps both.
      await k.upsert(note, [para(child, "Quinces", "a1", parent)]);
      const unseenChild = await drop("parent-delete", parent, 1);
      const together = await k.push([
        { opId: k.id("child-delete"), kind: "block.delete", documentId: note, blockId: child, baseRevision: 1 },
        { opId: k.id("parent-delete-2"), kind: "block.delete", documentId: note, blockId: parent, baseRevision: 1 },
      ]);
      // Written in after the other window deleted it.
      await k.deleteBlock(note, gone, 1);
      const late = { opId: k.id("late"), kind: "block.upsert" as const, documentId: note, block: para(gone, "Pears and figs", "a4"), baseRevision: 1, fields: ["content" as const] };
      const deleted = await push1(late);
      const deletedAgain = await push1(late);
      const back = await push1({ opId: k.id("restore"), kind: "block.restore", documentId: note, blockId: gone });
      return { stale, staleAgain, seen, unseenChild, together, deleted, deletedAgain, back, blocks: (await b.query(api.blocks.list, { documentId: note }))?.blocks };
    },
  }),
  scenario({
    name: "a title another window changed is a conflict; the rest of the change goes in",
    async run(b, k) {
      const note = await k.newNote("note", { title: "Draft" });
      const send = async (name: string, patch: { title?: string; icon?: string }, baseRevision: number | null) => {
        const [r] = await k.push([{ opId: k.id(name), kind: "document.update", documentId: note, patch, baseRevision }]);
        return { status: r!.status, revision: (r as { revision?: number }).revision, reason: (r as { conflict?: { reason: string } }).conflict?.reason, title: (r as { document?: { title: string } }).document?.title };
      };
      const first = await send("first", { title: "Plan" }, 1);
      const stale = await send("stale", { title: "Sketch", icon: "🍎" }, 1);
      const same = await send("same", { title: "Plan" }, 1);
      const next = await send("next", { title: "Plan B" }, stale.revision ?? null);
      // Renamed in a list, where nothing is known of the title: goes in.
      const renamed = await send("renamed", { title: "Plan C" }, null);
      const doc = await b.query(api.documents.get, { documentId: note });
      return { first, stale, same, next, renamed, title: (doc as { title?: string } | null)?.title, icon: (doc as { icon?: string } | null)?.icon };
    },
  }),
];
