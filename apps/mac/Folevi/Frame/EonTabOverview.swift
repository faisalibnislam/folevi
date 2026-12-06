// Fast zero-IPC, zero-WKWebView Tab Overview & Tab Hover Preview for Folevi:
// - Builds miniature card snapshots synchronously from in-memory FrameModel data (home.value, folders.value,
//   noteMeta, tabs) plus a lightweight one-shot EonTabRowsCache for older open note tabs, with zero
//   PictureWebView creation and zero cacheDisplay stalls.
// - Renders 100% authentic covers ("art", "theme", "image", "color") and paper/ink styles via FoleviDesign's
//   CoverFill + NoteTheme + EonCoverImageCache.downsampledCoverArtProvider().
// - Drives tab hover previews through EonTabPreviewController (75 ms initial hover, 0 ms slide between tabs).
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

// MARK: - Fast Hover Preview Controller & Open-Tab Rows Cache

@MainActor
@Observable
public final class EonTabPreviewController {
    public static let initialDelay: Duration = .milliseconds(75)

    public private(set) var shown: (id: String, frame: CGRect)?

    @ObservationIgnored private var previewing = false
    @ObservationIgnored private var pendingTask: Task<Void, Never>?
    @ObservationIgnored private var pendingID: String?

    public init() {}

    public func enter(_ id: String, frame: CGRect, active: Bool) {
        pendingTask?.cancel()
        pendingTask = nil
        pendingID = nil
        if active {
            shown = nil
            return
        }
        if previewing {
            shown = (id, frame)
            return
        }
        pendingID = id
        pendingTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: Self.initialDelay)
            guard let self, !Task.isCancelled, self.pendingID == id else { return }
            self.previewing = true
            self.shown = (id, frame)
            self.pendingID = nil
            self.pendingTask = nil
        }
    }

    public func leaveTab(_ id: String) {
        guard pendingID == id else { return }
        pendingTask?.cancel()
        pendingTask = nil
        pendingID = nil
    }

    public func hide() {
        pendingTask?.cancel()
        pendingTask = nil
        pendingID = nil
        previewing = false
        shown = nil
    }
}

/// Fetches NoteRow metadata once for open note tabs missing from home.recents / home.starred.rows,
/// then immediately tears down the ListStore subscription so ongoing IPC/CPU cost stays zero.
@MainActor
@Observable
public final class EonTabRowsCache {
    public private(set) var rowsById: [String: NoteRow] = [:]

    @ObservationIgnored private var store: ListStore<NoteRow>?
    @ObservationIgnored private var storeObserver: Observer?
    @ObservationIgnored private var targetIds: Set<String> = []
    @ObservationIgnored private var attemptedIds: Set<String> = []

    public init() {}

    public func ensureLoaded(for noteIds: Set<String>, existing: Set<String>, client: EngineClient) {
        let missing = noteIds
            .subtracting(existing)
            .subtracting(Set(rowsById.keys))
            .subtracting(attemptedIds)
        guard !missing.isEmpty else { return }
        targetIds.formUnion(missing)
        guard store == nil else { return }

        let listStore = client.watchList(.notesList(view: .all, sort: .updated), window: ListWindow(start: 0, count: 150))
        store = listStore
        storeObserver = Observer { [weak self] in
            guard let self, let current = self.store else { return }
            _ = current.version
            guard current.status != .loading else { return }
            if !current.rows.isEmpty {
                var next = self.rowsById
                for row in current.rows where self.targetIds.contains(row.id) {
                    next[row.id] = row
                }
                self.rowsById = next
            }
            self.attemptedIds.formUnion(self.targetIds)
            self.targetIds.removeAll()
            self.storeObserver?.cancel()
            self.storeObserver = nil
            current.cancel()
            self.store = nil
        }
    }

    public func prune(keeping openIds: Set<String>) {
        if !rowsById.isEmpty {
            rowsById = rowsById.filter { openIds.contains($0.key) }
        }
        if !attemptedIds.isEmpty {
            attemptedIds = attemptedIds.intersection(openIds)
        }
    }

    public func relieve() {
        stop()
    }

    public func stop() {
        storeObserver?.cancel()
        storeObserver = nil
        store?.cancel()
        store = nil
        targetIds.removeAll()
        attemptedIds.removeAll()
        if !rowsById.isEmpty {
            rowsById.removeAll()
        }
    }
}

// MARK: - Zero-IPC Card Snapshot Index

public enum EonTabCardSnapshot: Equatable, Sendable {
    public struct MiniNote: Equatable, Sendable {
        public let id: String
        public let title: String
        public let cover: NoteCover
        public let accentColor: String?
        public let excerpt: String
    }

    public struct MiniFolder: Equatable, Sendable {
        public let id: String
        public let name: String
        public let colorId: String?
    }

    public struct NotePanePreview: Equatable, Sendable {
        public let id: String
        public let title: String
        public let cover: NoteCover
        public let background: String?
        public let accent: String?
        public let folderName: String?
        public let folderColor: String?
        public let previewLines: [String]
        public let starred: Bool
        public let encrypted: Bool
    }

    case home(recentNotes: [MiniNote], folders: [MiniFolder])
    case notes([NotePanePreview])
    case folder(name: String, colorId: String?, noteCount: Int?, childCount: Int, locked: Bool, sampleNotes: [String])
    case screen(icon: WebIcon, title: String, subtitle: String?, isAI: Bool)
}

public struct EonTabOverviewEntry: Identifiable, Equatable {
    public let id: String
    public let tab: FrameTab?
    public let label: String
    public let isActive: Bool
    public let isPinned: Bool
    public let isClosable: Bool
    public let isJoined: Bool
    public let icon: WebIcon
    public let isAI: Bool

    public init(
        id: String,
        tab: FrameTab?,
        label: String,
        isActive: Bool,
        isPinned: Bool,
        isClosable: Bool,
        isJoined: Bool,
        icon: WebIcon,
        isAI: Bool
    ) {
        self.id = id
        self.tab = tab
        self.label = label
        self.isActive = isActive
        self.isPinned = isPinned
        self.isClosable = isClosable
        self.isJoined = isJoined
        self.icon = icon
        self.isAI = isAI
    }
}

public enum EonTabOverviewLogic {
    public static func filterEntries(_ entries: [EonTabOverviewEntry], query: String) -> [EonTabOverviewEntry] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return entries }
        return entries.filter { $0.label.lowercased().contains(q) }
    }

    public static func nextSelection(
        current: Int,
        keyCode: UInt16,
        columns: Int,
        itemCount: Int,
        hasNewCard: Bool
    ) -> Int? {
        let total = itemCount + (hasNewCard ? 1 : 0)
        guard total > 0 else { return nil }
        let maxIdx = total - 1
        let clamped = min(maxIdx, max(0, current))
        let cols = max(1, columns)
        switch keyCode {
        case 123: // Left
            return clamped > 0 ? clamped - 1 : maxIdx
        case 124: // Right
            return clamped < maxIdx ? clamped + 1 : 0
        case 125: // Down
            return min(maxIdx, clamped + cols)
        case 126: // Up
            return max(0, clamped - cols)
        default:
            return nil
        }
    }
}

public struct EonTabPreviewIndex {
    private let home: HomeValue?
    private let folders: FoldersTreeValue?
    private let noteMeta: [String: NoteMeta]
    private let rowsById: [String: NoteRow]
    private let foldersById: [String: FolderNode]

    public init(
        home: HomeValue?,
        folders: FoldersTreeValue?,
        noteMeta: [String: NoteMeta],
        extraRows: [String: NoteRow] = [:]
    ) {
        self.home = home
        self.folders = folders
        self.noteMeta = noteMeta

        var rows: [String: NoteRow] = extraRows
        if let home {
            rows.reserveCapacity(extraRows.count + home.recents.count + home.starred.rows.count)
            for row in home.starred.rows {
                rows[row.id] = row
            }
            for row in home.recents {
                rows[row.id] = row
            }
        }
        self.rowsById = rows

        var folderMap: [String: FolderNode] = [:]
        if let list = folders?.folders {
            folderMap.reserveCapacity(list.count)
            for folder in list {
                folderMap[folder.id] = folder
            }
        }
        self.foldersById = folderMap
    }

    public func snapshot(
        for tab: FrameTab?,
        label: String,
        paneTitles: [String: String]
    ) -> EonTabCardSnapshot {
        guard let tab, !tab.isHome else {
            let notes = (home?.recents ?? []).prefix(4).map { row in
                EonTabCardSnapshot.MiniNote(
                    id: row.id,
                    title: row.title.isEmpty ? "Untitled" : row.title,
                    cover: CardMapping.cover(row.cover),
                    accentColor: row.style.accent,
                    excerpt: row.excerpt
                )
            }
            let folderList = (home?.folders ?? []).prefix(4).map { folder in
                EonTabCardSnapshot.MiniFolder(
                    id: folder.id,
                    name: folder.name,
                    colorId: folder.color
                )
            }
            return .home(recentNotes: notes, folders: folderList)
        }

        if let noteIds = tab.panes ?? tab.route.noteId.map({ [$0] }), !noteIds.isEmpty {
            let panes: [EonTabCardSnapshot.NotePanePreview] = noteIds.map { noteId in
                let row = rowsById[noteId]
                let meta = noteMeta[noteId]
                let rawTitle = meta?.title.isEmpty == false
                    ? meta!.title
                    : (row?.title.isEmpty == false ? row!.title : (paneTitles[noteId] ?? (tab.panes == nil ? label : "Untitled")))
                let rawCover = meta?.cover ?? row?.cover
                let cover = rawCover.map { CardMapping.cover($0) } ?? .plain
                let style = meta?.style ?? row?.style
                let lines: [String] = {
                    if let preview = row?.preview {
                        let nonEmpty = preview.map(\.x).filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
                        if !nonEmpty.isEmpty { return Array(nonEmpty.prefix(3)) }
                    }
                    if let excerpt = row?.excerpt, !excerpt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        return [excerpt]
                    }
                    return []
                }()
                let folder = meta?.folder ?? row?.folder
                return EonTabCardSnapshot.NotePanePreview(
                    id: noteId,
                    title: rawTitle.isEmpty ? "Untitled" : rawTitle,
                    cover: cover,
                    background: style?.background,
                    accent: style?.accent,
                    folderName: folder?.name,
                    folderColor: folder?.color,
                    previewLines: lines,
                    starred: meta?.starred ?? row?.starred ?? false,
                    encrypted: meta?.encrypted ?? row?.encrypted ?? false
                )
            }
            return .notes(panes)
        }

        if case .folder(let folderId) = tab.route {
            let node = foldersById[folderId]
            let recentTitles = (home?.recents ?? [])
                .filter { $0.folder?.id == folderId }
                .prefix(3)
                .map { $0.title.isEmpty ? "Untitled" : $0.title }
            return .folder(
                name: node?.name ?? label,
                colorId: node?.color,
                noteCount: node?.noteCount,
                childCount: node?.childCount ?? 0,
                locked: node?.locked ?? false,
                sampleNotes: recentTitles
            )
        }

        return .screen(
            icon: EonTopBar.icon(for: tab.route),
            title: label,
            subtitle: Self.routeSubtitle(tab.route, folders: folders),
            isAI: EonTopBar.wearsFlower(tab.route)
        )
    }

    private static func routeSubtitle(_ route: FrameRoute, folders: FoldersTreeValue?) -> String? {
        switch route {
        case .tag(let id):
            if let tag = folders?.tags.first(where: { $0.id == id }) {
                return "Tagged #\(tag.name)"
            }
            return "Tag view"
        case .notes(let view):
            switch view {
            case .all: return "All workspace notes"
            case .unsorted: return "Quick drafts"
            case .starred: return "Bookmarked notes"
            case .archive: return "Archived notes"
            case .trash: return "Recently deleted"
            case .templates: return "Reusable templates"
            case .folder, .tag: return nil
            }
        case .tasks(let view):
            return "Tasks: \(view.rawValue.capitalized)"
        case .calendar:
            return "Daily notes & schedule"
        case .catchUp:
            return "AI brief & highlights"
        case .shared:
            return "Shared with you"
        case .changes:
            return "Recent edits"
        case .web(let path):
            if path.hasPrefix("/ai") { return "Foli AI workspace" }
            if path.hasPrefix("/graph") { return "Foli DNA graph" }
            if path.hasPrefix("/vault") { return "Encrypted vault" }
            return nil
        default:
            return nil
        }
    }
}

// MARK: - Overview State & Hosting

@MainActor
@Observable
private final class EonTabOverviewSelection {
    var selectedIndex: Int = 0
    var hoveredId: String?
}

@MainActor
final class EonPassThroughHostingView<Content: View>: NSHostingView<Content> {
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
}

@MainActor
struct EonTabOverviewView: View {
    @Bindable var model: FrameModel
    @Bindable var rowsCache: EonTabRowsCache
    let onDismiss: @MainActor () -> Void

    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var query = ""
    @State private var selection = EonTabOverviewSelection()
    @State private var columns = 4
    @State private var shownIn = false
    @State private var keyMonitor: Any?
    @FocusState private var searchFocused: Bool

    private var entries: [EonTabOverviewEntry] {
        let activeId = model.tabs.activeID
        var out: [EonTabOverviewEntry] = []
        out.reserveCapacity(model.tabs.tabs.count)
        let homeTab = model.tabs.tabs.first(where: \.isHome)
        out.append(EonTabOverviewEntry(
            id: FrameTab.homeID,
            tab: homeTab,
            label: "Home",
            isActive: activeId == FrameTab.homeID,
            isPinned: true,
            isClosable: false,
            isJoined: false,
            icon: .house,
            isAI: false
        ))
        for tab in model.tabs.tabs where !tab.isHome {
            out.append(EonTabOverviewEntry(
                id: tab.id,
                tab: tab,
                label: model.tabs.label(tab),
                isActive: tab.id == activeId,
                isPinned: tab.pinned,
                isClosable: !tab.pinned,
                isJoined: tab.isJoined,
                icon: tab.isJoined ? .squareSplitHorizontal : EonTopBar.icon(for: tab.route),
                isAI: !tab.isJoined && EonTopBar.wearsFlower(tab.route)
            ))
        }
        return out
    }

    var body: some View {
        let allEntries = entries
        let filtered = EonTabOverviewLogic.filterEntries(allEntries, query: query)
        let hasNewCard = query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        let index = EonTabPreviewIndex(
            home: model.home.value,
            folders: model.folders.value,
            noteMeta: model.noteMeta,
            extraRows: rowsCache.rowsById
        )
        let paneTitles = model.tabs.paneTitles

        VStack(spacing: 0) {
            header(totalCount: allEntries.count)

            GeometryReader { geo in
                let cols = max(1, Int((geo.size.width - 56 + 20) / (248 + 20)))
                ScrollViewReader { proxy in
                    ScrollView(.vertical) {
                        LazyVGrid(
                            columns: Array(repeating: GridItem(.flexible(), spacing: 20, alignment: .top), count: cols),
                            alignment: .leading,
                            spacing: 20
                        ) {
                            if filtered.isEmpty {
                                Text("No tabs match “\(query.trimmingCharacters(in: .whitespacesAndNewlines))”.")
                                    .font(EonFonts.body)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 48)
                                    .gridCellColumns(cols)
                            } else {
                                ForEach(Array(filtered.enumerated()), id: \.element.id) { idx, entry in
                                    EonTabOverviewCard(
                                        entry: entry,
                                        index: idx,
                                        snapshot: index.snapshot(for: entry.tab, label: entry.label, paneTitles: paneTitles),
                                        selection: selection,
                                        reduceMotion: reduceMotion,
                                        onOpen: { open(entry) },
                                        onClose: entry.isClosable ? { model.closeTab(entry.id) } : nil
                                    )
                                    .id(entry.id)
                                }
                            }

                            if hasNewCard {
                                EonNewTabOverviewCard(
                                    index: filtered.count,
                                    selection: selection,
                                    onNewNote: { createNote() }
                                )
                                .id("__eon_new_note__")
                            }
                        }
                        .padding(.horizontal, 28)
                        .padding(.top, 12)
                        .padding(.bottom, 32)
                        .scaleEffect(shownIn || reduceMotion ? 1 : 0.98)
                    }
                    .scrollIndicators(.automatic)
                    .onChange(of: selection.selectedIndex) { _, nextIdx in
                        if filtered.indices.contains(nextIdx) {
                            proxy.scrollTo(filtered[nextIdx].id, anchor: .center)
                        } else if hasNewCard, nextIdx == filtered.count {
                            proxy.scrollTo("__eon_new_note__", anchor: .center)
                        }
                    }
                }
                .onAppear { columns = cols }
                .onChange(of: cols) { _, next in columns = next }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background {
            ZStack {
                EonOverviewVisualEffect()
                MacLook.Colors.window.opacity(scheme == .dark ? 0.72 : 0.78)
            }
            .contentShape(Rectangle())
            .onTapGesture { onDismiss() }
        }
        .opacity(shownIn || reduceMotion ? 1 : 0)
        .onAppear {
            selection.selectedIndex = max(0, allEntries.firstIndex(where: \.isActive) ?? 0)
            searchFocused = true
            if reduceMotion {
                shownIn = true
            } else {
                withAnimation(.easeOut(duration: 0.14)) { shownIn = true }
            }
            installKeyMonitor()
        }
        .onDisappear { removeKeyMonitor() }
        .onChange(of: query) { _, _ in
            selection.selectedIndex = 0
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Tab Overview")
        .accessibilityAddTraits(.isModal)
    }

    private func header(totalCount: Int) -> some View {
        HStack(spacing: 12) {
            Text("\(totalCount) \(totalCount == 1 ? "tab" : "tabs")")
                .font(EonFonts.sans(size: 15, weight: 600))
                .foregroundStyle(MacLook.Colors.label)

            Spacer(minLength: 0)

            HStack(spacing: 8) {
                WebIconView(.search, size: 13)
                    .foregroundStyle(MacLook.Colors.tertiary)
                TextField("Search tabs", text: $query)
                    .textFieldStyle(.plain)
                    .font(EonFonts.body)
                    .focused($searchFocused)
                    .accessibilityLabel("Search tabs")
                if !query.isEmpty {
                    Button { query = "" } label: {
                        WebIconView(.x, size: 11)
                            .foregroundStyle(MacLook.Colors.tertiary)
                            .frame(width: 20, height: 20)
                            .contentShape(Circle())
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                    .accessibilityLabel("Clear search")
                }
            }
            .padding(.horizontal, 12)
            .frame(width: 268, height: 32)
            .background(MacLook.Colors.container, in: Capsule())
            .overlay(
                Capsule().strokeBorder(
                    searchFocused ? MacLook.Colors.accent.opacity(0.65) : MacLook.Colors.separator,
                    lineWidth: searchFocused ? 1.5 : 0.75
                )
            )

            Button { onDismiss() } label: {
                Text("Done")
                    .font(EonFonts.sans(size: 13, weight: 600))
                    .foregroundStyle(MacLook.Colors.label)
                    .padding(.horizontal, 14)
                    .frame(height: 32)
                    .contentShape(Capsule())
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
            .background(MacLook.Colors.track, in: Capsule())
        }
        .padding(.horizontal, 28)
        .padding(.top, 18)
        .padding(.bottom, 10)
    }

    private func open(_ entry: EonTabOverviewEntry) {
        onDismiss()
        model.selectTab(entry.id)
    }

    private func createNote() {
        onDismiss()
        model.newNote()
    }

    private func installKeyMonitor() {
        guard keyMonitor == nil else { return }
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            let list = EonTabOverviewLogic.filterEntries(entries, query: query)
            let hasNewCard = query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            let cmd = event.modifierFlags.contains(.command)

            if event.keyCode == 53 || (cmd && event.charactersIgnoringModifiers == ".") {
                onDismiss()
                return nil
            }
            if cmd && event.charactersIgnoringModifiers?.lowercased() == "w" {
                if list.indices.contains(selection.selectedIndex), list[selection.selectedIndex].isClosable {
                    model.closeTab(list[selection.selectedIndex].id)
                    let nextCount = max(0, list.count - 1)
                    selection.selectedIndex = min(selection.selectedIndex, max(0, nextCount - 1))
                }
                return nil
            }
            if let moved = EonTabOverviewLogic.nextSelection(
                current: selection.selectedIndex,
                keyCode: event.keyCode,
                columns: columns,
                itemCount: list.count,
                hasNewCard: hasNewCard
            ) {
                selection.selectedIndex = moved
                return nil
            }
            if event.keyCode == 36 || event.keyCode == 76 {
                if hasNewCard && selection.selectedIndex == list.count {
                    createNote()
                    return nil
                }
                if list.indices.contains(selection.selectedIndex) {
                    open(list[selection.selectedIndex])
                    return nil
                }
            }
            return event
        }
    }

    private func removeKeyMonitor() {
        if let m = keyMonitor {
            NSEvent.removeMonitor(m)
            keyMonitor = nil
        }
    }
}

// MARK: - Isolated Card Leaf Views

@MainActor
private struct EonTabOverviewCard: View {
    let entry: EonTabOverviewEntry
    let index: Int
    let snapshot: EonTabCardSnapshot
    let selection: EonTabOverviewSelection
    let reduceMotion: Bool
    let onOpen: () -> Void
    let onClose: (() -> Void)?

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let selected = selection.selectedIndex == index
        let hovered = selection.hoveredId == entry.id
        let shape = RoundedRectangle(cornerRadius: MacLook.containerRadius, style: .continuous)

        VStack(spacing: 0) {
            HStack(spacing: 7) {
                if let onClose {
                    Button(action: onClose) {
                        MacSymbol("xmark", size: 10, weight: .semibold)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .frame(width: 20, height: 20)
                            .background(hovered ? MacLook.Colors.hover : .clear, in: Circle())
                            .contentShape(Circle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Close \(entry.label)")
                } else {
                    Group {
                        if entry.isPinned {
                            WebIconView(.pin, size: 11)
                                .foregroundStyle(MacLook.Colors.tertiary)
                                .accessibilityLabel("Pinned")
                        }
                    }
                    .frame(width: 20, height: 20)
                }

                HStack(spacing: 5) {
                    if entry.isAI {
                        AiMarkGlyph(size: 13)
                    } else {
                        WebIconView(entry.icon, size: 13)
                            .foregroundStyle(entry.isActive ? MacLook.Colors.label : MacLook.Colors.secondary)
                    }
                    Text(entry.label)
                        .font(entry.isActive ? EonFonts.sans(size: 12.5, weight: 600) : EonFonts.sans(size: 12.5, weight: 500))
                        .foregroundStyle(entry.isActive ? MacLook.Colors.label : MacLook.Colors.secondary)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                .frame(maxWidth: .infinity)
                .padding(.trailing, 20)
            }
            .padding(.horizontal, 10)
            .frame(height: 36)
            .contentShape(Rectangle())
            .onTapGesture(perform: onOpen)

            Divider().opacity(0.6)

            Button(action: onOpen) {
                EonTabThumbnailView(snapshot: snapshot)
                    .aspectRatio(16 / 10, contentMode: .fit)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Open \(entry.label)")
        }
        .background(MacLook.Colors.container)
        .clipShape(shape)
        .overlay {
            if selected {
                shape.strokeBorder(MacLook.Colors.accent, lineWidth: 2)
            } else if entry.isActive {
                shape.strokeBorder(MacLook.Colors.label.opacity(0.32), lineWidth: 1.5)
            } else {
                shape.strokeBorder(MacLook.Colors.separator.opacity(scheme == .dark ? 0.85 : 0.7), lineWidth: 0.75)
            }
        }
        .shadow(
            color: Color.black.opacity(scheme == .dark ? (hovered ? 0.36 : 0.22) : (hovered ? 0.14 : 0.07)),
            radius: hovered ? 12 : 6,
            x: 0,
            y: hovered ? 5 : 2
        )
        .scaleEffect(hovered && !reduceMotion ? 1.01 : 1)
        .animation(EonMotion.subtle(reduceMotion: reduceMotion), value: hovered)
        .onHover { inside in
            if inside {
                selection.hoveredId = entry.id
                if selection.selectedIndex != index { selection.selectedIndex = index }
            } else if selection.hoveredId == entry.id {
                selection.hoveredId = nil
            }
        }
    }
}

@MainActor
private struct EonNewTabOverviewCard: View {
    let index: Int
    let selection: EonTabOverviewSelection
    let onNewNote: () -> Void

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let selected = selection.selectedIndex == index
        let hovered = selection.hoveredId == "__new_note__"
        let shape = RoundedRectangle(cornerRadius: MacLook.containerRadius, style: .continuous)

        Button(action: onNewNote) {
            VStack(spacing: 0) {
                HStack(spacing: 5) {
                    MacSymbol("plus", size: 11, weight: .semibold)
                    Text("New note")
                        .font(EonFonts.sans(size: 12.5, weight: 500))
                }
                .foregroundStyle(MacLook.Colors.secondary)
                .frame(height: 36)

                Divider().opacity(0.45)

                ZStack {
                    MacLook.Colors.track.opacity(hovered ? 0.9 : 0.55)
                    WebIconView(.plus, size: 32, strokeWidth: 1.5)
                        .foregroundStyle(selected || hovered ? MacLook.Colors.label : MacLook.Colors.tertiary)
                }
                .aspectRatio(16 / 10, contentMode: .fit)
            }
            .clipShape(shape)
            .overlay {
                if selected {
                    shape.strokeBorder(MacLook.Colors.accent, lineWidth: 2)
                } else {
                    shape.strokeBorder(
                        MacLook.Colors.separator.opacity(scheme == .dark ? 0.7 : 0.55),
                        style: StrokeStyle(lineWidth: 1, dash: [4, 4])
                    )
                }
            }
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("New note")
        .onHover { inside in
            if inside {
                selection.hoveredId = "__new_note__"
                if selection.selectedIndex != index { selection.selectedIndex = index }
            } else if selection.hoveredId == "__new_note__" {
                selection.hoveredId = nil
            }
        }
    }
}

// MARK: - Lightweight Zero-WebView Miniature Thumbnail Renderer

@MainActor
private struct EonTabThumbnailView: View {
    let snapshot: EonTabCardSnapshot

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        switch snapshot {
        case .home(let recentNotes, let folders):
            homeThumbnail(recentNotes: recentNotes, folders: folders)
        case .notes(let panes):
            notesThumbnail(panes: panes)
        case .folder(let name, let colorId, let noteCount, let childCount, let locked, let sampleNotes):
            folderThumbnail(name: name, colorId: colorId, noteCount: noteCount, childCount: childCount, locked: locked, sampleNotes: sampleNotes)
        case .screen(let icon, let title, let subtitle, let isAI):
            screenThumbnail(icon: icon, title: title, subtitle: subtitle, isAI: isAI)
        }
    }

    private func resolveNotePalette(cover: NoteCover) -> (paper: Color, ink: Color, accent: Color) {
        if let theme = cover.theme {
            return (theme.paper(scheme).color, theme.ink(scheme).color, theme.accent(scheme).color)
        }
        if case .file(let fileId) = cover, let colors = CoverFiles.shared.colors(fileId) {
            return (colors.paper.resolve(scheme).color, colors.ink.resolve(scheme).color, MacLook.Colors.accent)
        }
        if case .color(let a, _) = cover {
            return (MacLook.Colors.container, MacLook.Colors.label, a.color)
        }
        return (MacLook.Colors.container, MacLook.Colors.label, MacLook.Colors.accent)
    }

    private func homeThumbnail(recentNotes: [EonTabCardSnapshot.MiniNote], folders: [EonTabCardSnapshot.MiniFolder]) -> some View {
        ZStack(alignment: .topLeading) {
            canvasColor
            if recentNotes.isEmpty && folders.isEmpty {
                screenThumbnail(icon: .house, title: "Home", subtitle: "Recent notes & folders", isAI: false)
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    if !recentNotes.isEmpty {
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(spacing: 4) {
                                WebIconView(.clock3, size: 9)
                                Text("Recent notes")
                                    .font(EonFonts.sans(size: 9.5, weight: 600))
                            }
                            .foregroundStyle(MacLook.Colors.secondary)

                            HStack(spacing: 6) {
                                ForEach(Array(recentNotes.prefix(4).enumerated()), id: \.element.id) { _, note in
                                    miniHomeCard(note)
                                }
                                if recentNotes.count < 4 {
                                    Spacer(minLength: 0)
                                }
                            }
                        }
                    }

                    if !folders.isEmpty {
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(spacing: 4) {
                                WebIconView(.folder, size: 9)
                                Text("Folders")
                                    .font(EonFonts.sans(size: 9.5, weight: 600))
                            }
                            .foregroundStyle(MacLook.Colors.secondary)

                            HStack(spacing: 6) {
                                ForEach(Array(folders.prefix(4).enumerated()), id: \.element.id) { _, folder in
                                    let fc = FolderColor.resolve(folder.colorId).color.color
                                    HStack(spacing: 4) {
                                        Circle()
                                            .fill(fc)
                                            .frame(width: 6, height: 6)
                                        Text(folder.name)
                                            .font(EonFonts.sans(size: 8.5, weight: 500))
                                            .foregroundStyle(MacLook.Colors.label)
                                            .lineLimit(1)
                                    }
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 5)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .background(fc.opacity(scheme == .dark ? 0.16 : 0.12), in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                                }
                            }
                        }
                    }
                }
                .padding(12)
            }
        }
        .clipped()
    }

    private func miniHomeCard(_ note: EonTabCardSnapshot.MiniNote) -> some View {
        let palette = resolveNotePalette(cover: note.cover)
        return HStack(spacing: 0) {
            if note.cover != .plain {
                CoverFill(note.cover)
                    .frame(width: 11)
                    .clipped()
            } else {
                Rectangle()
                    .fill(palette.accent.opacity(0.85))
                    .frame(width: 4)
            }
            VStack(alignment: .leading, spacing: 3) {
                Text(note.title)
                    .font(EonFonts.display(size: 8.5, weight: 600))
                    .foregroundStyle(palette.ink)
                    .lineLimit(2)
                    .truncationMode(.tail)
                Spacer(minLength: 0)
                Capsule()
                    .fill(palette.ink.opacity(0.14))
                    .frame(height: 2.5)
                Capsule()
                    .fill(palette.ink.opacity(0.10))
                    .frame(width: 28, height: 2.5)
            }
            .padding(5)
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .frame(height: 68)
        .background(palette.paper)
        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 6, style: .continuous)
                .strokeBorder(MacLook.Colors.separator.opacity(0.7), lineWidth: 0.5)
        )
    }

    private func notesThumbnail(panes: [EonTabCardSnapshot.NotePanePreview]) -> some View {
        ZStack {
            sunkenCanvasColor
            HStack(spacing: 8) {
                ForEach(Array(panes.enumerated()), id: \.element.id) { _, pane in
                    notePaneCard(pane, compact: panes.count > 1)
                }
            }
            .padding(10)
        }
        .clipped()
    }

    private func notePaneCard(_ pane: EonTabCardSnapshot.NotePanePreview, compact: Bool) -> some View {
        let palette = resolveNotePalette(cover: pane.cover)

        return HStack(spacing: 0) {
            if pane.cover != .plain {
                CoverFill(pane.cover)
                    .frame(width: compact ? 14 : 24)
                    .clipped()
            } else {
                VStack(spacing: 6) {
                    ForEach(0..<6, id: \.self) { _ in
                        Circle()
                            .fill(palette.ink.opacity(0.14))
                            .frame(width: 3, height: 3)
                    }
                }
                .padding(.vertical, 10)
                .frame(width: 12)
            }

            VStack(alignment: .leading, spacing: 5) {
                HStack(alignment: .top, spacing: 4) {
                    Text(pane.title)
                        .font(EonFonts.display(size: compact ? 11.5 : 13.5, weight: 600))
                        .foregroundStyle(palette.ink)
                        .lineLimit(2)
                        .truncationMode(.tail)
                    Spacer(minLength: 0)
                    if pane.starred {
                        WebIconView(.bookmark, size: 10)
                            .foregroundStyle(palette.accent)
                    } else if pane.encrypted {
                        WebIconView(.lock, size: 9)
                            .foregroundStyle(palette.ink.opacity(0.45))
                    }
                }

                if pane.previewLines.isEmpty {
                    VStack(alignment: .leading, spacing: 5) {
                        Capsule().fill(palette.ink.opacity(0.14)).frame(height: 4)
                        Capsule().fill(palette.ink.opacity(0.11)).frame(width: 110, height: 4)
                        Capsule().fill(palette.ink.opacity(0.08)).frame(width: 78, height: 4)
                    }
                    .padding(.top, 2)
                } else {
                    VStack(alignment: .leading, spacing: 3) {
                        ForEach(Array(pane.previewLines.enumerated()), id: \.offset) { _, line in
                            Text(line)
                                .font(EonFonts.sans(size: compact ? 9.5 : 10.5, weight: 400))
                                .foregroundStyle(palette.ink.opacity(0.68))
                                .lineLimit(1)
                                .truncationMode(.tail)
                        }
                    }
                }

                Spacer(minLength: 0)

                if let folderName = pane.folderName, !folderName.isEmpty {
                    let fc = FolderColor.resolve(pane.folderColor).color.color
                    HStack(spacing: 4) {
                        Circle().fill(fc).frame(width: 5, height: 5)
                        Text(folderName)
                            .font(EonFonts.sans(size: 9, weight: 500))
                            .foregroundStyle(palette.ink.opacity(0.75))
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2.5)
                    .background(palette.ink.opacity(0.06), in: Capsule())
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 10)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(palette.paper)
        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .strokeBorder(MacLook.Colors.separator.opacity(0.75), lineWidth: 0.75)
        )
    }

    private func folderThumbnail(
        name: String,
        colorId: String?,
        noteCount: Int?,
        childCount: Int,
        locked: Bool,
        sampleNotes: [String]
    ) -> some View {
        let fc = FolderColor.resolve(colorId).color.color
        let countText: String = {
            if let n = noteCount, n > 0 {
                return "\(n) \(n == 1 ? "note" : "notes")"
            }
            if childCount > 0 {
                return "\(childCount) \(childCount == 1 ? "folder" : "folders")"
            }
            return "Folder"
        }()

        return ZStack {
            canvasColor
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 7, style: .continuous)
                            .fill(fc.opacity(scheme == .dark ? 0.25 : 0.18))
                            .frame(width: 30, height: 30)
                        WebIconView(locked ? .lock : .folder, size: 15)
                            .foregroundStyle(fc)
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text(name)
                            .font(EonFonts.display(size: 13.5, weight: 600))
                            .foregroundStyle(MacLook.Colors.label)
                            .lineLimit(1)
                        Text(countText)
                            .font(EonFonts.sans(size: 10, weight: 500))
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    Spacer(minLength: 0)
                }

                if sampleNotes.isEmpty {
                    Spacer(minLength: 0)
                } else {
                    VStack(spacing: 4) {
                        ForEach(Array(sampleNotes.enumerated()), id: \.offset) { _, title in
                            HStack(spacing: 6) {
                                WebIconView(.fileText, size: 10)
                                    .foregroundStyle(MacLook.Colors.tertiary)
                                Text(title)
                                    .font(EonFonts.sans(size: 10, weight: 500))
                                    .foregroundStyle(MacLook.Colors.label)
                                    .lineLimit(1)
                                    .truncationMode(.tail)
                                Spacer(minLength: 0)
                            }
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(MacLook.Colors.container, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                        }
                    }
                }
            }
            .padding(12)
        }
        .clipped()
    }

    private func screenThumbnail(icon: WebIcon, title: String, subtitle: String?, isAI: Bool) -> some View {
        ZStack {
            canvasColor
            VStack(spacing: 7) {
                Group {
                    if isAI {
                        AiMarkGlyph(size: 22)
                    } else {
                        WebIconView(icon, size: 20)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                }
                .frame(width: 42, height: 42)
                .background(MacLook.Colors.track, in: RoundedRectangle(cornerRadius: 11, style: .continuous))

                VStack(spacing: 2) {
                    Text(title)
                        .font(EonFonts.sans(size: 12.5, weight: 600))
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                    if let subtitle, !subtitle.isEmpty {
                        Text(subtitle)
                            .font(EonFonts.sans(size: 10.5, weight: 400))
                            .foregroundStyle(MacLook.Colors.secondary)
                            .lineLimit(1)
                    }
                }
            }
            .padding(12)
        }
        .clipped()
    }

    private var canvasColor: Color {
        WebStyles.vars["color-canvas"]?.resolve(scheme).color ?? MacLook.Colors.window
    }

    private var sunkenCanvasColor: Color {
        WebStyles.vars["color-surface-sunken"]?.resolve(scheme).color ?? MacLook.Colors.window
    }
}

// MARK: - Instant Lightweight Hover Tab Preview Layer

@MainActor
struct EonTabPreviewLayer: View {
    @Bindable var model: FrameModel
    @Bindable var preview: EonTabPreviewController
    @Bindable var rowsCache: EonTabRowsCache

    @Environment(\.colorScheme) private var scheme

    var body: some View {
        GeometryReader { geo in
            if let shown = preview.shown,
               !model.overviewShown,
               let tab = model.tabs.tabs.first(where: { $0.id == shown.id }) {
                let cardW: CGFloat = 264
                let left = min(max(12, shown.frame.midX - cardW / 2), max(12, geo.size.width - cardW - 12))
                let index = EonTabPreviewIndex(
                    home: model.home.value,
                    folders: model.folders.value,
                    noteMeta: model.noteMeta,
                    extraRows: rowsCache.rowsById
                )
                let label = model.tabs.label(tab)
                let snap = index.snapshot(for: tab, label: label, paneTitles: model.tabs.paneTitles)
                let shape = RoundedRectangle(cornerRadius: MacLook.containerRadius, style: .continuous)

                VStack(spacing: 0) {
                    EonTabThumbnailView(snapshot: snap)
                        .aspectRatio(16 / 10, contentMode: .fit)
                        .clipped()
                    Divider().opacity(0.65)
                    Text(label)
                        .font(EonFonts.sans(size: 12, weight: 600))
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 11)
                        .padding(.vertical, 7)
                }
                .frame(width: cardW)
                .background(MacLook.Colors.container)
                .clipShape(shape)
                .overlay(
                    shape.strokeBorder(
                        MacLook.Colors.separator.opacity(scheme == .dark ? 0.9 : 0.75),
                        lineWidth: 0.75
                    )
                )
                .shadow(
                    color: Color.black.opacity(scheme == .dark ? 0.42 : 0.16),
                    radius: 14,
                    x: 0,
                    y: 6
                )
                .offset(x: left, y: shown.frame.maxY + 6)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

private struct EonOverviewVisualEffect: NSViewRepresentable {
    func makeNSView(context: Context) -> NSVisualEffectView {
        let v = NSVisualEffectView()
        v.material = .underWindowBackground
        v.blendingMode = .withinWindow
        v.state = .active
        return v
    }

    func updateNSView(_ nsView: NSVisualEffectView, context: Context) {}
}
