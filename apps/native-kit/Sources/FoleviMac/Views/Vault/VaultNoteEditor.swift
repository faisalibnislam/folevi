// A Vault note's editor on the Mac: the web's toolbar (Bold, Italic, Strikethrough, Heading, lists, To-do, Quote, Code,
// Divider) over a text view that keeps the note's blocks and marks (VaultNoteText). Nothing in it reaches outside the
// Vault: pasting is plain text, no links are detected, no services see the words unless they're asked to.
#if os(macOS)
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine

@MainActor @Observable
final class VaultNoteEditing {
    @ObservationIgnored let view: VaultNoteTextView
    /// Whether anything was typed or changed since the note was opened or last saved.
    private(set) var changed = false
    /// What's on at the caret (the toolbar's pressed buttons).
    private(set) var block = VaultNoteBlock.paragraph
    private(set) var marks: Set<String> = []
    @ObservationIgnored private var saved = ""

    init(doc: String, editable: Bool) {
        view = VaultNoteTextView.make()
        view.isEditable = editable
        view.load(doc)
        saved = view.json
        view.onEdit = { [weak self] in self?.read() }
        read()
    }

    var json: String { view.json }

    /// `json` is what's in the Vault now. (What was typed while it was being saved is still to save.)
    func didSave(_ json: String) {
        saved = json
        read()
    }

    private func read() {
        changed = view.json != saved
        block = view.blockAtCaret
        marks = Set(view.marksAtCaret.map(\.type))
    }
}

struct VaultNoteEditor: View {
    @Bindable var editing: VaultNoteEditing
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if editing.view.isEditable {
                HStack(spacing: 2) {
                    mark(.bold, "Bold", "bold")
                    mark(.italic, "Italic", "italic")
                    mark(.strikethrough, "Strikethrough", "strike")
                    kind(.heading2, "Heading", "heading", ["level": .number(2)])
                    kind(.list, "Bulleted list", "bulleted")
                    kind(.listOrdered, "Numbered list", "numbered")
                    kind(.squareCheck, "To-do", "todo", ["checked": .bool(false)])
                    kind(.quote, "Quote", "quote")
                    kind(.codeXml, "Code", "codeBlock", ["language": .string("plaintext")])
                    WebIconButton(.minus, label: "Divider") { editing.view.insertDivider() }
                    Spacer(minLength: 0)
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Formatting")
                Divider()
            }
            VaultNoteTextHolder(view: editing.view, dark: scheme == .dark)
                .frame(minHeight: 260, maxHeight: 420)
        }
    }

    private func mark(_ icon: WebIcon, _ label: String, _ type: String) -> some View {
        WebIconButton(icon, label: label, pressed: editing.marks.contains(type)) { editing.view.toggle(mark: type) }
    }

    private func kind(_ icon: WebIcon, _ label: String, _ type: String, _ attrs: [String: JSONValue] = [:]) -> some View {
        WebIconButton(icon, label: label, pressed: editing.block.type == type) { editing.view.toggle(block: type, attrs) }
    }
}

private struct VaultNoteTextHolder: NSViewRepresentable {
    let view: VaultNoteTextView
    let dark: Bool

    func makeNSView(context: Context) -> NSScrollView {
        let scroll = NSScrollView()
        scroll.drawsBackground = false
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.documentView = view
        DispatchQueue.main.async { [view] in if view.isEditable { view.window?.makeFirstResponder(view) } }
        return scroll
    }

    /// (The Vault is drawn in the other theme from the app around it.)
    func updateNSView(_ scroll: NSScrollView, context: Context) { scroll.appearance = NSAppearance(named: dark ? .darkAqua : .aqua) }
}

final class VaultNoteTextView: NSTextView, NSTextViewDelegate {
    var onEdit: (() -> Void)?

    static func make() -> VaultNoteTextView {
        let storage = NSTextStorage()
        let layout = NSLayoutManager()
        storage.addLayoutManager(layout)
        let container = NSTextContainer(size: NSSize(width: 580, height: CGFloat.greatestFiniteMagnitude))
        container.widthTracksTextView = true
        layout.addTextContainer(container)
        let v = VaultNoteTextView(frame: NSRect(x: 0, y: 0, width: 580, height: 260), textContainer: container)
        v.delegate = v
        v.isRichText = true
        v.importsGraphics = false
        v.allowsUndo = true
        v.drawsBackground = false
        v.isVerticallyResizable = true
        v.autoresizingMask = [.width]
        v.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        v.textContainerInset = NSSize(width: 0, height: 6)
        v.usesFontPanel = false
        v.usesFindBar = true
        v.isAutomaticLinkDetectionEnabled = false
        v.isAutomaticDataDetectionEnabled = false
        v.isAutomaticQuoteSubstitutionEnabled = false
        v.isAutomaticDashSubstitutionEnabled = false
        v.setAccessibilityLabel("Note")
        return v
    }

    private var storage: NSTextStorage { textStorage! }

    func load(_ json: String) {
        let text = VaultNoteText.attributed(json)
        VaultNoteText.dress(text, in: NSRange(location: 0, length: text.length))
        storage.setAttributedString(text)
        setSelectedRange(NSRange(location: 0, length: 0))
        caretMoved()
    }

    var json: String { VaultNoteText.json(storage) }
    var blockAtCaret: VaultNoteBlock { VaultNoteText.block(storage, at: selectedRange().location) }
    var marksAtCaret: [VaultNoteMark] {
        let r = selectedRange()
        return r.length > 0 ? VaultNoteText.marks(storage, at: r.location) : (typingAttributes[.vaultMarks] as? VaultNoteValueBox<[VaultNoteMark]>)?.value ?? []
    }

    // MARK: typing

    /// The last line break isn't part of the note: the caret stays before it and nothing deletes it.
    func textView(_ v: NSTextView, willChangeSelectionFromCharacterRange _: NSRange, toCharacterRange new: NSRange) -> NSRange {
        let end = max(0, storage.length - 1)
        let start = min(new.location, end)
        return NSRange(location: start, length: min(NSMaxRange(new), end) - start)
    }

    func textView(_ v: NSTextView, shouldChangeTextIn range: NSRange, replacementString s: String?) -> Bool {
        s == nil || NSMaxRange(range) < storage.length
    }

    func textViewDidChangeSelection(_: Notification) {
        caretMoved()
        onEdit?()
    }

    private func caretMoved() {
        let r = selectedRange()
        guard storage.length > 0 else { return }
        let block = VaultNoteText.block(storage, at: r.location)
        let start = VaultNoteText.paragraphs(storage.string as NSString, in: r).first?.location ?? 0
        typing(block, block.isCode ? [] : VaultNoteText.marks(storage, at: r.length > 0 || r.location == start ? r.location : r.location - 1))
    }

    private func typing(_ block: VaultNoteBlock, _ marks: [VaultNoteMark]) {
        typingAttributes = VaultNoteText.look(block, marks).merging([.vaultBlock: VaultNoteValueBox(block), .vaultMarks: VaultNoteValueBox(marks)]) { $1 }
    }

    override func didChangeText() {
        storage.beginEditing()
        VaultNoteText.dress(storage, in: NSRange(location: 0, length: storage.length))
        storage.endEditing()
        super.didChangeText()
        needsDisplay = true
        onEdit?()
    }

    override func paste(_ sender: Any?) { pasteAsPlainText(sender) }

    override func insertNewline(_ sender: Any?) {
        let block = blockAtCaret
        let r = selectedRange()
        let line = VaultNoteText.paragraphs(storage.string as NSString, in: NSRange(location: r.location, length: 0))[0]
        if block.isCode {
            // Return on an empty last line leaves the code, as on the web.
            let end = NSMaxRange(line) - 1
            if r.length == 0, r.location == end, end > line.location, (storage.string as NSString).substring(with: NSRange(location: end - 1, length: 1)) == VaultNoteText.lineBreak {
                insertText("\n", replacementRange: NSRange(location: end - 1, length: 1))
                return set(block.next, at: selectedRange().location)
            }
            return insertText(VaultNoteText.lineBreak, replacementRange: r)
        }
        if line.length == 1, block.isList || block.type == "quote" { return set(block.turned(into: "paragraph"), at: line.location) }
        let atStart = r.location == line.location && r.length == 0 && line.length > 1
        insertText("\n", replacementRange: r)
        // (From the start of a line, the new empty line is above it, and the line itself stays what it was.)
        if !atStart { set(block.next, at: selectedRange().location) }
    }

    override func deleteBackward(_ sender: Any?) {
        let r = selectedRange()
        let line = VaultNoteText.paragraphs(storage.string as NSString, in: NSRange(location: r.location, length: 0))[0]
        if r.length == 0, r.location == line.location, blockAtCaret.type != "paragraph" { return set(blockAtCaret.turned(into: "paragraph"), at: r.location) }
        super.deleteBackward(sender)
    }

    override func insertTab(_ sender: Any?) { shift(1) }
    override func insertBacktab(_ sender: Any?) { shift(-1) }

    private func shift(_ by: Int) {
        guard !blockAtCaret.isCode else { if by > 0 { insertText("  ", replacementRange: selectedRange()) }; return }
        change { b in
            var b = b
            b.attrs["depth"] = .number(Double(min(8, max(0, b.depth + by))))
            return b
        }
    }

    override func performKeyEquivalent(with e: NSEvent) -> Bool {
        guard window?.firstResponder === self, isEditable, let key = e.charactersIgnoringModifiers?.lowercased() else { return super.performKeyEquivalent(with: e) }
        let mods = e.modifierFlags.intersection([.command, .shift, .option, .control])
        if mods == .command, let type = ["b": "bold", "i": "italic", "u": "underline", "e": "code"][key] { toggle(mark: type); return true }
        if mods == [.command, .shift], key == "x" { toggle(mark: "strike"); return true }
        return super.performKeyEquivalent(with: e)
    }

    // MARK: the toolbar

    /// Rewrites blocks in the lines the selection touches, as one step to undo.
    private func change(in range: NSRange? = nil, _ f: (VaultNoteBlock) -> VaultNoteBlock) {
        guard isEditable else { return }
        let lines = VaultNoteText.paragraphs(storage.string as NSString, in: range ?? selectedRange())
        guard let first = lines.first, let last = lines.last else { return }
        let all = NSUnionRange(first, last)
        guard shouldChangeText(in: all, replacementString: nil) else { return }
        for r in lines { storage.addAttribute(.vaultBlock, value: VaultNoteValueBox(f(VaultNoteText.block(storage, at: r.location))), range: r) }
        didChangeText()
        caretMoved()
        onEdit?()
    }

    private func set(_ block: VaultNoteBlock, at i: Int) { change(in: NSRange(location: i, length: 0)) { _ in block } }

    func toggle(block type: String, _ attrs: [String: JSONValue] = [:]) {
        let on = blockAtCaret.type == type
        change { on ? $0.turned(into: "paragraph") : $0.type == type ? $0 : $0.turned(into: type, attrs) }
    }

    func toggle(mark type: String) {
        guard isEditable, !blockAtCaret.isCode else { return }
        let on = marksAtCaret.contains { $0.type == type }
        // (Inline code holds no other mark, as on the web.)
        let flip = { (m: [VaultNoteMark]) -> [VaultNoteMark] in on ? m.filter { $0.type != type } : (type == "code" ? [] : m.filter { $0.type != type && $0.type != "code" }) + [VaultNoteMark(type: type)] }
        let r = selectedRange()
        guard r.length > 0 else {
            typing(blockAtCaret, flip(marksAtCaret))
            onEdit?()
            return
        }
        guard shouldChangeText(in: r, replacementString: nil) else { return }
        storage.enumerateAttribute(.vaultMarks, in: r) { value, run, _ in
            storage.addAttribute(.vaultMarks, value: VaultNoteValueBox(flip((value as? VaultNoteValueBox<[VaultNoteMark]>)?.value ?? [])), range: run)
        }
        didChangeText()
        caretMoved()
        onEdit?()
    }

    func insertDivider() {
        guard isEditable else { return }
        let line = VaultNoteText.paragraphs(storage.string as NSString, in: NSRange(location: selectedRange().location, length: 0))[0]
        if line.length > 1 {
            setSelectedRange(NSRange(location: NSMaxRange(line) - 1, length: 0))
            insertText("\n", replacementRange: selectedRange())
        }
        let at = selectedRange().location
        insertText("\n", replacementRange: selectedRange())
        set(VaultNoteBlock(type: "divider", attrs: ["depth": .number(0)]), at: at)
        set(.paragraph, at: at + 1)
        setSelectedRange(NSRange(location: at + 1, length: 0))
    }

    func toggleDone(at i: Int) {
        change(in: NSRange(location: i, length: 0)) { b in
            var b = b
            b.attrs["checked"] = .bool(!b.checked)
            b.attrs["completedAt"] = b.checked ? .number((Date().timeIntervalSince1970 * 1000).rounded()) : .null
            return b
        }
    }

    // MARK: bullets, numbers, checkboxes, rules

    private func firstLine(_ r: NSRange) -> NSRect {
        let glyph = layoutManager!.glyphIndexForCharacter(at: r.location)
        return layoutManager!.lineFragmentUsedRect(forGlyphAt: glyph, effectiveRange: nil).offsetBy(dx: textContainerOrigin.x, dy: textContainerOrigin.y)
    }

    private func box(_ r: NSRange, _ block: VaultNoteBlock) -> NSRect {
        let line = firstLine(r)
        return NSRect(x: textContainerOrigin.x + CGFloat(block.depth) * VaultNoteText.indent + 5, y: line.minY + 3, width: 14, height: 14)
    }

    override func drawBackground(in rect: NSRect) {
        super.drawBackground(in: rect)
        var numbers: [Int: Int] = [:]
        for r in VaultNoteText.paragraphs(storage.string) {
            let block = VaultNoteText.block(storage, at: r.location)
            numbers = numbers.filter { $0.key < block.depth || ($0.key == block.depth && block.type == "numbered") }
            if block.type == "numbered" { numbers[block.depth, default: 0] += 1 }
            let left = textContainerOrigin.x + CGFloat(block.depth) * VaultNoteText.indent
            let line = firstLine(r)
            guard line.minY < rect.maxY + 40 else { break }
            let color = NSColor.secondaryLabelColor
            switch block.type {
            case "bulleted":
                color.setFill()
                NSBezierPath(ovalIn: NSRect(x: left + 9, y: line.minY + 8, width: 5, height: 5)).fill()
            case "numbered":
                let text = NSAttributedString(string: "\(numbers[block.depth] ?? 1).", attributes: [.font: NSFont.monospacedDigitSystemFont(ofSize: 14, weight: .regular), .foregroundColor: color])
                text.draw(at: NSPoint(x: left + 18 - text.size().width, y: line.minY + 1))
            case "todo":
                let path = NSBezierPath(roundedRect: box(r, block).insetBy(dx: 0.75, dy: 0.75), xRadius: 4, yRadius: 4)
                path.lineWidth = 1.5
                color.set()
                if block.checked {
                    path.fill()
                    let b = box(r, block), tick = NSBezierPath()
                    tick.move(to: NSPoint(x: b.minX + 3.5, y: b.midY))
                    tick.line(to: NSPoint(x: b.minX + 6, y: b.midY + 2.5))
                    tick.line(to: NSPoint(x: b.maxX - 3.5, y: b.midY - 3))
                    tick.lineWidth = 1.5
                    NSColor.textBackgroundColor.setStroke()
                    tick.stroke()
                } else { path.stroke() }
            case "divider":
                NSColor.separatorColor.setFill()
                NSRect(x: left, y: line.midY, width: bounds.width - left, height: 1).fill()
            case "quote", "codeBlock":
                let glyphs = layoutManager!.glyphRange(forCharacterRange: NSRange(location: r.location, length: max(1, r.length - 1)), actualCharacterRange: nil)
                let whole = layoutManager!.boundingRect(forGlyphRange: glyphs, in: textContainer!).offsetBy(dx: 0, dy: textContainerOrigin.y)
                if block.type == "quote" {
                    NSColor.tertiaryLabelColor.setFill()
                    NSBezierPath(roundedRect: NSRect(x: left, y: whole.minY, width: 3, height: whole.height), xRadius: 1.5, yRadius: 1.5).fill()
                } else {
                    NSColor.labelColor.withAlphaComponent(0.06).setFill()
                    NSBezierPath(roundedRect: NSRect(x: left, y: whole.minY - 3, width: bounds.width - left, height: whole.height + 6), xRadius: 6, yRadius: 6).fill()
                }
            default: break
            }
        }
    }

    private func todo(at point: NSPoint) -> Int? {
        VaultNoteText.paragraphs(storage.string).first { r in
            let b = VaultNoteText.block(storage, at: r.location)
            return b.type == "todo" && box(r, b).insetBy(dx: -4, dy: -4).contains(point)
        }?.location
    }

    override func mouseDown(with e: NSEvent) {
        if isEditable, let i = todo(at: convert(e.locationInWindow, from: nil)) { return toggleDone(at: i) }
        super.mouseDown(with: e)
    }

    /// The checkbox is drawn, not a control: VoiceOver gets it as an action on the line the caret is in.
    override func accessibilityCustomActions() -> [NSAccessibilityCustomAction]? {
        guard isEditable, blockAtCaret.type == "todo" else { return super.accessibilityCustomActions() }
        let i = selectedRange().location
        return [NSAccessibilityCustomAction(name: blockAtCaret.checked ? "Mark as not done" : "Mark as done") { [weak self] in
            self?.toggleDone(at: i)
            return true
        }]
    }
}
#endif
