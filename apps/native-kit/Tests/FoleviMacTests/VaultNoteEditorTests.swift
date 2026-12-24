// A Vault note edited on the Mac keeps its blocks and marks: the document read into the text view and back, and what
// typing, Return, the toolbar and undo do to it. (The text view is never put in a window.)
#if os(macOS)
import AppKit
import Testing
import FoleviEngine
@testable import FoleviMac

@Suite("Vault note editor") @MainActor
struct VaultNoteEditorTests {
    private let doc = #"{"content":[{"attrs":{"depth":0,"id":"h","level":2},"content":[{"text":"Safe","type":"text"}],"type":"heading"},{"attrs":{"checked":true,"depth":1,"dueDate":"2026-12-24","id":"t"},"content":[{"text":"Code ","type":"text"},{"marks":[{"type":"bold"}],"text":"4711","type":"text"}],"type":"todo"},{"attrs":{"depth":0,"id":"d","style":null},"type":"divider"},{"attrs":{"depth":0,"id":"c","language":"bash"},"content":[{"text":"ls\ncd /","type":"text"}],"type":"codeBlock"},{"attrs":{"depth":0,"id":"q"},"content":[{"text":"One","type":"text"},{"type":"hardBreak"},{"marks":[{"attrs":{"value":"moss"},"type":"textColor"}],"text":"Two","type":"text"}],"type":"quote"},{"attrs":{"depth":0,"id":"e"},"type":"paragraph"}],"type":"doc"}"#

    private func editor(_ json: String? = nil) -> VaultNoteTextView {
        let v = VaultNoteTextView.make()
        v.load(json ?? doc)
        return v
    }
    private func caret(_ v: VaultNoteTextView, after s: String) {
        let r = (v.string as NSString).range(of: s)
        v.setSelectedRange(NSRange(location: NSMaxRange(r), length: 0))
    }
    private func types(_ v: VaultNoteTextView) -> [String] {
        VaultNoteText.paragraphs(v.string).map { VaultNoteText.block(v.textStorage!, at: $0.location).type }
    }

    @Test func aDocumentComesBackAsItWas() { #expect(editor().json == doc) }

    @Test func typingKeepsEverythingElse() {
        let v = editor()
        caret(v, after: "4711")
        v.insertText("8", replacementRange: v.selectedRange())
        #expect(v.json == doc.replacingOccurrences(of: "4711", with: "47118"))
    }

    @Test func returnStartsTheNextLine() {
        let v = editor()
        caret(v, after: "4711")
        v.insertNewline(nil)
        #expect(types(v) == ["heading", "todo", "todo", "divider", "codeBlock", "quote", "paragraph"])
        #expect(!v.blockAtCaret.checked)
        #expect(v.blockAtCaret.attrs["id"] == nil)
        // Return again on the empty line ends the list.
        v.insertNewline(nil)
        #expect(v.blockAtCaret.type == "paragraph")
        caret(v, after: "Safe")
        v.insertNewline(nil)
        #expect(v.blockAtCaret.type == "paragraph")
        caret(v, after: "cd /")
        v.insertNewline(nil)
        #expect(v.blockAtCaret.type == "codeBlock")
        v.insertNewline(nil)
        #expect(v.blockAtCaret.type == "paragraph")
        #expect(v.json.contains(#""text":"ls\ncd /""#))
    }

    /// The faces of every other note: Spectral headings, Instrument Sans text (slanted for italics), JetBrains Mono code.
    @Test func itIsWrittenInFolevisFonts() {
        func font(_ type: String, _ marks: [String] = []) -> NSFont {
            let block = VaultNoteBlock(type: type, attrs: type == "heading" ? ["level": .number(1)] : [:])
            return VaultNoteText.look(block, marks.map { VaultNoteMark(type: $0, attrs: nil) })[.font] as! NSFont
        }
        #expect(font("heading").familyName?.hasPrefix("Spectral") == true)
        #expect(font("paragraph").familyName?.hasPrefix("Instrument Sans") == true)
        #expect(font("codeBlock").familyName?.hasPrefix("JetBrains Mono") == true)
        #expect(CTFontGetMatrix(font("paragraph", ["italic"]) as CTFont).c != 0)
        #expect(CTFontGetMatrix(font("paragraph") as CTFont).c == 0)
        #expect(font("paragraph", ["bold"]) != font("paragraph"))
    }

    @Test func theToolbar() {
        let v = editor(#"{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Hello there"}]}]}"#)
        v.setSelectedRange(NSRange(location: 0, length: 5))
        v.toggle(mark: "bold")
        #expect(v.json == #"{"content":[{"content":[{"marks":[{"type":"bold"}],"text":"Hello","type":"text"},{"text":" there","type":"text"}],"type":"paragraph"}],"type":"doc"}"#)
        v.toggle(mark: "bold")
        #expect(!v.json.contains("bold"))
        v.toggle(block: "heading", ["level": .number(2)])
        #expect(types(v) == ["heading"])
        v.toggle(block: "heading")
        #expect(types(v) == ["paragraph"])
        v.insertDivider()
        #expect(types(v) == ["paragraph", "divider", "paragraph"])
        #expect(v.string == "Hello there\n\n\n")
    }

    @Test func tickingAndIndenting() {
        let v = editor()
        let i = (v.string as NSString).range(of: "Code").location
        v.toggleDone(at: i)
        #expect(!VaultNoteText.block(v.textStorage!, at: i).checked)
        caret(v, after: "4711")
        v.insertTab(nil)
        #expect(v.blockAtCaret.depth == 2)
        v.insertBacktab(nil)
        v.insertBacktab(nil)
        v.insertBacktab(nil)
        #expect(v.blockAtCaret.depth == 0)
        #expect(v.blockAtCaret.attrs["dueDate"] == .string("2026-12-24"))
    }

    @Test func theLastLineCantGo() {
        let v = editor(#"{"type":"doc","content":[{"type":"todo","attrs":{"depth":0}}]}"#)
        v.setSelectedRange(NSRange(location: 1, length: 0))
        #expect(v.selectedRange().location == 0)
        v.deleteForward(nil)
        #expect(types(v) == ["todo"])
        v.deleteBackward(nil)
        #expect(types(v) == ["paragraph"])
    }

    @Test func changedOnlyWhenItIs() {
        let e = VaultNoteEditing(doc: doc, editable: true)
        #expect(!e.changed)
        caret(e.view, after: "Safe")
        e.view.insertText("!", replacementRange: e.view.selectedRange())
        #expect(e.changed)
        e.didSave(e.json)
        #expect(!e.changed)
    }
}
#endif
