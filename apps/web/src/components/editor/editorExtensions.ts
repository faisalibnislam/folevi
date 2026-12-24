import { Placeholder, Dropcursor, Gapcursor } from "@tiptap/extensions";
import { NoteHistory } from "./noteHistory";
import { KeepCaret } from "./keepCaret";
import { isIphoneApp } from "@/lib/iphone";
import { coarsePointer } from "@/lib/hooks/useMediaQuery";
import { ALL_MARKS, ALL_NODES, BlockFormat } from "./extensions";
import { NODE_VIEW_EXTENSIONS } from "./NodeViews";
import { IosInput } from "./iosInput";
import { LineDirection } from "./lineDirection";
import { BlockDecorations, BlockIdentity, BlockKeymap, CaretAfterClick, MarkdownShortcuts, Triggers, type TriggerState } from "./plugins";
import { BlockSelectionExtension } from "./blockSelection";
import { FindReplace } from "./findReplace";
import { Autolink } from "./autolink";
import { BlockHighlight } from "./blockHighlight";
import { PageLinkStatus } from "./pageLinkStatus";
import { RemoteCarets } from "./remoteCarets";
import { ColumnBlock, ColumnsBlock, ColumnsExtension } from "./columns/columnsExtension";
import { TabsExtension } from "./tabs/tabsExtension";
import { SafeFocus } from "./safeFocus";
import { Spellcheck } from "./spellcheck";
import { Predict } from "./predict";

/**
 * The editor's extensions: every block and mark, their node views, undo, the drop and gap cursors, the
 * placeholders, block identity and keys, block selection, Markdown shortcuts, find and the "/", "[[" and "@"
 * triggers. Shared by the app's editor and the site's editable demo note, so both behave the same.
 */
export function editorExtensions({
  aiHint,
  placeholder,
  onTrigger,
}: {
  /** Whether the empty-line hint mentions ⌘J (read when the placeholder renders). */
  aiHint: { current: boolean };
  /** The hint on an empty page. */
  placeholder?: string;
  onTrigger: (trigger: TriggerState | null) => void;
}) {
  return [
    ...ALL_NODES.filter((n) => !NODE_VIEW_EXTENSIONS.some((v) => v.name === n.name)),
    ...NODE_VIEW_EXTENSIONS,
    ColumnsBlock,
    ColumnBlock,
    ...ALL_MARKS,
    BlockFormat,
    NoteHistory.configure({ depth: 200, newGroupDelay: 600 }),
    Dropcursor.configure({ color: "var(--color-accent)", width: 2 }),
    Gapcursor,
    Placeholder.configure({
      placeholder: ({ node, pos, editor }) => {
        if (node.type.name === "heading") return `Heading ${node.attrs.level}`;
        if (node.type.name === "todo") return "To-do";
        if (node.type.name === "bulleted" || node.type.name === "numbered") return "List";
        if (node.type.name === "quote") return "Quote";
        if (node.type.name === "toggle") return "Toggle";
        if (node.type.name === "callout") return "Callout";
        // (A phone has no ⌘J: its Foli AI button is in the note's bar. Nor does an iPad or other touch screen as a
        // rule: its keyboard bar has Foli AI.)
        const ai = aiHint.current && !isIphoneApp() && !coarsePointer() ? ", ⌘J for Foli AI" : "";
        return pos === 0 && editor.state.doc.childCount === 1 ? (placeholder ?? `Start writing, or type / for blocks${ai}`) : `Type / for blocks${ai}, [[ to link a page`;
      },
      showOnlyCurrent: true,
      includeChildren: false,
    }),
    // Focus that never keeps an editor waiting for a frame a hidden window won't draw.
    SafeFocus,
    CaretAfterClick,
    // The caret where it was when the keyboard comes back from the window's own fields (the Mac app).
    KeepCaret,
    BlockIdentity,
    IosInput,
    BlockDecorations,
    LineDirection,
    BlockKeymap,
    ColumnsExtension,
    TabsExtension,
    BlockSelectionExtension,
    MarkdownShortcuts,
    FindReplace,
    Autolink,
    BlockHighlight,
    RemoteCarets,
    PageLinkStatus,
    // Red lines under misspelt words: Folevi's own spelling, in every app (lib/spelling/web.ts).
    Spellcheck,
    // The next word as gray ghost text, Tab to take it (predict.ts).
    Predict,
    Triggers.configure({ onChange: onTrigger }),
  ];
}
