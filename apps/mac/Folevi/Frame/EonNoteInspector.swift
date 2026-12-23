// Folevi's 100% native macOS 26 right-side Note Inspector (Style, Format, Insert, Foli AI, Info).
// Follows every rule of docs/MAC_NATIVE_LOOK.md and FoleviMac's MacLook: system font outside note titles,
// neutral black/white accent, MacLook CapsuleTrack (34 pt track, 28 pt raised pill), 36 pt row rhythm,
// ringed color dots, Folevi web icons, and vector block previews from InsertCatalog.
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
            } else {
                MacLook.Colors.container
                    .overlay {
                        WebIconView(.fileText, size: 14)
                            .foregroundStyle(MacLook.Colors.tertiary)
                    }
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
        case .ai: .sparkles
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
            EonScrollHairline(state: scrollDivider, alwaysVisible: state.tab == .ai)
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
                .foleviTooltip("Hide Inspector (⌥⌘I)")
                .accessibilityLabel("Hide Inspector")
            }
            .frame(height: 30)

            CapsuleTrack(availableTabs, selection: $state.tab) { item, selected in
                WebIconView(item.icon, size: 14)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(maxWidth: .infinity)
                    .foleviTooltip(item.title)
                    .accessibilityLabel(item.title)
            }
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
                        MacSymbol("chevron.down", size: 9, weight: .semibold)
                            .foregroundStyle(MacLook.Colors.tertiary)
                    }
                }
                .menuStyle(.borderlessButton)
                .fixedSize(horizontal: false, vertical: true)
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

// MARK: - 1. Style Panel

@MainActor
private struct EonStyleInspector: View {
    @Bindable var model: FrameModel
    let noteId: String

    @State private var store: ValueStore<NoteStyleValue>?
    @State private var watchedId: String?
    @State private var showAllThemes = false
    @State private var themeSearch = ""
    @State private var uploading = false

    private var value: NoteStyleValue? { store?.value }

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 18) {
                if let v = value, v.found {
                    previewCard(v)
                    themesSection(v)
                    if v.hasBackdrop {
                        blurRow(v)
                    }
                    colorSwatchesSection(
                        title: "Document color",
                        selectedId: v.sheet,
                        autoColor: v.autoPaper,
                        choices: v.sheets,
                        enabled: v.canEdit
                    ) { id in
                        updateStyle { $0.sheet = id.map { .set($0) } ?? .clear }
                    }
                    colorSwatchesSection(
                        title: "Text color",
                        selectedId: v.text,
                        autoColor: v.autoInk,
                        choices: v.texts,
                        enabled: v.canEdit
                    ) { id in
                        updateStyle { $0.text = id.map { .set($0) } ?? .clear }
                    }
                    if !v.fonts.isEmpty {
                        optionMenuSection(title: "Typography", selection: v.font, options: v.fonts, enabled: v.canEdit) { fontId in
                            updateStyle { $0.font = fontId }
                        }
                    }
                    if !v.separators.isEmpty {
                        optionMenuSection(title: "Divider style", selection: v.separator, options: v.separators, enabled: v.canEdit) { sepId in
                            updateStyle { $0.separator = sepId }
                        }
                    }
                    widthSection(v)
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
            .padding(.top, MacLook.Space.m)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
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
        .sheet(isPresented: $showAllThemes) {
            if let v = value {
                allThemesSheet(v)
            }
        }
    }

    private func previewCard(_ v: NoteStyleValue) -> some View {
        let paper = Color(cssHex: v.sheetColor) ?? MacLook.Colors.container
        let ink = Color(cssHex: v.textColor) ?? MacLook.Colors.label
        return ZStack(alignment: .bottomLeading) {
            if let themeId = v.themeId {
                EonThemeCoverImage(themeId: themeId, blurRadius: v.blur ? 8 : 0)
                    .frame(height: 82)
                    .frame(maxWidth: .infinity)
                    .clipped()
            } else {
                Rectangle().fill(MacLook.Colors.panel)
            }

            VStack(alignment: .leading, spacing: 4) {
                Text("Aa")
                    .font(EonFonts.display(size: 17, weight: 600))
                    .foregroundStyle(ink)
                RoundedRectangle(cornerRadius: 2)
                    .fill(ink.opacity(0.32))
                    .frame(width: 72, height: 3)
                RoundedRectangle(cornerRadius: 2)
                    .fill(ink.opacity(0.18))
                    .frame(width: 52, height: 3)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(paper.opacity(v.hasBackdrop ? 0.92 : 1))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .padding(8)
        }
        .frame(height: 82)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .strokeBorder(MacLook.Colors.separator, lineWidth: 0.5)
        )
        .nativeShadow(.card)
        .overlay(alignment: .topTrailing) {
            Text(v.styleName)
                .font(EonFonts.smallStrong)
                .foregroundStyle(MacLook.Colors.label)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(.ultraThinMaterial, in: Capsule())
                .padding(8)
        }
    }

    private func themesSection(_ v: NoteStyleValue) -> some View {
        let featured = Array(v.themes.prefix(8))
        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                InspectorSectionLabel("Theme")
                Spacer(minLength: 0)
                if v.themes.count > 8 {
                    Button("All themes…") { showAllThemes = true }
                        .buttonStyle(.plain)
                        .font(EonFonts.smallStrong)
                        .foregroundStyle(MacLook.Colors.secondary)
                }
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                themeTile(id: "plain", name: "Plain", thumbId: nil, locked: false, selected: v.current == "plain", enabled: v.canEdit)
                ForEach(featured, id: \.id) { theme in
                    themeTile(id: theme.id, name: theme.name, thumbId: theme.id, locked: theme.locked, selected: v.current == theme.id, enabled: v.canEdit)
                }
            }
            Button { pickImage() } label: {
                HStack(spacing: 6) {
                    if uploading { ProgressView().controlSize(.mini) } else { WebIconView(.image, size: 13) }
                    Text(uploading ? "Uploading…" : v.ownImage ? "Replace your image…" : "Use your own image…").font(EonFonts.body)
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .disabled(!v.canEdit || uploading)
            .foleviTooltip("PNG, JPEG, WebP or GIF, up to 20 MB")
        }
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

    private func themeTile(id: String, name: String, thumbId: String?, locked: Bool, selected: Bool, enabled: Bool) -> some View {
        Button {
            guard enabled else { return }
            model.perform {
                _ = try await model.client.command(.noteThemeSet(id: noteId, theme: id))
            }
        } label: {
            VStack(spacing: 4) {
                ZStack {
                    if let thumbId {
                        EonThemeCoverImage(themeId: thumbId)
                    } else {
                        MacLook.Colors.container
                            .overlay {
                                WebIconView(.fileText, size: 14)
                                    .foregroundStyle(MacLook.Colors.tertiary)
                            }
                    }
                    if locked {
                        Image(systemName: "lock.fill")
                            .font(EonFonts.sans(size: 10, weight: 600))
                            .foregroundStyle(.white)
                            .padding(4)
                            .background(.black.opacity(0.55), in: Circle())
                    }
                }
                .frame(height: 44)
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .strokeBorder(selected ? MacLook.Colors.accent : MacLook.Colors.separator, lineWidth: selected ? 2 : 0.5)
                )

                Text(name)
                    .font(EonFonts.small)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .lineLimit(1)
            }
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }

    private func blurRow(_ v: NoteStyleValue) -> some View {
        HStack {
            Text("Blur background")
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.label)
            Spacer(minLength: 0)
            Toggle("", isOn: Binding(
                get: { v.blur },
                set: { on in updateStyle { $0.blur = on } }
            ))
            .labelsHidden()
            .toggleStyle(.switch)
            .controlSize(.small)
            .disabled(!v.canEdit)
        }
        .frame(minHeight: 36)
        .padding(.horizontal, 10)
        .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
    }

    private func colorSwatchesSection(
        title: String,
        selectedId: String?,
        autoColor: String?,
        choices: [NoteStyleColor],
        enabled: Bool,
        onPick: @escaping (String?) -> Void
    ) -> some View {
        let activeName = choices.first(where: { $0.id == selectedId })?.name ?? "Auto"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                InspectorSectionLabel(title)
                Text(activeName)
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.tertiary)
                Spacer(minLength: 0)
            }
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ColorDotButton(
                        fill: autoColor.flatMap(Color.init(cssHex:)) ?? MacLook.Colors.container,
                        isAuto: true,
                        selected: selectedId == nil,
                        label: "Auto"
                    ) { if enabled { onPick(nil) } }
                    ForEach(choices, id: \.id) { c in
                        ColorDotButton(
                            fill: Color(cssHex: c.color) ?? MacLook.Colors.container,
                            isAuto: false,
                            selected: selectedId == c.id,
                            label: c.name
                        ) { if enabled { onPick(c.id) } }
                    }
                }
                .padding(.vertical, 3)
                .padding(.horizontal, 2)
            }
            .scrollIndicators(.never)
            .disabled(!enabled)
        }
    }

    private func optionMenuSection(
        title: String,
        selection: String,
        options: [NoteStyleOption],
        enabled: Bool,
        onPick: @escaping (String) -> Void
    ) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            InspectorSectionLabel(title)
            Picker(title, selection: Binding(get: { selection }, set: { onPick($0) })) {
                ForEach(options, id: \.id) { opt in
                    Text(opt.name).tag(opt.id)
                }
            }
            .labelsHidden()
            .pickerStyle(.menu)
            .frame(maxWidth: .infinity, alignment: .leading)
            .disabled(!enabled)
        }
    }

    private func widthSection(_ v: NoteStyleValue) -> some View {
        let options = ["default", "wide"]
        return VStack(alignment: .leading, spacing: 6) {
            InspectorSectionLabel("Page width")
            CapsuleTrack(
                options,
                selection: Binding(
                    get: { v.width == "wide" ? "wide" : "default" },
                    set: { w in updateStyle { $0.width = w } }
                )
            ) { item, selected in
                Text(item == "wide" ? "Wide" : "Standard")
                    .font(selected ? EonFonts.headline : EonFonts.body)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(maxWidth: .infinity)
            }
            .disabled(!v.canEdit)
        }
    }

    private func allThemesSheet(_ v: NoteStyleValue) -> some View {
        let q = themeSearch.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let filtered = q.isEmpty ? v.themes : v.themes.filter { $0.name.lowercased().contains(q) }
        return VStack(spacing: 0) {
            HStack {
                Text("All themes")
                    .font(EonFonts.title3)
                Spacer()
                Button("Done") { showAllThemes = false }
                    .keyboardShortcut(.cancelAction)
            }
            .padding(MacLook.Space.l)

            InspectorSearchBox(text: $themeSearch, placeholder: "Filter themes")
                .padding(.horizontal, MacLook.Space.l)
                .padding(.bottom, MacLook.Space.m)

            ScrollView(.vertical) {
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 4), spacing: 12) {
                    themeTile(id: "plain", name: "Plain", thumbId: nil, locked: false, selected: v.current == "plain", enabled: v.canEdit)
                    ForEach(filtered, id: \.id) { theme in
                        themeTile(id: theme.id, name: theme.name, thumbId: theme.id, locked: theme.locked, selected: v.current == theme.id, enabled: v.canEdit)
                    }
                }
                .padding(MacLook.Space.l)
            }
        }
        .frame(width: 520, height: 460)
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

// MARK: - 2. Format Panel

@MainActor
private struct EonFormatInspector: View {
    @Bindable var model: FrameModel

    @State private var editingLink = false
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
        ("graphql", "GraphQL"), ("xml", "XML"), ("diff", "Diff"),
    ]

    private static let textStyleItems: [(style: TextStyleName, label: String, font: Font)] = [
        (.title, "Title", EonFonts.display(size: 14, weight: 700)),
        (.subtitle, "Subtitle", EonFonts.sans(size: 13, weight: 600)),
        (.heading, "Heading", EonFonts.display(size: 13, weight: 600)),
        (.strong, "Strong", EonFonts.sans(size: 12, weight: 600)),
        (.body, "Body", EonFonts.sans(size: 13, weight: 400)),
        (.caption, "Caption", EonFonts.sans(size: 11, weight: 400)),
    ]

    private static let markButtons: [(mark: EditorMark, label: String, icon: WebIcon)] = [
        (.bold, "Bold", .bold),
        (.italic, "Italic", .italic),
        (.underline, "Underline", .underline),
        (.strike, "Strikethrough", .strikethrough),
        (.code, "Inline code", .codeXml),
        (.highlight, "Highlight", .highlighter),
    ]

    private static let blockItems: [(block: EditorBlock, label: String, icon: WebIcon)] = [
        (.bulleted, "Bulleted", .list),
        (.numbered, "Numbered", .listOrdered),
        (.todo, "Checklist", .listTodo),
        (.toggle, "Toggle", .chevronRight),
        (.quote, "Quote", .quote),
        (.callout, "Callout", .messageSquare),
        (.code, "Code", .codeXml),
        (.paragraph, "Plain text", .type),
    ]

    private static let alignItems: [BlockAlign] = [.left, .center, .right, .justify]
    private static let groupItems: [FormatSetArgs.Group] = [.page, .card]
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
            VStack(alignment: .leading, spacing: 18) {
                textStyleSection
                marksSection
                    .disabled(inCode)
                    .opacity(inCode ? 0.45 : 1)
                if editingLink { linkEditorRow }
                blocksAndListsSection
                if inCode {
                    codeLanguageSection
                }
                alignmentSection
                    .disabled(!hasBlockTools)
                    .opacity(hasBlockTools ? 1 : 0.45)
                textColorSection
                    .disabled(inCode)
                    .opacity(inCode ? 0.45 : 1)
                highlightSection
                    .disabled(inCode)
                    .opacity(inCode ? 0.45 : 1)
                decorationSection
                    .disabled(!hasBlockTools)
                    .opacity(hasBlockTools ? 1 : 0.45)
                if !hasBlockTools {
                    Text("Put the cursor in text, a list, or a quote to use alignment and grouping.")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.tertiary)
                }
                if state?.block == "callout" {
                    calloutToneSection
                }
                blockActionsSection
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.m)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
        .disabled(!canEdit)
        .opacity(canEdit ? 1 : 0.6)
    }

    private var codeLanguageSection: some View {
        let current = fmt?.codeLanguage ?? "plaintext"
        let currentLabel = Self.codeLanguages.first(where: { $0.id == current })?.label ?? current.capitalized
        return VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Code language")
            Menu {
                ForEach(Self.codeLanguages, id: \.id) { lang in
                    Button {
                        applyFormat { $0.codeLanguage = lang.id }
                    } label: {
                        if current == lang.id {
                            Label(lang.label, systemImage: "checkmark")
                        } else {
                            Text(lang.label)
                        }
                    }
                }
            } label: {
                HStack {
                    Text(currentLabel)
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.label)
                    Spacer()
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(MacLook.Colors.secondary)
                }
                .padding(.horizontal, 10)
                .frame(height: 32)
                .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.5), lineWidth: 0.5))
            }
            .menuStyle(.borderlessButton)
            .menuIndicator(.hidden)
        }
    }

    private var textStyleSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Text style")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 6), GridItem(.flexible(), spacing: 6)], spacing: 6) {
                ForEach(Self.textStyleItems, id: \.style) { item in
                    let active = fmt?.textStyle == item.style
                    FormatChoiceTile(title: item.label, font: item.font, active: active) {
                        applyFormat { $0.textStyle = item.style }
                    }
                }
            }
        }
    }

    private var marksSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Style")
            HStack(spacing: 4) {
                ForEach(Self.markButtons, id: \.mark) { item in
                    let active = marks.contains(item.mark)
                    FormatIconToggle(icon: item.icon, label: item.label, active: active) {
                        model.editor(.format(mark: item.mark))
                    }
                }
                FormatIconToggle(icon: .link, label: state?.link == true ? "Edit link" : "Add link", active: state?.link == true || editingLink) {
                    editingLink.toggle()
                    if !editingLink { linkDraft = "" }
                }
            }
        }
    }

    private var linkEditorRow: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextField("https://example.com", text: $linkDraft)
                .textFieldStyle(.plain)
                .font(EonFonts.body)
                .padding(.horizontal, 10)
                .frame(height: 32)
                .background(MacLook.Colors.container, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.6), lineWidth: 0.5))
                .onSubmit { applyLink() }
            HStack(spacing: 6) {
                Button(state?.link == true ? "Update" : "Add link") { applyLink() }
                    .buttonStyle(EonCapsuleButtonStyle(prominent: true))
                if state?.link == true {
                    Button("Remove") {
                        model.editor(.link(href: nil))
                        editingLink = false
                        linkDraft = ""
                    }
                    .buttonStyle(EonCapsuleButtonStyle())
                }
                Spacer(minLength: 0)
                Button("Cancel") {
                    editingLink = false
                    linkDraft = ""
                }
                .buttonStyle(EonCapsuleButtonStyle())
            }
        }
        .padding(10)
        .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private func applyLink() {
        let trimmed = linkDraft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        model.editor(.link(href: trimmed))
        editingLink = false
        linkDraft = ""
    }

    private var blocksAndListsSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("List and block")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 6), GridItem(.flexible(), spacing: 6)], spacing: 6) {
                ForEach(Self.blockItems, id: \.block) { item in
                    let active = state?.block == item.block.rawValue
                    FormatBlockTile(icon: item.icon, title: item.label, active: active) {
                        model.editor(.format(block: item.block))
                    }
                }
            }
            HStack(spacing: 6) {
                Button { model.editor(.outdent) } label: {
                    HStack(spacing: 5) {
                        WebIconView(.listIndentDecrease, size: 13)
                        Text("Outdent")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(EonCapsuleButtonStyle())
                Button { model.editor(.indent) } label: {
                    HStack(spacing: 5) {
                        WebIconView(.listIndentIncrease, size: 13)
                        Text("Indent")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(EonCapsuleButtonStyle())
            }
        }
    }

    private var alignmentSection: some View {
        VStack(alignment: .leading, spacing: 6) {
            InspectorSectionLabel("Alignment")
            CapsuleTrack(
                Self.alignItems,
                selection: Binding(
                    get: { fmt?.align ?? .left },
                    set: { a in applyFormat { $0.align = a } }
                )
            ) { align, selected in
                WebIconView(icon(for: align), size: 14)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(maxWidth: .infinity)
                    .foleviTooltip(align.rawValue.capitalized)
                    .accessibilityLabel(align.rawValue.capitalized)
            }
        }
    }

    private func icon(for align: BlockAlign) -> WebIcon {
        switch align {
        case .left: .textAlignStart
        case .center: .textAlignCenter
        case .right: .textAlignEnd
        case .justify: .textAlignJustify
        }
    }

    private var textColorSection: some View {
        let current = fmt?.textColor
        let name = Self.textColors.first(where: { $0.id == current })?.name ?? "Default"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                InspectorSectionLabel("Text color")
                Text(name).font(EonFonts.small).foregroundStyle(MacLook.Colors.tertiary)
                Spacer(minLength: 0)
            }
            HStack(spacing: 8) {
                ColorDotButton(fill: MacLook.Colors.label, isAuto: true, selected: current == nil, label: "Default") {
                    applyFormat { $0.textColor = .clear }
                }
                ForEach(Self.textColors, id: \.id) { c in
                    ColorDotButton(fill: c.color, isAuto: false, selected: current == c.id, label: c.name) {
                        applyFormat { $0.textColor = .set(c.id) }
                    }
                }
            }
        }
    }

    private var highlightSection: some View {
        let current = fmt?.highlight
        let name = Self.highlights.first(where: { $0.id == current })?.name ?? "None"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                InspectorSectionLabel("Highlight")
                Text(name).font(EonFonts.small).foregroundStyle(MacLook.Colors.tertiary)
                Spacer(minLength: 0)
            }
            HStack(spacing: 8) {
                ColorDotButton(fill: MacLook.Colors.container, isAuto: true, selected: current == nil, label: "None") {
                    applyFormat { $0.highlight = .clear }
                }
                ForEach(Self.highlights, id: \.id) { c in
                    ColorDotButton(fill: c.color, isAuto: false, selected: current == c.id, label: c.name) {
                        applyFormat { $0.highlight = .set(c.id) }
                    }
                }
            }
        }
    }

    private var decorationSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Grouping and emphasis")
            CapsuleTrack(
                Self.groupItems,
                selection: Binding(
                    get: { fmt?.group == .card ? .card : .page },
                    set: { g in applyFormat { $0.group = g } }
                )
            ) { item, selected in
                Text(item == .card ? "Card" : "Page")
                    .font(selected ? EonFonts.headline : EonFonts.body)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(maxWidth: .infinity)
            }
            HStack(spacing: 6) {
                FormatBlockTile(icon: .minus, title: "Focus line", active: fmt?.decoration == "focus") {
                    applyFormat { $0.decoration = fmt?.decoration == "focus" ? .clear : .set("focus") }
                }
                FormatBlockTile(icon: .square, title: "Block fill", active: fmt?.decoration == "block") {
                    applyFormat { $0.decoration = fmt?.decoration == "block" ? .clear : .set("block") }
                }
            }
        }
    }

    private var calloutToneSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Callout tone")
            HStack(spacing: 8) {
                ForEach(Self.calloutTones, id: \.tone) { item in
                    ColorDotButton(fill: item.color, isAuto: false, selected: fmt?.calloutTone == item.tone, label: item.tone.rawValue.capitalized) {
                        applyFormat { $0.calloutTone = item.tone }
                    }
                }
            }
        }
    }

    private var blockActionsSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Block actions")
            HStack(spacing: 6) {
                Button { model.editor(.blockMove(dir: .up)) } label: {
                    WebIconView(.arrowUp, size: 13).frame(maxWidth: .infinity)
                }
                .buttonStyle(EonCapsuleButtonStyle())
                .foleviTooltip("Move Block Up")
                .accessibilityLabel("Move Block Up")

                Button { model.editor(.blockMove(dir: .down)) } label: {
                    WebIconView(.arrowDown, size: 13).frame(maxWidth: .infinity)
                }
                .buttonStyle(EonCapsuleButtonStyle())
                .foleviTooltip("Move Block Down")
                .accessibilityLabel("Move Block Down")

                Button { model.editor(.blockDuplicate) } label: {
                    WebIconView(.copy, size: 13).frame(maxWidth: .infinity)
                }
                .buttonStyle(EonCapsuleButtonStyle())
                .foleviTooltip("Duplicate Block")
                .accessibilityLabel("Duplicate Block")
            }
            Button {
                applyFormat { $0.clear = true }
            } label: {
                Text("Clear Formatting")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(EonCapsuleButtonStyle())
        }
    }

    private func applyFormat(_ mutate: (inout FormatSetArgs) -> Void) {
        var args = FormatSetArgs()
        mutate(&args)
        model.editor(EditorCommands.FormatSet(args))
    }
}

// MARK: - 3. Insert Panel (Powered by InsertCatalog + Vector Art)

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

@MainActor
private struct EonInsertInspector: View {
    let model: FrameModel
    @State private var query = ""
    @State private var slice = EonInsertEditorSlice()

    private var showTablePicker: Bool {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return q.isEmpty || "simple table grid rows columns".contains(q)
    }

    private var filteredSections: [(title: String, tiles: [InsertTileSpec])] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let allowStock = slice.allowStockPhotos
        return InsertCatalog.sections.compactMap { section in
            let tiles = section.tiles.filter { tile in
                if !allowStock && tile.kind == "image-from-unsplash" { return false }
                if q.isEmpty { return true }
                return tile.label.lowercased().contains(q) || tile.keywords.lowercased().contains(q)
            }
            return tiles.isEmpty ? nil : (title: section.title, tiles: tiles)
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            InspectorSearchBox(text: $query, placeholder: "Search blocks")
                .padding(.horizontal, MacLook.Space.m)
                .padding(.top, MacLook.Space.m)
                .padding(.bottom, MacLook.Space.s)

            ScrollView(.vertical) {
                LazyVStack(alignment: .leading, spacing: 18) {
                    if filteredSections.isEmpty && !showTablePicker {
                        Text("No matching blocks")
                            .font(EonFonts.body)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 28)
                    } else {
                        if showTablePicker {
                            EonSimpleTablePicker { r, c in
                                model.editor(.insert(kind: "quick-table-\(r)x\(c)"))
                            }
                        }
                        ForEach(filteredSections, id: \.title) { section in
                            VStack(alignment: .leading, spacing: 8) {
                                InspectorSectionLabel(section.title)
                                LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                                    ForEach(section.tiles, id: \.kind) { tile in
                                        EonInsertTileButton(tile: tile) {
                                            model.editor(.insert(kind: tile.kind))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal, MacLook.Space.m)
                .padding(.top, MacLook.Space.s)
                .padding(.bottom, MacLook.Space.xl)
            }
            .scrollIndicators(.never)
        }
        .disabled(!slice.canEdit)
        .opacity(slice.canEdit ? 1 : 0.6)
        .onAppear { slice.bind(model: model) }
        .onDisappear { slice.cancel() }
    }
}

@MainActor
private struct EonSimpleTablePicker: View {
    let onPick: (Int, Int) -> Void
    @State private var hoverRow = 0
    @State private var hoverCol = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                InspectorSectionLabel("Simple table")
                Spacer()
                Text(hoverRow > 0 && hoverCol > 0 ? "\(hoverRow) × \(hoverCol)" : "Pick size")
                    .font(EonFonts.small)
                    .monospacedDigit()
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            VStack(spacing: 4) {
                ForEach(1...5, id: \.self) { r in
                    HStack(spacing: 4) {
                        ForEach(1...8, id: \.self) { c in
                            let lit = r <= hoverRow && c <= hoverCol
                            RoundedRectangle(cornerRadius: 3, style: .continuous)
                                .fill(lit ? MacLook.Colors.accent.opacity(0.28) : MacLook.Colors.container)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 3, style: .continuous)
                                        .strokeBorder(lit ? MacLook.Colors.accent : MacLook.Colors.separator.opacity(0.55), lineWidth: lit ? 1 : 0.5)
                                )
                                .frame(height: 18)
                                .contentShape(Rectangle())
                                .onHover { inside in
                                    if inside {
                                        hoverRow = r
                                        hoverCol = c
                                    }
                                }
                                .onTapGesture {
                                    onPick(r, c)
                                }
                        }
                    }
                }
            }
            .padding(8)
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
            .onContinuousHover { phase in
                if case .ended = phase {
                    hoverRow = 0
                    hoverCol = 0
                }
            }
        }
    }
}

private struct EonInsertTileButton: View {
    let tile: InsertTileSpec
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                ZStack {
                    RoundedRectangle(cornerRadius: 7, style: .continuous)
                        .fill(MacLook.Colors.container)
                    if let key = tile.preview {
                        InsertPicture(preview: key, hue: tile.hue)
                    } else {
                        dividerPreview(tile.kind)
                    }
                }
                .frame(height: 46)
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))

                Text(tile.label)
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
            .padding(6)
            .background(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(hovering ? MacLook.Colors.hover : MacLook.Colors.panel.opacity(0.65))
            )
            .contentShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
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
                Text("PAGE").font(EonFonts.sans(size: 8, weight: 600)).foregroundStyle(MacLook.Colors.tertiary)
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
            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.4))
                .frame(height: 0.5)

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
        HStack(spacing: 3) {
            ForEach(EonAIMode.allCases) { item in
                let selected = mode == item
                Button {
                    mode = item
                } label: {
                    Text(item.title)
                        .font(selected ? EonFonts.smallStrong : EonFonts.smallMedium)
                        .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 5)
                        .background(
                            Capsule()
                                .fill(selected ? MacLook.Colors.selection : .clear)
                        )
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(3)
        .background(Capsule().fill(MacLook.Colors.hover.opacity(0.6)))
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
                    FoliThreadView(model: chat, compact: true, bottomInset: 0)
                        .eonSoftTopScrollEdge()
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
                        Button("Open Full Review") {
                            model.open(.web("/review?note=\(noteId)"))
                        }
                        .buttonStyle(.plain)
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.accent)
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
                    .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5)
                    )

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
                                .font(EonFonts.bodyMedium)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 7)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(MacLook.Colors.accent)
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
                        Button("Open All Reviews") {
                            model.open(.web("/review"))
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.small)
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
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5)
            )
        }
        .buttonStyle(.plain)
    }
}

@MainActor
private struct EonRelatedInspector: View {
    let model: FrameModel
    let noteId: String

    @State private var graphStore: ValueStore<GraphValue>?
    @State private var linkedTargets: Set<String> = []
    @State private var details: NoteDetailsModel?

    /// Notes that say something else (RelatedPanel.tsx), with the words, each opening its note.
    private func clashList(_ clashes: [NoteDetailsModel.Clash]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Doesn't agree with")
            ForEach(clashes) { c in
                VStack(alignment: .leading, spacing: 8) {
                    Text((c.replaces ? "Replaces an earlier note" : "Says something different") + (c.reason.map { " · \($0)" } ?? ""))
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                    ForEach(c.sides, id: \.blockId) { side in
                        Button {
                            if side.noteId == noteId { model.editor(.blockJump(blockId: side.blockId)) } else { model.openNote(side.noteId, blockId: side.blockId) }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(side.title).font(EonFonts.smallStrong).foregroundStyle(MacLook.Colors.label).lineLimit(1)
                                Text("“\(side.quote)”").font(EonFonts.small).foregroundStyle(MacLook.Colors.label).lineLimit(3)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(10)
                .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.35), lineWidth: 0.5))
            }
        }
    }

    private func relatedList(_ related: [NoteDetailsModel.Related]) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Related notes")
            VStack(spacing: 3) {
                ForEach(related) { r in
                    Button { model.open(.note(r.id)) } label: {
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            WebIconView(.fileText, size: 13).foregroundStyle(MacLook.Colors.secondary)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(r.title).font(EonFonts.bodyMedium).foregroundStyle(MacLook.Colors.label).lineLimit(1)
                                if !r.reasons.isEmpty {
                                    Text(r.reasons.joined(separator: " · ")).font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary).lineLimit(2)
                                }
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous))))
                }
            }
        }
    }

    var body: some View {
        let graph = graphStore?.value
        let nodesById = Dictionary((graph?.nodes ?? []).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })

        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 18) {
                if let details, !details.clashes.isEmpty { clashList(details.clashes) }
                if let graph {
                    let related = details?.related ?? []
                    let connectedIds = connectedNoteIds(in: graph)
                    if !related.isEmpty {
                        relatedList(related)
                    } else if !connectedIds.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            InspectorSectionLabel("Connected notes")
                            VStack(spacing: 3) {
                                ForEach(connectedIds, id: \.self) { peerId in
                                    if let peer = nodesById[peerId] {
                                        Button {
                                            model.open(.note(peerId))
                                        } label: {
                                            HStack(spacing: 8) {
                                                WebIconView(.fileText, size: 13)
                                                    .foregroundStyle(MacLook.Colors.secondary)
                                                Text(peer.label.isEmpty ? "Untitled" : peer.label)
                                                    .font(EonFonts.bodyMedium)
                                                    .foregroundStyle(MacLook.Colors.label)
                                                    .lineLimit(1)
                                                Spacer(minLength: 4)
                                                MacSymbol("arrow.up.forward", size: 10, weight: .semibold)
                                                    .foregroundStyle(MacLook.Colors.tertiary)
                                            }
                                            .padding(.horizontal, 10)
                                            .padding(.vertical, 7)
                                            .frame(maxWidth: .infinity, alignment: .leading)
                                            .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                        }
                                        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous))))
                                    }
                                }
                            }
                        }
                    }

                    let suggestions = suggestionsForNote(in: graph)
                    if !suggestions.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            InspectorSectionLabel("Suggested links")
                            VStack(spacing: 6) {
                                ForEach(suggestions, id: \.peerId) { item in
                                    let peerLabel = nodesById[item.peerId]?.label ?? "Untitled"
                                    HStack(spacing: 8) {
                                        Button {
                                            model.open(.note(item.peerId))
                                        } label: {
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(peerLabel.isEmpty ? "Untitled" : peerLabel)
                                                    .font(EonFonts.bodyMedium)
                                                    .foregroundStyle(MacLook.Colors.label)
                                                    .lineLimit(1)
                                                if !item.entities.isEmpty {
                                                    Text(item.entities.prefix(3).joined(separator: ", "))
                                                        .font(EonFonts.small)
                                                        .foregroundStyle(MacLook.Colors.secondary)
                                                        .lineLimit(1)
                                                }
                                            }
                                            .frame(maxWidth: .infinity, alignment: .leading)
                                        }
                                        .buttonStyle(.plain)

                                        if linkedTargets.contains(item.peerId) {
                                            Text("Linked")
                                                .font(EonFonts.smallMedium)
                                                .foregroundStyle(MacLook.Colors.secondary)
                                        } else {
                                            Button("Link") {
                                                linkedTargets.insert(item.peerId)
                                                model.perform {
                                                    _ = try await model.client.command(.graphLink(noteId: noteId, targetId: item.peerId))
                                                    model.toast("Notes linked", tone: .success)
                                                }
                                            }
                                            .buttonStyle(.bordered)
                                            .controlSize(.small)
                                        }
                                    }
                                    .padding(10)
                                    .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                                            .strokeBorder(MacLook.Colors.separator.opacity(0.35), lineWidth: 0.5)
                                    )
                                }
                            }
                        }
                    }

                    let duplicates = duplicatesForNote(in: graph)
                    if !duplicates.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            InspectorSectionLabel("Possible duplicates")
                            VStack(spacing: 4) {
                                ForEach(duplicates, id: \.peerId) { dup in
                                    let label = nodesById[dup.peerId]?.label ?? "Untitled"
                                    Button {
                                        model.open(.note(dup.peerId))
                                    } label: {
                                        HStack(spacing: 8) {
                                            Text(label.isEmpty ? "Untitled" : label)
                                                .font(EonFonts.bodyMedium)
                                                .foregroundStyle(MacLook.Colors.label)
                                                .lineLimit(1)
                                            Spacer(minLength: 4)
                                            Text("\(dup.percent)% similar")
                                                .font(EonFonts.small)
                                                .foregroundStyle(MacLook.Colors.secondary)
                                        }
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 7)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                    }

                    if related.isEmpty && connectedIds.isEmpty && suggestions.isEmpty && duplicates.isEmpty && details?.clashes.isEmpty != false {
                        VStack(spacing: 8) {
                            WebIconView(.waypoints, size: 22)
                                .foregroundStyle(MacLook.Colors.tertiary)
                            Text("No related notes yet")
                                .font(EonFonts.headline)
                                .foregroundStyle(MacLook.Colors.label)
                            Text("Link to other notes with @ or [[ to see connections here.")
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 24)
                    }

                    Button {
                        model.open(.web("/graph?note=\(noteId)"))
                    } label: {
                        HStack(spacing: 6) {
                            WebIconView(.waypoints, size: 13)
                            Text("Open in Foli DNA")
                                .font(EonFonts.bodyMedium)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 7)
                    }
                    .buttonStyle(.bordered)
                } else {
                    VStack(spacing: 8) {
                        ProgressView().controlSize(.small)
                        Text("Finding related notes…")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 32)
                }
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.m)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
        .onAppear {
            details = NoteDetailsModel(client: model.client, noteId: noteId, server: model.session.value?.mode != .local)
            graphStore = model.client.watch(.graph(center: noteId))
        }
        .onChange(of: noteId) { _, nextId in
            linkedTargets.removeAll()
            graphStore?.cancel()
            details?.cancel()
            details = NoteDetailsModel(client: model.client, noteId: nextId, server: model.session.value?.mode != .local)
            graphStore = model.client.watch(.graph(center: nextId))
        }
        .onDisappear {
            graphStore?.cancel()
            graphStore = nil
        }
    }

    private func connectedNoteIds(in graph: GraphValue) -> [String] {
        var seen = Set<String>()
        var out: [String] = []
        for edge in graph.edges {
            let peer = edge.source == noteId ? edge.target : (edge.target == noteId ? edge.source : nil)
            if let peer, peer != noteId, seen.insert(peer).inserted {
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

                VStack(alignment: .leading, spacing: 4) {
                    InspectorSectionLabel("Suggestions")
                        .padding(.bottom, 2)

                    ForEach(chat.suggestions, id: \.self) { prompt in
                        Button {
                            chat.send(prompt)
                        } label: {
                            HStack(alignment: .top, spacing: 8) {
                                WebIconView(.messageSquare, size: 13)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .padding(.top, 2)
                                Text(prompt)
                                    .font(EonFonts.body)
                                    .foregroundStyle(MacLook.Colors.label)
                                    .multilineTextAlignment(.leading)
                                    .fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 0)
                            }
                            .padding(.horizontal, 8)
                            .padding(.vertical, 7)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                        }
                        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous))))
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

@MainActor
private struct EonAIComposer: View {
    @Bindable var chat: FoliChatModel
    @FocusState private var focused: Bool
    @State private var pickingNote = false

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
                    .strokeBorder(MacLook.Colors.separator.opacity(0.6), lineWidth: 0.5)
            )

            HStack(spacing: 4) {
                Text(chat.footnote)
                    .font(EonFonts.sans(size: 10.5, weight: 400))
                    .foregroundStyle(MacLook.Colors.tertiary)
                if let url = URL(string: "https://folevi.com/ai-policy") {
                    Button("AI policy") {
                        NSWorkspace.shared.open(url)
                    }
                    .buttonStyle(.plain)
                    .font(EonFonts.sans(size: 10.5, weight: 500))
                    .foregroundStyle(MacLook.Colors.secondary)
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
        .onChange(of: chat.editingMessageId) { _, id in
            if id != nil { focused = true }
        }
    }

    private var chipsRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 5) {
                if let label = chat.conversationContextLabel, !chat.isNew {
                    contextChip(title: label, icon: .messageSquare, removableId: nil)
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
                .font(EonFonts.sans(size: 11.5, weight: 500))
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
                .font(EonFonts.sans(size: 11.5, weight: 500))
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
                    MacSymbol("arrow.up", size: 12, weight: .bold)
                        .foregroundStyle(MacLook.Colors.onAccent)
                        .frame(width: 28, height: 28)
                        .background(Circle().fill(MacLook.Colors.accent))
                        .opacity(chat.canSend ? 1 : 0.28)
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .disabled(!chat.canSend)
                .foleviTooltip("Send")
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
                                        .padding(.horizontal, 6)
                                    ForEach(history.pinned, id: \.id) { row($0) }
                                }
                            }
                            if !history.recent.isEmpty {
                                VStack(alignment: .leading, spacing: 4) {
                                    InspectorSectionLabel("Recent")
                                        .padding(.horizontal, 6)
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
                    .foregroundStyle(MacLook.Colors.tertiary)
                }
                Spacer(minLength: 0)
                if active {
                    MacSymbol("checkmark", size: 11, weight: .semibold)
                        .foregroundStyle(MacLook.Colors.label)
                }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 6)
            .background(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(active ? MacLook.Colors.hover : .clear)
            )
            .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous))))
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
    let model: FrameModel
    let noteId: String
    let onFloat: (String) -> Void
    let onOpenStudy: @MainActor () -> Void

    @State private var slice = EonInfoEditorSlice()
    @State private var graphStore: ValueStore<GraphValue>?
    @State private var reviewsStore: ValueStore<ReviewsValue>?
    @State private var optimisticAddedTagIds: Set<String> = []
    @State private var details: NoteDetailsModel?
    @State private var newTag = ""

    private var meta: NoteMeta? { model.noteMeta[noteId] }
    private var tools: NoteToolsEvent? { model.noteTools[noteId] }
    private var title: String {
        let t = tools?.title ?? meta?.title ?? ""
        return t.isEmpty ? "Untitled" : t
    }
    private var isStarred: Bool { meta?.starred == true }
    private var isArchived: Bool { meta?.archived == true }
    private var isLocked: Bool { slice.state.locked }
    private var isFloating: Bool { model.floatingNotes.contains(noteId) }

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 18) {
                titleHeader
                metricsGrid
                tagsGroup
                propertiesGroup
                if let info = details?.info { activityGroup(info) }
                statusGroup
                actionsGroup
            }
            .padding(.horizontal, MacLook.Space.m)
            .padding(.top, MacLook.Space.m)
            .padding(.bottom, MacLook.Space.xl)
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
        .onAppear {
            slice.bind(model: model)
            details = NoteDetailsModel(client: model.client, noteId: noteId, server: model.session.value?.mode != .local)
            graphStore = model.client.watch(.graph(center: noteId))
            reviewsStore = model.client.watch(.reviews(noteId: noteId))
        }
        .onChange(of: noteId) { _, nextId in
            optimisticAddedTagIds.removeAll()
            graphStore?.cancel()
            reviewsStore?.cancel()
            details?.cancel()
            details = NoteDetailsModel(client: model.client, noteId: nextId, server: model.session.value?.mode != .local)
            graphStore = model.client.watch(.graph(center: nextId))
            reviewsStore = model.client.watch(.reviews(noteId: nextId))
        }
        .onDisappear {
            slice.cancel()
            graphStore?.cancel()
            graphStore = nil
            reviewsStore?.cancel()
            reviewsStore = nil
        }
    }

    private var titleHeader: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(EonFonts.display(size: 17, weight: 600))
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(3)
            if let folder = meta?.folder {
                Button {
                    model.open(FrameRoute(path: "/folders/\(folder.id)"), .replace)
                } label: {
                    HStack(spacing: 5) {
                        WebIconView(.folder, size: 12)
                        Text(folder.name)
                            .font(EonFonts.small)
                            .lineLimit(1)
                    }
                    .foregroundStyle(MacLook.Colors.secondary)
                }
                .buttonStyle(.plain)
            } else {
                Text("In Drafts")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            if let crumbs = meta?.breadcrumbs, !crumbs.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 4) {
                        ForEach(crumbs, id: \.id) { crumb in
                            Button {
                                model.open(.note(crumb.id))
                            } label: {
                                Text(crumb.title.isEmpty ? "Untitled" : crumb.title)
                                    .font(EonFonts.small)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 2)
                                    .background(MacLook.Colors.hover.opacity(0.7), in: Capsule())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
    }

    private var currentTagIds: [String] {
        // (The note's own tags once they're here; the graph's until then.)
        if let tags = details?.tags { return tags.map(\.id) }
        let serverIds = graphStore?.value?.nodes.first(where: { $0.id == noteId })?.tagIds ?? []
        var merged = serverIds
        for id in optimisticAddedTagIds where !merged.contains(id) {
            merged.append(id)
        }
        return merged
    }

    private var tagsGroup: some View {
        let allTags = model.folders.value?.tags ?? []
        let activeTagIds = currentTagIds
        let assignedTags = details?.tags ?? activeTagIds.compactMap { tid in allTags.first { $0.id == tid } }.map { NoteDetailsModel.Tag(id: $0.id, name: $0.name) }
        let availableToAdd = allTags.filter { !activeTagIds.contains($0.id) }

        return VStack(alignment: .leading, spacing: 8) {
            HStack {
                InspectorSectionLabel("Tags")
                Spacer()
                if !availableToAdd.isEmpty, slice.state.canEdit {
                    Menu {
                        ForEach(availableToAdd, id: \.id) { tag in
                            Button("#\(tag.name)") {
                                let existing = activeTagIds
                                optimisticAddedTagIds.insert(tag.id)
                                model.perform {
                                    _ = try await model.client.command(.graphTag(notes: [GraphTagNote(id: noteId, tagIds: existing)], tagId: tag.id))
                                    model.toast("Tagged #\(tag.name)", tone: .success)
                                }
                            }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            MacSymbol("plus", size: 10, weight: .semibold)
                            Text("Add tag")
                                .font(EonFonts.smallMedium)
                        }
                        .foregroundStyle(MacLook.Colors.secondary)
                    }
                    .menuStyle(.borderlessButton)
                    .fixedSize()
                }
            }

            if assignedTags.isEmpty {
                Text(allTags.isEmpty ? "No tags in this space yet." : "No tags on this note.")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.tertiary)
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(assignedTags, id: \.id) { tag in
                            Button {
                                model.open(.tag(tag.id))
                            } label: {
                                Text("#\(tag.name)")
                                    .font(EonFonts.smallMedium)
                                    .foregroundStyle(MacLook.Colors.label)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 4)
                                    .background(MacLook.Colors.panel, in: Capsule())
                                    .overlay(Capsule().strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
                            }
                            .buttonStyle(.plain)
                            .contextMenu {
                                if slice.state.canEdit, details?.tags != nil {
                                    Button("Remove tag") { removeTag(tag.id) }
                                }
                            }
                            if slice.state.canEdit, details?.tags != nil {
                                Button { removeTag(tag.id) } label: {
                                    WebIconView(.x, size: 10).foregroundStyle(MacLook.Colors.secondary).frame(width: 16, height: 22).contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                                .foleviTooltip("Remove tag")
                                .accessibilityLabel("Remove tag \(tag.name)")
                            }
                        }
                    }
                }
            }
            if slice.state.canEdit, details?.tags != nil {
                HStack(spacing: 6) {
                    TextField("Add a tag", text: $newTag).textFieldStyle(.roundedBorder).onSubmit(addTag)
                    Button("Add", action: addTag).disabled(newTag.trimmingCharacters(in: .whitespaces).isEmpty)
                }
                .controlSize(.small)
            }
        }
    }

    private func removeTag(_ id: String) {
        optimisticAddedTagIds.remove(id)
        model.perform { try await details?.removeTag(id) }
    }

    private func propertyRow(_ label: String, _ value: String, tip: String? = nil) -> some View {
        HStack {
            Text(label).font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary)
            Spacer(minLength: 8)
            Text(value).font(EonFonts.smallMedium).foregroundStyle(MacLook.Colors.label).lineLimit(1).foleviTooltip(tip ?? value)
        }
        .accessibilityElement(children: .combine)
    }

    /// Who saved versions of the note, newest first.
    private func activityGroup(_ info: NoteDetailsModel.Info) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Activity")
            if info.activity.isEmpty {
                Text("Versions are saved after a pause in editing.").font(EonFonts.small).foregroundStyle(MacLook.Colors.tertiary)
            }
            ForEach(Array(info.activity.enumerated()), id: \.offset) { _, a in
                Text("\(Text(a.by).foregroundStyle(MacLook.Colors.label)) · \(a.what) · \(a.at.formatted(.relative(presentation: .named)))")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func addTag() {
        let name = newTag
        let all = (model.folders.value?.tags ?? []).map { NoteDetailsModel.Tag(id: $0.id, name: $0.name) }
        model.perform {
            try await details?.addTag(name, existing: all)
            newTag = ""
        }
    }

    private var propertiesGroup: some View {
        let accessLabel: String = switch meta?.access {
        case "full": "Full access"
        case "edit": "Can edit"
        case "comment": "Can comment"
        case "read": "Read only"
        default: slice.state.canEdit ? "Full access" : "Read only"
        }
        let syncLabel: String = switch meta?.sync {
        case .saved: "Saved"
        case .conflict: "Conflict"
        case .waiting: "Waiting to sync"
        case .failed: "Sync failed"
        case nil: "Saved"
        }

        return VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Properties")
            VStack(spacing: 6) {
                if let info = details?.info {
                    propertyRow("Created", info.created.formatted(.relative(presentation: .named)), tip: info.created.formatted(date: .long, time: .shortened))
                    propertyRow("Updated", "\(info.updated.formatted(.relative(presentation: .named))) by \(info.editor)", tip: info.updated.formatted(date: .long, time: .shortened))
                    propertyRow("Author", info.author)
                }
                HStack {
                    Text("Access")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                    Spacer()
                    Text(accessLabel)
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.label)
                }
                if meta?.encrypted == true {
                    HStack {
                        Text("Encryption")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                        Spacer()
                        HStack(spacing: 4) {
                            MacSymbol("lock.fill", size: 10)
                            Text("End-to-end encrypted")
                        }
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.label)
                    }
                }
                HStack {
                    Text("Sync")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                    Spacer()
                    Text(syncLabel)
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.label)
                }
            }
            .padding(10)
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
        }
    }

    private var metricsGrid: some View {
        let headings = tools?.outline.count ?? 0
        let totalTasks = tools?.tasks.count ?? 0
        let doneTasks = tools?.tasks.filter(\.checked).count ?? 0
        let attachments = (tools?.attachments.count ?? 0) + (tools?.links.count ?? 0)
        let comments = tools?.comments.threads.count ?? 0

        return VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Overview")
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                MetricTile(label: "Headings", value: "\(headings)")
                MetricTile(label: "Tasks", value: totalTasks > 0 ? "\(doneTasks)/\(totalTasks)" : "0")
                MetricTile(label: "Files & links", value: "\(attachments)")
                MetricTile(label: "Comments", value: "\(comments)")
                if let info = details?.info {
                    MetricTile(label: "Words", value: info.words.formatted())
                    MetricTile(label: "Characters", value: info.characters.formatted())
                    if let blocks = info.blocks { MetricTile(label: "Blocks", value: blocks.formatted()) }
                }
            }
        }
    }

    private var statusGroup: some View {
        VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Status")
            VStack(spacing: 2) {
                InfoActionRow(icon: isStarred ? .bookmarkOff : .bookmark, title: isStarred ? "Remove Bookmark" : "Bookmark Note", active: isStarred) {
                    model.star([noteId], !isStarred)
                }
                InfoActionRow(icon: .pin, title: isFloating ? "Bring Floating Note Forward" : "Float This Note", active: isFloating) {
                    onFloat(noteId)
                }
                if model.canLockNote {
                    InfoActionRow(icon: .lock, title: isLocked ? "Unlock Note" : "Lock Note", active: isLocked) {
                        model.editor(.noteLock)
                    }
                }
            }
            .padding(4)
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
        }
    }

    private var actionsGroup: some View {
        let menu = slice.state.menu
        let allowed = Set(menu?.actions ?? [])
        let hasMenu = menu != nil
        let canEdit = slice.state.canEdit
        let canAction: (NoteMenuAction) -> Bool = { action in
            hasMenu ? allowed.contains(action) : canEdit
        }
        return VStack(alignment: .leading, spacing: 8) {
            InspectorSectionLabel("Actions")
            VStack(spacing: 2) {
                if canAction(.share) {
                    InfoActionRow(icon: .share2, title: "Share…") {
                        model.noteMenu(.share)
                    }
                }
                InfoActionRow(icon: .link, title: "Copy Link") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(FoleviLinks.note(noteId), forType: .string)
                    model.toast("Link copied")
                }
                if let cardCount = reviewsStore?.value?.cards.count, cardCount > 0 {
                    InfoActionRow(icon: .layers, title: "Review \(ReviewModel.cardCount(cardCount)) in This Note") {
                        onOpenStudy()
                    }
                }
                InfoActionRow(icon: .search, title: "Find in Note…") {
                    model.sidebarCollapsed = false
                    model.noteToolsShown = true
                    NotificationCenter.default.post(name: .eonFocusNoteFind, object: model)
                }
                if model.session.value?.capabilities.graph == true {
                    InfoActionRow(icon: .waypoints, title: "Foli DNA of This Note") {
                        model.open(.web("/graph?note=\(noteId)"))
                    }
                }
                InfoActionRow(icon: .externalLink, title: "Open in New Window") {
                    model.host?.frameOpenInNewWindow(.note(noteId))
                }
                if canAction(.move) {
                    InfoActionRow(icon: .folderInput, title: "Move to Folder…") {
                        let meta = model.noteMeta[noteId]
                        EonDialogs.moveNotes(model, ids: [noteId], title: model.activeNote?.title ?? meta?.title, currentFolderId: .some(meta?.folder?.id))
                    }
                }
                if (model.places.value?.places.count ?? 0) > 1 {
                    InfoActionRow(icon: .folderInput, title: "Move to Another Place…") {
                        model.host?.frameMoveOrCopy()
                    }
                }
                if canAction(.copyTo) {
                    InfoActionRow(icon: .copy, title: "Move or Copy to Workspace…") {
                        model.noteMenu(.copyTo)
                    }
                }
                if canAction(.duplicate) {
                    InfoActionRow(icon: .copy, title: "Duplicate Note") {
                        model.noteMenu(.duplicate)
                    }
                }
                if canAction(.saveAsTemplate) {
                    InfoActionRow(icon: .layoutTemplate, title: "Save as Template") {
                        model.noteMenu(.saveAsTemplate)
                    }
                }
                if canAction(.history) {
                    InfoActionRow(icon: .rotateCcwClock, title: "Version History") {
                        model.noteMenu(.history)
                    }
                }
                if canAction(.present) {
                    InfoActionRow(icon: .presentation, title: "Present") {
                        model.noteMenu(.present)
                    }
                }
                if canAction(.print) {
                    InfoActionRow(icon: .printer, title: "Print…") {
                        model.noteMenu(.print)
                    }
                }
                if canAction(.export) {
                    InfoActionRow(icon: .download, title: "Export…") {
                        model.noteMenu(.export)
                    }
                }
                if let menu, menu.readImages > 0 {
                    InfoActionRow(icon: .sparkles, title: menu.readingImages ? "Reading Text in Images…" : "Make Text in Images Searchable") {
                        if !menu.readingImages { model.noteMenu(.readImages) }
                    }
                }
                if canAction(.showEditors) {
                    InfoActionRow(icon: .users, title: menu?.showingEditors == true ? "Hide Editors" : "Show Editors") {
                        model.noteMenu(.showEditors)
                    }
                }
                if canAction(.moveToVault) {
                    InfoActionRow(icon: .lock, title: "Move to Vault") {
                        model.noteMenu(.moveToVault)
                    }
                }
                if canEdit {
                    InfoActionRow(icon: .archive, title: isArchived ? "Unarchive" : "Archive") {
                        model.archive([noteId], !isArchived)
                    }
                    InfoActionRow(icon: .trash, title: "Move to Trash", destructive: true) {
                        model.trash([noteId])
                    }
                }
            }
            .padding(4)
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
        }
    }
}

// MARK: - Shared Pixel-Perfect Inspector Building Blocks

private struct InspectorSectionLabel: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text)
            .font(EonFonts.smallStrong)
            .foregroundStyle(MacLook.Colors.secondary)
    }
}

private struct InspectorSearchBox: View {
    @Binding var text: String
    let placeholder: String

    var body: some View {
        HStack(spacing: 6) {
            WebIconView(.search, size: 13)
                .foregroundStyle(MacLook.Colors.secondary)
            TextField(placeholder, text: $text)
                .textFieldStyle(.plain)
                .font(EonFonts.body)
            if !text.isEmpty {
                Button { text = "" } label: {
                    WebIconView(.x, size: 12)
                        .foregroundStyle(MacLook.Colors.secondary)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 10)
        .frame(height: 32)
        .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.6), lineWidth: 0.5))
    }
}

private struct ColorDotButton: View {
    let fill: Color
    let isAuto: Bool
    let selected: Bool
    let label: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle()
                    .fill(isAuto ? MacLook.Colors.container : fill)
                    .frame(width: 22, height: 22)
                    .overlay(Circle().strokeBorder(MacLook.Colors.separator, lineWidth: 0.75))
                if isAuto {
                    Rectangle()
                        .fill(MacLook.Colors.red.opacity(0.85))
                        .frame(width: 15, height: 1.5)
                        .rotationEffect(.degrees(-45))
                }
            }
            .padding(2.5)
            .overlay(
                Circle()
                    .strokeBorder(selected ? MacLook.Colors.accent : (hovering ? MacLook.Colors.secondary : .clear), lineWidth: selected ? 1.5 : 1)
            )
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .foleviTooltip(label)
        .accessibilityLabel(label)
    }
}

private struct FormatChoiceTile: View {
    let title: String
    let font: Font
    let active: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(font)
                .foregroundStyle(active ? MacLook.Colors.onAccent : MacLook.Colors.label)
                .frame(maxWidth: .infinity, minHeight: 34)
                .background(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .fill(active ? MacLook.Colors.accent : (hovering ? MacLook.Colors.hover : MacLook.Colors.panel))
                )
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
    }
}

private struct FormatBlockTile: View {
    let icon: WebIcon
    let title: String
    let active: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                WebIconView(icon, size: 13)
                    .foregroundStyle(active ? MacLook.Colors.onAccent : MacLook.Colors.secondary)
                Text(title)
                    .font(EonFonts.body)
                    .foregroundStyle(active ? MacLook.Colors.onAccent : MacLook.Colors.label)
                    .lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, minHeight: 32)
            .background(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(active ? MacLook.Colors.accent : (hovering ? MacLook.Colors.hover : MacLook.Colors.panel))
            )
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
    }
}

private struct FormatIconToggle: View {
    let icon: WebIcon
    let label: String
    let active: Bool
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            WebIconView(icon, size: 14)
                .foregroundStyle(active ? MacLook.Colors.onAccent : MacLook.Colors.label)
                .frame(maxWidth: .infinity, minHeight: 30)
                .background(
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .fill(active ? MacLook.Colors.accent : (hovering ? MacLook.Colors.hover : MacLook.Colors.panel))
                )
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .foleviTooltip(label)
        .accessibilityLabel(label)
    }
}

private struct EonCapsuleButtonStyle: ButtonStyle {
    var prominent = false

    func makeBody(configuration: Configuration) -> some View {
        Face(configuration: configuration, prominent: prominent)
    }

    private struct Face: View {
        let configuration: Configuration
        let prominent: Bool
        @State private var hovering = false

        var body: some View {
            configuration.label
                .font(prominent ? EonFonts.headline : EonFonts.body)
                .foregroundStyle(prominent ? MacLook.Colors.onAccent : MacLook.Colors.label)
                .padding(.horizontal, 12)
                .frame(minHeight: MacLook.controlHeight)
                .background(
                    Capsule()
                        .fill(prominent ? MacLook.Colors.accent : (hovering ? MacLook.Colors.hover : MacLook.Colors.panel))
                )
                .opacity(configuration.isPressed ? 0.85 : 1)
                .onHover { hovering = $0 }
        }
    }
}

private struct MetricTile: View {
    let label: String
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value)
                .font(EonFonts.title3)
                .foregroundStyle(MacLook.Colors.label)
            Text(label)
                .font(EonFonts.small)
                .foregroundStyle(MacLook.Colors.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
    }
}

private struct InfoActionRow: View {
    let icon: WebIcon
    let title: String
    var active = false
    var destructive = false
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                WebIconView(icon, size: 15)
                    .foregroundStyle(destructive ? MacLook.Colors.red : (active ? MacLook.Colors.accent : MacLook.Colors.secondary))
                    .frame(width: 20)
                Text(title)
                    .font(EonFonts.body)
                    .foregroundStyle(destructive ? MacLook.Colors.red : MacLook.Colors.label)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 10)
            .frame(height: MacLook.rowHeight)
            .background(
                RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous)
                    .fill(hovering ? MacLook.Colors.hover : .clear)
            )
            .contentShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))
        }
        .buttonStyle(.plain)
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
