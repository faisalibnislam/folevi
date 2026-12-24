// One Foli AI conversation as the web draws it (apps/web/src/components/ai/chat/ChatThread.tsx): the messages
// (or Meet Foli AI and its suggestions while it's new), following the answer as it streams unless you scroll up
// to read ("Jump to latest" brings you back), and the dock: what Foli AI reads (chips, Add), the box that grows
// from two lines to six (Return sends, Shift-Return a new line), Send, and the footnote. The AI page and the
// floating chat both use it (`variant`); FoliChatModel (FoleviScreens) talks to the engine.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

enum AiVariant { case page, floating }

typealias AiFollow = AiScrollFollow

/// The window's facts the chat needs from the frame: the session (mode, place, purchases) and what to open.
@MainActor
struct AiHost {
    var session: SessionValue?
    /// The window's frame, for its dialogs (Share this conversation?).
    var frame: FrameModel? = nil
    var openSettings: (String) -> Void = { _ in }
    var openPolicy: () -> Void = { NSWorkspace.shared.open(URL(string: "https://folevi.com/ai-policy")!) }
    var local: Bool { session?.mode == .local }
    var purchases: Bool { session?.capabilities.purchases ?? false }
    /// "All notes" in Personal, "Workspace" in a workspace (ContextChips.tsx).
    var whole: String { (session?.space ?? "personal") == "personal" ? "All notes" : "Workspace" }
    /// The place is a team workspace (Personal conversations can't be shared).
    var inWorkspace: Bool { session.flatMap { s in s.spaces.first { $0.id == s.space } }?.kind == .workspace }
}

struct AiThreadView: View {
    @Bindable var model: FoliChatModel
    let variant: AiVariant
    let host: AiHost
    var autoFocus = true
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome
    @State private var following = true
    @State private var behind = false
    /// The thread is scrolled to its end (no fade over the dock then).
    @State private var atEnd = true
    @FocusState private var focused: Bool

    private var page: Bool { variant == .page }

    var body: some View {
        let look = AiLook(scheme: scheme)
        VStack(spacing: 0) {
            ZStack(alignment: .bottom) {
                scroller(look: look)
                if behind {
                    Button { jump() } label: {
                        HStack(spacing: 6) {
                            WebIconView(.arrowDown, size: 14)
                            Text("Jump to latest").webText(.role(.subheadline, weight: 500)).lineLimit(1)
                        }
                        .padding(.horizontal, 12).frame(height: 32)
                        .foregroundStyle(look.heading)
                        .background(RoundedRectangle(cornerRadius: 10, style: .circular).fill(look.color("color-surface-raised")).nativeShadow(.floating))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .circular).strokeBorder(Color.black.opacity(0.12), lineWidth: 0.5))
                    }
                    .buttonStyle(.webHover(radius: 10))
                    .padding(.bottom, 12)
                    .transition(.opacity)
                }
            }
            if !model.readOnly { dock(look: look) }
        }
        // (On an iPad without a hardware keyboard the cursor waits for a tap: the on-screen one would cover half the screen.)
        .onAppear { if autoFocus && HardwareKeyboard.shared.connected { DispatchQueue.main.async { focused = true } } }
        .onReceive(NotificationCenter.default.publisher(for: AiThreadView.focusComposer)) { _ in focused = true }
    }

    /// ⌘J on the AI page: the box takes the keys (the web's AI_FOCUS_EVENT).
    static let focusComposer = FrameModel.focusAiComposer

    // MARK: the thread

    @State private var scrollProxy: ScrollViewProxy?

    private func scroller(look: AiLook) -> some View {
        let t = look.s(page ? "ai.thread" : "ai.panel.thread")
        // Once the unread indicator is visible, no per-word observation is needed in the scroll container.
        let streamLength = following || behind ? 0 : (model.streamingMessage.flatMap { model.answer($0.id)?.shownText.utf8.count } ?? 0)
        return ScrollViewReader { proxy in
            ScrollView {
                // (The Mac's native look: a question and its answer sit closer, as one exchange.)
                VStack(alignment: .leading, spacing: chrome == nil ? 20 : 12) {
                    content(look: look)
                    Color.clear.frame(height: 0).id("end")
                }
                .frame(maxWidth: page ? 768 : .infinity, alignment: .leading)
                .frame(maxWidth: .infinity)
                .padding(t.padding.edgeInsets)
            }
            .scrollIndicators(.automatic)
            // A new chat reads from its top (the welcome); a conversation from its end.
            .defaultScrollAnchor(.top, for: .alignment)
            .defaultScrollAnchor(model.isEmpty ? .top : .bottom, for: .initialOffset)
            // While the welcome shows, the box under it settling its height keeps the top where it is; while the
            // answer is followed, its growth keeps the end in view (the one mechanism that follows it, MAC-30), and
            // once you've scrolled up to read, what you read stays put.
            .defaultScrollAnchor(model.isEmpty || !following ? .top : .bottom, for: .sizeChanges)
            // The reading includes the content's height: once the anchor has let the end slip (a long chunk on a busy
            // machine), growth alone changes neither the offset nor atEnd, and the catch-up below must still run.
            .onScrollGeometryChange(for: AiFollow.Reading.self) { g in
                AiFollow.Reading(offset: g.contentOffset.y, atEnd: g.contentSize.height - g.contentOffset.y - g.containerSize.height < 56, height: g.contentSize.height)
            } action: { old, new in
                following = AiFollow.following(following, old: old, new: new)
                atEnd = new.atEnd
                if new.atEnd { behind = false }
                // (A chunk taller than the anchor kept up with: catch up, without animating each tick.)
                if following, !model.isEmpty, !new.atEnd, new.offset >= old.offset { proxy.scrollTo("end", anchor: .bottom) }
            }
            // The page's welcome (and anything long) fades where it runs under the dock, not cut mid-line (MAC-60).
            .mask {
                VStack(spacing: 0) {
                    Color.black
                    LinearGradient(colors: [.black, .black.opacity(atEnd ? 1 : 0)], startPoint: .top, endPoint: .bottom).frame(height: 28)
                }
            }
            .onChange(of: model.messages.count + (model.shownPending == nil ? 0 : 1)) { _, _ in
                guard !model.isEmpty else { return }
                following = true
                behind = false
                withAnimation(.easeOut(duration: 0.25)) { proxy.scrollTo("end", anchor: .bottom) }
            }
            .onChange(of: streamLength) { _, _ in
                // Following: the bottom anchor keeps the end in view. Reading higher up: offer the way back.
                if !following { behind = true }
            }
            .onAppear {
                scrollProxy = proxy
                if !model.isEmpty { proxy.scrollTo("end", anchor: .bottom) }
            }
        }
    }

    private func jump() {
        following = true
        behind = false
        withAnimation(.easeOut(duration: 0.25)) { scrollProxy?.scrollTo("end", anchor: .bottom) }
    }

    @ViewBuilder
    private func content(look: AiLook) -> some View {
        if model.isLoading {
            HStack(spacing: 8) {
                WebSpinner()
                Text("Loading the conversation…").webText(.role(.subheadline)).foregroundStyle(look.muted)
            }
            .padding(.horizontal, 4)
        }
        if model.isMissing {
            Text("This conversation isn't here anymore. Ask something to start a new one.").webText(.role(.body)).foregroundStyle(look.muted).padding(.horizontal, 4)
        }
        if model.isEmpty, !model.isLoading {
            if page { AiPageIntro(model: model, host: host) } else { AiFloatingIntro(model: model, host: host) }
        }
        if let by = model.sharedBy {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                WebIconView(.users, size: 14)
                Text("Shared by **\(by)**. You can read it, but only they can ask in it.").webText(.role(.subheadline)).fixedSize(horizontal: false, vertical: true)
            }
            .foregroundStyle(look.muted)
            .padding(.horizontal, 12).padding(.vertical, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 10).fill(look.glassHover))
        }
        let messages = model.messages
        let lastUser = model.lastUserMessageId
        ForEach(Array(messages.enumerated()), id: \.element.id) { i, m in
            if m.role == .user {
                AiUserMessage(text: m.text, files: m.attachments, onEdit: m.id == lastUser && model.conversationId != nil && !model.readOnly ? { text in
                    model.edit(m)
                    model.draft = text
                    model.send()
                } : nil, disabled: model.isWorking)
            } else {
                AiAssistantMessage(model: model, message: m, last: i == messages.count - 1 && !model.readOnly, purchases: host.purchases, export: model.readOnly ? nil : { [model, host] messageId, saves in
                    AnyView(AiExportButton {
                        AiConversationMenu.exportEntries(model: model, host: host, id: model.conversationId ?? "", title: model.title, messageId: messageId, saves: saves)
                    })
                }, onBilling: { host.openSettings("billing") })
            }
        }
        if let p = model.shownPending {
            AiUserMessage(text: p.text)
            HStack(spacing: 8) {
                WebSpinner()
                Text("Thinking…").webText(.role(.subheadline)).foregroundStyle(look.muted)
            }
            .padding(.horizontal, 4)
        }
        if let problem = model.problemError {
            AiProblemNotice(problem: AiProblem(problem), purchases: host.purchases) { host.openSettings("billing") }
        } else if let text = model.problem {
            AiProblemNotice(problem: AiProblem(message: text))
        }
    }

    // MARK: the dock

    private func dock(look: AiLook) -> some View {
        let d = look.s(page ? "ai.dock" : "ai.panel.dock")
        return VStack(alignment: .leading, spacing: 0) {
            if let c = model.caps?.credits, c.included, c.low { AiCreditsNote(credits: c, purchases: host.purchases) { host.openSettings("billing") }.padding(.bottom, 8) }
            AiContextChips(model: model, host: host)
                .padding(.horizontal, 2)
                .padding(.bottom, 8)
            AiComposer(model: model, variant: variant, focused: $focused)
            footnote(look: look)
        }
        .frame(maxWidth: page ? 768 : .infinity, alignment: .leading)
        .frame(maxWidth: .infinity)
        .padding(d.padding.edgeInsets)
        .overlay(alignment: .top) { if !page { Rectangle().fill(look.line70).frame(height: 1) } }
    }

    private func footnote(look: AiLook) -> some View {
        let f = look.s(page ? "ai.footnote" : "ai.panel.footnote")
        var notes: [String] = []
        if model.webOn || model.effectiveMode == .research { notes.append("Web searches go through Google Search.") }
        if model.info?.ephemeral == true { notes.append("History is off: this conversation is deleted when you close it.") }
        var text = AttributedString("Foli AI can make mistakes." + (notes.isEmpty ? "" : " " + notes.joined(separator: " ")) + " ")
        var link = AttributedString("AI policy")
        link.underlineStyle = .single
        link.link = URL(string: "https://folevi.com/ai-policy")
        text += link
        return Text(text)
            .webText(f.text)
            .foregroundStyle(f.color.color)
            .tint(f.color.color)
            .padding(.horizontal, f.padding.left)
            .padding(.top, f.margin.top)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The credits note when they run low (AiCredits.tsx AiCreditsNote): account mode only.
struct AiCreditsNote: View {
    let credits: ChatCredits
    var purchases = false
    var onBilling: () -> Void = {}
    @Environment(\.colorScheme) private var scheme

    static func count(_ n: Int) -> String { "\(n.formatted()) AI \(n == 1 ? "credit" : "credits")" }

    var body: some View {
        let look = AiLook(scheme: scheme)
        let ws = credits.seat ? " in this workspace" : ""
        let left = credits.available > 0 ? "\(Self.count(credits.available)) left\(ws)." : "No AI credits left\(ws)."
        let date = credits.resetsAt.map { Date(timeIntervalSince1970: $0 / 1000).formatted(.dateTime.month(.abbreviated).day()) }
        let when = date.map { credits.trialing ? "Your trial ends on \($0)." : "Resets \($0)." } ?? ""
        HStack(spacing: 12) {
            Text("\(left) \(when)").webText(.role(.subheadline)).foregroundStyle(look.muted).frame(maxWidth: .infinity, alignment: .leading)
            if purchases, credits.canBuy || !credits.seat {
                WebButton(credits.canBuy ? "Buy more" : "Upgrade", variant: .secondary, size: .sm, action: onBilling)
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
        .background(RoundedRectangle(cornerRadius: 10).fill(look.glassHover))
    }
}

// MARK: Meet Foli AI

/// The AI page's welcome (ChatThread.tsx, variant "page"): the mark, Meet Foli AI, what it does, Try asking.
struct AiPageIntro: View {
    let model: FoliChatModel
    let host: AiHost
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let look = AiLook(scheme: scheme)
        let intro = look.s("ai.intro")
        VStack(alignment: .leading, spacing: 0) {
            AiMarkGlyph(size: 28)
            Text("Foli AI").webText(look.text("ai.intro.title")).lineLimit(1).foregroundStyle(look.heading).padding(.top, look.s("ai.intro.title").margin.top)
            AiIntroBody(model: model, host: host, lead: "ai.intro.lead", list: "ai.intro.list", item: "ai.intro.item")
            if model.effectiveMode == .research {
                Text("Research searches the web and your notes, then writes a report with sources. It takes a few minutes.").webText(.role(.body)).foregroundStyle(look.muted).padding(.top, 12)
            }
            AiTryAsking(style: "ai.intro.try")
            AiFlow(spacing: look.s("ai.intro.suggestions").gap) {
                ForEach(AiSuggestions.list(model), id: \.self) { s in
                    AiSuggestionButton(text: s, style: "ai.intro.suggestion") { model.send(s) }
                }
            }
        }
        .padding(.top, intro.padding.top)
        .frame(maxWidth: intro.width, alignment: .leading)
        .frame(maxWidth: .infinity)
    }
}

/// The floating chat's welcome (variant "floating").
struct AiFloatingIntro: View {
    let model: FoliChatModel
    let host: AiHost
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    var body: some View {
        let look = AiLook(scheme: scheme)
        VStack(alignment: .leading, spacing: 0) {
            // (The Mac: the chat's own header right above says "Foli AI" with the flower.)
            if MacLook.pick(chrome == nil, true) {
                HStack(spacing: look.s("ai.panel.intro.title").gap) {
                    AiMarkGlyph(size: 16)
                    Text("Foli AI").webText(look.text("ai.panel.intro.title")).lineLimit(1).foregroundStyle(look.heading)
                }
            }
            AiIntroBody(model: model, host: host, lead: "ai.panel.intro.lead", list: "ai.panel.intro.list", item: "ai.panel.intro.item")
            AiTryAsking(style: "ai.panel.try")
            VStack(alignment: .leading, spacing: look.s("ai.panel.suggestions").gap) {
                ForEach(AiSuggestions.list(model), id: \.self) { s in
                    AiSuggestionButton(text: s, style: "ai.panel.suggestion") { model.send(s) }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// "Try asking" with the small mark (`mb-2.5 mt-6` on the page, `mt-5` in the floating chat).
struct AiTryAsking: View {
    let style: String
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let s = AiLook(scheme: scheme).s(style)
        HStack(spacing: s.gap) {
            AiMarkGlyph(size: 13)
            Text("Try asking").webText(s.text).lineLimit(1).foregroundStyle(s.color.color)
        }
        .padding(.top, s.margin.top)
        .padding(.bottom, s.margin.bottom)
    }
}

enum AiSuggestions {
    @MainActor
    static func list(_ model: FoliChatModel) -> [String] { model.suggestions }
}

/// What Foli AI does here (AiIntro.tsx AiIntroBody): the lead for this place and three points; in local mode
/// the model goes straight from the Mac and nothing is said about credits.
struct AiIntroBody: View {
    let model: FoliChatModel
    let host: AiHost
    let lead: String
    let list: String
    let item: String
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let look = AiLook(scheme: scheme)
        let l = look.s(lead), ul = look.s(list), li = look.s(item)
        let folder = model.context.first?.kind == .folder
        let workspace = (host.session?.space ?? "personal") != "personal"
        let leadText = folder ? "Here Foli AI answers from the notes in this folder, with links to the notes it used."
            : workspace ? "Ask Foli AI about this workspace's notes. Answers only use notes you can open, and link to them. Ask it to tidy up or edit notes, and it shows the changes for you to approve first."
            : "Ask Foli AI about your notes, or for a summary or a first draft. Answers link to the notes they come from. Ask it to tidy up or edit notes, and it shows the changes for you to approve first."
        VStack(alignment: .leading, spacing: 0) {
            AiPrettyText(text: leadText, style: l.text).foregroundStyle(l.color.color).padding(.top, l.margin.top)
            VStack(alignment: .leading, spacing: li.margin.bottom) {
                bullet("Foli AI never changes a note without showing you the change first.", li)
                if host.local {
                    bullet("What you ask, and the notes it needs, go straight from this \(ThisDevice.noun) to the model you chose, never through Folevi. Nothing is sent until you ask.", li)
                    bullet(settingsLine(prefix: "Choose the model in ", suffix: ".", look: look), li)
                } else {
                    bullet("What you ask, and the notes it needs, go to Google. Nothing is sent until you ask.", li)
                    let credits = model.caps?.credits.flatMap { $0.included ? $0.available : nil }
                    bullet(settingsLine(prefix: "Each request uses AI credits\(credits.map { " (you have \(AiCreditsNote.count($0)) left)" } ?? ""). ", suffix: "", look: look), li)
                }
            }
            .padding(.top, ul.margin.top)
            .padding(.leading, ul.padding.left)
        }
        .environment(\.openURL, OpenURLAction { url in
            if url.scheme == "folevi-settings" { host.openSettings("ai"); return .handled }
            return .systemAction
        })
    }

    private func settingsLine(prefix: String, suffix: String, look: AiLook) -> AttributedString {
        var link = AttributedString("Foli AI settings")
        link.link = URL(string: "folevi-settings://ai")
        link.underlineStyle = .single
        link.foregroundColor = look.ink
        return AttributedString(prefix) + link + AttributedString(suffix)
    }

    private func bullet(_ text: String, _ li: WebComputedStyle) -> some View { bullet(AttributedString(text), li) }

    private func bullet(_ text: AttributedString, _ li: WebComputedStyle) -> some View {
        Text(text)
            .webText(li.text)
            .foregroundStyle(li.color.color)
            .tint(li.color.color)
            .fixedSize(horizontal: false, vertical: true)
            .overlay(alignment: .topLeading) {
                // `list-disc` outside the text: a round bullet in the gutter, on the first line's middle.
                Circle().fill(li.color.color).frame(width: 5.5, height: 5.5)
                    .offset(x: -16.25, y: (li.lineHeight ?? 19) / 2 - 2.75)
            }
    }
}

// MARK: what Foli AI reads

/// The chips above the box (ContextChips.tsx): the notes it reads, the folder it searches, or everything here;
/// Add offers the open note or folder and recent notes. A saved conversation keeps what it was about.
struct AiContextChips: View {
    /// The Mac's native look: interface text in the system font (WebFont.interface).
    @Environment(\.nativeChrome) private var chrome
    let model: FoliChatModel
    let host: AiHost
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let look = AiLook(scheme: scheme)
        let chip = look.s("ai.chip")
        let disabled = model.isWorking
        HStack(spacing: 6) {
            if let folder = model.context.first(where: { $0.kind == .folder }) {
                chipView(look: look, icon: .folder) {
                    Text(folderLine(folder.name, look: look)).webText(chip.text).lineLimit(1)
                } remove: { model.removeContext(folder.id) }
            } else if !model.context.isEmpty {
                ForEach(model.context) { item in
                    chipView(look: look, icon: .fileText) {
                        Text(item.name).webText(chip.text).lineLimit(1).truncationMode(.tail).frame(maxWidth: 224, alignment: .leading)
                    } remove: { model.removeContext(item.id) }
                }
            } else if !model.isNew, let label = model.conversationContextLabel, model.info?.context != "workspace", model.info?.context != "none" {
                chipView(look: look, icon: .fileText, label: { Text(label).webText(chip.text).lineLimit(1) }, remove: nil)
            } else {
                chipView(look: look, icon: .layers, label: { Text(host.whole).webText(chip.text).lineLimit(1) }, remove: nil)
            }
            if !disabled {
                let add = look.s("ai.chip.add")
                WebMenuButton(width: 240, hover: add.radius, entries: { addEntries() }) {
                    HStack(spacing: add.gap) {
                        WebIconView(.plus, size: 13)
                        Text("Add").webText(add.text).lineLimit(1)
                    }
                    .padding(.horizontal, add.padding.left)
                    .frame(height: add.height)
                    .foregroundStyle(add.color.color)
                    .contentShape(Rectangle())
                }
                .buttonStyle(AiHoverStyle(radius: add.radius))
                .accessibilityLabel("Add to what Foli AI reads")
                .task { await loadRecent() }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("What Foli AI reads")
    }

    @State private var recent: [NoteRow] = []

    private func loadRecent() async {
        guard recent.isEmpty, let v = try? await model.client.query(.recent(limit: 6)) else { return }
        recent = v.rows.map(\.row)
    }

    private func addEntries() -> [WebMenuEntry] {
        var out: [WebMenuEntry] = []
        // A saved conversation keeps what it was about until the engine can change it (R12.1).
        let locked = !model.isNew
        let chosen = Set(model.context.map(\.id))
        // The folder on screen behind the floating chat (ContextChips.tsx "Current folder"); a note on screen has
        // its own Foli AI panel, so there's no "Current note" here.
        if case .folder(let fid)? = host.frame?.route, !(model.context.first?.kind == .folder && model.context.first?.id == fid),
           let f = host.frame?.folders.value?.folders.first(where: { $0.id == fid }) {
            out.append(WebMenuEntry(.item("Current folder", icon: .folder, description: f.name, id: "folder-\(fid)"), disabled: locked) { model.setAbout(.folder(id: fid, name: f.name)) })
        }
        let notes = recent.filter { !chosen.contains($0.id) }.prefix(5)
        if !notes.isEmpty {
            if !out.isEmpty { out.append(.separator(1)) }
            out.append(.heading("Recent notes"))
            for n in notes {
                out.append(WebMenuEntry(.item(n.title.isEmpty ? "Untitled" : n.title, icon: .fileText, id: "note-\(n.id)"), disabled: locked) { model.addNote(id: n.id, title: n.title) })
            }
        }
        if !model.context.isEmpty {
            if !out.isEmpty { out.append(.separator()) }
            out.append(WebMenuEntry(.item(host.whole, icon: .layers, description: "Search everything here", id: "whole")) {
                for c in model.context { model.removeContext(c.id) }
            })
        }
        return out
    }

    private func folderLine(_ name: String, look: AiLook) -> AttributedString {
        var strong = AttributedString(name)
        strong.font = WebFont.interface(chrome, size: look.s("ai.chip").fontSize, weight: 600)
        strong.foregroundColor = look.heading
        return AttributedString("In folder ") + strong
    }

    private func chipView<L: View>(look: AiLook, icon: WebIcon, @ViewBuilder label: () -> L, remove: (() -> Void)?) -> some View {
        let chip = look.s("ai.chip")
        return HStack(spacing: chip.gap) {
            WebIconView(icon, size: 12).foregroundStyle(look.muted)
            label()
            if let remove {
                Button(action: remove) {
                    WebIconView(.x, size: 12).frame(width: 24, height: 24).foregroundStyle(look.muted)
                }
                .buttonStyle(AiHoverStyle(radius: 6, hover: "glass-active"))
                .padding(.trailing, 2)
                .disabled(model.isWorking)
                .accessibilityLabel("Remove")
            }
        }
        .padding(.leading, chip.padding.left)
        .padding(.trailing, remove == nil ? chip.padding.right : 0)
        .frame(height: chip.height)
        .foregroundStyle(look.ink)
        .webBox(WebStyles.named("ai.chip"))
    }
}

// MARK: the box

struct AiComposer: View {
    @Bindable var model: FoliChatModel
    let variant: AiVariant
    var focused: FocusState<Bool>.Binding
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome
    #if os(macOS)
    @Environment(\.controlActiveState) private var controlActive
    #else
    private let controlActive = ControlActiveStateShim.key
    #endif

    var body: some View {
        let look = AiLook(scheme: scheme)
        let box = look.s(variant == .page ? "ai.composer" : "ai.panel.composer")
        let input = look.s(variant == .page ? "ai.composer.input" : "ai.panel.composer.input")
        let bar = look.s("ai.composer.bar")
        let send = look.s("ai.composer.send")
        let line = input.lineHeight ?? 21
        let canSend = model.canSend
        VStack(spacing: 0) {
            AiAttachRow(model: model).padding(.horizontal, input.padding.left).padding(.top, model.files.files.isEmpty && model.files.problems.isEmpty ? 0 : 10)
            ZStack(alignment: .topLeading) {
                if model.draft.isEmpty {
                    Text(placeholder).webText(input.text).lineLimit(1).foregroundStyle(look.faint).allowsHitTesting(false)
                }
                TextField("", text: $model.draft, axis: .vertical)
                    .textFieldStyle(.plain)
                    // (The system font under the Mac's native look, as the placeholder over it.)
                    .font(chrome.map { WebFont.ui($0.body) } ?? Font(input.text.ctFont))
                    .tracking(chrome == nil ? input.letterSpacing : 0)
                    .lineSpacing(chrome == nil ? max(0, line - 17) : 2)
                    .foregroundStyle(look.ink)
                    .lineLimit(2...6)
                    .focused(focused)
                    .onKeyPress(.return, phases: .down) { press in
                        if press.modifiers.contains(.shift) || press.modifiers.contains(.option) {
                            model.draft += "\n"
                            return .handled
                        }
                        model.send()
                        return .handled
                    }
                    .accessibilityLabel(model.effectiveMode == .research ? "What should Foli AI research?" : "Ask about your notes, or ask Foli AI to change them")
            }
            .padding(input.padding.edgeInsets)
            .frame(minHeight: input.height, alignment: .topLeading)
            HStack(spacing: bar.gap) {
                // Chat answers and makes changes; Research (when the web is on) writes a report.
                if model.webAvailable {
                    CapsuleTrack([FoliChatMode.chat, FoliChatMode.research], selection: $model.mode) { item, selected in
                        Text(item == .chat ? "Chat" : "Research").font(selected ? MacLook.Text.smallStrong : MacLook.Text.small)
                            .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary).lineLimit(1).frame(maxWidth: .infinity)
                    }
                    .frame(width: 164)
                    .disabled(model.isWorking)
                    .accessibilityLabel("How Foli AI helps")
                }
                Spacer(minLength: 0)
                if model.canAttach { AiAttachButton(model: model) }
                Button { if canSend { model.send() } } label: {
                    if let chrome {
                        // The Mac's native look: a round send button in the accent. With nothing to send, a quiet circle
                        // whose arrow still reads (the accent at 30% left a white arrow on grey).
                        let ready = MacLook.pick(canSend, true)
                        WebIconView(.arrowUp, size: 15, strokeWidth: 2.4)
                            .frame(width: 28, height: 28)
                            .foregroundStyle(ready ? chrome.onAccent : MacLook.Colors.secondary)
                            .background(Circle().fill(ready ? chrome.accent : MacLook.Colors.hover))
                            .contentShape(Circle())
                    } else {
                        WebIconView(.arrowUp, size: 16)
                            .frame(width: send.width, height: send.height)
                            .foregroundStyle(send.color.color)
                            .background(RoundedRectangle(cornerRadius: send.radius).fill(send.background.color))
                            .contentShape(Rectangle())
                    }
                }
                .buttonStyle(.webHover(radius: send.radius, selected: !canSend))
                // (Not `.disabled`: AppKit would dim it again; the web's `disabled:opacity-30` is the whole look.)
                .compositingGroup()
                .opacity(canSend || MacLook.pick(chrome != nil, false) ? 1 : send.opacity)
                .foleviTooltip(model.effectiveMode == .research ? "Start research (Return)" : "Ask (Return)")
                .accessibilityAddTraits(canSend ? [] : .isStaticText)
                .accessibilityLabel(model.effectiveMode == .research ? "Start research" : "Ask")
            }
            .padding(MacLook.pick(chrome != nil ? EdgeInsets(top: 0, leading: 8, bottom: 8, trailing: 8) : bar.padding.edgeInsets, bar.padding.edgeInsets))
        }
        // (The Mac: a writing box on the page, white with a hairline, rounded to the send button in its corner. The
        // web's grey well read as a disabled field.)
        .background(RoundedRectangle(cornerRadius: radius(box), style: .continuous).fill(MacLook.pick(chrome != nil, false) ? (scheme == .dark ? Color.white.opacity(0.06) : Color.white) : box.background.color))
        .overlay {
            // `focus-within:shadow-[inset_0_0_0_1.5px_...heading 22%]`, only while the window has the keys (as
            // WebKit draws it); without it, the box's 1 pt hairline (`--glass-border`).
            let ring = box.shadows.first { $0.inset && $0.color.a > 0 }
            if let chrome {
                // (The Mac's native look: a hairline that darkens with the keyboard's focus, never a thick ring.)
                let on = focused.wrappedValue && (controlActive == .key || controlActive == .active)
                RoundedRectangle(cornerRadius: radius(box), style: .continuous).strokeBorder(on ? chrome.accent.opacity(MacLook.pick(0.45, 0.35)) : MacLook.pick(MacLook.Colors.label.opacity(0.16), look.glassBorder), lineWidth: 1)
            } else if focused.wrappedValue, controlActive == .key || controlActive == .active, let ring {
                RoundedRectangle(cornerRadius: box.radius).strokeBorder(ring.color.color, lineWidth: ring.spread)
            } else {
                RoundedRectangle(cornerRadius: box.radius).strokeBorder(look.glassBorder, lineWidth: 1)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { focused.wrappedValue = true } // (no hover: a field, the click puts the cursor in it)
    }

    private func radius(_ box: WebComputedStyle) -> CGFloat { MacLook.pick(chrome != nil ? 18 : box.radius, box.radius) }

    private var placeholder: String {
        if model.effectiveMode == .research { return "What should I research?" }
        if model.webOn { return "Ask anything. Answers use your notes and the web…" }
        return model.messages.isEmpty ? "Ask anything, or ask Foli AI to tidy or organize…" : "Ask a follow-up…"
    }
}
#endif
