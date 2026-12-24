// Folevi's native note inspector at the window's right: Style, Format, Insert, Foli AI, Related, Info. The web's
// panels (apps/web/src/components/doc: Inspector, FormatPanel, InsertPanel, RelatedPanel, ThemeGallery) decide what is
// in each, in which order and in which words; EonInspectorPieces.swift has the pieces all six are made of.
import AppKit
import ImageIO
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

// MARK: - Async Downsampled Cover Artwork Cache

private final class EonDownsampledCoverArtStore: @unchecked Sendable {
    private let lock = NSLock()
    private let cache: NSCache<NSString, NSImage> = {
        let c = NSCache<NSString, NSImage>()
        c.countLimit = 36
        c.totalCostLimit = 6 * 1024 * 1024
        return c
    }()
    private var missing: Set<String> = []
    private let shellRoot: URL

    init(shellRoot: URL) {
        self.shellRoot = shellRoot
    }

    func image(for key: String, maxPixelSize: Int) -> Image? {
        guard !key.isEmpty else { return nil }
        let cacheKey = "\(key)#\(maxPixelSize)" as NSString
        lock.lock()
        if let hit = cache.object(forKey: cacheKey) {
            lock.unlock()
            return Image(nsImage: hit)
        }
        if missing.contains(cacheKey as String) {
            lock.unlock()
            return nil
        }
        lock.unlock()

        if let decoded = EonCoverImageCache.loadAndDecodeFromDisk(
            themeId: key,
            shellRoot: shellRoot,
            maxPixelSize: maxPixelSize
        ) {
            let cost = max(1, Int(decoded.size.width * decoded.size.height * 4))
            lock.lock()
            cache.setObject(decoded, forKey: cacheKey, cost: cost)
            lock.unlock()
            return Image(nsImage: decoded)
        } else {
            lock.lock()
            missing.insert(cacheKey as String)
            lock.unlock()
            return nil
        }
    }

    func relieve() {
        lock.lock()
        cache.removeAllObjects()
        missing.removeAll()
        lock.unlock()
    }
}

@MainActor
public final class EonCoverImageCache {
    public static let shared = EonCoverImageCache()

    private let cache: NSCache<NSString, NSImage> = {
        let c = NSCache<NSString, NSImage>()
        c.countLimit = 36
        c.totalCostLimit = 4 * 1024 * 1024
        return c
    }()
    private var missing: Set<String> = []
    private var inFlight: [String: Task<NSImage?, Never>] = [:]
    private static let coverArtStore = EonDownsampledCoverArtStore(shellRoot: Paths.shellRoot)

    private init() {}

    public static func downsampledCoverArtProvider(maxPixelSize: Int = 256) -> CoverArtProvider {
        let store = coverArtStore
        return CoverArtProvider { key in
            store.image(for: key, maxPixelSize: maxPixelSize)
        }
    }

    public func cachedImage(for themeId: String) -> NSImage? {
        cache.object(forKey: themeId as NSString)
    }

    public func loadImage(for themeId: String) async -> NSImage? {
        guard !themeId.isEmpty else { return nil }
        if let hit = cache.object(forKey: themeId as NSString) {
            return hit
        }
        if missing.contains(themeId) {
            return nil
        }
        if let existing = inFlight[themeId] {
            return await existing.value
        }

        let shellRoot = Paths.shellRoot
        let task = Task<NSImage?, Never> {
            let decoded = await Task.detached(priority: .utility) {
                Self.loadAndDecodeFromDisk(themeId: themeId, shellRoot: shellRoot, maxPixelSize: 160)
            }.value
            self.inFlight.removeValue(forKey: themeId)
            if let decoded {
                self.missing.remove(themeId)
                let cost = max(1, Int(decoded.size.width * decoded.size.height * 4))
                self.cache.setObject(decoded, forKey: themeId as NSString, cost: cost)
            } else {
                self.missing.insert(themeId)
            }
            return decoded
        }
        inFlight[themeId] = task
        return await task.value
    }

    public func relieve() {
        for task in inFlight.values {
            task.cancel()
        }
        inFlight.removeAll()
        cache.removeAllObjects()
        missing.removeAll()
        Self.coverArtStore.relieve()
    }

    nonisolated static func loadAndDecodeFromDisk(themeId: String, shellRoot: URL, maxPixelSize: Int = 160) -> NSImage? {
        let candidates: [URL?] = [
            Bundle.main.url(forResource: "\(themeId)-thumb", withExtension: "webp", subdirectory: "covers"),
            Bundle.main.url(forResource: "\(themeId)-thumb", withExtension: "webp", subdirectory: "web/covers"),
            Bundle.main.url(forResource: "\(themeId)-thumb", withExtension: "webp", subdirectory: "public/covers"),
            Bundle.main.url(forResource: "\(themeId)-thumb", withExtension: "webp", subdirectory: "Resources/web/covers"),
            shellRoot.appendingPathComponent("covers/\(themeId)-thumb.webp"),
            shellRoot.appendingPathComponent("covers/\(themeId).webp"),
        ]
        let sourceOptions: [CFString: Any] = [kCGImageSourceShouldCache: false]
        let thumbOptions: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
        ]
        for url in candidates.compactMap({ $0 }) {
            guard let data = try? Data(contentsOf: url, options: .mappedIfSafe), !data.isEmpty else { continue }
            if let source = CGImageSourceCreateWithData(data as CFData, sourceOptions as CFDictionary) {
                if let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, thumbOptions as CFDictionary) {
                    return NSImage(cgImage: cg, size: NSSize(width: cg.width, height: cg.height))
                }
            }
            if let img = NSImage(data: data), img.size.width > 0, img.size.height > 0 {
                return img
            }
        }
        return nil
    }
}

@MainActor
private struct EonThemeCoverImage: View {
    let themeId: String
    /// The picture's address, for a theme added since the app was built (the app has no picture of its own for it).
    var remote: String?
    var blurRadius: CGFloat = 0

    @State private var loadedId: String?
    @State private var loadedImage: NSImage?

    var body: some View {
        let img = EonCoverImageCache.shared.cachedImage(for: themeId) ?? (loadedId == themeId ? loadedImage : nil)
        Group {
            if let img {
                Image(nsImage: img)
                    .resizable()
                    .scaledToFill()
                    .blur(radius: blurRadius)
            } else if loadedId == themeId, let url = remote.flatMap(URL.init(string:)) {
                AsyncImage(url: url) { $0.resizable().scaledToFill() } placeholder: { PanelLook.fill }
                    .blur(radius: blurRadius)
            } else {
                PanelLook.fill
            }
        }
        .task(id: themeId) {
            if let hit = EonCoverImageCache.shared.cachedImage(for: themeId) {
                loadedId = themeId
                loadedImage = hit
                return
            }
            let decoded = await EonCoverImageCache.shared.loadImage(for: themeId)
            guard !Task.isCancelled else { return }
            loadedId = themeId
            loadedImage = decoded
        }
    }
}

public enum EonInspectorTab: String, CaseIterable, Identifiable, Hashable, Sendable {
    case style
    case format
    case insert
    case ai
    case related
    case info

    public var id: String { rawValue }

    public var title: String {
        switch self {
        case .style: "Style"
        case .format: "Format"
        case .insert: "Insert"
        case .ai: "Foli AI"
        case .related: "Related"
        case .info: "Info"
        }
    }

    public var icon: WebIcon {
        switch self {
        case .style: .palette
        case .format: .type
        case .insert: .plus
        case .ai: .sparkles // (Its tab draws the flower: EonNoteInspectorView.)
        case .related: .waypoints
        case .info: .info
        }
    }

    /// Maps an EditorPanel request from the page's editor into a native inspector tab.
    public init?(panel: EditorPanel) {
        switch panel {
        case .style: self = .style
        case .format: self = .format
        case .insert: self = .insert
        case .ai: self = .ai
        case .related: self = .related
        case .info: self = .info
        case .comments: return nil
        }
    }
}

public enum EonAIMode: String, CaseIterable, Identifiable, Hashable, Sendable {
    case write
    case ask
    case study

    public var id: String { rawValue }

    public var title: String {
        switch self {
        case .write: "Write"
        case .ask: "Ask"
        case .study: "Study"
        }
    }

    var help: String {
        switch self {
        case .write: "Write in this note"
        case .ask: "Ask about this note"
        case .study: "Study this note"
        }
    }
}

@MainActor
@Observable
public final class EonInspectorState {
    public var isOpen = false
    public var tab: EonInspectorTab = .style
    public var isOverlay = false
    /// A change to the note asked for in its text ("fix the headings"): Foli AI's Ask takes it as it shows.
    public var noteChange: String?

    public init() {}

    public func open(_ target: EonInspectorTab) {
        tab = target
        isOpen = true
    }

    public func toggle(_ target: EonInspectorTab? = nil) {
        if let target {
            if isOpen && tab == target {
                isOpen = false
            } else {
                tab = target
                isOpen = true
            }
        } else {
            isOpen.toggle()
        }
    }

    public func close() {
        isOpen = false
    }
}

// MARK: - Root Inspector View

@MainActor
struct EonNoteInspectorView: View {
    @Bindable var model: FrameModel
    @Bindable var state: EonInspectorState
    let onClose: @MainActor @Sendable () -> Void
    let onFloat: @MainActor @Sendable (String) -> Void

    @State private var aiChat: FoliChatModel?
    @State private var aiMode: EonAIMode = .ask
    @State private var scrollDivider = EonScrollDividerState()
    @State private var renamingChat = false
    @State private var renameChatDraft = ""
    @State private var confirmingDeleteChat = false

    private var availableTabs: [EonInspectorTab] {
        let aiEnabled = model.session.value?.capabilities.ai != false
        let graphEnabled = model.session.value?.capabilities.graph != false
        return EonInspectorTab.allCases.filter { tab in
            if tab == .ai && !aiEnabled { return false }
            if tab == .related && !graphEnabled { return false }
            return true
        }
    }

    private var currentNoteContext: FoliContext? {
        guard let noteId = model.route.noteId else { return nil }
        let raw = model.activeNote?.title
            ?? model.noteTools[noteId]?.title
            ?? model.noteMeta[noteId]?.title
            ?? ""
        return .note(id: noteId, title: raw.isEmpty ? "Untitled" : raw)
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            EonScrollHairline(state: scrollDivider)
            content
                .onScrollGeometryChange(for: Bool.self) { geo in
                    geo.contentOffset.y + geo.contentInsets.top > 4
                } action: { _, scrolled in
                    scrollDivider.update(scrolled)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .clipped()
        }
        .onChange(of: state.tab) { _, tab in
            scrollDivider.update(false)
            if tab == .ai {
                if aiChat == nil {
                    aiChat = makeChat()
                } else if let chat = aiChat, chat.isNew {
                    chat.setAbout(currentNoteContext)
                }
            } else if let chat = aiChat, chat.isNew && !chat.isWorking && chat.draft.isEmpty {
                teardownAIChat()
            }
        }
        .onChange(of: model.route.noteId) { _, _ in
            if let chat = aiChat, chat.isNew {
                chat.setAbout(currentNoteContext)
            }
        }
        .onAppear {
            if state.tab == .ai, aiChat == nil { aiChat = makeChat() }
        }
        .onDisappear {
            teardownAIChat()
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(panelBackground)
        .clipShape(RoundedRectangle(cornerRadius: state.isOverlay ? 14 : 0, style: .continuous))
        .overlay {
            if state.isOverlay {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(MacLook.Colors.separator, lineWidth: 0.5)
            }
        }
        .modifier(OverlayShadowModifier(enabled: state.isOverlay))
        .macNativeChrome()
        .environment(\.nativeChrome, EonFonts.brandChrome)
        .font(EonFonts.body)
        .onChange(of: availableTabs) { _, tabs in
            if !tabs.contains(state.tab), let first = tabs.first {
                state.tab = first
            }
        }
        .alert("Rename chat", isPresented: $renamingChat) {
            TextField("Title", text: $renameChatDraft)
            Button("Rename") {
                if let chat = aiChat, let id = chat.conversationId {
                    chat.rename(id, to: renameChatDraft)
                }
            }
            Button("Cancel", role: .cancel) {}
        }
        .confirmationDialog("Delete this chat?", isPresented: $confirmingDeleteChat, titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                if let chat = aiChat, let id = chat.conversationId {
                    chat.remove(id)
                }
            }
        } message: {
            Text("It's deleted for good.")
        }
    }

    @ViewBuilder
    private var panelBackground: some View {
        if state.isOverlay {
            MacLook.Colors.container
        } else {
            Color.clear
        }
    }

    private var header: some View {
        VStack(spacing: 10) {
            HStack(spacing: 4) {
                headerTitle
                Spacer(minLength: 4)
                if state.tab == .ai, let chat = aiChat {
                    EonAIHeaderActions(chat: chat, currentNoteContext: currentNoteContext)
                }

                Button(action: onClose) {
                    WebIconView(.x, size: 14)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: MacLook.iconButton, height: MacLook.iconButton)
                        .contentShape(Circle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .foleviTooltip("Close panel (⌥⌘I)")
                .accessibilityLabel("Close panel")
            }
            .frame(height: 30)
            // (The buttons' hover circles reach past the panel's edge: the last one's x sits on it.)
            .padding(.trailing, -6)

            PanelChoice(items: availableTabs, selection: state.tab, help: \.title) { state.tab = $0 } label: { item, _ in
                // Foli AI wears its flower, here as everywhere.
                if item == .ai { AiMarkGlyph(size: 16) } else { WebIconView(item.icon, size: 15) }
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel("Note inspector")
        }
        .padding(.horizontal, MacLook.Space.m)
        .padding(.top, state.isOverlay ? MacLook.Space.m : MacLook.sidebarTop)
        .padding(.bottom, 10)
    }

    @ViewBuilder
    private var headerTitle: some View {
        if state.tab == .ai, let chat = aiChat {
            if chat.historyOpen {
                Text("Chats")
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
            } else if !chat.isNew {
                Menu {
                    Button {
                        renameChatDraft = chat.info?.title ?? ""
                        renamingChat = true
                    } label: {
                        Label("Rename", systemImage: "pencil")
                    }
                    if let id = chat.conversationId {
                        let pinned = chat.info?.pinned ?? false
                        Button { chat.pin(id, !pinned) } label: {
                            Label(pinned ? "Unpin" : "Pin", systemImage: pinned ? "pin.slash" : "pin")
                        }
                    }
                    Button { chat.saveAsNote() } label: {
                        Label("Save as Note", systemImage: "square.and.arrow.down")
                    }
                    Divider()
                    Button(role: .destructive) { confirmingDeleteChat = true } label: {
                        Label("Delete", systemImage: "trash")
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(chat.title)
                            .font(EonFonts.headline)
                            .foregroundStyle(MacLook.Colors.label)
                            .lineLimit(1)
                            .truncationMode(.tail)
                        WebIconView(.chevronDown, size: 12)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    .padding(.horizontal, 8)
                    .frame(height: 28)
                    .contentShape(Capsule())
                }
                // (A borderless menu draws words and system images only: the chevron needs a button's face.)
                .menuStyle(.button)
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
                .menuIndicator(.hidden)
                .padding(.leading, -8)
                .foleviTooltip(chat.title)
            } else {
                Text("Foli AI")
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
            }
        } else {
            Text(state.tab.title)
                .font(EonFonts.headline)
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(1)
        }
    }

    @ViewBuilder
    private var content: some View {
        if let noteId = model.route.noteId {
            switch state.tab {
            case .style:
                EonStyleInspector(model: model, noteId: noteId)
            case .format:
                EonFormatInspector(model: model)
            case .insert:
                EonInsertInspector(model: model)
            case .ai:
                if let chat = aiChat {
                    EonAIInspector(model: model, chat: chat, mode: $aiMode, noteId: noteId)
                        .onChange(of: state.noteChange, initial: true) { _, request in
                            guard let request else { return }
                            state.noteChange = nil
                            aiMode = .ask
                            chat.setAbout(currentNoteContext)
                            chat.changeNote(request)
                        }
                } else {
                    Color.clear
                        .onAppear { if aiChat == nil { aiChat = makeChat() } }
                }
            case .related:
                EonRelatedInspector(model: model, noteId: noteId)
            case .info:
                EonInfoInspector(
                    model: model,
                    noteId: noteId,
                    onFloat: onFloat,
                    onOpenStudy: {
                        aiMode = .study
                        state.open(.ai)
                    }
                )
            }
        } else {
            VStack(spacing: 8) {
                WebIconView(.fileText, size: 22)
                    .foregroundStyle(MacLook.Colors.tertiary)
                Text("Open a note to inspect it")
                    .font(EonFonts.body)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .padding(MacLook.Space.xl)
        }
    }

    private func makeChat() -> FoliChatModel {
        let feedback = ScreenFeedback(toast: { [weak model] t in
            model?.toast(t.message, tone: t.tone == .error ? .error : t.tone == .success ? .success : .info, actionTitle: t.actionTitle, action: t.action)
        })
        let created = FoliChatModel(client: model.client, about: currentNoteContext, feedback: feedback)
        created.onOpen = { [weak model] route in
            guard let model else { return }
            switch route {
            case .home: model.open(.home)
            case .note(let id), .noteInNewTab(let id): model.open(.note(id))
            case .folder(let id): model.open(FrameRoute(path: "/folders/\(id)"))
            case .tag(let id): model.open(FrameRoute(path: "/tags/\(id)"))
            case .notes(let view): model.open(.notes(view))
            case .allFolders: model.open(FrameRoute(path: "/folders"))
            case .shared: model.open(.shared)
            case .changes: model.open(.changes)
            case .reviews: model.open(FrameRoute(path: "/review"))
            case .graph: model.open(.web("/graph"))
            case .search(let q): model.open(.search(q))
            case .notifications: model.open(FrameRoute(path: "/notifications"))
            case .foliAI: model.open(FrameRoute(path: "/ai"))
            case .web(let path): model.open(.web(path))
            case .places, .invite, .movePlaces, .shareFolder: break
            }
        }
        created.onClose = onClose
        // A source in the note on screen: shown there, not opened again.
        created.onOpenBlock = { [weak model] noteId, blockId in
            guard let model else { return }
            if model.route.noteId == noteId { model.editor(.blockJump(blockId: blockId)) } else { model.openNote(noteId, blockId: blockId) }
        }
        created.onInsert = { [weak model] markdown in
            guard let model else { return }
            guard let id = model.route.noteId, model.noteTools[id]?.readOnly != true else { return model.toast("You can only read this note.") }
            model.editor(.markdownInsert(markdown: markdown, at: .cursor))
        }
        return created
    }

    private func teardownAIChat() {
        guard let chat = aiChat else { return }
        chat.closed()
        chat.stop()
        chat.capabilities.cancel()
        chat.session.cancel()
        chat.conversation?.cancel()
        chat.research?.cancel()
        aiChat = nil
    }
}

@MainActor
private struct EonAIHeaderActions: View {
    @Bindable var chat: FoliChatModel
    let currentNoteContext: FoliContext?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 4) {
            Button {
                withAnimation(EonMotion.subtle(reduceMotion: reduceMotion)) {
                    chat.historyOpen.toggle()
                }
            } label: {
                MacSymbol(chat.historyOpen ? "chevron.left" : "clock.arrow.circlepath", size: 13, weight: .medium)
                    .foregroundStyle(chat.historyOpen ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(width: MacLook.iconButton, height: MacLook.iconButton)
                    .contentShape(Circle())
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
            .foleviTooltip(chat.historyOpen ? "Back to Chat" : "Chat History")
            .accessibilityLabel(chat.historyOpen ? "Back to chat" : "Chat history")

            Button {
                chat.newChat()
                chat.setAbout(currentNoteContext)
            } label: {
                MacSymbol("square.and.pencil", size: 13, weight: .medium)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: MacLook.iconButton, height: MacLook.iconButton)
                    .contentShape(Circle())
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
            .disabled(chat.isNew && !chat.historyOpen && chat.draft.isEmpty)
            .opacity((chat.isNew && !chat.historyOpen && chat.draft.isEmpty) ? 0.35 : 1)
            .foleviTooltip("New Chat")
            .accessibilityLabel("New chat")
        }
    }
}

private struct OverlayShadowModifier: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled {
            content.nativeShadow(.overlay)
        } else {
            content
        }
    }
}

// MARK: - 1. Style Panel (Inspector.tsx StylePanel: note theme, colors, separator style, font, page width)

/// Which themes the panel itself shows: the first few, always with the note's own among them.
enum EonStyleLogic {
    static func featured(_ themes: [NoteStyleTheme], current: String, count: Int = 8) -> [NoteStyleTheme] {
        let first = Array(themes.prefix(count))
        guard !first.contains(where: { $0.id == current }), let own = themes.first(where: { $0.id == current }) else { return first }
        return Array(first.dropLast(first.count == count ? 1 : 0)) + [own]
    }

    /// The face a font choice writes its name in (the web's FONT_TYPES).
    static func sample(_ id: String) -> Font {
        switch id {
        case "serif": EonFonts.display(size: 13.5, weight: 600)
        case "mono": EonFonts.mono(size: 11.5, weight: 500)
        case "rounded": .system(size: 13, weight: .medium, design: .rounded)
        default: EonFonts.bodyMedium
        }
    }
}

@MainActor
private struct EonStyleInspector: View {
    @Bindable var model: FrameModel
    let noteId: String

    @State private var store: ValueStore<NoteStyleValue>?
    @State private var watchedId: String?
    @State private var showAllThemes = false
    @State private var themeSearch = ""
    @State private var uploading = false
    @Environment(\.colorScheme) private var scheme

    private var value: NoteStyleValue? { store?.value }

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: PanelLook.section) {
                if let v = value, v.found {
                    previewCard(v)
                    themesSection(v)
                    Group {
                        PanelSection("Document color", value: name(of: v.sheet, in: v.sheets)) {
                            SwatchRow {
                                ColorDotButton(fill: autoPaper(v), kind: .auto(ink: autoInk(v)), selected: v.sheet == nil, label: "Auto, from the note theme") {
                                    updateStyle { $0.sheet = .clear }
                                }
                                ForEach(v.sheets, id: \.id) { c in
                                    ColorDotButton(fill: Color(cssHex: c.color) ?? PanelLook.picture, selected: v.sheet == c.id, label: c.name) {
                                        updateStyle { $0.sheet = .set(c.id) }
                                    }
                                }
                            }
                        }
                        PanelSection("Text color", value: name(of: v.text, in: v.texts)) {
                            SwatchRow {
                                ColorDotButton(fill: autoPaper(v), kind: .auto(ink: autoInk(v)), selected: v.text == nil, label: "Auto, from the note theme") {
                                    updateStyle { $0.text = .clear }
                                }
                                ForEach(v.texts, id: \.id) { c in
                                    ColorDotButton(fill: Color(cssHex: c.color) ?? MacLook.Colors.label, selected: v.text == c.id, label: c.name) {
                                        updateStyle { $0.text = .set(c.id) }
                                    }
                                }
                            }
                        }
                        if !v.separators.isEmpty {
                            PanelSection("Separator style") {
                                PanelChoice(items: v.separators.map(\.id), selection: v.separator, help: { "Separator: \(option($0, in: v.separators))" }) { id in
                                    updateStyle { $0.separator = id }
                                } label: { id, on in
                                    HStack(spacing: 5) {
                                        SeparatorSample(id: id)
                                        Text(option(id, in: v.separators)).font(on ? EonFonts.headline : EonFonts.body)
                                    }
                                }
                            }
                        }
                        if !v.fonts.isEmpty {
                            PanelSection("Font") {
                                PanelChoice(items: v.fonts.map(\.id), selection: v.font, help: { "Font: \(option($0, in: v.fonts))" }) { id in
                                    updateStyle { $0.font = id }
                                } label: { id, _ in
                                    Text(option(id, in: v.fonts)).font(EonStyleLogic.sample(id)).minimumScaleFactor(0.8)
                                }
                            }
                        }
                        PanelSection("Page width") {
                            PanelChoice(items: ["default", "wide"], selection: v.width == "wide" ? "wide" : "default", help: { $0 == "wide" ? "Wide page" : "Narrow page" }) { w in
                                updateStyle { $0.width = w }
                            } label: { w, on in
                                Text(w == "wide" ? "Wide" : "Narrow").font(on ? EonFonts.headline : EonFonts.body)
                            }
                        }
                    }
                    .disabled(!v.canEdit)
                } else if value != nil {
                    PanelEmpty(icon: .palette, title: "No style here", message: "This note can't be read on this Mac yet.")
                } else {
                    VStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Loading style…")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 32)
                }
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.s)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
        .onChange(of: noteId, initial: true) { _, id in
            guard id != watchedId else { return }
            store?.cancel()
            watchedId = id
            store = model.client.watch(.noteStyle(id: id))
        }
        .onDisappear {
            store?.cancel()
            store = nil
            watchedId = nil
        }
        .sheet(isPresented: $showAllThemes, onDismiss: { themeSearch = "" }) {
            if let v = value {
                allThemesSheet(v)
            }
        }
    }

    private func name(of id: String?, in colors: [NoteStyleColor]) -> String {
        colors.first { $0.id == id }?.name ?? "Auto"
    }

    private func option(_ id: String, in options: [NoteStyleOption]) -> String {
        options.first { $0.id == id }?.name ?? id.capitalized
    }

    // (Without a theme, Auto is the app's own page: white in light, near black in dark, as the note beside it is drawn.
    // The engine answers for light.)
    private var plainPaper: Color { scheme == .dark ? Color(red: 0.11, green: 0.11, blue: 0.12) : .white }
    private var plainInk: Color { scheme == .dark ? Color(red: 0.95, green: 0.95, blue: 0.96) : Color(red: 0.11, green: 0.11, blue: 0.12) }
    private func autoPaper(_ v: NoteStyleValue) -> Color { v.autoPaper.flatMap(Color.init(cssHex:)) ?? plainPaper }
    private func autoInk(_ v: NoteStyleValue) -> Color { v.autoInk.flatMap(Color.init(cssHex:)) ?? plainInk }

    /// The note in small, as the web draws it: its backdrop, and a page in its colors with the theme's name in its font.
    private func previewCard(_ v: NoteStyleValue) -> some View {
        let paper = v.sheet == nil ? autoPaper(v) : Color(cssHex: v.sheetColor) ?? plainPaper
        let ink = v.text == nil && v.sheet == nil ? autoInk(v) : Color(cssHex: v.textColor) ?? plainInk
        let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
        return Color.clear
            .frame(height: 104)
            .frame(maxWidth: .infinity)
            .background {
                if let themeId = v.themeId {
                    EonThemeCoverImage(themeId: themeId, remote: v.themes.first { $0.id == themeId }?.thumb, blurRadius: v.blur ? 8 : 0)
                } else if v.ownImage, let cover = model.noteMeta[noteId]?.cover {
                    CoverFill(CardMapping.cover(cover)).blur(radius: v.blur ? 8 : 0)
                } else {
                    PanelLook.fill
                }
            }
            .overlay(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 5) {
                    Text(v.styleName)
                        .font(v.font == "serif" ? EonFonts.display(size: 12.5, weight: 600) : EonStyleLogic.sample(v.font))
                        .foregroundStyle(ink)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .padding(.bottom, 2)
                    Capsule().fill(ink.opacity(0.25)).frame(height: 3).padding(.trailing, 18)
                    Capsule().fill(ink.opacity(0.25)).frame(height: 3).padding(.trailing, 40)
                    Capsule().fill(ink.opacity(0.25)).frame(height: 3).padding(.trailing, 28)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 12)
                .padding(.top, 11)
                .frame(width: 128, height: 88, alignment: .topLeading)
                .background(paper, in: UnevenRoundedRectangle(topLeadingRadius: 7, topTrailingRadius: 7, style: .continuous))
                .nativeShadow(.card)
            }
            .clipShape(shape)
            .overlay(shape.strokeBorder(PanelLook.edge, lineWidth: 0.5))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Preview: \(v.styleName)")
    }

    private func themesSection(_ v: NoteStyleValue) -> some View {
        PanelSection("Note theme", value: v.ownImage ? "Your image" : nil) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                plainTile(v)
                ForEach(EonStyleLogic.featured(v.themes, current: v.current), id: \.id) { themeTile($0, v) }
            }
            imageButton(v)
                .padding(.top, 2)
            if v.hasBackdrop { blurRow(v) }
        } trailing: {
            if v.themes.count > 8 { PanelLink("All themes") { showAllThemes = true } }
        }
    }

    private func imageButton(_ v: NoteStyleValue) -> some View {
        Button { pickImage() } label: {
            HStack(spacing: 6) {
                if uploading { ProgressView().controlSize(.mini) } else { WebIconView(.image, size: 14) }
                Text(uploading ? "Uploading…" : v.ownImage ? "Replace your image…" : "Use your own image…")
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(EonCapsuleButtonStyle())
        .disabled(!v.canEdit || uploading)
        .foleviTooltip("PNG, JPEG, WebP or GIF, up to 20 MB")
    }

    /// Your own picture as the note's theme (ThemeGallery.tsx): it's uploaded into the note.
    private func pickImage() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.png, .jpeg, .webP, .gif]
        let id = noteId
        guard panel.runModal() == .OK, let url = panel.url else { return }
        // (Its size first: a huge file isn't read just to be refused.)
        guard ((try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) <= 20 * 1024 * 1024 else { return model.toast("Images can be up to 20 MB.", tone: .error) }
        guard let type = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType, let data = try? Data(contentsOf: url) else { return model.toast("That file couldn't be read.", tone: .error) }
        uploading = true
        model.perform {
            defer { uploading = false }
            _ = try await model.client.command(.noteThemeImage(id: id, data: data.base64EncodedString(), mimeType: type, name: url.lastPathComponent))
        }
    }

    private func setTheme(_ id: String) {
        model.perform { _ = try await model.client.command(.noteThemeSet(id: noteId, theme: id)) }
    }

    private func plainTile(_ v: NoteStyleValue, height: CGFloat = 46) -> some View {
        EonThemeTile(name: "Plain", selected: v.current == "plain", height: height, action: { setTheme("plain") }) {
            ZStack {
                Color(white: scheme == .dark ? 0.2 : 0.955)
                RoundedRectangle(cornerRadius: 3, style: .continuous).fill(plainPaper)
                    .overlay(alignment: .topLeading) {
                        VStack(alignment: .leading, spacing: 3) {
                            Capsule().fill(plainInk.opacity(0.6)).frame(width: 14, height: 2.5)
                            Capsule().fill(plainInk.opacity(0.22)).frame(width: 24, height: 2)
                            Capsule().fill(plainInk.opacity(0.22)).frame(width: 19, height: 2)
                        }
                        .padding(5)
                    }
                    .frame(width: height * 0.8, height: height * 0.72)
                    .shadow(color: .black.opacity(0.12), radius: 1.5, y: 0.5)
            }
        }
        .disabled(!v.canEdit)
    }

    private func themeTile(_ theme: NoteStyleTheme, _ v: NoteStyleValue, height: CGFloat = 46) -> some View {
        EonThemeTile(name: theme.name, selected: v.current == theme.id, locked: theme.locked, height: height, action: { setTheme(theme.id) }) {
            EonThemeCoverImage(themeId: theme.id, remote: theme.thumb)
        }
        .disabled(!v.canEdit)
    }

    private func blurRow(_ v: NoteStyleValue) -> some View {
        HStack {
            Text("Blur background")
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.label)
            Spacer(minLength: 0)
            Toggle("Blur background", isOn: Binding(
                get: { v.blur },
                set: { on in updateStyle { $0.blur = on } }
            ))
            .labelsHidden()
            .toggleStyle(.switch)
            .controlSize(.small)
            .disabled(!v.canEdit)
        }
        .frame(minHeight: PanelLook.control)
    }

    private func allThemesSheet(_ v: NoteStyleValue) -> some View {
        let q = themeSearch.trimmingCharacters(in: .whitespacesAndNewlines)
        let filtered = q.isEmpty ? v.themes : v.themes.filter { $0.name.localizedCaseInsensitiveContains(q) }
        return VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Note theme").font(EonFonts.display(size: 18, weight: 600)).foregroundStyle(MacLook.Colors.label)
                    Text("A theme sets the cover and background, the colors, the separator and the font. You can change any of them afterwards.")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                InspectorSearchBox(text: $themeSearch, placeholder: "Search themes")
            }
            .padding(.horizontal, 20)
            .padding(.top, 18)
            .padding(.bottom, 12)

            ScrollView(.vertical) {
                if filtered.isEmpty {
                    PanelEmpty(icon: .palette, title: "No themes match", message: "Try another name.")
                } else {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: 4), spacing: 14) {
                        if q.isEmpty { plainTile(v, height: 76) }
                        ForEach(filtered, id: \.id) { themeTile($0, v, height: 76) }
                    }
                    // (Room for the chosen one's ring.)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 4)
                    .padding(.bottom, 12)
                }
            }
            .frame(maxHeight: .infinity)

            Rectangle().fill(PanelLook.edge).frame(height: 0.5)
            HStack {
                imageButton(v).fixedSize()
                Spacer()
                Button("Done") { showAllThemes = false }
                    .buttonStyle(EonCapsuleButtonStyle(prominent: true))
                    .keyboardShortcut(.defaultAction)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
        .frame(width: 580, height: 540)
        .background(MacLook.Colors.window)
        .onExitCommand { showAllThemes = false }
        .macNativeChrome()
        .environment(\.nativeChrome, EonFonts.brandChrome)
        .font(EonFonts.body)
    }

    private func updateStyle(_ mutate: (inout NoteStyleSetArgs) -> Void) {
        var args = NoteStyleSetArgs(id: noteId)
        mutate(&args)
        model.perform {
            _ = try await model.client.command(Commands.NoteStyleSet(args))
        }
    }
}

/// A theme's picture with its name under it, the chosen one ringed.
private struct EonThemeTile<Picture: View>: View {
    let name: String
    let selected: Bool
    var locked = false
    let height: CGFloat
    let action: () -> Void
    @ViewBuilder let picture: Picture
    @State private var hovering = false
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            VStack(spacing: 5) {
                Color.clear
                    .frame(height: height)
                    .frame(maxWidth: .infinity)
                    .background { picture }
                    .overlay { if hovering, isEnabled { Color.white.opacity(0.14) } }
                    .overlay(alignment: .topTrailing) {
                        if locked {
                            WebIconView(.lock, size: 10)
                                .foregroundStyle(.white)
                                .frame(width: 18, height: 18)
                                .background(.black.opacity(0.6), in: Circle())
                                .padding(4)
                        }
                    }
                    .clipShape(PanelLook.shape)
                    .overlay(PanelLook.shape.strokeBorder(PanelLook.swatchEdge.opacity(0.6), lineWidth: 0.5))
                    .overlay {
                        if selected {
                            RoundedRectangle(cornerRadius: PanelLook.radius + 2.5, style: .continuous)
                                .strokeBorder(PanelLook.ring, lineWidth: 1.5)
                                .padding(-2.5)
                        }
                    }

                Text(name)
                    .font(selected ? EonFonts.smallStrong : EonFonts.small)
                    .foregroundStyle(selected || hovering ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .opacity(isEnabled ? 1 : 0.5)
        .onHover { hovering = $0 }
        .foleviTooltip(locked ? "\(name), not on this plan" : name)
        .accessibilityLabel(locked ? "\(name), not on this plan" : name)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// The three separators as small drawings (the web's icons: two lines, dots, a squiggle).
private struct SeparatorSample: View {
    let id: String
    var body: some View {
        Group {
            switch id {
            case "dots": WebIconView(.grip, size: 13)
            case "doodle":
                Path { p in
                    p.move(to: CGPoint(x: 1, y: 9))
                    p.addQuadCurve(to: CGPoint(x: 7, y: 8), control: CGPoint(x: 4, y: 3))
                    p.addQuadCurve(to: CGPoint(x: 13, y: 7), control: CGPoint(x: 10, y: 13))
                    p.addQuadCurve(to: CGPoint(x: 15, y: 6), control: CGPoint(x: 14.4, y: 5))
                }
                .stroke(style: StrokeStyle(lineWidth: WebIconView.lineWidth, lineCap: .round))
                .frame(width: 16, height: 16)
            default: WebIconView(.equal, size: 13)
            }
        }
        .frame(width: 14)
    }
}

// MARK: - 2. Format Panel (FormatPanel.tsx: text, groups, marks, lists, indent and alignment, decorations, blocks, link, colors)

@MainActor
private struct EonFormatInspector: View {
    @Bindable var model: FrameModel

    @State private var linkDraft = ""

    private var state: EditorStateEvent? { model.editorState }
    private var fmt: EditorFormatState? { state?.format }
    private var canEdit: Bool { state?.canEdit ?? true }
    private var marks: Set<EditorMark> { Set(state?.marks ?? []) }

    private static let textColors: [(id: String, name: String, color: Color)] = [
        ("muted", "Muted", Color(nsColor: .secondaryLabelColor)),
        ("accent", "Accent", Color(red: 0.25, green: 0.45, blue: 0.78)),
        ("moss", "Moss", Color(red: 0.28, green: 0.56, blue: 0.36)),
        ("marigold", "Marigold", Color(red: 0.78, green: 0.55, blue: 0.16)),
        ("plum", "Plum", Color(red: 0.56, green: 0.34, blue: 0.66)),
        ("coral", "Coral", Color(red: 0.80, green: 0.36, blue: 0.30)),
    ]

    private static let highlights: [(id: String, name: String, color: Color)] = [
        ("yellow", "Yellow", Color(red: 0.98, green: 0.90, blue: 0.48)),
        ("green", "Green", Color(red: 0.72, green: 0.92, blue: 0.76)),
        ("blue", "Blue", Color(red: 0.72, green: 0.86, blue: 0.98)),
        ("pink", "Pink", Color(red: 0.98, green: 0.76, blue: 0.86)),
    ]

    private static let codeLanguages: [(id: String, label: String)] = [
        ("plaintext", "Plain text"), ("javascript", "JavaScript"), ("typescript", "TypeScript"),
        ("python", "Python"), ("swift", "Swift"), ("rust", "Rust"), ("go", "Go"),
        ("java", "Java"), ("kotlin", "Kotlin"), ("c", "C"), ("cpp", "C++"), ("csharp", "C#"),
        ("ruby", "Ruby"), ("php", "PHP"), ("html", "HTML"), ("css", "CSS"), ("scss", "SCSS"),
        ("json", "JSON"), ("yaml", "YAML"), ("toml", "TOML"), ("markdown", "Markdown"),
        ("sql", "SQL"), ("bash", "Shell / Bash"), ("dockerfile", "Dockerfile"),
        ("graphql", "GraphQL"), ("latex", "LaTeX"), ("mermaid", "Mermaid"), ("xml", "XML"), ("diff", "Diff"),
    ]

    private static let textStyleItems: [(style: TextStyleName, label: String, font: Font)] = [
        (.title, "Title", EonFonts.display(size: 15, weight: 700)),
        (.subtitle, "Subtitle", EonFonts.display(size: 13.5, weight: 600)),
        (.heading, "Heading", EonFonts.sans(size: 13, weight: 600)),
        (.strong, "Strong", EonFonts.sans(size: 12, weight: 600)),
        (.body, "Body", EonFonts.sans(size: 13, weight: 400)),
        (.caption, "Caption", EonFonts.sans(size: 11, weight: 400)),
    ]

    private static let markButtons: [(mark: EditorMark, label: String, icon: WebIcon)] = [
        (.bold, "Bold (⌘B)", .bold),
        (.italic, "Italic (⌘I)", .italic),
        (.underline, "Underline (⌘U)", .underline),
        (.strike, "Strikethrough (⇧⌘X)", .strikethrough),
        (.code, "Inline code (⌘E)", .codeXml),
    ]

    private static let listItems: [(block: EditorBlock, label: String, icon: WebIcon)] = [
        (.todo, "To-do", .squareCheck),
        (.toggle, "Toggle", .play),
        (.bulleted, "Bullets", .list),
        (.numbered, "Numbers", .listOrdered),
    ]

    private static let blockItems: [(block: EditorBlock, label: String, icon: WebIcon)] = [
        (.quote, "Quote", .quote),
        (.callout, "Callout", .stickyNote),
        (.code, "Code", .codeXml),
    ]

    private static let alignItems: [(align: BlockAlign, label: String, icon: WebIcon)] = [
        (.left, "Align left", .textAlignStart),
        (.center, "Align center", .textAlignCenter),
        (.right, "Align right", .textAlignEnd),
        (.justify, "Justify", .textAlignJustify),
    ]

    private static let calloutTones: [(tone: CalloutTone, color: Color)] = [
        (.note, MacLook.Colors.secondary),
        (.info, Color.blue),
        (.success, MacLook.Colors.green),
        (.warning, MacLook.Colors.orange),
        (.danger, MacLook.Colors.red),
    ]

    private var inCode: Bool { state?.block == "code" }
    private var hasBlockTools: Bool { fmt?.blockTools ?? true }

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: PanelLook.section) {
                textSection.disabled(inCode)
                groupsSection.disabled(!hasBlockTools).foleviTooltip(blockHint)
                VStack(spacing: PanelLook.gap) {
                    marksRow.disabled(inCode)
                    listsRow.disabled(inCode)
                    indentAndAlignment
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Text and block formatting")
                decorationsSection.disabled(!hasBlockTools).foleviTooltip(blockHint)
                blocksSection
                if state?.block == "callout" { calloutToneSection }
                if inCode { codeLanguageSection }
                linkSection.disabled(inCode)
                textColorSection.disabled(inCode)
                highlightSection.disabled(inCode)
                blockActionsSection
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.s)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
        .disabled(!canEdit)
        // The link field follows the caret: it shows the address of the link under it.
        .onChange(of: state?.linkHref, initial: true) { _, href in linkDraft = href ?? "" }
    }

    private var textSection: some View {
        PanelSection("Text") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: PanelLook.gap), count: 3), spacing: PanelLook.gap) {
                ForEach(Self.textStyleItems, id: \.style) { item in
                    PanelTile(title: item.label, font: item.font, on: !inCode && fmt?.textStyle == item.style) {
                        applyFormat { $0.textStyle = item.style }
                    }
                }
            }
        }
    }

    private var groupsSection: some View {
        PanelSection("Groups") {
            HStack(spacing: PanelLook.gap) {
                PanelTile(icon: .fileText, title: "Page", on: fmt?.group != .card) { applyFormat { $0.group = .page } }
                PanelTile(icon: .panelTop, title: "Card", on: fmt?.group == .card) { applyFormat { $0.group = fmt?.group == .card ? .page : .card } }
            }
        }
    }

    /// Why Groups, alignment and Decorations are off. (A tooltip: the line of text the web shows would push every control
    /// under it down as the caret moves.)
    private var blockHint: String { hasBlockTools || !canEdit ? "" : "Put the cursor in text, a list or a quote to use these." }

    private var marksRow: some View {
        PanelTrack {
            ForEach(Self.markButtons, id: \.mark) { item in
                PanelSegment(on: marks.contains(item.mark), help: item.label, action: { model.editor(.format(mark: item.mark)) }) {
                    WebIconView(item.icon, size: 15)
                }
            }
        }
    }

    private var listsRow: some View {
        PanelTrack {
            ForEach(Self.listItems, id: \.block) { item in
                // (The one it is already turns back into plain text: EditorBlock.)
                PanelSegment(on: state?.block == item.block.rawValue, help: item.label, action: { model.editor(.format(block: item.block)) }) {
                    WebIconView(item.icon, size: 15)
                }
            }
        }
    }

    private var indentAndAlignment: some View {
        HStack(spacing: PanelLook.gap) {
            PanelTrack {
                PanelSegment(on: false, help: "Outdent (⇧Tab)", action: { model.editor(.outdent) }) { WebIconView(.listIndentDecrease, size: 15) }
                PanelSegment(on: false, help: "Indent (Tab)", action: { model.editor(.indent) }) { WebIconView(.listIndentIncrease, size: 15) }
            }
            .frame(width: 88)
            PanelTrack {
                ForEach(Self.alignItems, id: \.align) { item in
                    PanelSegment(on: hasBlockTools && (fmt?.align ?? .left) == item.align, help: item.label, action: { applyFormat { $0.align = item.align } }) {
                        WebIconView(item.icon, size: 15)
                    }
                }
            }
            .disabled(!hasBlockTools)
        }
    }

    private var decorationsSection: some View {
        PanelSection("Decorations") {
            HStack(spacing: PanelLook.gap) {
                decoration("focus", "Focus") { Capsule().frame(width: 2.5, height: 15) }
                decoration("block", "Block") {
                    RoundedRectangle(cornerRadius: 3, style: .continuous).fill(MacLook.Colors.label.opacity(0.16))
                        .overlay(RoundedRectangle(cornerRadius: 3, style: .continuous).strokeBorder(MacLook.Colors.label.opacity(0.35), lineWidth: 0.75))
                        .frame(width: 18, height: 12)
                }
            }
        }
    }

    private func decoration<Mark: View>(_ id: String, _ title: String, @ViewBuilder mark: () -> Mark) -> some View {
        let on = fmt?.decoration == id
        return Button {
            applyFormat { $0.decoration = on ? .clear : .set(id) }
        } label: {
            HStack(spacing: 8) {
                mark()
                Text(title).font(EonFonts.body)
            }
            .foregroundStyle(MacLook.Colors.label)
            .frame(maxWidth: .infinity, minHeight: PanelLook.tile)
        }
        .buttonStyle(PanelTileStyle(on: on))
        .foleviTooltip(id == "focus" ? "A line beside the text" : "A background behind the text")
        .accessibilityLabel(title)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var blocksSection: some View {
        PanelSection("Blocks") {
            HStack(spacing: PanelLook.gap) {
                ForEach(Self.blockItems, id: \.block) { item in
                    PanelTile(icon: item.icon, title: item.label, on: state?.block == item.block.rawValue) {
                        model.editor(.format(block: item.block))
                    }
                }
            }
        }
    }

    private var calloutToneSection: some View {
        PanelSection("Callout tone", value: fmt?.calloutTone?.rawValue.capitalized) {
            SwatchRow {
                ForEach(Self.calloutTones, id: \.tone) { item in
                    ColorDotButton(fill: item.color, selected: fmt?.calloutTone == item.tone, label: item.tone.rawValue.capitalized) {
                        applyFormat { $0.calloutTone = item.tone }
                    }
                }
            }
        }
    }

    private var codeLanguageSection: some View {
        let current = fmt?.codeLanguage ?? "plaintext"
        return PanelSection("Language") {
            Menu {
                ForEach(Self.codeLanguages, id: \.id) { lang in
                    Toggle(lang.label, isOn: Binding(get: { current == lang.id }, set: { _ in applyFormat { $0.codeLanguage = lang.id } }))
                }
            } label: {
                PanelPopUpLabel(title: Self.codeLanguages.first { $0.id == current }?.label ?? current.capitalized)
            }
            .menuStyle(.button)
            .buttonStyle(PanelTileStyle())
            .menuIndicator(.hidden)
            .accessibilityLabel("Language")
        }
    }

    private var linkSection: some View {
        let linked = state?.link == true
        let typed = linkDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        return PanelSection("Link") {
            HStack(spacing: PanelLook.gap) {
                PanelField(text: $linkDraft, placeholder: "Paste or type a link", onSubmit: applyLink)
                Button(linked ? "Update" : "Link", action: applyLink)
                    .buttonStyle(EonCapsuleButtonStyle())
                    .disabled(typed.isEmpty || typed == state?.linkHref)
            }
            if linked {
                Button { model.editor(.link(href: nil)) } label: {
                    HStack(spacing: 6) {
                        WebIconView(.unlink, size: 14)
                        Text("Remove link")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(EonCapsuleButtonStyle())
            } else {
                Text("Links the selected text (⌥⌘K).")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
        }
    }

    private func applyLink() {
        let typed = linkDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        if typed.isEmpty {
            // (An emptied address takes the link away, as in the web's field.)
            if state?.link == true { model.editor(.link(href: nil)) }
            return
        }
        model.editor(.link(href: typed))
        // (A new link leaves the caret after it, with nothing to update: the field is ready for the next one.)
        if state?.link != true { linkDraft = "" }
    }

    private var textColorSection: some View {
        let current = fmt?.textColor
        return PanelSection("Text color", value: Self.textColors.first { $0.id == current }?.name ?? "Default") {
            SwatchRow {
                ColorDotButton(fill: PanelLook.picture, kind: .auto(ink: MacLook.Colors.label), selected: current == nil, label: "Default") {
                    applyFormat { $0.textColor = .clear }
                }
                ForEach(Self.textColors, id: \.id) { c in
                    ColorDotButton(fill: c.color, selected: current == c.id, label: c.name) {
                        applyFormat { $0.textColor = .set(c.id) }
                    }
                }
            }
        }
    }

    private var highlightSection: some View {
        let current = fmt?.highlight
        return PanelSection("Highlight", value: Self.highlights.first { $0.id == current }?.name ?? "None") {
            SwatchRow {
                ColorDotButton(fill: PanelLook.picture, kind: .none, selected: current == nil, label: "None") {
                    applyFormat { $0.highlight = .clear }
                }
                ForEach(Self.highlights, id: \.id) { c in
                    ColorDotButton(fill: c.color, selected: current == c.id, label: c.name) {
                        applyFormat { $0.highlight = .set(c.id) }
                    }
                }
            }
        }
    }

    private var blockActionsSection: some View {
        PanelSection("This block") {
            PanelTrack {
                PanelSegment(on: false, help: "Move up (⌥⇧↑)", action: { model.editor(.blockMove(dir: .up)) }) { WebIconView(.arrowUp, size: 15) }
                PanelSegment(on: false, help: "Move down (⌥⇧↓)", action: { model.editor(.blockMove(dir: .down)) }) { WebIconView(.arrowDown, size: 15) }
                PanelSegment(on: false, help: "Duplicate (⌘D)", action: { model.editor(.blockDuplicate) }) { WebIconView(.copy, size: 15) }
            }
            Button {
                applyFormat { $0.clear = true }
            } label: {
                HStack(spacing: 6) {
                    WebIconView(.eraser, size: 14)
                    Text("Clear formatting")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(EonCapsuleButtonStyle())
            .disabled(inCode)
        }
    }

    private func applyFormat(_ mutate: (inout FormatSetArgs) -> Void) {
        var args = FormatSetArgs()
        mutate(&args)
        model.editor(EditorCommands.FormatSet(args))
    }
}

/// A pop-up's face in the panel: what's chosen, and the two chevrons at its end.
private struct PanelPopUpLabel: View {
    let title: String
    var icon: AnyView?
    var body: some View {
        HStack(spacing: 7) {
            if let icon { icon }
            Text(title).font(EonFonts.body).foregroundStyle(MacLook.Colors.label).lineLimit(1)
            Spacer(minLength: 4)
            WebIconView(.chevronsUpDown, size: 13).foregroundStyle(MacLook.Colors.secondary)
        }
        .padding(.horizontal, 10)
        .frame(maxWidth: .infinity, minHeight: PanelLook.tile)
    }
}

// MARK: - 3. Insert Panel (InsertPanel.tsx, powered by InsertCatalog + Vector Art)

@MainActor
@Observable
private final class EonInsertEditorSlice {
    var canEdit = true
    var allowStockPhotos = true
    @ObservationIgnored private var observer: Observer?

    func bind(model: FrameModel) {
        observer?.cancel()
        observer = Observer { [weak self, weak model] in
            guard let self, let model else { return }
            let nextEdit = model.editorState?.canEdit ?? true
            if self.canEdit != nextEdit { self.canEdit = nextEdit }
            let nextPhotos = model.session.value?.mode != .local
            if self.allowStockPhotos != nextPhotos { self.allowStockPhotos = nextPhotos }
        }
    }

    func cancel() {
        observer?.cancel()
        observer = nil
    }
}

/// What the Insert panel's search finds: words starting with what's typed ("tab" finds Tabs and Table, not
/// "database"), and a query with a space in it as a phrase (InsertPanel.tsx matches).
enum EonInsertSearch {
    static let table = "simple table grid rows columns size"

    static func matches(_ query: String, _ text: String) -> Bool {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return true }
        let t = text.lowercased()
        if q.contains(" ") { return t.contains(q) }
        return t.split { !$0.isLetter && !$0.isNumber }.contains { $0.hasPrefix(q) }
    }
}

@MainActor
private struct EonInsertInspector: View {
    let model: FrameModel
    @State private var query = ""
    @State private var slice = EonInsertEditorSlice()

    private var filteredSections: [(title: String, tiles: [InsertTileSpec])] {
        InsertCatalog.sections.compactMap { section in
            let tiles = section.tiles.filter { tile in
                if !slice.allowStockPhotos && tile.kind == "image-from-unsplash" { return false }
                return EonInsertSearch.matches(query, "\(tile.label) \(tile.keywords)")
            }
            return tiles.isEmpty ? nil : (title: section.title, tiles: tiles)
        }
    }

    var body: some View {
        let sections = filteredSections
        let table = EonInsertSearch.matches(query, EonInsertSearch.table)
        VStack(spacing: 0) {
            InspectorSearchBox(text: $query, placeholder: "Search blocks")
                .padding(.horizontal, MacLook.Space.m)
                .padding(.top, MacLook.Space.s)
                .padding(.bottom, MacLook.Space.s)

            ScrollView(.vertical) {
                LazyVStack(alignment: .leading, spacing: PanelLook.section) {
                    if sections.isEmpty && !table {
                        PanelEmpty(icon: .search, title: "No blocks match", message: "Try another word.")
                    } else {
                        ForEach(sections, id: \.title) { section in
                            PanelSection(section.title) {
                                LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                                    ForEach(section.tiles, id: \.kind) { tile in
                                        EonInsertTileButton(tile: tile) {
                                            model.editor(.insert(kind: tile.kind))
                                        }
                                    }
                                }
                            }
                        }
                        // (Last, after Data and more, as in the web's panel.)
                        if table {
                            EonSimpleTablePicker { r, c in
                                model.editor(.insert(kind: "quick-table-\(r)x\(c)"))
                            }
                        }
                    }
                }
                .padding(.horizontal, MacLook.Space.m)
                .padding(.top, MacLook.Space.s)
                .padding(.bottom, MacLook.Space.xl)
            }
            .scrollIndicators(.never)
            .eonSoftTopScrollEdge()
        }
        .disabled(!slice.canEdit)
        .opacity(slice.canEdit ? 1 : 0.6)
        .onAppear { slice.bind(model: model) }
        .onDisappear { slice.cancel() }
    }
}

@MainActor
private struct EonSimpleTablePicker: View {
    static let rows = 5, columns = 8
    private static let gap: CGFloat = 4, cell: CGFloat = 18, inset: CGFloat = 8

    let onPick: (Int, Int) -> Void
    @State private var hover: (row: Int, column: Int)?

    var body: some View {
        PanelSection("Table") {
            GeometryReader { geo in
                VStack(spacing: Self.gap) {
                    ForEach(1...Self.rows, id: \.self) { r in
                        HStack(spacing: Self.gap) {
                            ForEach(1...Self.columns, id: \.self) { c in
                                let lit = hover.map { r <= $0.row && c <= $0.column } ?? false
                                RoundedRectangle(cornerRadius: 3, style: .continuous)
                                    .fill(lit ? MacLook.Colors.label.opacity(0.32) : PanelLook.picture)
                                    .overlay(RoundedRectangle(cornerRadius: 3, style: .continuous).strokeBorder(lit ? MacLook.Colors.label.opacity(0.6) : PanelLook.edge, lineWidth: 0.75))
                                    .accessibilityElement()
                                    .accessibilityLabel("\(r) by \(c) table")
                                    .accessibilityAddTraits(.isButton)
                                    .accessibilityAction { onPick(r, c) }
                            }
                        }
                    }
                }
                .padding(Self.inset)
                .contentShape(Rectangle())
                // (One hover for the whole grid: the gaps between the squares belong to the square before them.)
                .onContinuousHover { phase in
                    switch phase {
                    case .active(let p): hover = Self.square(at: p, width: geo.size.width)
                    case .ended: hover = nil
                    }
                }
                .onTapGesture { p in
                    let at = Self.square(at: p, width: geo.size.width)
                    onPick(at.row, at.column)
                }
            }
            .frame(height: Self.inset * 2 + CGFloat(Self.rows) * Self.cell + CGFloat(Self.rows - 1) * Self.gap)
            .panelCard()
        } trailing: {
            Text(hover.map { "\($0.row) × \($0.column)" } ?? "Rows × columns")
                .font(EonFonts.small)
                .monospacedDigit()
                .foregroundStyle(MacLook.Colors.secondary)
        }
    }

    static func square(at p: CGPoint, width: CGFloat) -> (row: Int, column: Int) {
        let w = (width - inset * 2 + gap) / CGFloat(columns)
        let c = Int(((p.x - inset) / w).rounded(.down)) + 1
        let r = Int(((p.y - inset) / (cell + gap)).rounded(.down)) + 1
        return (min(rows, max(1, r)), min(columns, max(1, c)))
    }
}

private struct EonInsertTileButton: View {
    let tile: InsertTileSpec
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                ZStack {
                    PanelLook.picture
                    if let key = tile.preview {
                        InsertPicture(preview: key, hue: tile.hue)
                    } else {
                        dividerPreview(tile.kind)
                    }
                }
                .frame(height: 46)
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))

                Text(tile.label)
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
            .padding(5)
            .padding(.bottom, 1)
        }
        .buttonStyle(PanelTileStyle())
        .foleviTooltip(tile.name ?? tile.label)
        .accessibilityLabel(tile.name ?? tile.label)
    }

    @ViewBuilder
    private func dividerPreview(_ kind: String) -> some View {
        let thickness: CGFloat = switch kind {
        case "divider-extra-light": 0.5
        case "divider-light": 1
        case "divider-strong": 2.5
        default: 1.5
        }
        if kind == "page-break" {
            HStack(spacing: 4) {
                Rectangle().fill(MacLook.Colors.tertiary).frame(height: 1)
                WebIconView(.fileText, size: 12).foregroundStyle(MacLook.Colors.secondary)
                Rectangle().fill(MacLook.Colors.tertiary).frame(height: 1)
            }
            .padding(.horizontal, 10)
        } else {
            Rectangle()
                .fill(MacLook.Colors.secondary.opacity(kind == "divider-extra-light" ? 0.35 : 0.7))
                .frame(height: thickness)
                .padding(.horizontal, 12)
        }
    }
}

// MARK: - 4. Foli AI Panel

@MainActor
private struct EonAIInspector: View {
    @Bindable var model: FrameModel
    @Bindable var chat: FoliChatModel
    @Binding var mode: EonAIMode
    let noteId: String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var reviewModel: ReviewModel?
    @State private var study: NoteStudyModel?
    @State private var writer: NoteWriteModel?

    var body: some View {
        VStack(spacing: 0) {
            modeBar
                .padding(.horizontal, MacLook.Space.m)
                .padding(.vertical, 8)

            switch mode {
            case .write:
                if let writer {
                    NoteWriteView(
                        model: writer,
                        title: model.noteMeta[noteId]?.title ?? "",
                        readOnly: model.noteTools[noteId]?.readOnly ?? false,
                        flowcharts: model.session.value?.mode != .local,
                        purchases: model.session.value?.capabilities.purchases ?? false,
                        onBilling: { model.open(.web("/settings/billing")) }
                    )
                    .eonSoftTopScrollEdge()
                } else {
                    Color.clear.onAppear { writer = makeWriter() }
                }
            case .ask:
                askBody
            case .study:
                studyBody
            }
        }
        .onChange(of: reduceMotion, initial: true) { _, r in
            chat.reduceMotion = r
        }
        .onChange(of: chat.historyOpen) { _, open in
            if open && mode != .ask {
                mode = .ask
            }
        }
        .onChange(of: noteId) { _, nextId in
            writer?.close()
            writer = nil
            if mode == .study {
                reviewModel = makeReviewModel(for: nextId)
                study = NoteStudyModel(client: model.client, noteId: nextId)
            } else {
                reviewModel = nil
            }
        }
        .onChange(of: mode) { _, next in
            if next == .study {
                if reviewModel?.noteId != noteId {
                    reviewModel = makeReviewModel(for: noteId)
                    study = NoteStudyModel(client: model.client, noteId: noteId)
                }
            }
        }
        .onAppear {
            if mode == .study && reviewModel?.noteId != noteId {
                reviewModel = makeReviewModel(for: noteId)
                study = NoteStudyModel(client: model.client, noteId: noteId)
            }
        }
        .onDisappear {
            reviewModel = nil
            writer?.close()
            writer = nil
        }
        .onChange(of: chat.announcement) { _, text in
            guard let text else { return }
            AccessibilityNotification.Announcement(text).post()
        }
        .confirmationDialog(
            "Some notes changed after Foli AI's edits",
            isPresented: Binding(get: { chat.undoConflict != nil }, set: { if !$0 { chat.dismissUndoConflict() } }),
            titleVisibility: .visible
        ) {
            if let c = chat.undoConflict {
                Button("Undo anyway", role: .destructive) { chat.undo(c.run, force: .all) }
                Button("Undo the rest") { chat.undo(c.run, force: .rest) }
                Button("Cancel", role: .cancel) { chat.dismissUndoConflict() }
            }
        } message: {
            Text("Undo anyway puts them back as they were before Foli AI. The later edits stay in version history.")
        }
        .animation(EonMotion.subtle(reduceMotion: reduceMotion), value: chat.historyOpen)
    }

    private var modeBar: some View {
        PanelChoice(items: EonAIMode.allCases, selection: mode, help: \.help) { mode = $0 } label: { item, on in
            Text(item.title).font(on ? EonFonts.headline : EonFonts.body)
        }
    }

    @ViewBuilder
    private var askBody: some View {
        VStack(spacing: 0) {
            ZStack {
                if chat.historyOpen {
                    EonAIHistoryList(chat: chat)
                        .transition(reduceMotion ? .opacity : .move(edge: .leading).combined(with: .opacity))
                } else if chat.isEmpty && !chat.isLoading {
                    EonAIWelcomeView(chat: chat)
                        .transition(.opacity)
                } else {
                    EonAIThread(chat: chat, model: model)
                        .transition(.opacity)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .clipped()

            if !chat.historyOpen {
                EonAIComposer(chat: chat)
            }
        }
    }

    @ViewBuilder
    private var studyBody: some View {
        if let review = reviewModel, let study, study.noteId == noteId {
            EonAIStudyView(review: review, study: study, noteId: noteId, model: model, canMake: model.noteTools[noteId]?.readOnly == false && writer?.busy == nil) { task in
                if writer == nil { writer = makeWriter() }
                mode = .write
                writer?.run(task)
            }
            // (Read again as the note changes, for cards just added.)
            .task(id: model.noteTools[noteId]) { await study.load() }
        } else {
            ProgressView()
                .controlSize(.small)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    /// Write, for this note; a change to the whole note goes to Ask, where the agent shows it first.
    private func makeWriter() -> NoteWriteModel {
        let feedback = ScreenFeedback(toast: { [weak model] t in
            model?.toast(t.message, tone: t.tone == .error ? .error : t.tone == .success ? .success : .info, actionTitle: t.actionTitle, action: t.action)
        })
        let made = NoteWriteModel(client: model.client, noteId: noteId, feedback: feedback)
        made.onAgent = { request in
            mode = .ask
            chat.changeNote(request)
        }
        made.onOpenNote = { [weak model] id in model?.open(.note(id)) }
        return made
    }

    private func makeReviewModel(for id: String) -> ReviewModel {
        let feedback = ScreenFeedback(
            toast: { t in
                let tone: FrameToast.Tone = switch t.tone {
                case .info: .info
                case .success: .success
                case .error: .error
                }
                model.toast(t.message, tone: tone, actionTitle: t.actionTitle, action: t.action)
            },
            copy: { text in
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(text, forType: .string)
            }
        )
        return ReviewModel(client: model.client, feedback: feedback, noteId: id)
    }
}

@MainActor
private struct EonAIStudyView: View {
    @Bindable var review: ReviewModel
    let study: NoteStudyModel
    let noteId: String
    let model: FrameModel
    let canMake: Bool
    let onMake: (String) -> Void

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 14) {
                if let card = review.card {
                    HStack {
                        Text("\(review.left) due")
                            .font(EonFonts.smallMedium)
                            .monospacedDigit()
                            .foregroundStyle(MacLook.Colors.secondary)
                        Spacer()
                        PanelLink("Open full review") {
                            model.open(.web("/review?note=\(noteId)"))
                        }
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        Text(card.front)
                            .font(EonFonts.display(size: 16, weight: 600))
                            .foregroundStyle(MacLook.Colors.label)
                            .fixedSize(horizontal: false, vertical: true)

                        if review.revealed {
                            Divider()
                                .opacity(0.45)
                            Text(card.back)
                                .font(EonFonts.body)
                                .foregroundStyle(MacLook.Colors.label)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .panelCard()

                    if review.revealed {
                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 6), GridItem(.flexible(), spacing: 6)], spacing: 6) {
                            ratingButton("again", label: "Again", interval: card.intervals.again)
                            ratingButton("hard", label: "Hard", interval: card.intervals.hard)
                            ratingButton("good", label: "Good", interval: card.intervals.good)
                            ratingButton("easy", label: "Easy", interval: card.intervals.easy)
                        }
                    } else {
                        Button {
                            review.reveal()
                        } label: {
                            Text("Show answer")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(EonCapsuleButtonStyle(prominent: true))
                    }
                } else if review.reviewed > 0 {
                    VStack(spacing: 8) {
                        WebIconView(.layers, size: 22)
                            .foregroundStyle(MacLook.Colors.tertiary)
                        Text("All caught up for this note")
                            .font(EonFonts.headline)
                            .foregroundStyle(MacLook.Colors.label)
                            .multilineTextAlignment(.center)
                        Text("You reviewed \(ReviewModel.cardCount(review.reviewed)) this session.")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .multilineTextAlignment(.center)
                        Button("Open all reviews") {
                            model.open(.web("/review"))
                        }
                        .buttonStyle(EonCapsuleButtonStyle())
                        .padding(.top, 4)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 28)
                }
                if review.card != nil || review.reviewed > 0 { InspectorSectionLabel("Cards and quiz in this note") }
                NoteStudyView(model: study, canMake: canMake, onMake: onMake)
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.m)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
    }

    private func ratingButton(_ id: String, label: String, interval: Int) -> some View {
        Button {
            review.rate(id)
        } label: {
            VStack(spacing: 2) {
                Text(label)
                    .font(EonFonts.smallStrong)
                    .foregroundStyle(MacLook.Colors.label)
                Text(ReviewModel.intervalLabel(interval))
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 7)
        }
        .buttonStyle(PanelTileStyle())
    }
}

@MainActor
private struct EonRelatedInspector: View {
    let model: FrameModel
    let noteId: String

    @State private var graphStore: ValueStore<GraphValue>?
    /// Linked from here just now (the graph's answer still suggests them), and the one on its way.
    @State private var linkedTargets: Set<String> = []
    @State private var linking: String?
    @State private var details: NoteDetailsModel?

    private var canEdit: Bool { model.noteTools[noteId]?.readOnly != true }

    var body: some View {
        let graph = graphStore?.value
        let nodesById = Dictionary((graph?.nodes ?? []).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let title: (String) -> String = { id in nodesById[id].map(\.label).flatMap { $0.isEmpty ? nil : $0 } ?? "Untitled" }

        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: PanelLook.section) {
                if let graph {
                    let clashes = details?.clashes ?? []
                    let duplicates = duplicatesForNote(in: graph)
                    let related = relatedNotes(in: graph, title: title)
                    let suggestions = suggestionsForNote(in: graph)

                    if !clashes.isEmpty { clashList(clashes) }
                    if !duplicates.isEmpty {
                        PanelSection("Possible duplicates") {
                            rows(duplicates, id: \.peerId) { dup in
                                noteRow(dup.peerId, icon: .copy, title: title(dup.peerId), detail: "\(dup.percent)% the same")
                            }
                        }
                    }
                    if !related.isEmpty {
                        PanelSection("Related notes") {
                            rows(related, id: \.id) { r in noteRow(r.id, icon: .fileText, title: r.title, detail: r.detail) }
                        }
                    }
                    if !suggestions.isEmpty {
                        PanelSection("You could link") {
                            rows(suggestions, id: \.peerId) { s in
                                suggestionRow(s.peerId, title: title(s.peerId), detail: s.entities.isEmpty ? nil : "Both mention " + s.entities.prefix(3).joined(separator: ", "))
                            }
                        }
                    }
                    if clashes.isEmpty && duplicates.isEmpty && related.isEmpty && suggestions.isEmpty {
                        PanelEmpty(icon: .waypoints, title: "Nothing related yet", message: "Links to and from this note show up here. Type [[ in the note to link another one.")
                    }
                    Button {
                        model.open(.web("/graph?note=\(noteId)"))
                    } label: {
                        HStack(spacing: 6) {
                            WebIconView(.waypoints, size: 14)
                            Text("Open in Foli DNA")
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(EonCapsuleButtonStyle())
                } else {
                    VStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Looking for related notes…")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 32)
                }
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.s)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
        .onChange(of: noteId, initial: true) { _, id in
            linkedTargets.removeAll()
            linking = nil
            graphStore?.cancel()
            details?.cancel()
            details = NoteDetailsModel(client: model.client, noteId: id, server: model.session.value?.mode != .local)
            graphStore = model.client.watch(.graph(center: id))
        }
        .onDisappear {
            graphStore?.cancel()
            graphStore = nil
            details?.cancel()
            details = nil
        }
    }

    // MARK: Rows

    private func rows<Item, ID: Hashable, Row: View>(_ items: [Item], id: KeyPath<Item, ID>, @ViewBuilder row: @escaping (Item) -> Row) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(items, id: id) { row($0) }
        }
        // (A row's own padding above its words, given back: the first one sits as close to the heading as a tile does.)
        .padding(.top, -4)
    }

    private func words(icon: WebIcon, title: String, detail: String?) -> some View {
        HStack(alignment: .top, spacing: 8) {
            WebIconView(icon, size: 14).foregroundStyle(MacLook.Colors.secondary).padding(.top, 1)
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(EonFonts.bodyMedium).foregroundStyle(MacLook.Colors.label).lineLimit(1)
                if let detail, !detail.isEmpty {
                    Text(detail).font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary).lineLimit(2)
                }
            }
            Spacer(minLength: 0)
        }
        .multilineTextAlignment(.leading)
    }

    private func noteRow(_ id: String, icon: WebIcon, title: String, detail: String?) -> some View {
        Button { model.open(.note(id)) } label: { words(icon: icon, title: title, detail: detail) }
            .buttonStyle(PanelRowStyle())
            .foleviTooltip(title)
    }

    private func suggestionRow(_ id: String, title: String, detail: String?) -> some View {
        HStack(alignment: .center, spacing: 14) {
            Button { model.open(.note(id)) } label: { words(icon: .link2, title: title, detail: detail) }
                .buttonStyle(PanelRowStyle())
                .foleviTooltip(title)
            if linkedTargets.contains(id) {
                Text("Linked").font(EonFonts.smallMedium).foregroundStyle(MacLook.Colors.secondary)
            } else if canEdit {
                Button("Add link") { link(id, title: title) }
                    .buttonStyle(EonCapsuleButtonStyle())
                    .disabled(linking != nil)
                    .accessibilityLabel("Link “\(title)” in this note")
            }
        }
    }

    /// Adds the link at the end of this note; the row says so once it's there, and offers it again when it failed.
    private func link(_ id: String, title: String) {
        let note = noteId
        linking = id
        model.perform {
            defer { if linking == id { linking = nil } }
            _ = try await model.client.command(.graphLink(noteId: note, targetId: id))
            if noteId == note { linkedTargets.insert(id) }
            model.toast("Linked “\(title)” at the end of this note", tone: .success)
        }
    }

    /// Notes that say something else (RelatedPanel.tsx), with the words, each opening its note.
    private func clashList(_ clashes: [NoteDetailsModel.Clash]) -> some View {
        PanelSection("Doesn't agree with") {
            ForEach(clashes) { c in
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 6) {
                        WebIconView(.split, size: 12)
                        Text((c.replaces ? "Replaces an earlier note" : "Says something different") + (c.reason.map { " · \($0)" } ?? ""))
                            .lineLimit(2)
                    }
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    ForEach(c.sides, id: \.blockId) { side in
                        Button {
                            if side.noteId == noteId { model.editor(.blockJump(blockId: side.blockId)) } else { model.openNote(side.noteId, blockId: side.blockId) }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(side.title).font(EonFonts.smallStrong).lineLimit(1)
                                Text("“\(side.quote)”").font(EonFonts.small).lineLimit(3)
                            }
                            .multilineTextAlignment(.leading)
                            .foregroundStyle(MacLook.Colors.label)
                        }
                        .buttonStyle(PanelRowStyle())
                    }
                }
                .padding(12)
                .panelCard()
            }
        }
    }

    // MARK: Reading the graph

    /// The related notes with their reasons where the engine gives them, else the ones this note links to or from.
    private func relatedNotes(in graph: GraphValue, title: (String) -> String) -> [(id: String, title: String, detail: String?)] {
        if let related = details?.related, !related.isEmpty {
            return related.map { ($0.id, $0.title, $0.reasons.isEmpty ? nil : $0.reasons.joined(separator: " · ")) }
        }
        return connectedNoteIds(in: graph).map { ($0, title($0), nil) }
    }

    private func connectedNoteIds(in graph: GraphValue) -> [String] {
        let known = Set(graph.nodes.map(\.id))
        var seen = Set<String>()
        var out: [String] = []
        for edge in graph.edges {
            let peer = edge.source == noteId ? edge.target : (edge.target == noteId ? edge.source : nil)
            if let peer, peer != noteId, known.contains(peer), seen.insert(peer).inserted {
                out.append(peer)
            }
        }
        return out
    }

    private func suggestionsForNote(in graph: GraphValue) -> [(peerId: String, entities: [String])] {
        var seen = Set<String>()
        var out: [(String, [String])] = []
        for s in graph.suggested {
            let peer = s.source == noteId ? s.target : (s.target == noteId ? s.source : nil)
            if let peer, peer != noteId, seen.insert(peer).inserted {
                out.append((peer, s.entities))
            }
        }
        return out
    }

    private func duplicatesForNote(in graph: GraphValue) -> [(peerId: String, percent: Int)] {
        var seen = Set<String>()
        var out: [(String, Int)] = []
        for d in graph.duplicates {
            let peer = d.a == noteId ? d.b : (d.b == noteId ? d.a : nil)
            if let peer, peer != noteId, seen.insert(peer).inserted {
                out.append((peer, d.percent))
            }
        }
        return out
    }
}

@MainActor
private struct EonAIWelcomeView: View {
    @Bindable var chat: FoliChatModel

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 7) {
                        AiMarkGlyph(size: 16)
                        Text("Foli AI")
                            .font(EonFonts.display(size: 18, weight: 600))
                            .foregroundStyle(MacLook.Colors.label)
                    }
                    Text("Ask about your notes or ask Foli AI to change them. Answers link to the notes they come from, and you see every change before it's made.")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }

                VStack(alignment: .leading, spacing: 0) {
                    InspectorSectionLabel("Suggestions")
                        .padding(.bottom, 2)

                    ForEach(chat.suggestions, id: \.self) { prompt in
                        Button {
                            chat.send(prompt)
                        } label: {
                            HStack(alignment: .top, spacing: 8) {
                                WebIconView(.messageSquare, size: 14)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .padding(.top, 1)
                                Text(prompt)
                                    .font(EonFonts.body)
                                    .foregroundStyle(MacLook.Colors.label)
                                    .multilineTextAlignment(.leading)
                                    .fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 0)
                            }
                        }
                        .buttonStyle(PanelRowStyle())
                    }
                }
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.l)
            .padding(.bottom, MacLook.Space.m)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
    }
}

/// The conversation, in the messages the Foli AI page draws (AiMessages.swift), at the panel's type sizes. (It was the
/// iPhone's thread: 17 pt text beside 13 pt controls, and a row of actions broken in the middle of its words.)
@MainActor
private struct EonAIThread: View {
    @Bindable var chat: FoliChatModel
    let model: FrameModel
    @State private var following = true
    @State private var behind = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        // (No reading of the answer's length while it's followed: the anchor below keeps its end in view.)
        let streamed = following || behind ? 0 : (chat.streamingMessage.flatMap { chat.answer($0.id)?.shownText.utf8.count } ?? 0)
        ScrollViewReader { proxy in
            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 12) {
                    rows
                    Color.clear.frame(height: 0).id("end")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, MacLook.Space.m)
                .padding(.vertical, MacLook.Space.s)
            }
            .scrollIndicators(.never)
            .eonSoftTopScrollEdge()
            .defaultScrollAnchor(.top, for: .alignment)
            .defaultScrollAnchor(.bottom, for: .initialOffset)
            .defaultScrollAnchor(following ? .bottom : .top, for: .sizeChanges)
            .onScrollGeometryChange(for: AiScrollFollow.Reading.self) { g in
                AiScrollFollow.Reading(offset: g.contentOffset.y, atEnd: g.contentSize.height - g.contentOffset.y - g.containerSize.height < 56, height: g.contentSize.height)
            } action: { old, new in
                following = AiScrollFollow.following(following, old: old, new: new)
                if new.atEnd { behind = false }
                if following, !new.atEnd, new.offset >= old.offset { proxy.scrollTo("end", anchor: .bottom) }
            }
            .onChange(of: chat.messages.count + (chat.shownPending == nil ? 0 : 1)) { _, _ in toEnd(proxy) }
            .onChange(of: chat.conversationId) { _, _ in toEnd(proxy) }
            .onChange(of: streamed) { _, _ in if !following { behind = true } }
            .overlay(alignment: .bottom) {
                if behind {
                    Button { toEnd(proxy) } label: {
                        HStack(spacing: 6) {
                            WebIconView(.arrowDown, size: 14)
                            Text("Jump to latest")
                        }
                    }
                    .buttonStyle(EonCapsuleButtonStyle())
                    .background(MacLook.Colors.window, in: Capsule())
                    .nativeShadow(.floating)
                    .padding(.bottom, 8)
                    .transition(.opacity)
                }
            }
        }
    }

    private func toEnd(_ proxy: ScrollViewProxy) {
        following = true
        behind = false
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.25)) { proxy.scrollTo("end", anchor: .bottom) }
    }

    @ViewBuilder
    private var rows: some View {
        if chat.isLoading { waiting("Loading the conversation…") }
        if chat.isMissing {
            Text("This conversation isn't here anymore. Ask something to start a new one.")
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.secondary)
        }
        let messages = chat.messages
        let lastUser = chat.lastUserMessageId
        let purchases = model.session.value?.capabilities.purchases ?? false
        ForEach(Array(messages.enumerated()), id: \.element.id) { i, m in
            if m.role == .user {
                AiUserMessage(text: m.text, files: m.attachments, onEdit: m.id == lastUser && chat.conversationId != nil && !chat.readOnly ? { text in
                    chat.edit(m)
                    chat.draft = text
                    chat.send()
                } : nil, disabled: chat.isWorking)
            } else {
                AiAssistantMessage(model: chat, message: m, last: i == messages.count - 1 && !chat.readOnly, purchases: purchases, onBilling: openBilling)
            }
        }
        if let pending = chat.shownPending {
            AiUserMessage(text: pending.text)
            waiting("Thinking…")
        }
        if let problem = chat.problemError {
            AiProblemNotice(problem: AiProblem(problem), purchases: purchases, onBilling: openBilling)
        } else if let text = chat.problem {
            AiProblemNotice(problem: AiProblem(message: text))
        }
    }

    private func openBilling() { model.open(.web("/settings/billing")) }

    private func waiting(_ words: String) -> some View {
        HStack(spacing: 8) {
            ProgressView().controlSize(.mini)
            Text(words).font(EonFonts.body).foregroundStyle(MacLook.Colors.secondary)
        }
    }
}

@MainActor
private struct EonAIComposer: View {
    @Bindable var chat: FoliChatModel
    @FocusState private var focused: Bool
    @State private var pickingNote = false
    /// The note a new chat is about, kept for its chip once the chat has begun and only says "A note".
    @State private var started: (conversation: String, title: String)?
    private var startedHere: String? { started.flatMap { $0.conversation == chat.conversationId ? $0.title : nil } }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let status = chat.status {
                HStack(spacing: 6) {
                    ProgressView()
                        .controlSize(.mini)
                    Text(status)
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 4)
            }

            VStack(alignment: .leading, spacing: 8) {
                chipsRow

                if chat.editingMessageId != nil {
                    HStack(spacing: 6) {
                        MacSymbol("pencil", size: 11, weight: .medium)
                            .foregroundStyle(MacLook.Colors.secondary)
                        Text("Editing your question")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                        Spacer(minLength: 0)
                        Button("Cancel") { chat.cancelEdit() }
                            .buttonStyle(.plain)
                            .font(EonFonts.smallMedium)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                }

                AiAttachRow(model: chat)

                TextField(chat.placeholder, text: $chat.draft, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(EonFonts.body)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1...6)
                    .focused($focused)
                    .disabled(!chat.available)
                    .onKeyPress(.return, phases: .down) { press in
                        if press.modifiers.contains(.shift) { return .ignored }
                        if chat.canSend { chat.send() }
                        return .handled
                    }
                    .accessibilityLabel(chat.effectiveMode == .research ? "What should Foli AI research?" : "Ask Foli AI anything")
                    .accessibilityIdentifier("foli-composer")

                controlsRow
            }
            .padding(10)
            .background(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(MacLook.Colors.container)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .strokeBorder(focused ? MacLook.Colors.label.opacity(0.45) : PanelLook.edge, lineWidth: focused ? 1 : 0.5)
            )
            // (A click anywhere in the box starts writing.)
            .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .onTapGesture { focused = true }

            HStack(spacing: 4) {
                Text(chat.footnote)
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                if let url = URL(string: "https://folevi.com/ai-policy") {
                    Button("AI policy") {
                        NSWorkspace.shared.open(url)
                    }
                    .buttonStyle(.plain)
                    .font(EonFonts.smallMedium)
                    .foregroundStyle(MacLook.Colors.label)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .padding(.horizontal, MacLook.Space.m)
        .padding(.top, 6)
        .padding(.bottom, MacLook.containerMargin)
        .sheet(isPresented: $pickingNote) {
            EonAINotePickerSheet(chat: chat) { pickingNote = false }
        }
        .onChange(of: chat.conversationId) { _, id in
            if let id, chat.context.count == 1, let note = chat.context.first, note.kind != .folder { started = (id, note.name) }
        }
        .onChange(of: chat.editingMessageId) { _, id in
            if id != nil { focused = true }
        }
    }

    private var chipsRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 5) {
                if let label = chat.conversationContextLabel, !chat.isNew {
                    // ("A note": this one, by its name, where the chat was started here.)
                    contextChip(title: startedHere ?? label, icon: startedHere == nil ? .messageSquare : .fileText, removableId: nil)
                } else if chat.context.isEmpty {
                    contextChip(title: chat.placeName, icon: .layers, removableId: nil)
                } else {
                    ForEach(chat.context) { item in
                        contextChip(
                            title: item.name,
                            icon: item.kind == .folder ? .folder : .fileText,
                            removableId: item.id
                        )
                    }
                }

                if chat.isNew, chat.context.first?.kind != .folder {
                    Button { pickingNote = true } label: {
                        actionChip(title: "Add", icon: .plus, active: false)
                    }
                    .buttonStyle(.plain)
                    .disabled(chat.isWorking)
                    .foleviTooltip("Add a note for Foli AI to read")
                    .accessibilityHint("Add a note for Foli AI to read")
                }

                if chat.webAvailable, chat.effectiveMode == .chat {
                    Button { chat.web.toggle() } label: {
                        actionChip(title: "Web", icon: .globe, active: chat.web)
                    }
                    .buttonStyle(.plain)
                    .disabled(chat.isWorking)
                    .foleviTooltip("Search the web")
                    .accessibilityHint("Search the web")
                }
            }
        }
    }

    private func contextChip(title: String, icon: WebIcon, removableId: String?) -> some View {
        HStack(spacing: 4) {
            WebIconView(icon, size: 11)
                .foregroundStyle(MacLook.Colors.secondary)
            Text(title)
                .font(EonFonts.smallMedium)
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(1)
                .truncationMode(.tail)
                .frame(maxWidth: 150, alignment: .leading)
                .fixedSize(horizontal: true, vertical: false)
            if let id = removableId {
                Button {
                    chat.removeContext(id)
                } label: {
                    MacSymbol("xmark", size: 8.5, weight: .bold)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 16, height: 16)
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .foleviTooltip("Remove \(title)")
                .accessibilityLabel("Remove \(title)")
            }
        }
        .padding(.leading, 8)
        .padding(.trailing, removableId == nil ? 8 : 3)
        .frame(height: 24)
        .background(Capsule().fill(MacLook.Colors.hover))
    }

    private func actionChip(title: String, icon: WebIcon, active: Bool) -> some View {
        HStack(spacing: 4) {
            WebIconView(icon, size: 11)
            Text(title)
                .font(EonFonts.smallMedium)
        }
        .foregroundStyle(active ? MacLook.Colors.onAccent : MacLook.Colors.secondary)
        .padding(.horizontal, 8)
        .frame(height: 24)
        .background(Capsule().fill(active ? MacLook.Colors.accent : .clear))
        .overlay(
            Capsule()
                .strokeBorder(active ? .clear : MacLook.Colors.separator.opacity(0.6), lineWidth: 0.5)
        )
        .contentShape(Capsule())
    }

    private var controlsRow: some View {
        HStack(spacing: 8) {
            if chat.webAvailable {
                CapsuleTrack([FoliChatMode.chat, FoliChatMode.research], selection: $chat.mode) { item, selected in
                    Text(item == .chat ? "Chat" : "Research")
                        .font(selected ? EonFonts.smallMedium : EonFonts.small)
                        .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity)
                }
                .frame(maxWidth: 168)
                .disabled(chat.isWorking)
            }

            Spacer(minLength: 0)
            if chat.canAttach { AiAttachButton(model: chat) }

            if chat.isWorking {
                Button { chat.stop() } label: {
                    MacSymbol("stop.fill", size: 11, weight: .bold)
                        .foregroundStyle(MacLook.Colors.onAccent)
                        .frame(width: 28, height: 28)
                        .background(Circle().fill(MacLook.Colors.accent))
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .foleviTooltip("Stop (⌘.)")
                .accessibilityLabel("Stop")
                .keyboardShortcut(".", modifiers: .command)
                .accessibilityIdentifier("foli-stop")
            } else {
                Button { chat.send() } label: {
                    // (Nothing to send yet: a grey button whose arrow can still be read.)
                    WebIconView(.arrowUp, size: 15)
                        .foregroundStyle(chat.canSend ? MacLook.Colors.onAccent : MacLook.Colors.secondary)
                        .frame(width: 28, height: 28)
                        .background(Circle().fill(chat.canSend ? MacLook.Colors.accent : PanelLook.track))
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .disabled(!chat.canSend)
                .foleviTooltip("Send (↩)")
                .accessibilityLabel("Send")
                .accessibilityIdentifier("foli-send")
            }
        }
    }
}

@MainActor
private struct EonAINotePickerSheet: View {
    let chat: FoliChatModel
    let onDone: () -> Void
    @State private var query = ""
    @State private var hits: [SearchHit] = []

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Add a note")
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
                Spacer()
                Button("Done", action: onDone)
                    .buttonStyle(EonCapsuleButtonStyle())
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)

            InspectorSearchBox(text: $query, placeholder: "Find a note")
                .padding(.horizontal, 16)
                .padding(.bottom, 10)

            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.6))
                .frame(height: 0.5)

            if hits.isEmpty {
                Text(query.isEmpty ? "Type to find a note." : "No notes match.")
                    .font(EonFonts.body)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollView(.vertical) {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        ForEach(hits, id: \.id) { hit in
                            Button {
                                chat.addNote(id: hit.id, title: hit.title)
                                onDone()
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(hit.title.isEmpty ? "Untitled" : hit.title)
                                        .font(EonFonts.bodyMedium)
                                        .foregroundStyle(MacLook.Colors.label)
                                        .lineLimit(1)
                                    if !hit.snippet.isEmpty {
                                        Text(hit.snippet)
                                            .font(EonFonts.small)
                                            .foregroundStyle(MacLook.Colors.secondary)
                                            .lineLimit(1)
                                    }
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 7)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            }
                            .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous))))
                        }
                    }
                    .padding(10)
                }
                .scrollIndicators(.never)
            }
        }
        .frame(width: 380, height: 400)
        .background(MacLook.Colors.container)
        .macNativeChrome()
        .environment(\.nativeChrome, EonFonts.brandChrome)
        .font(EonFonts.body)
        .task(id: query) {
            try? await Task.sleep(for: .milliseconds(180))
            guard !Task.isCancelled else { return }
            hits = await chat.findNotes(query)
        }
    }
}

@MainActor
private struct EonAIHistoryList: View {
    private static let relativeFormatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .short
        return f
    }()

    @Bindable var chat: FoliChatModel
    @State private var history: FoliHistoryModel?
    @State private var renaming: ChatConversationRow?
    @State private var newTitle = ""
    @State private var deleting: ChatConversationRow?

    var body: some View {
        VStack(spacing: 0) {
            if let history {
                InspectorSearchBox(
                    text: Binding(get: { history.search }, set: { history.search = $0 }),
                    placeholder: "Search chats"
                )
                .padding(.horizontal, MacLook.Space.m)
                .padding(.top, MacLook.Space.m)
                .padding(.bottom, MacLook.Space.s)

                if history.isLoading {
                    ProgressView()
                        .controlSize(.small)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if history.pinned.isEmpty && history.recent.isEmpty {
                    VStack(spacing: 6) {
                        MacSymbol("bubble.left.and.text.bubble.right", size: 22)
                            .foregroundStyle(MacLook.Colors.tertiary)
                        Text(history.search.isEmpty ? "No chats yet" : "No chats match")
                            .font(EonFonts.headline)
                            .foregroundStyle(MacLook.Colors.label)
                        if history.search.isEmpty {
                            Text("Your conversations with Foli AI appear here.")
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .multilineTextAlignment(.center)
                        }
                    }
                    .padding(MacLook.Space.xl)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    ScrollView(.vertical) {
                        LazyVStack(alignment: .leading, spacing: 14) {
                            if !history.pinned.isEmpty {
                                VStack(alignment: .leading, spacing: 4) {
                                    InspectorSectionLabel("Pinned")
                                    ForEach(history.pinned, id: \.id) { row($0) }
                                }
                            }
                            if !history.recent.isEmpty {
                                VStack(alignment: .leading, spacing: 4) {
                                    InspectorSectionLabel("Recent")
                                    ForEach(history.recent, id: \.id) { row($0) }
                                }
                            }
                        }
                        .padding(.horizontal, MacLook.Space.m)
                        .padding(.top, 4)
                        .padding(.bottom, MacLook.Space.xl)
                    }
                    .scrollIndicators(.never)
                    .eonSoftTopScrollEdge()
                }
            } else {
                Spacer(minLength: 0)
            }
        }
        .onAppear {
            if history == nil {
                history = FoliHistoryModel(client: chat.client)
            }
        }
        .onDisappear {
            history?.store.cancel()
            history = nil
        }
        .alert("Rename chat", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
            TextField("Title", text: $newTitle)
            Button("Rename") {
                if let r = renaming { chat.rename(r.id, to: newTitle) }
            }
            Button("Cancel", role: .cancel) {}
        }
        .confirmationDialog("Delete this chat?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                if let d = deleting { chat.remove(d.id) }
            }
        } message: {
            Text("It's deleted for good.")
        }
    }

    private func row(_ r: ChatConversationRow) -> some View {
        let active = r.id == chat.conversationId
        return Button {
            chat.open(conversationId: r.id)
        } label: {
            HStack(spacing: 8) {
                MacSymbol(r.pinned ? "pin.fill" : (r.shared ? "person.2" : "bubble.left"), size: 12, weight: .medium)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: 16)
                VStack(alignment: .leading, spacing: 2) {
                    Text(r.title.isEmpty ? "New chat" : r.title)
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                    Text(Self.relativeFormatter.localizedString(
                        for: Date(timeIntervalSince1970: r.lastMessageAt / 1000),
                        relativeTo: Date()
                    ))
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                }
                Spacer(minLength: 0)
                if active {
                    MacSymbol("checkmark", size: 11, weight: .semibold)
                        .foregroundStyle(MacLook.Colors.label)
                }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .background(PanelLook.shape.fill(active ? PanelLook.fill : .clear))
            .contentShape(PanelLook.shape)
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(PanelLook.shape)))
        .padding(.horizontal, -8)
        .contextMenu {
            Button {
                newTitle = r.title
                renaming = r
            } label: {
                Label("Rename", systemImage: "pencil")
            }
            Button {
                chat.pin(r.id, !r.pinned)
            } label: {
                Label(r.pinned ? "Unpin" : "Pin", systemImage: r.pinned ? "pin.slash" : "pin")
            }
            Divider()
            Button(role: .destructive) {
                deleting = r
            } label: {
                Label("Delete", systemImage: "trash")
            }
        }
    }
}

// MARK: - 5. Info Panel

@MainActor
@Observable
private final class EonInfoEditorSlice {
    struct Snapshot: Equatable {
        var locked = false
        var canEdit = true
        var menu: NoteMenuState?
    }

    var state = Snapshot()
    @ObservationIgnored private var observer: Observer?

    func bind(model: FrameModel) {
        observer?.cancel()
        observer = Observer { [weak self, weak model] in
            guard let self, let model else { return }
            let next = Snapshot(
                locked: model.editorState?.locked == true,
                canEdit: model.editorState?.canEdit ?? true,
                menu: model.editorState?.menu
            )
            if self.state != next {
                self.state = next
            }
        }
    }

    func cancel() {
        observer?.cancel()
        observer = nil
    }
}

@MainActor
private struct EonInfoInspector: View {
    enum Page: String, Hashable { case info, actions }

    let model: FrameModel
    let noteId: String
    let onFloat: (String) -> Void
    let onOpenStudy: @MainActor () -> Void

    @State private var page = Page.info
    @State private var slice = EonInfoEditorSlice()
    @State private var reviewsStore: ValueStore<ReviewsValue>?
    @State private var details: NoteDetailsModel?
    @State private var newTag = ""
    @State private var tagFocused = false
    /// A tag being added or taken away: the field waits.
    @State private var tagging = false

    private var meta: NoteMeta? { model.noteMeta[noteId] }
    private var tools: NoteToolsEvent? { model.noteTools[noteId] }
    private var isStarred: Bool { meta?.starred == true }
    private var isArchived: Bool { meta?.archived == true }
    private var isLocked: Bool { slice.state.locked }
    private var isFloating: Bool { model.floatingNotes.contains(noteId) }
    private var allowed: Set<NoteMenuAction>? { slice.state.menu.map { Set($0.actions) } }

    /// What the page's own "..." menu offers; before it says, anything a person who can edit may do.
    private func can(_ action: NoteMenuAction) -> Bool { allowed?.contains(action) ?? slice.state.canEdit }

    var body: some View {
        VStack(spacing: 0) {
            PanelChoice(items: [Page.info, .actions], selection: page, help: { $0 == .info ? "Page info" : "Actions" }) { page = $0 } label: { p, on in
                Text(p == .info ? "Page info" : "Actions").font(on ? EonFonts.headline : EonFonts.body)
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.vertical, MacLook.Space.s)

            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: PanelLook.section) {
                    if page == .info {
                        propertiesGroup
                        statsGroup
                        locationGroup
                        tagsGroup
                        if let info = details?.info { activityGroup(info) }
                    } else {
                        statusGroup
                        actionsGroup
                    }
                }
                .padding(.horizontal, MacLook.Space.m)
                .padding(.top, MacLook.Space.s)
                .padding(.bottom, MacLook.Space.xl)
            }
            .scrollIndicators(.never)
            .eonSoftTopScrollEdge()
        }
        .onAppear { slice.bind(model: model) }
        .onChange(of: noteId, initial: true) { _, id in
            reviewsStore?.cancel()
            details?.cancel()
            newTag = ""
            details = NoteDetailsModel(client: model.client, noteId: id, server: model.session.value?.mode != .local)
            reviewsStore = model.client.watch(.reviews(noteId: id))
        }
        .onDisappear {
            slice.cancel()
            reviewsStore?.cancel()
            reviewsStore = nil
            details?.cancel()
            details = nil
        }
    }

    // MARK: Page info

    private var propertiesGroup: some View {
        let accessLabel: String = switch meta?.access {
        case "full": "Full access"
        case "edit": "Can edit"
        case "comment": "Can comment"
        case "read": "Read only"
        default: slice.state.canEdit ? "Full access" : "Read only"
        }
        let syncLabel: String = switch meta?.sync {
        case .saved, nil: "Saved"
        case .conflict: "Conflict"
        case .waiting: "Waiting to sync"
        case .failed: "Sync failed"
        }
        let info = details?.info
        return PanelSection("Properties") {
            VStack(alignment: .leading, spacing: 8) {
                property(.calendarDays, "Created", info?.created.formatted(.relative(presentation: .named)), tip: info?.created.formatted(date: .long, time: .shortened))
                property(.pencil, "Updated", info.map { "\($0.updated.formatted(.relative(presentation: .named))) by \($0.editor)" }, tip: info?.updated.formatted(date: .long, time: .shortened))
                property(.userRound, "Author", info?.author)
                property(.users, "Access", accessLabel)
                if meta?.encrypted == true { property(.lock, "Encryption", "End-to-end encrypted") }
                property(.cloud, "Sync", syncLabel)
            }
        }
    }

    private func property(_ icon: WebIcon, _ label: String, _ value: String?, tip: String? = nil) -> some View {
        HStack(spacing: 8) {
            WebIconView(icon, size: 14).foregroundStyle(MacLook.Colors.secondary)
            Text(label).font(EonFonts.body).foregroundStyle(MacLook.Colors.secondary).fixedSize()
            Spacer(minLength: 8)
            Text(value ?? "-")
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(1)
                .truncationMode(.middle)
                .foleviTooltip(tip ?? value ?? "")
        }
        .accessibilityElement(children: .combine)
    }

    private var statsGroup: some View {
        let info = details?.info
        let tasks = tools?.tasks ?? []
        let done = tasks.filter(\.checked).count
        return PanelSection("Stats") {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: PanelLook.gap), count: 3), spacing: PanelLook.gap) {
                stat("Words", info?.words.formatted())
                stat("Characters", info?.characters.formatted())
                stat("Blocks", info?.blocks?.formatted())
                stat("Tasks", tasks.isEmpty ? "0" : "\(done)/\(tasks.count)")
                stat("Files, links", ((tools?.attachments.count ?? 0) + (tools?.links.count ?? 0)).formatted())
                stat("Comments", (tools?.comments.threads.count ?? 0).formatted())
            }
        }
    }

    private func stat(_ label: String, _ value: String?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary)
            Text(value ?? "-").font(EonFonts.sans(size: 15, weight: 600)).monospacedDigit().foregroundStyle(MacLook.Colors.label)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.75)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 9)
        .padding(.vertical, 7)
        .background(PanelLook.fill, in: PanelLook.shape)
        .accessibilityElement(children: .combine)
    }

    private var locationGroup: some View {
        let folder = meta?.folder
        let crumbs = meta?.breadcrumbs ?? []
        return PanelSection("Location") {
            Button { moveNote() } label: {
                PanelPopUpLabel(
                    title: folder?.name ?? "Drafts",
                    icon: AnyView(Group {
                        if let folder { FolderGlyph(colorId: folder.color, size: 15) } else { WebIconView(.inbox, size: 14).foregroundStyle(MacLook.Colors.secondary) }
                    })
                )
            }
            .buttonStyle(PanelTileStyle())
            .disabled(!can(.move))
            .foleviTooltip("Move to another folder")
            .accessibilityLabel("Folder: \(folder?.name ?? "Drafts")")
            if !crumbs.isEmpty {
                // (The notes this one is inside, each opening it.)
                FlowRow(spacing: 2, lineSpacing: 2) {
                    ForEach(crumbs, id: \.id) { crumb in
                        HStack(spacing: 2) {
                            Button { model.open(.note(crumb.id)) } label: {
                                Text(crumb.title.isEmpty ? "Untitled" : crumb.title)
                                    .font(EonFonts.small)
                                    .foregroundStyle(MacLook.Colors.label)
                                    .lineLimit(1)
                                    .padding(.horizontal, 6)
                                    .frame(height: 22)
                                    .contentShape(Capsule())
                            }
                            .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
                            WebIconView(.chevronRight, size: 11).foregroundStyle(MacLook.Colors.secondary)
                        }
                    }
                }
                .padding(.leading, -6)
                .accessibilityLabel("Inside")
            }
        }
    }

    private func moveNote() {
        EonDialogs.moveNotes(model, ids: [noteId], title: model.activeNote?.title ?? meta?.title, currentFolderId: .some(meta?.folder?.id))
    }

    private var tagsGroup: some View {
        let mine = details?.tags
        let canTag = slice.state.canEdit && mine != nil && !tagging
        let others = (model.folders.value?.tags ?? []).filter { t in !(mine ?? []).contains { $0.id == t.id } }
        return PanelSection("Tags") {
            if let mine, !mine.isEmpty {
                FlowRow(spacing: PanelLook.gap, lineSpacing: PanelLook.gap) {
                    ForEach(mine) { tag in
                        EonTagChip(name: tag.name, removable: canTag, open: { model.open(.tag(tag.id)) }, remove: { removeTag(tag) })
                    }
                }
            } else if mine != nil, !slice.state.canEdit {
                Text("No tags on this note.").font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary)
            }
            if slice.state.canEdit, mine != nil {
                HStack(spacing: PanelLook.gap) {
                    PanelField(text: $newTag, placeholder: "Add a tag", icon: .hash, focus: $tagFocused, onSubmit: { addTag(newTag) })
                    Button("Add") { addTag(newTag) }
                        .buttonStyle(EonCapsuleButtonStyle())
                        .disabled(!canTag || newTag.trimmingCharacters(in: .whitespaces).isEmpty)
                }
                let found = EonTagLogic.suggestions(newTag, from: others.map(\.name))
                if !found.isEmpty, tagFocused || !newTag.isEmpty {
                    FlowRow(spacing: 4, lineSpacing: 4) {
                        ForEach(found, id: \.self) { name in
                            Button { addTag(name) } label: {
                                HStack(spacing: 3) {
                                    WebIconView(.plus, size: 10)
                                    Text(name).lineLimit(1)
                                }
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .padding(.horizontal, 7)
                                .frame(height: 22)
                                .overlay(Capsule().strokeBorder(PanelLook.swatchEdge.opacity(0.7), style: StrokeStyle(lineWidth: 0.75, dash: [3, 2])))
                                .contentShape(Capsule())
                            }
                            .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
                            .disabled(!canTag)
                            .accessibilityLabel("Add tag \(name)")
                        }
                    }
                }
            }
        }
    }

    private func removeTag(_ tag: NoteDetailsModel.Tag) {
        guard let details, !tagging else { return }
        tagging = true
        model.perform {
            defer { tagging = false }
            try await details.removeTag(tag.id)
        }
    }

    private func addTag(_ typed: String) {
        guard let details, !tagging, !typed.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        let all = (model.folders.value?.tags ?? []).map { NoteDetailsModel.Tag(id: $0.id, name: $0.name) }
        tagging = true
        model.perform {
            defer { tagging = false }
            try await details.addTag(typed, existing: all)
            newTag = ""
        }
    }

    /// Who saved versions of the note, newest first.
    private func activityGroup(_ info: NoteDetailsModel.Info) -> some View {
        PanelSection("Activity") {
            if info.activity.isEmpty {
                Text("Versions are saved after a pause in editing.").font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary)
            }
            ForEach(Array(info.activity.enumerated()), id: \.offset) { _, a in
                Text("\(Text(a.by).foregroundStyle(MacLook.Colors.label)) · \(a.what) · \(a.at.formatted(.relative(presentation: .named)))")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        } trailing: {
            if can(.history) { PanelLink("Version history") { model.noteMenu(.history) } }
        }
    }

    // MARK: Actions

    private var statusGroup: some View {
        VStack(spacing: 0) {
            InfoActionRow(icon: isStarred ? .bookmarkOff : .bookmark, title: isStarred ? "Remove bookmark" : "Bookmark") {
                model.star([noteId], !isStarred)
            }
            InfoActionRow(icon: .pin, title: isFloating ? "Show floating note" : "Float this note") {
                onFloat(noteId)
            }
            if model.canLockNote {
                InfoActionRow(icon: .lock, title: isLocked ? "Unlock note" : "Lock note") {
                    model.editor(.noteLock)
                }
            }
        }
        .padding(4)
        .panelCard()
    }

    /// The page's own actions in the page's own groups: share it, move it, keep a copy, read it another way, put it away.
    @ViewBuilder
    private var actionsGroup: some View {
        let menu = slice.state.menu
        VStack(spacing: 0) {
            if can(.share) {
                InfoActionRow(icon: .share2, title: "Share…") { model.noteMenu(.share) }
            }
            InfoActionRow(icon: .link, title: "Copy link") {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(FoleviLinks.note(noteId), forType: .string)
                model.toast("Link copied")
            }
            InfoActionRow(icon: .externalLink, title: "Open in new window") {
                model.host?.frameOpenInNewWindow(.note(noteId))
            }
            InfoActionRow(icon: .search, title: "Find in note…") {
                model.sidebarCollapsed = false
                model.noteToolsShown = true
                NotificationCenter.default.post(name: .eonFocusNoteFind, object: model)
            }
            if model.session.value?.capabilities.graph == true {
                InfoActionRow(icon: .waypoints, title: "Open in Foli DNA") { model.open(.web("/graph?note=\(noteId)")) }
            }
            if let cardCount = reviewsStore?.value?.cards.count, cardCount > 0 {
                InfoActionRow(icon: .layers, title: "Review \(ReviewModel.cardCount(cardCount))") { onOpenStudy() }
            }
        }
        .padding(4)
        .panelCard()

        VStack(spacing: 0) {
            if can(.move) {
                InfoActionRow(icon: .folderInput, title: "Move to folder…") { moveNote() }
            }
            if (model.places.value?.places.count ?? 0) > 1 {
                InfoActionRow(icon: .folderInput, title: "Move to another place…") { model.host?.frameMoveOrCopy() }
            }
            if can(.copyTo) {
                InfoActionRow(icon: .copy, title: "Move or copy to workspace…") { model.noteMenu(.copyTo) }
            }
            if can(.duplicate) {
                InfoActionRow(icon: .copy, title: "Duplicate") { model.noteMenu(.duplicate) }
            }
            if can(.saveAsTemplate) {
                InfoActionRow(icon: .layoutTemplate, title: "Save as template") { model.noteMenu(.saveAsTemplate) }
            }
            if can(.history) {
                InfoActionRow(icon: .rotateCcwClock, title: "Version history") { model.noteMenu(.history) }
            }
            if can(.present) {
                InfoActionRow(icon: .presentation, title: "Present") { model.noteMenu(.present) }
            }
            if can(.print) {
                InfoActionRow(icon: .printer, title: "Print…") { model.noteMenu(.print) }
            }
            if can(.export) {
                InfoActionRow(icon: .download, title: "Export…") { model.noteMenu(.export) }
            }
            if let menu, menu.readImages > 0 {
                InfoActionRow(icon: nil, title: menu.readingImages ? "Reading text in images…" : "Make text in images searchable") {
                    model.noteMenu(.readImages)
                }
                .disabled(menu.readingImages)
            }
            if can(.showEditors) {
                InfoActionRow(icon: .users, title: menu?.showingEditors == true ? "Hide editors" : "Show editors") { model.noteMenu(.showEditors) }
            }
        }
        .padding(4)
        .panelCard()

        if slice.state.canEdit || can(.moveToVault) {
            VStack(spacing: 0) {
                if can(.moveToVault) {
                    InfoActionRow(icon: .lock, title: "Move to Vault") { model.noteMenu(.moveToVault) }
                }
                if slice.state.canEdit {
                    InfoActionRow(icon: .archive, title: isArchived ? "Unarchive" : "Archive") { model.archive([noteId], !isArchived) }
                    InfoActionRow(icon: .trash, title: "Move to Trash", destructive: true) { model.trash([noteId]) }
                }
            }
            .padding(4)
            .panelCard()
        }
    }
}

/// Tags offered in the field: the first few, and as one is typed the ones that start with it, then the ones that have it.
enum EonTagLogic {
    static func suggestions(_ typed: String, from names: [String], limit: Int = 5) -> [String] {
        var q = typed.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if q.hasPrefix("#") { q.removeFirst() }
        guard !q.isEmpty else { return Array(names.prefix(limit)) }
        let starts = names.filter { $0.lowercased().hasPrefix(q) }
        let has = names.filter { !$0.lowercased().hasPrefix(q) && $0.lowercased().contains(q) }
        return Array((starts + has).prefix(limit))
    }
}

/// A tag on the note: its name opens the tag's page, its x takes it off.
private struct EonTagChip: View {
    let name: String
    let removable: Bool
    let open: () -> Void
    let remove: () -> Void
    @State private var hovering = false

    var body: some View {
        HStack(spacing: 0) {
            Button(action: open) {
                Text("#\(name)")
                    .font(EonFonts.smallMedium)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .padding(.leading, 9)
                    .padding(.trailing, removable ? 2 : 9)
                    .frame(height: 24)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .foleviTooltip("Open #\(name)")
            if removable {
                Button(action: remove) {
                    WebIconView(.x, size: 11)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 18, height: 18)
                        .contentShape(Circle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .padding(.trailing, 3)
                .foleviTooltip("Remove tag")
                .accessibilityLabel("Remove tag \(name)")
            }
        }
        .background(hovering ? PanelLook.hover : PanelLook.fill, in: Capsule())
        .onHover { hovering = $0 }
    }
}

private struct InfoActionRow: View {
    /// Nil: Foli AI's flower.
    let icon: WebIcon?
    let title: String
    var destructive = false
    let action: () -> Void
    @State private var hovering = false
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Group {
                    if let icon { WebIconView(icon, size: 15) } else { AiMarkGlyph(size: 15) }
                }
                .foregroundStyle(destructive ? MacLook.Colors.red : MacLook.Colors.secondary)
                .frame(width: 20)
                Text(title)
                    .font(EonFonts.body)
                    .foregroundStyle(destructive ? MacLook.Colors.red : MacLook.Colors.label)
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 6)
            .frame(height: MacLook.rowHeight)
            .background(
                RoundedRectangle(cornerRadius: 7, style: .continuous)
                    .fill(hovering && isEnabled ? PanelLook.hover : .clear)
            )
            .contentShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
        }
        .buttonStyle(.plain)
        .opacity(isEnabled ? 1 : 0.45)
        .onHover { hovering = $0 }
    }
}

// MARK: - CSS Hex Helper

private extension Color {
    init?(cssHex raw: String) {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard s.hasPrefix("#") else { return nil }
        let hex = String(s.dropFirst())
        var value: UInt64 = 0
        guard Scanner(string: hex).scanHexInt64(&value) else { return nil }
        switch hex.count {
        case 6:
            self.init(
                red: Double((value >> 16) & 0xFF) / 255,
                green: Double((value >> 8) & 0xFF) / 255,
                blue: Double(value & 0xFF) / 255
            )
        case 3:
            self.init(
                red: Double((value >> 8) & 0xF) / 15,
                green: Double((value >> 4) & 0xF) / 15,
                blue: Double(value & 0xF) / 15
            )
        default:
            return nil
        }
    }
}
