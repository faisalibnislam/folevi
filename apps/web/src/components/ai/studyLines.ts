import type { Node } from "@tiptap/pm/model";
import { blockTypeFor } from "@/components/editor/convert";
import type { StudyLine } from "./study";

/** The note's lines for study mode (study.ts), as they are now. */
export function studyLines(doc: Node | undefined): StudyLine[] {
  const lines: StudyLine[] = [];
  doc?.forEach((n) => {
    const study = n.attrs.study === "card" || n.attrs.study === "quiz" ? (n.attrs.study as "card" | "quiz") : null;
    lines.push({ id: (n.attrs.id as string | null) ?? undefined, type: blockTypeFor(n.type.name), depth: Number(n.attrs.depth ?? 0), text: n.textContent, study });
  });
  return lines;
}
