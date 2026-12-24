// Help (apps/web/src/components/views/HelpView.tsx as Folevi for Mac shows it), drawn from the live app's
// computed styles ("more.help.*", packages/design-tokens/match/app-styles/more.json): the guide's address,
// support (an email in local mode; requests and Contact support with an account), the keyboard shortcuts table
// and what the save status means.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// A computed style of the web app by id, in this scheme.
@MainActor
func moreStyle(_ id: String, _ scheme: ColorScheme) -> WebComputedStyle { WebStyles.named(id).resolve(scheme) }

/// A CSS colour variable of the web app (`--color-line`), in this scheme.
@MainActor
func moreVar(_ name: String, _ scheme: ColorScheme) -> Color {
    (WebStyles.vars[name] ?? FoleviTokens.Chrome.surfaceSunken).resolve(scheme).color
}

struct HelpScreen: View {
    let model: FrameModel
    @Environment(\.nativeChrome) private var chrome
    @Environment(\.colorScheme) private var scheme
    /// Under the iPhone's own bar, which already says "Help" in its large title.
    @Environment(\.screenUnderPhoneBar) private var underPhoneBar
    /// The width the page has (a phone's is narrower than the web's column).
    @State private var available: CGFloat = .infinity

    static let shortcuts: [(String, String)] = [
        ("Search or jump anywhere", "⌘ K"),
        newNoteShortcut,
        ("Quick add task", "⌘ ⇧ A"),
        ("Toggle sidebar", "⌘ \\"),
        ("Toggle inspector", "⌘ ⌥ I"),
        ("Tasks · Today", "⌘ ⌥ T"),
        ("Bold / italic / underline", "⌘ B / ⌘ I / ⌘ U"),
        ("Strikethrough / inline code", "⌘ ⇧ X / ⌘ E"),
        ("Highlight", "⌘ ⇧ H"),
        ("Text / Heading 1–3", "⌘ ⌥ 0 / ⌘ ⌥ 1–3"),
        ("Numbered / bulleted / to-do", "⌘ ⇧ 7 / 8 / 9"),
        ("Nest / un-nest block", "Tab / ⇧ Tab"),
        ("Move block up / down", "⌥ ⇧ ↑ / ↓"),
        ("Duplicate block", "⌘ D"),
        ("Block options", "⌘ ."),
        ("Toggle to-do or toggle block", "⌘ Enter"),
        ("Task details (due date, reminder…)", "⌘ ⇧ D"),
        ("Soft line break", "⇧ Enter"),
        ("Undo / redo", "⌘ Z / ⌘ ⇧ Z"),
    ]

    /// The Mac's own words and keys for a new note (File > New Note, ⌘N); the iPad keeps the web's.
    #if os(macOS)
    static let newNoteShortcut = ("New note", "⌘ N")
    #else
    static let newNoteShortcut = ("New document", "⌘ ⌥ N")
    #endif

    static let statuses: [(String, String)] = [
        ("Saved", "Every change has been confirmed by the server."),
        ("Saving…", "Your latest changes are on their way."),
        ("Syncing…", "Waiting for the server to confirm."),
        ("Offline", "Keep writing. Changes are stored on this device and sync when you reconnect."),
        ("Conflict", "The same block changed in two places. Both versions are kept until you choose."),
        ("Not saved", "The server rejected a change, or you need to sign in again. Open the status for details."),
    ]

    static let localStatuses: [(String, String)] = [
        ("Saved", "Every change is saved on this device. Your library's folder gets it a few seconds later."),
        ("Saving…", "Your latest changes are being saved on this device."),
        ("Syncing…", "Folevi is reading your library's folder and writing what it lacks."),
        ("Changed on another device", "The same block changed on two devices at once. The newer change shows, and the other is kept in version history, with a note on the block."),
        ("Not saved", "This device couldn't save a change. Open the status for details."),
    ]

    private var account: Bool { model.session.value?.mode != .local }
    private func s(_ id: String) -> WebComputedStyle { moreStyle("more.help.\(id)", scheme) }

    var body: some View {
        let column = s("title")
        ScrollViewReader { proxy in
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: s("support").margin.bottom) {
                    header
                    support
                    shortcuts.id(Self.shortcutsAnchor)
                    statuses
                }
                .padding(insets(column))
                // At most the web's column, and no wider than the screen (the owner, 28 November 2026: on a phone
                // the fixed column ran past both sides).
                .frame(maxWidth: Self.columnWidth(column), alignment: .topLeading)
                // (The Mac: the column starts under the page's title in the card's bar.)
                .frame(maxWidth: .infinity, alignment: MacLook.pick(.leading, .center))
            }
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { available = $0 }
            // Help > Keyboard Shortcuts opens the page at its shortcuts table (the web's /help#h-shortcuts).
            .onAppear { showShortcuts(proxy) }
            .onChange(of: model.helpAtShortcuts) { _, _ in showShortcuts(proxy) }
        }
        .accessibilityIdentifier("screen.help")
    }

    private static let shortcutsAnchor = "shortcuts"

    /// The web's column padding; under the iPhone's bar, the phone's 16 pt margin (the large title's) and a short gap
    /// under the title.
    private func insets(_ column: WebComputedStyle) -> EdgeInsets {
        #if os(macOS)
        return EdgeInsets(top: MacLook.contentTop, leading: MacLook.contentInset, bottom: max(column.padding.bottom, AiAskOverlay.clearance), trailing: MacLook.contentInset)
        #else
        return underPhoneBar ? EdgeInsets(top: 8, leading: 16, bottom: column.padding.bottom, trailing: 16) : column.padding.edgeInsets
        #endif
    }

    /// The web's column (its words' width, whatever the page's margins).
    private static func columnWidth(_ column: WebComputedStyle) -> CGFloat {
        MacLook.pick(column.width - column.padding.left - column.padding.right + 2 * MacLook.contentInset, column.width)
    }

    private func showShortcuts(_ proxy: ScrollViewProxy) {
        guard model.helpAtShortcuts else { return }
        model.helpAtShortcuts = false
        // (A turn later: the page has its size by then.)
        DispatchQueue.main.async { proxy.scrollTo(Self.shortcutsAnchor, anchor: .top) }
    }

    private var header: some View {
        let h2 = s("h2"), intro = s("intro"), link = s("link")
        let words = "The full guide lives at folevi.com/help-center. Questions or problems? Contact support below, or write to support@folevi.com. Security reports: security@folevi.com."
        // The web's balanced lines where the column has the web's width; narrower, the text wraps on its own.
        let column = s("title")
        let inner = available - insets(column).leading - insets(column).trailing
        var text = AttributedString(inner >= intro.width ? WebPrettyWrap.lines(words, style: intro.text, width: intro.width).joined(separator: "\n") : words)
        // Only the link's words open the guide (MAC-55), as links in a sentence do; the addresses open mail.
        if let r = text.range(of: "folevi.com/help-center") {
            text[r].foregroundColor = link.color.color
            text[r].underlineStyle = .single
            text[r].link = URL(string: "https://folevi.com/help-center")
        }
        for address in ["support@folevi.com", "security@folevi.com"] {
            if let r = text.range(of: address) { text[r].link = URL(string: "mailto:\(address)") }
        }
        return VStack(alignment: .leading, spacing: 0) {
            // (On the Mac the card's bar already says "Help": the page starts at its first words.)
            #if !os(macOS)
            if !underPhoneBar {
                Text("Help").webText(h2.text).lineLimit(1).foregroundStyle(h2.color.color)
            }
            #endif
            Text(text).webText(intro.text).foregroundStyle(intro.color.color)
                .tint(link.color.color)
                .frame(maxWidth: .infinity, alignment: .leading)
                .environment(\.openURL, OpenURLAction { url in
                    open(url.absoluteString)
                    return .handled
                })
        }
    }

    private var support: some View {
        let h3 = s("h3"), p = s("support.text"), button = WebStyles.named("more.help.support.button")
        let b = button.resolve(scheme)
        return VStack(alignment: .leading, spacing: 0) {
            Text(account ? "Your support requests" : "Support").webText(h3.text).lineLimit(1).foregroundStyle(h3.color.color)
            WebPrettyText(account ? "A person on the Folevi team reads every request and replies by email. Replies show here too." : "A person on the Folevi team reads every email and replies.", style: p.text)
                .foregroundStyle(p.color.color)
                .padding(.top, p.margin.top)
            if account { SupportRequestsList(frame: model).padding(.top, 12) }
            #if os(macOS)
            // The Mac's one prominent push button (a capsule at the app's control size), as in its dialogs.
            WebButton(account ? "Contact support" : "Email support", variant: .primary) { contact() }
                .padding(.top, b.margin.top)
            #else
            if MacLook.padWide {
                // (The iPad's wide layout: the Mac's.)
                WebButton(account ? "Contact support" : "Email support", variant: .primary) { contact() }
                    .padding(.top, b.margin.top)
            } else {
            Button { contact() } label: {
                Text(account ? "Contact support" : "Email support").webText(b.text).lineLimit(1).fixedSize()
                    .webElement(button)
            }
            .buttonStyle(.webHover(radius: b.radius))
            .padding(.top, b.margin.top)
            }
            #endif
        }
    }

    /// The form for an account; an email from a library.
    private func contact() {
        if account { SupportContact.show(model) } else { open("mailto:support@folevi.com") }
    }

    private var shortcuts: some View {
        let h3 = s("shortcuts.h3"), table = WebStyles.named("more.help.table"), row = s("row"), th = s("th"), td = s("td"), foot = s("footnote")
        let pitch = (s("row.last").y - row.y) / CGFloat(Self.shortcuts.count - 1)
        let hairline = max(0, pitch - row.height)
        return VStack(alignment: .leading, spacing: 0) {
            Text("Keyboard shortcuts").webText(h3.text).lineLimit(1).foregroundStyle(h3.color.color)
                .padding(.bottom, h3.margin.bottom)
            VStack(spacing: 0) {
                ForEach(Array(Self.shortcuts.enumerated()), id: \.offset) { i, item in
                    HStack(spacing: 0) {
                        Text(item.0).webText(th.text).lineLimit(1).foregroundStyle(th.color.color)
                            .padding(.leading, th.padding.left)
                        Spacer(minLength: 0)
                        HelpKbd(keys: item.1).padding(.trailing, td.padding.right)
                    }
                    .frame(height: row.height)
                    if i < Self.shortcuts.count - 1 {
                        // (The Mac's native look: no line between shortcuts, the line's room kept. The owner, 2026-11-19.)
                        Rectangle().fill(chrome != nil ? .clear : moreVar("color-line", scheme)).frame(height: hairline)
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: table.light.radius, style: .circular))
            .webBox(table)
            WebPrettyText("Type / on an empty line for every block type, [[ to link a page, and @ to mention someone or a date. Markdown shortcuts like “# ”, “- ”, “[] ” and “```” work at the start of a line.", style: foot.text)
                .foregroundStyle(foot.color.color)
                .padding(.top, foot.margin.top)
        }
    }

    private var statuses: some View {
        let h3 = s("sync.h3"), grid = s("grid")
        let items = account ? Self.statuses : Self.localStatuses
        // Two cards a row, one on a phone (under 520 pt), where two were too narrow to read.
        let perRow = available < 520 ? 1 : 2
        let pairs = stride(from: 0, to: items.count, by: perRow).map { Array(items[$0..<min($0 + perRow, items.count)]) }
        return VStack(alignment: .leading, spacing: 0) {
            Text("What the save status means").webText(h3.text).lineLimit(1).foregroundStyle(h3.color.color)
                .padding(.bottom, h3.margin.bottom)
            VStack(spacing: grid.gap) {
                ForEach(Array(pairs.enumerated()), id: \.offset) { _, pair in
                    HStack(alignment: .top, spacing: grid.gap) {
                        ForEach(pair, id: \.0) { card($0.0, $0.1) }
                        if pair.count < perRow { Color.clear.frame(maxWidth: .infinity) }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func card(_ title: String, _ text: String) -> some View {
        let style = WebStyles.named("more.help.card"), c = style.resolve(scheme), dt = s("dt"), dd = s("dd")
        return VStack(alignment: .leading, spacing: 0) {
            Text(title).webText(dt.text).lineLimit(1).foregroundStyle(dt.color.color)
            Text(text).webText(dd.text).foregroundStyle(dd.color.color).frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(c.padding.edgeInsets)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .webBox(style)
    }

    private func open(_ s: String) {
        if let url = URL(string: s) { model.host?.frameOpenExternal(url) }
    }
}

/// The help table's key cap (`<Kbd>` in a table cell).
struct HelpKbd: View {
    let keys: String
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        let style = WebStyles.named("more.help.kbd")
        let k = style.resolve(scheme)
        Text(keys).webText(k.text).lineLimit(1).fixedSize().webElement(style)
    }
}
#endif
