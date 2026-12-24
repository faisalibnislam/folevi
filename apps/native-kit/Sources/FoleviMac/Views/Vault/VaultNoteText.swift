// A Vault note's document (components/vault/NoteEditor.tsx: text blocks and marks, sealed whole) as attributed text and
// back. Each paragraph carries its block, whatever its attributes, and each run its marks, so what this editor doesn't
// draw is still saved as it came. A line break inside a block is U+2028. The text always ends with one more line break
// than the document has, so that every block, the last and the empty ones too, has a character to live on.
#if os(macOS)
import AppKit
import FoleviDesign
import FoleviEngine

struct VaultNoteBlock: Hashable {
    var type: String
    var attrs: [String: JSONValue]

    static let paragraph = VaultNoteBlock(type: "paragraph", attrs: ["depth": .number(0)])
    static let listTypes: Set<String> = ["bulleted", "numbered", "todo"]

    var isList: Bool { Self.listTypes.contains(type) }
    var isCode: Bool { type == "codeBlock" }
    var depth: Int { if case .number(let n)? = attrs["depth"] { return max(0, Int(n)) }; return 0 }
    var level: Int { if case .number(let n)? = attrs["level"] { return Int(n) }; return 1 }
    var checked: Bool { attrs["checked"] == .bool(true) }

    /// This block turned into another kind: its place (id, depth) stays, the rest is the new kind's own.
    func turned(into type: String, _ extra: [String: JSONValue] = [:]) -> VaultNoteBlock {
        var a: [String: JSONValue] = ["depth": attrs["depth"] ?? .number(0)]
        if let id = attrs["id"] { a["id"] = id }
        return VaultNoteBlock(type: type, attrs: a.merging(extra) { $1 })
    }

    /// The block a new line after this one starts as.
    var next: VaultNoteBlock {
        switch type {
        case "bulleted", "numbered", "quote": return VaultNoteBlock(type: type, attrs: attrs.filter { $0.key != "id" })
        case "todo": return VaultNoteBlock(type: type, attrs: ["depth": .number(Double(depth)), "checked": .bool(false)])
        default: return VaultNoteBlock(type: "paragraph", attrs: ["depth": .number(Double(depth))])
        }
    }
}

struct VaultNoteMark: Hashable {
    var type: String
    var attrs: [String: JSONValue]?
}

/// (Attribute values must be objects that compare: a class around the value.)
final class VaultNoteValueBox<T: Hashable>: NSObject {
    let value: T
    init(_ value: T) { self.value = value }
    override func isEqual(_ object: Any?) -> Bool { (object as? Self)?.value == value }
    override var hash: Int { value.hashValue }
}

extension NSAttributedString.Key {
    static let vaultBlock = NSAttributedString.Key("folevi.vault.block")
    static let vaultMarks = NSAttributedString.Key("folevi.vault.marks")
}

enum VaultNoteText {
    static let lineBreak = "\u{2028}"

    // MARK: the document as text

    static func attributed(_ json: String) -> NSMutableAttributedString {
        let out = NSMutableAttributedString()
        guard let doc = try? JSONDecoder().decode(JSONValue.self, from: Data(json.utf8)), case .array(let blocks)? = doc["content"], !blocks.isEmpty else {
            out.append(NSAttributedString(string: "\n", attributes: [.vaultBlock: VaultNoteValueBox(VaultNoteBlock.paragraph)]))
            return out
        }
        for b in blocks {
            let block = VaultNoteBlock(type: string(b["type"]) ?? "paragraph", attrs: object(b["attrs"]) ?? [:])
            let box = VaultNoteValueBox(block)
            if case .array(let content)? = b["content"] {
                for n in content {
                    let text = string(n["type"]) == "hardBreak" ? lineBreak : (string(n["text"]) ?? "").replacingOccurrences(of: "\n", with: lineBreak)
                    out.append(NSAttributedString(string: text, attributes: [.vaultBlock: box, .vaultMarks: VaultNoteValueBox(marks(n["marks"]))]))
                }
            }
            out.append(NSAttributedString(string: "\n", attributes: [.vaultBlock: box]))
        }
        return out
    }

    // MARK: the text as a document

    static func json(_ text: NSAttributedString) -> String {
        var ids = Set<String>()
        var blocks: [JSONValue] = []
        for range in paragraphs(text.string) {
            var block = self.block(text, at: range.location)
            // A split line keeps the id once; the web's editor gives the other one its own.
            if let id = string(block.attrs["id"]), !ids.insert(id).inserted { block.attrs["id"] = nil }
            let words = NSRange(location: range.location, length: range.length - 1)
            var content: [JSONValue] = []
            if words.length > 0, block.type != "divider" {
                text.enumerateAttribute(.vaultMarks, in: words) { value, r, _ in
                    let marks = (value as? VaultNoteValueBox<[VaultNoteMark]>)?.value ?? []
                    let run = (text.string as NSString).substring(with: r)
                    if block.isCode { return content.append(node(run.replacingOccurrences(of: lineBreak, with: "\n"), [])) }
                    for (i, part) in run.components(separatedBy: lineBreak).enumerated() {
                        if i > 0 { content.append(.object(["type": .string("hardBreak")])) }
                        if !part.isEmpty { content.append(node(part, marks)) }
                    }
                }
            }
            var o: [String: JSONValue] = ["type": .string(block.type)]
            if !block.attrs.isEmpty { o["attrs"] = .object(block.attrs) }
            if !content.isEmpty { o["content"] = .array(joined(content)) }
            blocks.append(.object(o))
        }
        let doc = JSONValue.object(["type": .string("doc"), "content": .array(blocks)])
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return (try? encoder.encode(doc)).map { String(decoding: $0, as: UTF8.self) } ?? ""
    }

    /// Runs beside each other with the same marks are one text node, as ProseMirror keeps them.
    private static func joined(_ content: [JSONValue]) -> [JSONValue] {
        content.reduce(into: []) { out, n in
            if let last = out.last, let a = string(last["text"]), let b = string(n["text"]), last["marks"] == n["marks"], case .object(var o) = last {
                o["text"] = .string(a + b)
                out[out.count - 1] = .object(o)
            } else { out.append(n) }
        }
    }

    private static func node(_ text: String, _ marks: [VaultNoteMark]) -> JSONValue {
        var o: [String: JSONValue] = ["type": .string("text"), "text": .string(text)]
        if !marks.isEmpty {
            o["marks"] = .array(marks.map { m in
                var x: [String: JSONValue] = ["type": .string(m.type)]
                if let a = m.attrs { x["attrs"] = .object(a) }
                return .object(x)
            })
        }
        return .object(o)
    }

    private static func string(_ v: JSONValue?) -> String? { if case .string(let s)? = v { return s }; return nil }
    private static func object(_ v: JSONValue?) -> [String: JSONValue]? { if case .object(let o)? = v { return o }; return nil }
    private static func marks(_ v: JSONValue?) -> [VaultNoteMark] {
        guard case .array(let a)? = v else { return [] }
        return a.compactMap { m in string(m["type"]).map { VaultNoteMark(type: $0, attrs: object(m["attrs"])) } }
    }

    // MARK: reading the text

    static func paragraphs(_ s: String) -> [NSRange] { paragraphs(s as NSString, in: NSRange(location: 0, length: (s as NSString).length)) }

    /// Every paragraph that `range` touches, line break included.
    static func paragraphs(_ s: NSString, in range: NSRange) -> [NSRange] {
        var out: [NSRange] = []
        guard s.length > 0 else { return out }
        var at = lineRange(s, min(range.location, s.length - 1)).location
        repeat {
            let r = lineRange(s, at)
            out.append(r)
            at = NSMaxRange(r)
        } while at < min(NSMaxRange(range), s.length)
        return out
    }

    /// (NSString's own paragraphRange ends at U+2029 too, and lineRange at U+2028: only "\n" ends a block here.)
    private static func lineRange(_ s: NSString, _ at: Int) -> NSRange {
        let before = s.range(of: "\n", options: .backwards, range: NSRange(location: 0, length: at))
        let start = before.location == NSNotFound ? 0 : before.location + 1
        let end = s.range(of: "\n", range: NSRange(location: at, length: s.length - at))
        return NSRange(location: start, length: (end.location == NSNotFound ? s.length : end.location + 1) - start)
    }

    static func block(_ text: NSAttributedString, at i: Int) -> VaultNoteBlock {
        guard i < text.length else { return .paragraph }
        return (text.attribute(.vaultBlock, at: i, effectiveRange: nil) as? VaultNoteValueBox<VaultNoteBlock>)?.value ?? .paragraph
    }

    static func marks(_ text: NSAttributedString, at i: Int) -> [VaultNoteMark] {
        guard i >= 0, i < text.length else { return [] }
        return (text.attribute(.vaultMarks, at: i, effectiveRange: nil) as? VaultNoteValueBox<[VaultNoteMark]>)?.value ?? []
    }

    // MARK: how it looks

    static let indent: CGFloat = 24

    static func look(_ block: VaultNoteBlock, _ marks: [VaultNoteMark]) -> [NSAttributedString.Key: Any] {
        let has = { (t: String) in marks.contains { $0.type == t } }
        let heading = block.type == "heading"
        let size: CGFloat = heading ? [1: 22, 2: 18][block.level] ?? 16 : block.isCode ? 13 : 15
        let mono = block.isCode || has("code")
        // (The faces every other note is written in: Spectral headings, Instrument Sans text, JetBrains Mono code.)
        let font = font(mono ? .mono : heading ? .display : .sans, size: mono && !block.isCode ? size - 1 : size, weight: heading || has("bold") ? 600 : 400, italic: has("italic"))
        let p = NSMutableParagraphStyle()
        let left = CGFloat(block.depth) * indent + (block.isList ? indent : block.type == "quote" || block.isCode ? 14 : 0)
        p.firstLineHeadIndent = left
        p.headIndent = left
        p.lineSpacing = 2
        p.paragraphSpacing = block.isList ? 3 : 7
        p.paragraphSpacingBefore = heading ? 6 : 0
        let done = block.type == "todo" && block.checked
        var a: [NSAttributedString.Key: Any] = [.font: font, .paragraphStyle: p, .foregroundColor: done || block.type == "quote" ? NSColor.secondaryLabelColor : NSColor.labelColor]
        if has("underline") { a[.underlineStyle] = NSUnderlineStyle.single.rawValue }
        if has("strike") || done { a[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
        if has("code"), !block.isCode { a[.backgroundColor] = NSColor.quaternaryLabelColor }
        for m in marks {
            let value = string(m.attrs?["value"]) ?? ""
            if m.type == "textColor" { a[.foregroundColor] = ["muted": NSColor.secondaryLabelColor, "moss": .systemGreen, "marigold": .systemOrange, "plum": .systemPurple, "coral": .systemRed][value] ?? .controlAccentColor }
            if m.type == "highlight" { a[.backgroundColor] = (["green": NSColor.systemGreen, "blue": .systemBlue, "pink": .systemPink][value] ?? .systemYellow).withAlphaComponent(0.35) }
        }
        return a
    }

    /// A note's font. Instrument Sans and JetBrains Mono have no italic of their own here, so theirs is slanted, as a
    /// browser slants them.
    static func font(_ family: WebFontFamily, size: CGFloat, weight: CGFloat, italic: Bool) -> NSFont {
        let base = WebFont.nsFont(family, size: size, weight: weight, italic: italic)
        guard italic, family != .display else { return base }
        var slant = CGAffineTransform(a: 1, b: 0, c: 0.25, d: 1, tx: 0, ty: 0)
        return CTFontCreateCopyWithAttributes(base as CTFont, 0, &slant, nil) as NSFont
    }

    /// Makes the paragraphs `range` touches whole (one block each, a divider with words in it a paragraph) and drawn
    /// as what they are.
    static func dress(_ text: NSMutableAttributedString, in range: NSRange) {
        let s = text.string as NSString
        for r in paragraphs(s, in: range) {
            var block = self.block(text, at: r.location)
            if block.type == "divider", r.length > 1 { block = block.turned(into: "paragraph") }
            let box = VaultNoteValueBox(block)
            text.enumerateAttribute(.vaultMarks, in: r) { value, run, _ in
                let marks = block.isCode ? [] : (value as? VaultNoteValueBox<[VaultNoteMark]>)?.value ?? []
                var a = look(block, marks)
                a[.vaultBlock] = box
                a[.vaultMarks] = VaultNoteValueBox(marks)
                text.setAttributes(a, range: run)
            }
        }
    }
}
#endif
