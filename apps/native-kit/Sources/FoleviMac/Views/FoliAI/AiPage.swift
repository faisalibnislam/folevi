// The Foli AI page (/ai, /ai/<conversation>) as the web draws it (apps/web/src/components/views/AiView.tsx,
// chat/ConversationList.tsx): your conversations on the left (New chat, search, pinned then recent, each with
// Rename, Pin, Copy, Download, Save as note and Delete), the chat on the right with its title and options. A
// new chat gets its address once you ask the first question (the tab follows). When Foli AI can't be used here
// it says why (AiUnavailable.tsx): turned off, not on the plan, or not set up on this Mac yet.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine
import FoleviScreens

struct AiPageScreen: View {
    let frame: FrameModel
    let model: FoliChatModel
    /// The conversation in the route (/ai/<id>), or nil for a new chat.
    let conversationId: String?
    @State private var history: FoliHistoryModel?
    @State private var deleting: ChatConversationRow?
    /// The page is too narrow for the conversations beside the chat: they go in a menu in the page's bar (the Mac).
    @State private var narrow = false
    @Environment(\.colorScheme) private var scheme
    /// The card's glass controls take the conversation's title and options (the Mac's native look).
    @Environment(\.cardSlot) private var slot

    var host: AiHost {
        AiHost(session: frame.session.value, frame: frame, openSettings: { [weak frame] section in frame?.host?.frameOpenSettings(section: section) })
    }

    var body: some View {
        let look = AiLook(scheme: scheme)
        Group {
            if let reason = model.caps?.unavailable, model.caps?.available == false {
                AiUnavailableView(reason: reason, host: host)
            } else {
                HStack(spacing: 0) {
                    if let history, !narrow {
                        AiConversationList(model: model, history: history, frame: frame, deleting: $deleting)
                            // (264 with its 1 pt border on the right, inside the width as CSS draws it.)
                            .padding(.trailing, 1)
                            .frame(width: look.s("ai.aside").width + AiConversationList.lead(look))
                            .overlay(alignment: .trailing) { Rectangle().fill(look.line70).frame(width: 1) }
                    }
                    VStack(spacing: 0) {
                        if slot == nil { header(look: look) }
                        AiThreadView(model: model, variant: .page, host: host)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        #if os(macOS)
        .onGeometryChange(for: Bool.self) { $0.size.width < Self.listFrom } action: { narrow = $0 }
        #endif
        .onChange(of: deleting?.id) { _, _ in if let d = deleting { deleteDialog(d) } }
        .onAppear {
            if history == nil { history = FoliHistoryModel(client: frame.client) }
            sync()
        }
        .onChange(of: conversationId) { _, _ in sync() }
        .onChange(of: model.conversationId) { _, id in
            // The first question names a new chat: its address replaces /ai in the same tab.
            if let id, id != conversationId { frame.open(.web("/ai/\(id)"), title: AiTitle.shown(model.title)) }
        }
        .onChange(of: model.title) { _, t in frame.tabs.setTitle(model.isNew ? "New chat" : AiTitle.shown(t), for: "view:ai") }
        .accessibilityIdentifier("screen.ai")
        .cardItems(key: "\(model.conversationId ?? "")|\(model.isNew)|\(model.info?.title ?? "")|\(model.info?.shared ?? false)|\(model.info?.ephemeral ?? false)|\(narrow)") { cardItems }
    }

    /// The least width of the page with the conversations beside the chat.
    static let listFrom: CGFloat = 640

    /// The conversations as a menu, where there is no room for the list.
    private func conversationEntries(_ history: FoliHistoryModel) -> [WebMenuEntry] {
        let frame = self.frame, model = self.model
        func entry(_ r: ChatConversationRow) -> WebMenuEntry {
            WebMenuEntry(.item(AiTitle.shown(r.title), checked: r.id == model.conversationId, id: "chat.\(r.id)")) { frame.open(.web("/ai/\(r.id)"), title: AiTitle.shown(r.title)) }
        }
        var out = [WebMenuEntry(.item("New chat", icon: .plus, id: "chat.new")) { frame.open(.web("/ai")); model.newChat() }]
        if !history.pinned.isEmpty { out += [.separator(1), .heading("Pinned")] + history.pinned.map(entry) }
        if !history.recent.isEmpty { out += [.separator(2), .heading("Recent")] + history.recent.prefix(20).map(entry) }
        return out
    }

    /// The conversation's options ("…") in the card's glass controls; its title is the tab's, after the card's +.
    private var cardItems: CardItems {
        var items = CardItems()
        if narrow, let history {
            items.trailing.append(.pullDown("conversations", "Conversations", symbol: "bubble.left") { conversationEntries(history) })
        }
        if !model.isNew, model.info != nil, !model.readOnly {
            let model = self.model, host = self.host
            let title = AiTitle.shown(model.info?.title ?? "")
            items.trailing.append(.more("Conversation options") {
                AiConversationMenu.entries(model: model, host: host, id: model.conversationId ?? "", title: title, shared: model.info?.shared ?? false, ephemeral: model.info?.ephemeral ?? false, includeRows: false)
            })
        }
        return items
    }

    private func sync() {
        if let id = conversationId {
            if model.conversationId != id { model.open(conversationId: id) }
        } else if !model.isNew {
            model.newChat()
        }
        frame.tabs.setTitle(model.isNew ? "New chat" : AiTitle.shown(model.title), for: "view:ai")
    }

    private func header(look: AiLook) -> some View {
        let h = look.s("ai.header")
        let title = model.isNew ? "New chat" : AiTitle.shown(model.info?.title ?? "")
        let more = look.s("ai.header.more")
        return HStack(spacing: h.gap) {
            Text(title).webText(look.text("ai.header.title")).lineLimit(1).truncationMode(.tail).foregroundStyle(look.heading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
            if !model.isNew, model.info != nil, !model.readOnly {
                WebMenuButton(width: 240, hover: more.radius, entries: { AiConversationMenu.entries(model: model, host: host, id: model.conversationId ?? "", title: title, shared: model.info?.shared ?? false, ephemeral: model.info?.ephemeral ?? false, includeRows: false) }) {
                    WebIconView(.ellipsis, size: 16).frame(width: more.width, height: more.height).foregroundStyle(more.color.color).contentShape(Rectangle())
                }
                .buttonStyle(AiHoverStyle(radius: more.radius))
                .accessibilityLabel("Conversation options")
            }
        }
        .padding(.horizontal, h.padding.left)
        .frame(height: h.height)
    }

    /// Delete this conversation? as the Mac's other dialogs show (MAC-29): over the whole window, which takes no
    /// clicks meanwhile, in the frosted dialog. Cancel is the default (Return), Escape closes it, and Delete, which
    /// can't be undone, takes a click.
    private func deleteDialog(_ row: ChatConversationRow) {
        let model = model
        let frame = frame
        FrameSheets.present(frame, onClose: { deleting = nil }) { close in
            WebSheetDialog(title: "Delete this conversation?", description: "“\(AiTitle.shown(row.title))” and everything in it will be gone for good.", close: close) {
                EmptyView()
            } footer: {
                WebSheetFooter {
                    WebSheetButton(title: "Cancel", action: close)
                        .keyboardShortcut(.defaultAction)
                    WebSheetButton(title: "Delete", danger: true) {
                        close()
                        let active = row.id == model.conversationId
                        model.remove(row.id)
                        if active { frame.open(.web("/ai")) }
                    }
                }
            }
        }
    }
}

/// A conversation's name as it is shown: without the citation marks ("[1]") of an answer that became its title.
enum AiTitle {
    static func shown(_ title: String) -> String {
        let t = title.replacing(/\s*\[(?:\d{1,2}|tasks)\]/, with: "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? "New chat" : t
    }
}

/// A conversation's menu (ConversationList.tsx and ConversationActions.tsx): Rename and Pin for a row, then
/// share (says plainly why it can't), Copy as Markdown, Download Markdown, Save as note, and Delete.
@MainActor
enum AiConversationMenu {
    static func entries(model: FoliChatModel, host: AiHost, id: String, title: String, pinned: Bool = false, shared: Bool = false, ephemeral: Bool = false, includeRows: Bool, onRename: @escaping @MainActor @Sendable () -> Void = {}, onDelete: @escaping @MainActor @Sendable () -> Void = {}) -> [WebMenuEntry] {
        var out: [WebMenuEntry] = []
        if includeRows {
            out.append(WebMenuEntry(.item("Rename", icon: .pencil, id: "rename"), action: onRename))
            out.append(WebMenuEntry(.item(pinned ? "Unpin" : "Pin", icon: pinned ? .pinOff : .pin, id: "pin")) { model.pin(id, !pinned) })
            out.append(.separator(1))
        }
        if !host.local {
            // ConversationActions.tsx shareExportItems: Stop sharing, or why it can't be shared, or Share with workspace….
            if shared {
                out.append(WebMenuEntry(.item("Stop sharing", icon: .userX, id: "share")) { setShared(host, id: id, false) })
            } else if !host.inWorkspace {
                out.append(WebMenuEntry(.item("Share with workspace", icon: .share2, description: "Personal conversations can't be shared.", id: "share"), disabled: true))
            } else if ephemeral {
                out.append(WebMenuEntry(.item("Share with workspace", icon: .share2, description: "History is off, so this one isn't kept.", id: "share"), disabled: true))
            } else {
                out.append(WebMenuEntry(.item("Share with workspace…", icon: .share2, id: "share")) {
                    guard let frame = host.frame else { return }
                    FrameDialogs.confirm(frame, title: "Share this Foli AI conversation?", description: "Members of this workspace can read \u{201C}\(title)\u{201D} but can't change it or ask in it. Someone sees it only if they can open every note it uses. Files you uploaded stay private. You can stop sharing at any time.", action: "Share", danger: false) {
                        setShared(host, id: id, true)
                    }
                })
            }
            out.append(.separator(2))
        }
        out += exportEntries(model: model, host: host, id: id, title: title, messageId: nil, saves: true)
        if includeRows {
            out.append(.separator(3))
            out.append(WebMenuEntry(.item("Delete…", icon: .trash, danger: true, id: "delete"), action: onDelete))
        }
        return out
    }

    /// ai.share: shares the conversation with the workspace, or stops sharing it, and says so.
    private static func setShared(_ host: AiHost, id: String, _ on: Bool) {
        guard let frame = host.frame else { return }
        frame.perform {
            _ = try await frame.client.command(.aiShare(conversationId: id, shared: on))
            frame.toast(on ? "Shared with the workspace" : "Stopped sharing", tone: on ? .success : .info)
        }
    }

    /// Copy as Markdown, Download Markdown and Save as note, for a conversation or one answer (`messageId`), with
    /// the web's file (ai.exportMarkdown: the server's conversationMarkdown and file name).
    static func exportEntries(model: FoliChatModel, host: AiHost, id: String, title: String, messageId: String?, saves: Bool) -> [WebMenuEntry] {
        var out = [
            WebMenuEntry(.item("Copy as Markdown", icon: .clipboardCopy, id: "copy")) {
                Task { if let r = await markdown(model: model, id: id, messageId: messageId, host: host) { AiPasteboard.copy(r.markdown); host.frame?.toast("Copied as Markdown") } }
            },
            WebMenuEntry(.item("Download Markdown", icon: .download, id: "download")) {
                Task { if let r = await markdown(model: model, id: id, messageId: messageId, host: host) { save(r.markdown, filename: r.filename) } }
            },
        ]
        if saves {
            out.append(WebMenuEntry(.item("Save as note", icon: .filePlusCorner, id: "save")) {
                if let messageId { model.saveAsNote(messageId) } else { model.saveAsNote(conversationId: id) }
            })
        }
        return out
    }

    static func markdown(model: FoliChatModel, id: String, messageId: String?, host: AiHost) async -> ChatMarkdownResult? {
        do {
            return try await model.client.command(.aiExportMarkdown(conversationId: id, messageId: messageId))
        } catch {
            host.frame?.toast((error as? LocalizedError)?.errorDescription ?? error.localizedDescription, tone: .error)
            return nil
        }
    }

    /// Download Markdown: where to keep the file, under the web's name for it.
    static func save(_ text: String, filename: String) {
        let panel = NSSavePanel()
        panel.allowedContentTypes = [UTType(filenameExtension: "md") ?? .plainText]
        panel.nameFieldStringValue = filename
        panel.choose { response in
            guard response == .OK, let url = panel.url else { return }
            try? text.write(to: url, atomically: true, encoding: .utf8)
        }
    }
}

/// The conversations (ConversationList.tsx).
struct AiConversationList: View {
    let model: FoliChatModel
    @Bindable var history: FoliHistoryModel
    let frame: FrameModel
    @Binding var deleting: ChatConversationRow?
    @State private var renaming: String?
    @State private var name = ""
    @FocusState private var renameFocused: Bool
    @Environment(\.colorScheme) private var scheme
    /// The Mac's native look (NativeChrome): a push button and the system's search field.
    @Environment(\.nativeChrome) private var chrome

    var host: AiHost { AiHost(session: frame.session.value, frame: frame, openSettings: { [weak frame] s in frame?.host?.frameOpenSettings(section: s) }) }

    /// New chat and the search well, as the web draws them.
    @ViewBuilder private func webTop(look: AiLook, new: WebComputedStyle, well: WebComputedStyle) -> some View {
        Button { frame.open(.web("/ai")); model.newChat() } label: {
            HStack(spacing: new.gap) {
                WebIconView(.plus, size: 15)
                Text("New chat").webText(new.text).lineLimit(1)
            }
            .frame(maxWidth: .infinity)
            .frame(height: new.height)
            .foregroundStyle(new.color.color)
            .webBox(WebStyles.named("ai.list.new"))
            .contentShape(Rectangle())
        }
        .buttonStyle(.webHover(radius: new.radius))
        HStack(spacing: well.gap) {
            WebIconView(.search, size: 14).foregroundStyle(look.muted)
            ZStack(alignment: .leading) {
                if history.search.isEmpty { Text("Search conversations").webText(look.text("ai.list.search.input")).lineLimit(1).foregroundStyle(look.faint) }
                TextField("", text: $history.search)
                    .textFieldStyle(.plain)
                    .font(chrome.map { WebFont.ui($0.body) } ?? Font(look.text("ai.list.search.input").ctFont))
                    .foregroundStyle(look.ink)
                    .accessibilityLabel("Search conversations")
            }
        }
        .padding(.horizontal, well.padding.left)
        .frame(height: well.height)
        .webBox(WebStyles.named("ai.list.search"))
    }

    var body: some View {
        let look = AiLook(scheme: scheme)
        let top = look.s("ai.list.top")
        let new = look.s("ai.list.new")
        let well = look.s("ai.list.search")
        let scroll = look.s("ai.list.scroll")
        VStack(spacing: 0) {
            VStack(spacing: new.margin.bottom) {
                if chrome != nil {
                    Button { frame.open(.web("/ai")); model.newChat() } label: {
                        #if os(macOS)
                        HStack(spacing: 6) {
                            WebIconView(.plus, size: 14)
                            Text("New chat").font(MacLook.Text.bodyMedium)
                        }
                        .frame(maxWidth: .infinity)
                        #else
                        Label("New chat", systemImage: "plus").frame(maxWidth: .infinity)
                        #endif
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.large)
                    NativeSearchField(placeholder: "Search conversations", text: $history.search, width: 400)
                } else {
                    webTop(look: look, new: new, well: well)
                }
            }
            .padding(top.padding.edgeInsets)
            .padding(.leading, Self.lead(look))
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    if model.caps?.history == false {
                        Text("History is off, so new conversations are deleted when you close them.").webText(.role(.subheadline)).foregroundStyle(look.muted)
                            .padding(.horizontal, 12).padding(.vertical, 8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(RoundedRectangle(cornerRadius: 10).fill(look.glassHover))
                            .padding(.bottom, 12)
                    }
                    let searching = !history.search.trimmingCharacters(in: .whitespaces).isEmpty
                    if !searching, !history.pinned.isEmpty {
                        caps("PINNED", look: look)
                        rows(history.pinned)
                        Color.clear.frame(height: 12)
                        caps("RECENT", look: look)
                    }
                    rows(history.recent)
                    if !searching, !history.shared.isEmpty {
                        Color.clear.frame(height: 12)
                        caps("SHARED WITH YOU", look: look)
                        VStack(spacing: 2) {
                            ForEach(history.shared, id: \.id) { r in
                                AiListLine(title: AiTitle.shown(r.title), trailing: r.by, active: r.id == model.conversationId) { frame.open(.web("/ai/\(r.id)"), title: AiTitle.shown(r.title)) }
                                    .foleviTooltip("Shared by \(r.by)")
                            }
                        }
                    }
                    if !searching { research(look: look) }
                    if !history.isLoading, history.isEmpty {
                        empty(searching: searching, look: look)
                    }
                }
                .padding(scroll.padding.edgeInsets)
                .padding(.leading, Self.lead(look))
            }
            .scrollIndicators(.automatic)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Conversations")
    }

    /// How far the list moves in on the Mac so New chat, the search field and the rows start under the page's title.
    static func lead(_ look: AiLook) -> CGFloat { MacLook.pick(max(0, MacLook.contentInset - look.s("ai.list.top").padding.left), 0) }

    /// ResearchList.tsx: each job opens the conversation holding its report.
    @ViewBuilder private func research(look: AiLook) -> some View {
        if !history.research.isEmpty {
            Color.clear.frame(height: 12)
            caps("RESEARCH", look: look)
            VStack(spacing: 2) {
                ForEach(history.research, id: \.id) { j in
                    AiListLine(title: j.question.isEmpty ? "Research" : j.question, detail: "\(Self.status(j.status)) · \(AiAge.text(j.at))", active: j.conversationId == model.conversationId) { frame.open(.web("/ai/\(j.conversationId)")) }
                }
            }
        } else if model.webAvailable, !history.isLoading {
            Color.clear.frame(height: 12)
            caps("RESEARCH", look: look)
            Text("Reports you start show up here. Pick Research under the box, then ask a question. It takes a few minutes.")
                .webText(.role(.subheadline)).foregroundStyle(look.muted).padding(.horizontal, 10).fixedSize(horizontal: false, vertical: true)
        }
    }

    static func status(_ s: String) -> String {
        switch s {
        case "running": "Running"
        case "done": "Ready"
        case "failed": "Didn't finish"
        case "cancelled": "Canceled"
        default: s
        }
    }

    @ViewBuilder private func caps(_ t: String, look: AiLook) -> some View {
        if chrome != nil {
            // The Mac's native look: a small heading, not capitals.
            NativeHeading(t.capitalized).padding(.horizontal, 10).padding(.bottom, 4)
        } else {
            Text(t).webText(.caps).lineLimit(1).foregroundStyle(look.faint).padding(.horizontal, 10).padding(.bottom, 4)
        }
    }

    private func rows(_ list: [ChatConversationRow]) -> some View {
        VStack(spacing: 2) {
            ForEach(list, id: \.id) { r in row(r) }
        }
    }

    private func empty(searching: Bool, look: AiLook) -> some View {
        VStack(spacing: 0) {
            WebIconView(.messageSquare, size: 18)
                .frame(width: 36, height: 36)
                .foregroundStyle(look.heading)
                .background(RoundedRectangle(cornerRadius: 6).fill(look.glassHover))
                .padding(.bottom, 12)
            Text(searching ? "No conversations match that" : "No conversations yet").webText(.role(.body, weight: 600)).foregroundStyle(look.heading).multilineTextAlignment(.center)
            if !searching {
                Text("Your conversations will show up here.").webText(WebTextStyle(size: WebTypeRole.subheadline.desktop.size, leading: (WebTypeRole.subheadline.desktop.size * 1.375).rounded(), weight: 400)).foregroundStyle(look.muted).multilineTextAlignment(.center).padding(.top, 4)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 32)
        .frame(maxWidth: .infinity)
    }

    @ViewBuilder
    private func row(_ r: ChatConversationRow) -> some View {
        let look = AiLook(scheme: scheme)
        if renaming == r.id {
            TextField("", text: $name)
                .textFieldStyle(.plain)
                .font(WebFont.interface(chrome, size: chrome?.body ?? WebTypeRole.body.desktop.size))
                .padding(.horizontal, 10)
                .frame(height: 32)
                .background(RoundedRectangle(cornerRadius: 6).fill(look.glassHover))
                .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(look.glassBorder))
                .focused($renameFocused)
                .onSubmit { finishRename(r) }
                .onKeyPress(.escape) { renaming = nil; return .handled }
                .onChange(of: renameFocused) { _, f in if !f, renaming == r.id { finishRename(r) } }
                .padding(.horizontal, 4).padding(.vertical, 2)
                .accessibilityLabel("Conversation name")
        } else {
            AiConversationRowView(row: r, active: r.id == model.conversationId, open: { frame.open(.web("/ai/\(r.id)"), title: AiTitle.shown(r.title)) }) {
                AiConversationMenu.entries(model: model, host: host, id: r.id, title: AiTitle.shown(r.title), pinned: r.pinned, shared: r.shared, includeRows: true, onRename: {
                    name = AiTitle.shown(r.title)
                    renaming = r.id
                    DispatchQueue.main.async { renameFocused = true }
                }, onDelete: { deleting = r })
            }
        }
    }

    private func finishRename(_ r: ChatConversationRow) {
        renaming = nil
        let t = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if !t.isEmpty, t != r.title { model.rename(r.id, to: t) }
    }
}

/// A row that only opens: a shared conversation (who shared it at its end) or a research job (its state under it).
struct AiListLine: View {
    let title: String
    var trailing: String?
    var detail: String?
    let active: Bool
    let open: () -> Void
    @State private var over = false
    @Environment(\.colorScheme) private var scheme

    init(title: String, trailing: String? = nil, detail: String? = nil, active: Bool, open: @escaping () -> Void) {
        self.title = title
        self.trailing = trailing
        self.detail = detail
        self.active = active
        self.open = open
    }

    var body: some View {
        let look = AiLook(scheme: scheme)
        Button(action: open) {
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 8) {
                    Text(title).webText(.role(.body, weight: active ? 600 : 400)).lineLimit(1).foregroundStyle(active || over ? look.heading : look.ink.opacity(0.9))
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if let trailing { Text(trailing).webText(.role(.footnote)).lineLimit(1).foregroundStyle(look.faint).frame(maxWidth: 90, alignment: .trailing) }
                }
                if let detail { Text(detail).webText(.role(.footnote)).lineLimit(1).foregroundStyle(look.faint) }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 7)
            .background(RoundedRectangle(cornerRadius: 6).fill(active || over ? look.glassHover : .clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { over = $0 }
        .accessibilityAddTraits(active ? .isSelected : [])
    }
}

struct AiConversationRowView: View {
    let row: ChatConversationRow
    let active: Bool
    let open: () -> Void
    let menu: @MainActor () -> [WebMenuEntry]
    @State private var over = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    var body: some View {
        let look = AiLook(scheme: scheme)
        let s = look.s("ai.row.active")
        let more = look.s("ai.row.more")
        ZStack(alignment: .trailing) {
            Button(action: open) {
                HStack(spacing: s.gap) {
                    Text(AiTitle.shown(row.title))
                        .webText(WebTextStyle(size: s.fontSize, leading: s.lineHeight ?? 20, weight: active ? 600 : 400, letterSpacing: s.letterSpacing))
                        .lineLimit(1).truncationMode(.tail)
                        .foregroundStyle(active || over ? look.heading : look.ink.opacity(0.9))
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if row.shared { WebIconView(.users, size: 12).foregroundStyle(look.faint).foleviTooltip("Shared with the workspace") }
                    // The date and the "…" button share one slot, always as wide as the button (MAC-59): the date
                    // fades out and the button in, and the title never re-truncates or moves under the pointer.
                    Text(AiAge.text(row.lastMessageAt)).webText(look.text("ai.row.age")).lineLimit(1).foregroundStyle(look.faint)
                        .opacity(over ? 0 : 1)
                        .frame(minWidth: Self.slot(more) - (s.padding.right - 4), alignment: .trailing)
                }
                .padding(.leading, s.padding.left)
                .padding(.trailing, s.padding.right)
                .frame(height: s.height)
                .background {
                    if chrome != nil {
                        // The Mac's native look: the list's rounded selection and hover.
                        NativeRowHighlight(selected: active, hovered: over)
                    } else if active {
                        Color.clear.webBox(WebStyles.named("ai.row.active"))
                    } else if over {
                        RoundedRectangle(cornerRadius: s.radius).fill(look.glassHover)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.webPlain)
            .webContextMenu(menu)
            .accessibilityLabel(AiTitle.shown(row.title))
            .accessibilityValue(AiAge.text(row.lastMessageAt))
            .accessibilityAddTraits(active ? [.isSelected] : [])
            // (Always there for VoiceOver, its own element; drawn only under the pointer.)
            WebMenuButton(width: 240, hover: more.radius, entries: menu) {
                WebIconView(.ellipsis, size: 14).frame(width: more.width, height: more.height).foregroundStyle(more.color.color).contentShape(Rectangle())
            }
            .buttonStyle(AiHoverStyle(radius: more.radius, hover: "glass-active"))
            .padding(.trailing, 4)
            .opacity(over ? 1 : 0)
            .allowsHitTesting(over)
            .foleviTooltip("Conversation options")
            .accessibilityLabel("Options for \(AiTitle.shown(row.title))")
        }
        .animation(.easeOut(duration: 0.12), value: over)
        .onHover { over = $0 }
        .accessibilityElement(children: .contain)
    }

    /// The trailing slot: the "…" button and its 4 pt from the edge.
    static func slot(_ more: WebComputedStyle) -> CGFloat { more.width + 4 }
}

/// Foli AI can't be used here (AiUnavailable.tsx): why, and where to change it. Never a price or a plan in
/// local mode; the plans link only where buying is allowed.
struct AiUnavailableView: View {
    let reason: String
    let host: AiHost
    var compact = false
    @Environment(\.colorScheme) private var scheme

    static let includes = "answers from your notes with links, writing help, an agent that tidies up and edits notes (always showing changes first), study tools and research"

    static func copy(_ reason: String, local: Bool, purchases: Bool) -> (title: String, body: String, link: (label: String, section: String)?) {
        switch reason {
        case "off":
            return ("Foli AI is turned off", "You turned Foli AI off, so nothing is sent to Foli AI. Turn it on again in Settings > Foli AI.", ("Open Foli AI settings", "ai"))
        case "setup":
            return ("Set up Foli AI on this Mac", "Turn on Apple Intelligence, or add your own OpenAI, Anthropic or Google key. Your notes go straight from this Mac to the model, never through Folevi.", ("Open Foli AI settings", "ai"))
        case "workspacePlan":
            return ("Foli AI is turned off in this workspace", "Nothing in this workspace is sent to an AI model. A workspace owner or admin can turn Foli AI on in the workspace's Privacy settings.", nil)
        default:
            if local { return copy("setup", local: true, purchases: false) }
            return ("Foli AI isn't available here", "Nothing here is sent to an AI model. Foli AI is on every plan: \(includes).", ("Open Foli AI settings", "ai"))
        }
    }

    var body: some View {
        let look = AiLook(scheme: scheme)
        let c = Self.copy(reason, local: host.local, purchases: host.purchases)
        VStack(spacing: 0) {
            AiMarkGlyph(size: 28)
            Text(c.title).webText(.display(.title1)).foregroundStyle(look.heading).multilineTextAlignment(.center).padding(.top, 16)
            Text(c.body).webText(.role(.body)).foregroundStyle(look.muted).multilineTextAlignment(.center).padding(.top, 8)
            if let link = c.link {
                WebButton(link.label, variant: .secondary) { host.openSettings(link.section) }.padding(.top, 24)
            }
        }
        .frame(maxWidth: 448)
        .padding(.horizontal, 24)
        .padding(.vertical, 96)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .accessibilityIdentifier("ai-unavailable")
    }
}
#endif
