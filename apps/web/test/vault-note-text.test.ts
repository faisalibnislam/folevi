import { describe, expect, it } from "vitest";
import { mergeVaultNoteText, vaultNoteText, type PmNode } from "@/lib/vault/noteText";

const t = (text: string, ...marks: string[]): PmNode => ({ type: "text", text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });
const block = (type: string, id: string, attrs: Record<string, unknown>, ...content: PmNode[]): PmNode => ({ type, attrs: { id, depth: 0, ...attrs }, ...(content.length ? { content } : {}) });
const doc: PmNode = {
  type: "doc",
  content: [
    block("heading", "h", { level: 2 }, t("Safe")),
    block("bulleted", "b1", { depth: 1 }, t("Code is "), t("4711", "bold")),
    block("divider", "d", {}),
    block("todo", "t", { checked: true }, t("Tell Ana")),
    block("codeBlock", "c", { language: "bash" }, t("ls\ncd /")),
    block("quote", "q", {}, t("One"), { type: "hardBreak" }, t("Two", "italic")),
  ],
};

describe("a vault note saved as text keeps its formatting", () => {
  const text = vaultNoteText(doc);
  it("reads as lines", () => expect(text).toBe("Safe\nCode is 4711\nTell Ana\nls\ncd /\nOne\nTwo"));
  it("unchanged text is the same document", () => expect(mergeVaultNoteText(doc, text)).toEqual(doc));
  it("a changed word keeps its block, its marks and every other line", () => {
    const next = mergeVaultNoteText(doc, text.replace("4711", "4799").replace("Tell Ana", "Tell Ana and Bo"));
    expect(next.content![1]).toEqual(block("bulleted", "b1", { depth: 1 }, t("Code is "), t("4799", "bold")));
    expect(next.content![3]).toEqual(block("todo", "t", { checked: true }, t("Tell Ana and Bo")));
    expect(next.content!.filter((_, i) => i !== 1 && i !== 3)).toEqual(doc.content!.filter((_, i) => i !== 1 && i !== 3));
  });
  it("a new line is a paragraph, and code takes the lines typed in it", () => {
    const next = mergeVaultNoteText(doc, text.replace("Safe\n", "Safe\nNew line\n").replace("ls\ncd /", "ls -a\ncd /\npwd"));
    expect(next.content!.map((b) => b.type)).toEqual(["heading", "paragraph", "bulleted", "divider", "todo", "codeBlock", "quote"]);
    expect(next.content![5]).toEqual(block("codeBlock", "c", { language: "bash" }, t("ls -a\ncd /\npwd")));
    expect(vaultNoteText(next)).toBe(text.replace("Safe\n", "Safe\nNew line\n").replace("ls\ncd /", "ls -a\ncd /\npwd"));
  });
  it("a deleted line goes, and the divider stays", () => {
    const next = mergeVaultNoteText(doc, text.replace("Tell Ana\n", ""));
    expect(next.content!.map((b) => b.type)).toEqual(["heading", "bulleted", "divider", "codeBlock", "quote"]);
  });
  it("always holds exactly the text it was given", () => {
    for (const s of ["", "x", "\n\n", "Safe", "Two\nOne\nls", `${text}\n${text}`, text.split("\n").reverse().join("\n"), text.replaceAll("e", "")]) expect(vaultNoteText(mergeVaultNoteText(doc, s)), JSON.stringify(s)).toBe(s);
  });
  it("a note from before the editor", () => expect(mergeVaultNoteText({ text: "a\nb" }, "a\nc").content!.map((b) => b.type)).toEqual(["paragraph", "paragraph"]));
});
