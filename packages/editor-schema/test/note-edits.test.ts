import { describe, expect, test } from "vitest";
import { blocksToMarkdown, editLines, FILE_REF, flattenTree, markdownToBlocks, NoteEditError, plainText, replaceText, rewriteNote, type NoteChanges, type WireBlock } from "../src";

/** A note from Markdown, with short ids in reading order and server revisions. */
function noteOf(markdown: string): WireBlock[] {
  const { blocks } = markdownToBlocks(markdown, { titleFromHeading: false });
  const ids = new Map(flattenTree(blocks).map((e, i) => [e.block.id, `b${i}`]));
  return blocks.map((b) => ({ ...b, id: ids.get(b.id)!, parentId: b.parentId ? ids.get(b.parentId)! : null, revision: 3 }));
}

function apply(rows: WireBlock[], c: NoteChanges): WireBlock[] {
  const out = new Map(rows.map((r) => [r.id, r]));
  for (const w of c.writes) {
    const was = out.get(w.block.id);
    if (was) expect(w.base).toBe(was.revision);
    else expect(w.base).toBeNull();
    out.set(w.block.id, was && !w.fields.includes("position") ? { ...w.block, parentId: was.parentId, rank: was.rank } : was && !w.fields.includes("content") ? { ...was, parentId: w.block.parentId, rank: w.block.rank } : w.block);
  }
  for (const id of c.deletes) out.delete(id);
  // Nothing may be left under a line that's gone.
  for (const b of out.values()) if (b.parentId) expect(out.has(b.parentId)).toBe(true);
  return [...out.values()];
}
const md = (rows: WireBlock[]) => blocksToMarkdown(rows, { resolveFile: (id) => FILE_REF + id }).trim();
const problem = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    if (e instanceof NoteEditError) return e;
    throw e;
  }
  throw new Error("nothing was refused");
};

describe("replaceText", () => {
  test("exact words in one line; the line keeps its id and place", () => {
    const rows = noteOf("# Trip\n\nLeave on Monday.\n\n- Pack light");
    const c = replaceText(rows, [{ find: "Monday", replace: "Tuesday" }]);
    expect(c.writes).toHaveLength(1);
    expect(c.writes[0]!.block.id).toBe("b1");
    expect(c.writes[0]!.fields).toEqual(["content"]);
    expect(md(apply(rows, c))).toBe("# Trip\n\nLeave on Tuesday.\n\n- Pack light");
  });

  test("missing or repeated text changes nothing and says so", () => {
    const rows = noteOf("one two\n\ntwo three");
    expect(problem(() => replaceText(rows, [{ find: "four", replace: "x" }])).problem).toBe("not_found");
    const twice = problem(() => replaceText(rows, [{ find: "two", replace: "x" }]));
    expect(twice.problem).toBe("ambiguous");
    expect(twice.message).toMatch(/2 times/);
    expect(problem(() => replaceText(rows, [{ find: " ", replace: "x" }])).problem).toBe("invalid");
  });

  test("all changes every match, several in one line too", () => {
    const rows = noteOf("cat cat\n\n- a cat");
    expect(md(apply(rows, replaceText(rows, [{ find: "cat", replace: "dog", all: true }])))).toBe("dog dog\n\n- a dog");
  });

  test("text across bold and a link; plain words take the formatting they replace", () => {
    const rows = noteOf("Read **the big** [plan](https://a.test) now");
    expect(md(apply(rows, replaceText(rows, [{ find: "big plan", replace: "small plan" }])))).toBe("Read **the small plan** now");
    expect(md(apply(rows, replaceText(rows, [{ find: "the big", replace: "a" }])))).toBe("Read **a** [plan](https://a.test) now");
    expect(md(apply(rows, replaceText(rows, [{ find: "now", replace: "**today**" }])))).toBe("Read **the big** [plan](https://a.test) **today**");
  });

  test("text as the Markdown shows it is found too", () => {
    const rows = noteOf("The **Plan** B\n\n- [ ] Call Sam");
    expect(md(apply(rows, replaceText(rows, [{ find: "**Plan** B", replace: "**Plan** C" }])))).toContain("The **Plan** C");
    expect(md(apply(rows, replaceText(rows, [{ find: "- [ ] Call Sam", replace: "- [ ] Call Kim" }])))).toContain("- [ ] Call Kim");
    expect(problem(() => replaceText(rows, [{ find: "- [ ] Call Sam", replace: "# Call Sam" }])).message).toMatch(/what kind of line/);
  });

  test("a line's mark is part of what's found, and changes with it", () => {
    const rows = noteOf("# Plan\n\nPlanning notes for spring\n\n- [ ] Call Sam\n- [x] Call Ann\n\n## Plan");
    const after = (find: string, replace: string) => md(apply(rows, replaceText(rows, [{ find, replace }])));
    expect(after("- [ ] Call Sam", "- [x] Call Sam")).toContain("- [x] Call Sam");
    expect(after("- [x] Call Ann", "- [ ] Phone Ann")).toContain("- [ ] Phone Ann");
    expect(after("## Plan", "### Goal")).toMatch(/^# Plan\n[^]*### Goal$/);
    // Only a heading, only this size, only from its start; a to-do only as it's ticked.
    const plain = noteOf("Planning notes for spring\n\n- [x] Call Sam");
    expect(problem(() => replaceText(plain, [{ find: "# Plan", replace: "# Goal" }])).problem).toBe("not_found");
    expect(problem(() => replaceText(plain, [{ find: "- [ ] Call Sam", replace: "- [ ] Call Ann" }])).problem).toBe("not_found");
    expect(problem(() => replaceText(noteOf("- my # Plan"), [{ find: "- # Plan", replace: "- x" }])).problem).toBe("not_found");
  });

  test("tables, code and mentions", () => {
    const rows = noteOf("| A | B |\n| --- | --- |\n| 1 | two |\n\n```js\nlet a = 1;\n```");
    const c = replaceText(rows, [
      { find: "two", replace: "2" },
      { find: "let a = 1;", replace: "const a = *1*;\nconst b = 2;" },
    ]);
    const out = md(apply(rows, c));
    expect(out).toContain("| 1 | 2 |");
    expect(out).toContain("const a = *1*;\nconst b = 2;");
    // Part of a mention isn't text to change; all of it is.
    const m = [{ ...noteOf("x")[0]!, text: [{ type: "text" as const, text: "Ask " }, { type: "mention" as const, userId: "u1", label: "Sam Lee" }] }] as WireBlock[];
    expect(problem(() => replaceText(m, [{ find: "Lee", replace: "Low" }])).problem).toBe("not_found");
    expect(plainText(replaceText(m, [{ find: "@Sam Lee", replace: "Kim" }]).writes[0]!.block.text)).toBe("Ask Kim");
  });

  test("several edits build on each other; a line break needs line edits", () => {
    const rows = noteOf("red green blue");
    expect(md(apply(rows, replaceText(rows, [{ find: "red", replace: "green" }, { find: "green green", replace: "lime" }])))).toBe("lime blue");
    expect(problem(() => replaceText(rows, [{ find: "red", replace: "a\nb" }])).message).toMatch(/line breaks/);
  });
});

describe("editLines", () => {
  const parse = (m: string) => markdownToBlocks(m, { titleFromHeading: false }).blocks;
  test("replace, insert and delete by id", () => {
    const rows = noteOf("one\n\ntwo\n\nthree");
    const c = editLines(rows, [
      { action: "replace", blockId: "b1", markdown: "TWO\n\nand a half" },
      { action: "insert", markdown: "# Top" },
      { action: "insert", afterBlockId: "b2", markdown: "- four" },
      { action: "delete", blockId: "b0" },
    ], parse);
    expect(c.deletes).toEqual(["b0"]);
    expect(md(apply(rows, c))).toBe("# Top\n\nTWO\n\nand a half\n\nthree\n\n- four");
    expect(problem(() => editLines(rows, [{ action: "delete", blockId: "nope" }], parse)).problem).toBe("not_found");
  });
});

describe("editLines, what a line holds", () => {
  const parse = (m: string) => markdownToBlocks(m, { titleFromHeading: false }).blocks;
  test("a replaced to-do keeps what its Markdown doesn't show", () => {
    const rows = noteOf("- [ ] Call Sam");
    Object.assign(rows[0]!.props, { priority: "high", assigneeId: "p1", reminderAt: 5, dueDate: "2027-01-02" });
    const shown = md(rows);
    const next = apply(rows, editLines(rows, [{ action: "replace", blockId: "b0", markdown: shown.replace("Call", "Phone") }], parse))[0]!;
    expect(plainText(next.text)).toBe("Phone Sam");
    expect(next.props).toMatchObject({ priority: "high", assigneeId: "p1", reminderAt: 5, dueDate: "2027-01-02", checked: false });
    // Another kind of line starts over.
    const heading = apply(rows, editLines(rows, [{ action: "replace", blockId: "b0", markdown: "# Sam" }], parse))[0]!;
    expect(heading.type).toBe("heading");
    expect(heading.props).not.toHaveProperty("priority");
  });

  test("nothing but columns goes beside a column", () => {
    const rows = [...noteOf("one"), { ...noteOf("x")[0]!, id: "cols", type: "columns", text: [], rank: "z" }, { ...noteOf("x")[0]!, id: "col", type: "column", text: [], parentId: "cols" }] as WireBlock[];
    expect(problem(() => editLines(rows, [{ action: "insert", afterBlockId: "col", markdown: "words" }], parse)).problem).toBe("invalid");
    for (const id of ["col", "cols"]) expect(problem(() => editLines(rows, [{ action: "replace", blockId: id, markdown: "words" }], parse)).problem).toBe("invalid");
  });

  test("another picture in a line has its own size; the same one keeps what it had", () => {
    const image = (fileId: string) => ({ ...noteOf("x")[0]!, id: "p", type: "image", text: [], props: { fileId, alt: "", caption: "", naturalWidth: 1600, naturalHeight: 200 } }) as WireBlock;
    const from = (m: string) => markdownToBlocks(m, { titleFromHeading: false, resolveImage: (src) => ({ fileId: src }) }).blocks;
    const swap = (to: string) => editLines([image("f1")], [{ action: "replace", blockId: "p", markdown: `![new](${to})` }], from).writes[0]!.block.props;
    expect(swap("f2")).toMatchObject({ fileId: "f2" });
    expect(swap("f2")).not.toHaveProperty("naturalWidth");
    expect(swap("f1")).toMatchObject({ fileId: "f1", alt: "new", naturalWidth: 1600 });
  });
});

describe("rewriteNote", () => {
  test("what's removed goes deepest first, so a long change can be made in steps", () => {
    const rows = noteOf(`- top\n${Array.from({ length: 30 }, (_, i) => `  - sub ${i}\n    - under ${i}`).join("\n")}`);
    const { deletes } = rewriteNote(rows, "intro");
    const at = new Map(deletes.map((id, i) => [id, i]));
    expect(deletes.length).toBeGreaterThan(59);
    for (const r of rows) if (r.parentId && at.has(r.parentId)) expect(at.get(r.id)!).toBeLessThan(at.get(r.parentId)!);
  });

  test("only what differs changes: same lines aren't touched, a reworded one keeps its id", () => {
    const rows = noteOf("# Trip\n\nLeave on Monday morning.\n\n- Pack light\n- Bring water\n\nThe end");
    const c = rewriteNote(rows, "# Trip\n\nLeave on Tuesday morning.\n\n- Pack light\n- Buy sunscreen\n- Bring water");
    expect(c.writes.map((w) => w.block.id)).toContain("b1");
    expect(c.writes).toHaveLength(2);
    expect(c.deletes).toEqual(["b4"]);
    expect(md(apply(rows, c))).toBe("# Trip\n\nLeave on Tuesday morning.\n\n- Pack light\n- Buy sunscreen\n- Bring water");
  });

  test("the same Markdown back changes nothing, blank lines and hidden marks included", () => {
    const rows = noteOf("Intro\n\n- [ ] Call Sam (due 2026-12-30 09:00)\n  - nested\n\n> quote\n\n```js\nx\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n1. one\n2. two\n\n---");
    const blank = { ...rows[0]!, id: "blank", text: [], rank: `${rows[0]!.rank}V` };
    const colored = rows.map((r) => (r.id === "b0" ? { ...r, text: [{ type: "text" as const, text: "Intro", marks: [{ type: "color" as const, value: "red" }] }] } : r)) as WireBlock[];
    const all = [...colored, blank];
    expect(rewriteNote(all, md(all))).toEqual({ writes: [], deletes: [] });
  });

  test("a task keeps what Markdown doesn't carry; its date goes when the Markdown drops it", () => {
    const rows = noteOf("- [ ] Call Sam about the plan (due 2026-12-30)").map((r) => ({ ...r, props: { ...r.props, priority: "high" } }));
    const w = rewriteNote(rows, "- [x] Call Sam about the new plan").writes[0]!;
    expect(w.block.id).toBe("b0");
    expect(w.block.props).toEqual({ checked: true, priority: "high" });
  });

  test("moving lines, nesting and un-nesting", () => {
    const rows = noteOf("- a line\n- second one\n  - child row\n- last item");
    const wanted = "- last item\n- a line\n  - second one\n- child row";
    const c = rewriteNote(rows, wanted);
    expect(c.deletes).toEqual([]);
    expect(md(apply(rows, c))).toBe(wanted);
  });

  test("everything replaced, and an empty note filled", () => {
    const rows = noteOf("alpha\n\nbeta");
    expect(md(apply(rows, rewriteNote(rows, "# Zzz\n\n- qqq")))).toBe("# Zzz\n\n- qqq");
    expect(md(apply([], rewriteNote([], "hello")))).toBe("hello");
  });

  test("a database, a drawing or columns are never lost", () => {
    const rows = noteOf("before\n\nafter");
    const db = { ...rows[0]!, id: "db", type: "collection", text: [], props: { collectionId: "c1" }, rank: `${rows[0]!.rank}V` } as WireBlock;
    const withDb = [...rows, db];
    const lost = problem(() => rewriteNote(withDb, "before\n\nafter"));
    expect(lost.problem).toBe("would_lose");
    expect(lost.message).toContain("a database");
    // Left where it is, everything round it may change.
    const c = rewriteNote(withDb, md(withDb).replace("before", "before that"));
    expect(c.deletes).toEqual([]);
    expect(c.writes.map((w) => w.block.id)).toEqual(["b0"]);
    const cols = { ...db, id: "cols", type: "columns", props: {} } as WireBlock;
    expect(problem(() => rewriteNote([...rows, cols], md(rows))).message).toContain("columns");
  });

  test("files are named by id; one that isn't the note's is refused", () => {
    const rows = noteOf("text").concat({ id: "pic", type: "image", parentId: null, rank: "z", schemaVersion: 1, text: [], props: { fileId: "F1", alt: "A cat", caption: "", width: 40 }, revision: 3 });
    const shown = md(rows);
    expect(shown).toContain("![A cat](folevi-file:F1)");
    expect(rewriteNote(rows, shown)).toEqual({ writes: [], deletes: [] });
    expect(problem(() => rewriteNote(rows, `${shown}\n\n![x](folevi-file:F2)`)).problem).toBe("invalid");
    const c = rewriteNote(rows, `${shown}\n\n[r.pdf](folevi-file:F2)`, { file: (id) => (id === "F2" ? { name: "r.pdf", size: 9, mimeType: "application/pdf", image: false } : null) });
    expect(c.writes[0]!.block).toMatchObject({ type: "file", props: { fileId: "F2", name: "r.pdf" } });
  });

  test("a mention in a reworded line stays a mention", () => {
    const rows = [{ ...noteOf("x")[0]!, text: [{ type: "text" as const, text: "Ask " }, { type: "mention" as const, userId: "u1", label: "Sam Lee" }, { type: "text" as const, text: " about lunch" }] }] as WireBlock[];
    const w = rewriteNote(rows, md(rows).replace("lunch", "dinner")).writes[0]!;
    expect(w.block.text).toEqual([{ type: "text", text: "Ask " }, { type: "mention", userId: "u1", label: "Sam Lee" }, { type: "text", text: " about dinner" }]);
  });

  test("random rewrites end as the Markdown says", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const lines = ["- apples", "- pears and plums", "  - nested thing", "# Heading one", "Some plain words here", "- [ ] a task", "> a quote", "1. first", "Another paragraph of text"];
    const make = () => Array.from({ length: 1 + rnd(14) }, () => lines[rnd(lines.length)]!).join("\n\n");
    for (let i = 0; i < 400; i++) {
      const rows = noteOf(make());
      const wanted = md(noteOf(make()));
      expect(md(apply(rows, rewriteNote(rows, wanted)))).toBe(wanted);
    }
  });

  test("a very long note is quick", () => {
    const rows = noteOf(Array.from({ length: 3000 }, (_, i) => `Line number ${i} of the note`).join("\n\n"));
    const start = performance.now();
    const c = rewriteNote(rows, md(rows).replace("Line number 1500 of", "Row 1500 of"));
    expect(c.writes).toHaveLength(1);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
