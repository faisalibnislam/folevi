// Folevi's 100% Instrument Sans + Spectral native left sidebar:
// - Eliminates all SF Pro holdouts from the sidebar while maintaining 100% parity with FoleviMac's WebSidebar
//   and WebNoteSidebar: Account/Place switcher, scroll-aware 0.5 pt top hairline, customizable item order + More,
//   Bookmarks disclosure, Foli DNA saved views, live Drafts/Tasks/Reviews/Changes counts, full Folders tree with
//   sorting, New Folder, folder context menus, drag-and-drop (notes into folders, folders into folders/top level),
//   Tags, Archive & Trash, plus full Note Tools (Table of Contents, Comments, Tasks, Attachments, Find in Page).
import AppKit
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

// MARK: - Linear Folder Tree Flattener (O(N), Zero AnyView)

public struct EonFlattenedFolderRow: Identifiable, Equatable, Sendable {
    public let folder: FolderNode
    public let hasChildren: Bool
    public let isOpen: Bool
    public let depth: Int
    public var id: String { folder.id }

    public init(folder: FolderNode, hasChildren: Bool, isOpen: Bool, depth: Int) {
        self.folder = folder
        self.hasChildren = hasChildren
        self.isOpen = isOpen
        self.depth = depth
    }
}

public enum EonFolderTreeFlattener {
    public static func flatten(
        sorted: [FolderNode],
        closedIds: Set<String>,
        activeFolderId: String?,
        limit: Int,
        showAll: Bool
    ) -> (rows: [EonFlattenedFolderRow], totalRoots: Int, ancestors: Set<String>, childrenByParent: [String?: [FolderNode]]) {
        let byId = Dictionary(sorted.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var ancestors = Set<String>()
        var activeRootId: String?
        if let activeFolderId, let start = byId[activeFolderId] {
            var cur: FolderNode? = start
            var seen = Set<String>([start.id])
            while let pid = cur?.parentId, seen.insert(pid).inserted, let parent = byId[pid] {
                ancestors.insert(pid)
                cur = parent
            }
            activeRootId = cur?.id
        }

        let childrenByParent = Dictionary(grouping: sorted, by: \.parentId)
        let roots = childrenByParent[nil] ?? []
        let shownRoots: [FolderNode] = showAll
            ? roots
            : roots.enumerated().compactMap { ($0.offset < limit || $0.element.id == activeRootId) ? $0.element : nil }

        var rows: [EonFlattenedFolderRow] = []
        rows.reserveCapacity(sorted.count)
        var stack: [FolderNode] = shownRoots.reversed()
        var visited = Set<String>()
        while let f = stack.popLast() {
            guard visited.insert(f.id).inserted else { continue }
            let children = childrenByParent[f.id] ?? []
            let hasChildren = !children.isEmpty
            let open = !closedIds.contains(f.id) || ancestors.contains(f.id)
            rows.append(EonFlattenedFolderRow(folder: f, hasChildren: hasChildren, isOpen: open, depth: f.depth))
            if open, hasChildren {
                for child in children.reversed() {
                    stack.append(child)
                }
            }
        }
        return (rows, roots.count, ancestors, childrenByParent)
    }
}

@MainActor
@Observable
private final class EonSidebarDropState {
    var targetId: String?
    var zone: FolderRules.Zone?
}

@MainActor
struct EonSidebarView: View {
    @Bindable var model: FrameModel
    let chrome: EonChromeState
    let onOpenAccount: @MainActor (NSView?) -> Void

    @State private var scrollDivider = EonScrollDividerState()

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EonSidebarAccountHeader(model: model, onOpenAccount: onOpenAccount)
                .padding(.horizontal, MacLook.sidebarInset)
                .padding(.top, MacLook.sidebarTop)
                .padding(.bottom, 6)

            EonSidebarSearchBar {
                if let open = model.searchInPalette {
                    open("")
                } else {
                    EonCommandPalette.shared.show(model: model, parent: nil)
                }
            }
            .padding(.horizontal, MacLook.sidebarInset)
            .padding(.bottom, MacLook.Space.s)

            EonScrollHairline(state: scrollDivider)

            if let noteId = model.route.noteId, model.noteToolsShown, !chrome.isColumnActive {
                EonNoteToolsSidebar(model: model, noteId: noteId, scrollDivider: scrollDivider)
                    .id(noteId)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } else {
                EonSidebarMainList(model: model, chrome: chrome, scrollDivider: scrollDivider)
            }
            EncryptionSidebarLine(model: model)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .onChange(of: model.route.noteId) { _, _ in scrollDivider.update(false) }
        .onChange(of: model.noteToolsShown) { _, _ in scrollDivider.update(false) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Sidebar")
    }
}

@MainActor
private struct EonSidebarMainList: View {
    let model: FrameModel
    let chrome: EonChromeState
    let scrollDivider: EonScrollDividerState

    @State private var dropState = EonSidebarDropState()

    private static let archiveTarget = "__archive__"
    private static let trashTarget = "__trash__"

    var body: some View {
        let activeKey = chrome.activeColumnList?.route.tabKey ?? model.route.tabKey
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 0) {
                EonDestinationsSection(model: model, chrome: chrome, dropState: dropState)
                EonFoldersSection(model: model, chrome: chrome, dropState: dropState)
                EonTagsSection(model: model, chrome: chrome)
                VStack(alignment: .leading, spacing: 0) {
                    EonSidebarNavRow(model: model, activeTabKey: activeKey, route: .notes(.archive), symbol: "archivebox", title: "Archive")
                        .overlay { EonSidebarDropRing(targetId: Self.archiveTarget, dropState: dropState) }
                        .onDrop(of: [.foleviNoteRef], delegate: EonNoteActionDrop(
                            targetId: Self.archiveTarget,
                            dropState: dropState,
                            onNotes: { items in
                                let ids = items.flatMap(\.ids)
                                guard !ids.isEmpty else { return }
                                EonHaptics.tap()
                                model.archive(ids, true)
                            }
                        ))
                    EonSidebarNavRow(model: model, activeTabKey: activeKey, route: .notes(.trash), symbol: "trash", title: "Trash")
                        .overlay { EonSidebarDropRing(targetId: Self.trashTarget, dropState: dropState) }
                        .onDrop(of: [.foleviNoteRef], delegate: EonNoteActionDrop(
                            targetId: Self.trashTarget,
                            dropState: dropState,
                            onNotes: { items in
                                let ids = items.flatMap(\.ids)
                                guard !ids.isEmpty else { return }
                                EonHaptics.tap()
                                model.trash(ids)
                            }
                        ))
                }
                .padding(.top, MacLook.sectionGap)
            }
            .padding(.horizontal, MacLook.sidebarInset)
            .padding(.bottom, MacLook.Space.m)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
            .contextMenu {
                Button("Customize Sidebar…") {
                    EonDialogs.customizeSidebar(model)
                }
                Button("Reset Sidebar Layout") {
                    model.sidebarLayout.save(nil)
                }
            }
        }
        .scrollIndicators(.automatic)
        .eonSoftTopScrollEdge()
        .onScrollGeometryChange(for: Bool.self) { geo in
            geo.contentOffset.y + geo.contentInsets.top > 4
        } action: { _, s in
            scrollDivider.update(s)
        }
    }
}

// MARK: - Destinations Section

@MainActor
private struct EonDestinationsSection: View {
    @Bindable var model: FrameModel
    let chrome: EonChromeState
    let dropState: EonSidebarDropState

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("folevi.sidebar.moreOpen") private var moreOpen = false
    @AppStorage("folevi.sidebar.starredOpen") private var starredOpen = true
    @State private var tasksStore: ValueStore<TaskCounts>?
    @State private var vaultStore: ValueStore<VaultSummaryValue>?

    private static let draftsTarget = "__drafts__"
    private static let bookmarksTarget = "__bookmarks__"
    private static let folderLimit = 5

    private var activeTabKey: String {
        chrome.activeColumnList?.route.tabKey ?? model.route.tabKey
    }

    var body: some View {
        let sections = SidebarSections(
            slots: model.sidebarLayout.slots,
            available: { isAvailable($0) },
            selected: { activeTabKey == route(for: $0).tabKey },
            toggled: moreOpen
        )
        return VStack(alignment: .leading, spacing: 0) {
            ForEach(sections.onSidebar, id: \.self) { id in
                placeItem(id, level: 0)
            }
            moreSection(sections)
        }
        .onAppear {
            if tasksStore == nil {
                tasksStore = model.client.watch(.tasksCounts(), snapshotKey: "tasks.counts")
            }
            if vaultStore == nil {
                vaultStore = model.client.watch(.vaultSummary())
            }
        }
        .onDisappear {
            tasksStore?.cancel()
            tasksStore = nil
            vaultStore?.cancel()
            vaultStore = nil
        }
    }

    private func isAvailable(_ id: SidebarItemID) -> Bool {
        let caps = model.session.value?.capabilities
        switch id {
        case .ai: return caps?.ai ?? false
        case .dna: return caps?.graph ?? false
        case .reviews:
            return model.home.value?.hasReviewCards == true || model.route.tabKey == FrameRoute.web("/review").tabKey
        case .shared: return caps?.sharing ?? false
        case .vault:
            guard let v = vaultStore?.value else { return false }
            return v.state != .none
        case .changes: return caps?.changes ?? false
        default: return true
        }
    }

    private func route(for id: SidebarItemID) -> FrameRoute {
        switch id {
        case .home: return .home
        case .ai: return .web("/ai")
        case .dna: return .web("/graph")
        case .bookmarks: return .notes(.starred)
        case .drafts: return .notes(.unsorted)
        case .notes: return .notes(.all)
        case .tasks: return .tasks(.today)
        case .calendar: return .calendar(nil)
        case .reviews: return .web("/review")
        case .shared: return .shared
        case .vault: return .web("/vault")
        case .changes: return .changes
        case .templates: return .notes(.templates)
        }
    }

    @ViewBuilder
    private func placeItem(_ id: SidebarItemID, level: Int) -> some View {
        let home = model.home.value
        let target = route(for: id)

        switch id {
        case .dna:
            destinationRow(id, route: target, level: level, count: nil)
            if let views = model.dnaViews.value?.views, !views.isEmpty {
                ForEach(views, id: \.id) { v in
                    EonSidebarNavRow(model: model, activeTabKey: activeTabKey, route: .web("/graph?view=\(v.id)"), symbol: id.symbol, title: v.name, level: level + 1)
                }
            }
        case .bookmarks:
            let starred = home?.starred.rows ?? []
            let extraBookmarks = max(0, starred.count - Self.folderLimit)
            destinationRow(id, route: target, level: level, count: nil)
                .overlay(alignment: .trailing) {
                    if !starred.isEmpty {
                        EonSidebarDisclosureButton(open: starredOpen, label: "bookmarked notes") {
                            withAnimation(MacLook.animation(reduceMotion)) { starredOpen.toggle() }
                        }
                        .padding(.trailing, 2)
                    }
                }
                .overlay { EonSidebarDropRing(targetId: Self.bookmarksTarget, dropState: dropState) }
                .onDrop(of: [.foleviNoteRef], delegate: EonNoteActionDrop(
                    targetId: Self.bookmarksTarget,
                    dropState: dropState,
                    onNotes: { items in
                        let ids = items.flatMap(\.ids)
                        guard !ids.isEmpty else { return }
                        EonHaptics.tap()
                        model.star(ids, true)
                    }
                ))
            if starredOpen, !starred.isEmpty {
                ForEach(starred.prefix(Self.folderLimit), id: \.id) { note in
                    EonSidebarCustomNavRow(
                        model: model,
                        activeTabKey: activeTabKey,
                        route: .note(note.id),
                        title: note.title.isEmpty ? "Untitled" : note.title,
                        level: level + 1,
                        newTab: !chrome.columnsOn,
                        icon: {
                            MacSymbol("doc.text", size: MacLook.rowSymbolSize)
                                .foregroundStyle(activeTabKey == FrameRoute.note(note.id).tabKey ? MacLook.Colors.label : MacLook.Colors.secondary)
                        },
                        trailing: {
                            if note.encrypted {
                                MacSymbol("lock.fill", size: 10)
                                    .foregroundStyle(MacLook.Colors.secondary)
                            }
                        }
                    )
                    .draggable(NoteDragItem(id: note.id, title: note.title, folderId: note.folder?.id))
                    .contextMenu {
                        if model.host?.frameCanFloatNotes == true {
                            Button("Float This Note") { model.host?.frameFloatNote(note.id) }
                        }
                        if model.session.value?.mode != .local {
                            Button("Copy Link") {
                                NSPasteboard.general.clearContents()
                                NSPasteboard.general.setString(FoleviLinks.note(note.id), forType: .string)
                                model.toast("Link copied")
                            }
                        }
                        Divider()
                        Button("Remove Bookmark") {
                            model.star([note.id], false)
                        }
                    }
                }
                .transition(.opacity)
                if extraBookmarks > 0 {
                    EonSidebarLinkRow("+\(extraBookmarks) more") {
                        model.open(.notes(.starred), .replace, fromPage: false)
                    }
                }
            }
        case .drafts:
            let draftCount = home?.rows.first { $0.id == .drafts }?.count
            destinationRow(id, route: target, level: level, count: draftCount)
                .overlay { EonSidebarDropRing(targetId: Self.draftsTarget, dropState: dropState) }
                .onDrop(of: [.foleviNoteRef], delegate: EonNoteActionDrop(
                    targetId: Self.draftsTarget,
                    dropState: dropState,
                    onNotes: { items in
                        let ids = items.flatMap(\.ids)
                        guard !ids.isEmpty else { return }
                        EonHaptics.tap()
                        model.move(notes: ids, to: nil)
                    }
                ))
        case .tasks:
            destinationRow(id, route: target, level: level, count: tasksStore?.value?.today)
        case .reviews:
            let reviewCount = home?.rows.first { $0.id == .reviews }?.count
            destinationRow(id, route: target, level: level, count: reviewCount)
        case .changes:
            let changeCount = home?.rows.first { $0.id == .changes }?.count
            destinationRow(id, route: target, level: level, count: changeCount)
        default:
            destinationRow(id, route: target, level: level, count: nil)
        }
    }

    private func destinationRow(_ id: SidebarItemID, route: FrameRoute, level: Int, count: Int?) -> some View {
        let selected = activeTabKey == route.tabKey
        return Group {
            if id == .ai {
                EonSidebarCustomNavRow(model: model, activeTabKey: activeTabKey, route: route, title: id.title, level: level, count: count) {
                    AiMarkGlyph(size: 15)
                }
            } else if id == .shared {
                EonSidebarCustomNavRow(model: model, activeTabKey: activeTabKey, route: route, title: id.title, level: level, count: count) {
                    WebIconView(.share2, size: 17)
                        .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                }
            } else {
                EonSidebarNavRow(model: model, activeTabKey: activeTabKey, route: route, symbol: id.symbol, title: id.title, level: level, count: count)
            }
        }
        .contextMenu {
            if id.locked {
                Text("Always on the sidebar")
            } else {
                let inMore = model.sidebarLayout.slots.first { $0.id == id }?.more ?? false
                Button(inMore ? "Move to Sidebar" : "Move to More") {
                    model.sidebarLayout.save(SidebarLayout.move(model.sidebarLayout.slots, id, more: !inMore))
                }
            }
            Divider()
            Button("Customize Sidebar…") {
                EonDialogs.customizeSidebar(model)
            }
            Button("Reset Sidebar Layout") {
                model.sidebarLayout.save(nil)
            }
        }
    }

    private func moreSection(_ sections: SidebarSections) -> some View {
        let open = sections.moreOpen
        return VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(MacLook.animation(reduceMotion)) { moreOpen = !open }
            } label: {
                EonSidebarRowView(
                    title: "More",
                    selected: false,
                    level: 0,
                    icon: MacSymbol("ellipsis.circle", size: MacLook.rowSymbolSize)
                        .foregroundStyle(MacLook.Colors.secondary),
                    trailing: MacSymbol("chevron.right", size: 11, weight: .semibold)
                        .rotationEffect(.degrees(open ? 90 : 0))
                        .foregroundStyle(MacLook.Colors.secondary)
                        // (On the counts' right edge, under Bookmarks' and over Folders'.)
                        .frame(width: 8)
                )
            }
            .buttonStyle(.plain)
            .contextMenu {
                Button("Customize Sidebar…") { EonDialogs.customizeSidebar(model) }
            }

            if open {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(sections.underMore, id: \.self) { id in
                        placeItem(id, level: 1)
                    }
                    Button {
                        EonDialogs.customizeSidebar(model)
                    } label: {
                        EonSidebarRowView(
                            title: "Customize",
                            selected: false,
                            level: 1,
                            icon: MacSymbol("slider.horizontal.3", size: MacLook.rowSymbolSize)
                                .foregroundStyle(MacLook.Colors.secondary),
                            trailing: EmptyView()
                        )
                    }
                    .buttonStyle(.plain)
                }
                .transition(.opacity)
            }
        }
        .onChange(of: sections.activeInMore, initial: true) { _, inMore in
            if inMore && !moreOpen { moreOpen = true }
        }
    }
}

// MARK: - Folders Section (Linear Flattened Tree + LazyVStack, Zero AnyView)

@MainActor
private struct EonFoldersSection: View {
    @Bindable var model: FrameModel
    let chrome: EonChromeState
    let dropState: EonSidebarDropState

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("folevi.sidebar.foldersOpen") private var foldersOpen = true
    @AppStorage("folevi.sidebar.allFolders") private var allFoldersShown = false
    @AppStorage("folevi.sidebar.closedFolders") private var closedFoldersRaw = ""
    @AppStorage("folevi.sidebar.folderSort") private var folderSortRaw = SidebarFolderSort.manual.rawValue
    @State private var folderChanges: ValueStore<FolderCardsValue>?
    @State private var locksStore: ValueStore<FolderLocksValue>?
    @State private var spring = SpringLoader()

    private static let topLevelTarget = "__top__"
    private static let folderLimit = 5

    private var canEdit: Bool {
        guard let s = model.session.value else { return true }
        return s.spaces.first { $0.id == s.space }?.canEdit ?? true
    }

    private var closedFolderIds: Set<String> {
        Set(closedFoldersRaw.split(separator: ",").map(String.init))
    }

    private var activeTabKey: String {
        chrome.activeColumnList?.route.tabKey ?? model.route.tabKey
    }

    private var activeFolderId: String? {
        if case .folder(let id) = chrome.activeColumnList { return id }
        if case .folder(let id) = model.route { return id }
        return nil
    }

    var body: some View {
        let sort = SidebarFolderSort(rawValue: folderSortRaw) ?? .manual
        let raw = model.folders.value?.folders ?? []
        let ordered = SidebarFolderSort.applying(model.folders.value?.sidebarOrder, to: raw)
        let changed: [String: Double] = sort == .recent
            ? Dictionary(uniqueKeysWithValues: (folderChanges?.value?.folders ?? []).map { ($0.id, $0.updatedAt) })
            : [:]
        let all = SidebarFolderSort.sorted(ordered, by: sort, changed: changed)
        let closed = closedFolderIds
        let flattened = EonFolderTreeFlattener.flatten(
            sorted: all,
            closedIds: closed,
            activeFolderId: activeFolderId,
            limit: Self.folderLimit,
            showAll: allFoldersShown
        )
        let here = activeTabKey == FrameRoute.web("/folders").tabKey
        let aiEnabled = model.session.value?.capabilities.ai == true
        let hasMultiplePlaces = (model.places.value?.places.count ?? 0) > 1
        let isLocal = model.session.value?.mode == .local
        let folderContext = FolderMenuContext(
            session: model.session.value,
            places: model.places.value,
            links: FolderRules.links(all),
            locks: locksStore?.error == nil ? locksStore?.value : nil
        )

        return VStack(alignment: .leading, spacing: 0) {
            EonSidebarSectionHeader(title: "Folders", selected: here) {
                model.open(.web("/folders"), .replace, fromPage: false)
            } actions: {
                HStack(spacing: 2) {
                    Menu {
                        ForEach(SidebarFolderSort.allCases, id: \.self) { opt in
                            Button { folderSortRaw = opt.rawValue } label: {
                                if opt == sort {
                                    Label(opt.title, systemImage: "checkmark")
                                } else {
                                    Text(opt.title)
                                }
                            }
                        }
                    } label: {
                        MacSymbol("arrow.up.arrow.down", size: 13, weight: .medium)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .frame(width: 24, height: 24)
                            .contentShape(Rectangle())
                    }
                    // (A borderless menu draws its label as a plain black system symbol, heavier than the icons beside
                    // it; as a button it keeps Folevi's icon, its color and a hover.)
                    .menuStyle(.button)
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius - 2, style: .continuous))))
                    .menuIndicator(.hidden)
                    .fixedSize()
                    .foleviTooltip("Sort Folders")
                    .accessibilityLabel("Sort Folders")

                    if canEdit {
                        Button { EonDialogs.newFolder(model) } label: {
                            MacSymbol("folder.badge.plus", size: 13, weight: .medium)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .frame(width: 24, height: 24)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius - 2, style: .continuous))))
                        .foleviTooltip("New Folder (⌃⌘N)")
                        .accessibilityLabel("New Folder")
                    }

                    EonSidebarDisclosureButton(open: foldersOpen, label: "Folders") {
                        withAnimation(MacLook.animation(reduceMotion)) { foldersOpen.toggle() }
                    }
                }
            }
            .overlay { EonSidebarDropRing(targetId: Self.topLevelTarget, dropState: dropState) }
            .onDrop(of: [.foleviFolderRef], delegate: EonFolderTopLevelDrop(
                targetId: Self.topLevelTarget,
                dropState: dropState,
                onFolder: { dragged in
                    dropFolder(dragged, on: nil, zone: .inside, shown: all, ancestors: flattened.ancestors, closed: closed, sort: sort)
                }
            ))

            if foldersOpen {
                if flattened.totalRoots == 0 {
                    EonSidebarQuietNote("No folders yet")
                } else {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(flattened.rows) { row in
                            folderRowView(
                                row,
                                all: all,
                                ancestors: flattened.ancestors,
                                closed: closed,
                                sort: sort,
                                aiEnabled: aiEnabled,
                                hasMultiplePlaces: hasMultiplePlaces,
                                isLocal: isLocal,
                                folderContext: folderContext
                            )
                        }
                    }
                    if !allFoldersShown && flattened.totalRoots > Self.folderLimit {
                        EonSidebarLinkRow("Show more") {
                            withAnimation(MacLook.animation(reduceMotion)) { allFoldersShown = true }
                        }
                    } else if allFoldersShown && flattened.totalRoots > Self.folderLimit {
                        EonSidebarLinkRow("Show less") {
                            withAnimation(MacLook.animation(reduceMotion)) { allFoldersShown = false }
                        }
                    }
                }
            }
        }
        .task(id: folderSortRaw) {
            if sort == .recent {
                if folderChanges == nil {
                    folderChanges = model.client.watch(.foldersCards(all: true))
                }
            } else {
                folderChanges?.cancel()
                folderChanges = nil
            }
        }
        .onAppear {
            if locksStore == nil {
                locksStore = model.client.watch(PendingN7Views.FolderLocks(SpaceArgs(space: nil)))
            }
        }
        .onDisappear {
            folderChanges?.cancel()
            folderChanges = nil
            locksStore?.cancel()
            locksStore = nil
        }
    }

    private func folderRowView(
        _ row: EonFlattenedFolderRow,
        all: [FolderNode],
        ancestors: Set<String>,
        closed: Set<String>,
        sort: SidebarFolderSort,
        aiEnabled: Bool,
        hasMultiplePlaces: Bool,
        isLocal: Bool,
        folderContext: FolderMenuContext
    ) -> some View {
        let f = row.folder
        let route = FrameRoute.folder(f.id)
        let zoneBinding = Binding<FolderRules.Zone?>(
            get: { dropState.targetId == f.id ? dropState.zone : nil },
            set: { z in
                if let z {
                    if dropState.targetId != f.id { dropState.targetId = f.id }
                    if dropState.zone != z { dropState.zone = z }
                } else if dropState.targetId == f.id {
                    dropState.targetId = nil
                    dropState.zone = nil
                }
            }
        )
        var springAction: (@MainActor () -> Void)? = nil
        if row.hasChildren && !row.isOpen {
            let nextClosed = closed.subtracting([f.id]).sorted().joined(separator: ",")
            let reduced = reduceMotion
            springAction = {
                withAnimation(MacLook.animation(reduced)) {
                    closedFoldersRaw = nextClosed
                }
            }
        }
        let dropDelegate = FolderDrop(
            folderId: f.id,
            axis: .vertical,
            length: canEdit ? MacLook.rowPitch : 0,
            zone: zoneBinding,
            spring: spring,
            onSpring: springAction,
            onNotes: { items in
                EonHaptics.tap()
                if items.contains(where: { !$0.folders.isEmpty }) {
                    model.move(items: items, to: f.id, name: f.name)
                    return
                }
                let ids = items.flatMap(\.ids)
                if !ids.isEmpty { model.move(notes: ids, to: f.id) }
            },
            onFolder: { dragged, zone in
                dropFolder(dragged, on: f.id, zone: zone, shown: all, ancestors: ancestors, closed: closed, sort: sort)
            }
        )

        let locked = folderContext.isLocked(f.id)
        return EonSidebarCustomNavRow(
            model: model,
            activeTabKey: activeTabKey,
            route: route,
            title: f.name,
            level: f.depth + 1,
            count: (f.noteCount ?? 0) > 0 ? f.noteCount : nil,
            icon: {
                FolderGlyph(colorId: f.color, size: 15, kind: f.childCount > 0 ? .stack : .notes)
            },
            trailing: {
                HStack(spacing: 4) {
                    if locked {
                        MacSymbol("lock.fill", size: 10)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    if let n = f.noteCount, n > 0 {
                        Text("\(n)")
                            .font(EonFonts.small)
                            .monospacedDigit()
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                }
            }
        )
        .overlay(alignment: .leading) {
            if row.hasChildren {
                EonSidebarDisclosureButton(open: row.isOpen, label: "folders in \(f.name)") {
                    withAnimation(MacLook.animation(reduceMotion)) { toggleFolder(f.id, currentClosed: closed) }
                }
                .padding(.leading, max(0, CGFloat(f.depth) * MacLook.rowIndent + 2))
            }
        }
        .overlay { EonFolderDropOverlayView(folderId: f.id, depth: f.depth, dropState: dropState) }
        .onDrop(of: [.foleviNoteRef, .foleviFolderRef], delegate: dropDelegate)
        .draggable(FolderDragItem(id: f.id, name: f.name, parentId: f.parentId))
        // A middle click opens it in a tab behind this one (Columns has no tabs to open it in).
        .onMiddleClick {
            guard !chrome.columnsOn else { return }
            model.openInBackground(route, title: f.name, fromPage: false)
        }
        .contextMenu {
            if !chrome.columnsOn {
                Button("Open in New Tab") { model.openInBackground(route, title: f.name, fromPage: false) }
            }
            if canEdit {
                Button("New Note in Folder") { model.newNote(in: f.id) }
                if f.depth + 1 < FolderRules.maxDepth {
                    Button("New Folder Inside…") { EonDialogs.newFolder(model, parent: f) }
                }
            }
            if aiEnabled {
                Divider()
                Button("Ask Foli AI about This Folder…") { model.askAI(aboutFolder: f.id, name: f.name) }
            }
            Divider()
            if canEdit {
                Button("Rename…") { EonDialogs.renameFolder(model, f) }
                Button("Change Color…") { EonDialogs.folderColor(model, f) }
                Button("Move Folder…") { EonDialogs.moveFolder(model, f) }
                if f.parentId != nil {
                    Button("Move to Top Level") {
                        model.perform {
                            _ = try await model.client.command(.folderMove(id: f.id, parentId: nil))
                            model.toast("Moved to the top level", tone: .success)
                        }
                    }
                }
                if hasMultiplePlaces {
                    Button("Move to Another Place…") { model.host?.frameMoveOrCopy(folders: [f.id], notes: []) }
                }
            }
            if !folderContext.spaces.isEmpty {
                Button("Move or Copy to Workspace…") {
                    FrameDialogs.moveOrCopy(model, folderContext.placeItems(MenuFolder(f)), spaces: folderContext.spaces)
                }
            }
            if folderContext.canLock {
                Button(locked ? "Always Fully Encrypted (On)" : "Always Fully Encrypted") {
                    FrameDialogs.lockFolder(model, MenuFolder(f), locked: locked, level: folderContext.level)
                }
            }
            if model.session.value?.capabilities.sharing == true {
                Button("Share…") {
                    FrameDialogs.folderShare(model, folderId: f.id, name: f.name)
                }
            }
            if !isLocal {
                Button("Copy Link") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(FoleviLinks.folder(f.id), forType: .string)
                    model.toast("Folder link copied")
                }
            }
            if folderContext.inviteSpace != nil {
                Button("Invite People…") {
                    model.host?.frameOpenSettings(section: "members")
                }
            }
            if canEdit {
                Divider()
                Button("Delete Folder…", role: .destructive) {
                    EonDialogs.confirmDeleteFolder(model, f)
                }
            }
        }
    }

    private func toggleFolder(_ id: String, currentClosed: Set<String>) {
        var set = currentClosed
        if set.contains(id) { set.remove(id) } else { set.insert(id) }
        closedFoldersRaw = set.sorted().joined(separator: ",")
    }

    private func dropFolder(
        _ dragged: FolderDragItem,
        on target: String?,
        zone: FolderRules.Zone,
        shown all: [FolderNode],
        ancestors: Set<String>,
        closed: Set<String>,
        sort: SidebarFolderSort
    ) {
        guard canEdit else { return }
        let rank = model.folders.value?.folders ?? []
        let order = model.folders.value?.sidebarOrder
        let targetOpen = target.map { t in (!closed.contains(t) || ancestors.contains(t)) && all.contains { $0.parentId == t } } ?? false
        let nest = target == nil || zone == .inside
        switch SidebarFolderSort.resolveDrop(all, dragged: dragged.id, target: target, zone: nest ? .inside : zone, targetOpen: targetOpen) {
        case .refused(let problem):
            if !(problem == .selfTarget && target == dragged.id) {
                model.toast(FolderRules.message(problem), tone: .error)
            }
        case .move(let place, let changed):
            guard changed else { return }
            let plan = SidebarFolderSort.planDrop(rank: rank, order: order, shown: all, sort: sort, id: dragged.id, place: place, nest: nest)
            guard plan.move != nil || plan.order != nil else { return }
            EonHaptics.alignment()
            let was = FolderRules.place(FolderRules.links(rank), dragged.id)
            let id = dragged.id
            let m = model
            if let move = plan.move { m.move(folder: id, into: move.parentId, after: move.afterId) }
            if let next = plan.order { m.perform { _ = try await m.client.command(.folderSetSidebarOrder(ids: next)) } }
            if plan.adopt { folderSortRaw = SidebarFolderSort.manual.rawValue }
            if let parent = place.parentId, closed.contains(parent) {
                withAnimation(MacLook.animation(reduceMotion)) {
                    closedFoldersRaw = closed.subtracting([parent]).sorted().joined(separator: ",")
                }
            }
            let name = rank.first { $0.id == id }?.name ?? dragged.name
            let whereTo = place.parentId.map { p in rank.first { $0.id == p }?.name ?? "the folder" } ?? "the top level"
            let message = place.parentId == was?.parentId ? "Moved “\(name)”" : "Moved “\(name)” to \(whereTo)"
            let movedBack = plan.move != nil ? was : nil
            let reorder = plan.order != nil
            m.toast(message, actionTitle: "Undo") {
                if let back = movedBack { m.move(folder: id, into: back.parentId, after: back.afterId) }
                if reorder { m.perform { _ = try await m.client.command(.folderSetSidebarOrder(ids: order)) } }
            }
        }
    }
}

// MARK: - Tags Section

@MainActor
private struct EonTagsSection: View {
    @Bindable var model: FrameModel
    let chrome: EonChromeState

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("folevi.sidebar.tagsOpen") private var tagsOpen = false

    private static let tagLimit = 5

    private var canEdit: Bool {
        guard let s = model.session.value else { return true }
        return s.spaces.first { $0.id == s.space }?.canEdit ?? true
    }

    private var activeTabKey: String {
        chrome.activeColumnList?.route.tabKey ?? model.route.tabKey
    }

    private var activeTagId: String? {
        if case .tag(let id) = chrome.activeColumnList { return id }
        if case .tag(let id) = model.route { return id }
        return nil
    }

    var body: some View {
        let tags = model.folders.value?.tags ?? model.home.value?.tags ?? []
        var shownTags = Array(tags.prefix(Self.tagLimit))
        if let activeId = activeTagId,
           !shownTags.contains(where: { $0.id == activeId }),
           let extra = tags.first(where: { $0.id == activeId }) {
            shownTags.append(extra)
        }
        let extraCount = max(0, tags.count - shownTags.count)
        let here = activeTabKey == FrameRoute.web("/tags").tabKey
        return VStack(alignment: .leading, spacing: 0) {
            EonSidebarSectionHeader(title: "Tags", selected: here) {
                model.open(.web("/tags"), .replace, fromPage: false)
            } actions: {
                EonSidebarDisclosureButton(open: tagsOpen, label: "Tags") {
                    withAnimation(MacLook.animation(reduceMotion)) { tagsOpen.toggle() }
                }
            }
            if tagsOpen {
                if tags.isEmpty {
                    EonSidebarQuietNote("No tags yet")
                } else {
                    ForEach(shownTags, id: \.id) { tag in
                        EonSidebarCustomNavRow(model: model, activeTabKey: activeTabKey, route: .tag(tag.id), title: tag.name, level: 0, count: nil) {
                            WebIconView(.hash, size: 15)
                                .foregroundStyle(EonTagColors.color(for: tag.color))
                        }
                        .contextMenu {
                            if !chrome.columnsOn {
                                Button("Open in New Tab") { model.openInBackground(.tag(tag.id), title: "#\(tag.name)", fromPage: false) }
                            }
                            if canEdit {
                                Divider()
                                Button("Edit Tag…") { EonDialogs.editTag(model, tag) }
                                Menu("Color") {
                                    ForEach(EonTagColors.all) { choice in
                                        Button {
                                            model.perform {
                                                _ = try await model.client.command(.tagUpdate(id: tag.id, color: choice.id))
                                            }
                                        } label: {
                                            if tag.color.lowercased() == choice.id {
                                                Label(choice.name, systemImage: "checkmark")
                                            } else {
                                                Text(choice.name)
                                            }
                                        }
                                    }
                                }
                                Divider()
                                Button("Delete Tag…", role: .destructive) {
                                    EonDialogs.confirmDeleteTag(model, tag)
                                }
                            }
                        }
                    }
                    if extraCount > 0 {
                        EonSidebarLinkRow("+\(extraCount) more") {
                            model.open(.web("/tags"), .replace, fromPage: false)
                        }
                    }
                }
            }
        }
    }
}

// MARK: - Isolated Drop Overlays & Shared Sidebar Rows

@MainActor
private struct EonSidebarDropRing: View {
    let targetId: String
    let dropState: EonSidebarDropState

    var body: some View {
        if dropState.targetId == targetId {
            RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous)
                .strokeBorder(MacLook.Colors.accent, lineWidth: 2)
                .allowsHitTesting(false)
        }
    }
}

@MainActor
private struct EonFolderDropOverlayView: View {
    let folderId: String
    let depth: Int
    let dropState: EonSidebarDropState

    var body: some View {
        if dropState.targetId == folderId, let zone = dropState.zone {
            switch zone {
            case .inside:
                RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous)
                    .strokeBorder(MacLook.Colors.accent, lineWidth: 2)
                    .allowsHitTesting(false)
            case .before, .after:
                Capsule()
                    .fill(MacLook.Colors.accent)
                    .frame(height: 2)
                    .frame(maxHeight: .infinity, alignment: zone == .before ? .top : .bottom)
                    .padding(.leading, MacLook.rowPadding + CGFloat(depth + 1) * MacLook.rowIndent)
                    .allowsHitTesting(false)
            }
        }
    }
}

@MainActor
private struct EonSidebarNavRow: View {
    @Bindable var model: FrameModel
    var activeTabKey: String? = nil
    let route: FrameRoute
    let symbol: String
    let title: String
    var level: Int = 0
    var count: Int? = nil
    var newTab: Bool = false

    var body: some View {
        let currentKey = activeTabKey ?? model.route.tabKey
        let selected = currentKey == route.tabKey
        EonSidebarCustomNavRow(model: model, activeTabKey: currentKey, route: route, title: title, level: level, count: count, newTab: newTab) {
            MacSymbol(symbol, size: MacLook.rowSymbolSize)
                .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
        }
    }
}

@MainActor
private struct EonSidebarCustomNavRow<Icon: View, Trailing: View>: View {
    @Bindable var model: FrameModel
    var activeTabKey: String? = nil
    let route: FrameRoute
    let title: String
    var level: Int = 0
    var count: Int? = nil
    var newTab: Bool = false
    @ViewBuilder let icon: () -> Icon
    let trailing: () -> Trailing

    init(
        model: FrameModel,
        activeTabKey: String? = nil,
        route: FrameRoute,
        title: String,
        level: Int = 0,
        count: Int? = nil,
        newTab: Bool = false,
        @ViewBuilder icon: @escaping () -> Icon,
        @ViewBuilder trailing: @escaping () -> Trailing
    ) {
        self.model = model
        self.activeTabKey = activeTabKey
        self.route = route
        self.title = title
        self.level = level
        self.count = count
        self.newTab = newTab
        self.icon = icon
        self.trailing = trailing
    }

    init(
        model: FrameModel,
        activeTabKey: String? = nil,
        route: FrameRoute,
        title: String,
        level: Int = 0,
        count: Int? = nil,
        newTab: Bool = false,
        @ViewBuilder icon: @escaping () -> Icon
    ) where Trailing == AnyView {
        self.init(
            model: model,
            activeTabKey: activeTabKey,
            route: route,
            title: title,
            level: level,
            count: count,
            newTab: newTab,
            icon: icon,
            trailing: {
                if let count, count > 0 {
                    return AnyView(
                        Text("\(count)")
                            .font(EonFonts.small)
                            .monospacedDigit()
                            .foregroundStyle(MacLook.Colors.secondary)
                    )
                }
                return AnyView(EmptyView())
            }
        )
    }

    var body: some View {
        let selected = (activeTabKey ?? model.route.tabKey) == route.tabKey
        Button {
            if NSEvent.modifierFlags.contains(.command) {
                model.openInBackground(route, title: title, fromPage: false)
            } else {
                model.open(route, newTab ? .newTab : .replace, fromPage: false)
            }
        } label: {
            EonSidebarRowView(
                title: title,
                selected: selected,
                level: level,
                icon: icon(),
                trailing: trailing()
            )
        }
        .buttonStyle(.plain)
    }
}

private struct EonSidebarSectionHeader<Actions: View>: View {
    let title: String
    let selected: Bool
    let action: () -> Void
    @ViewBuilder let actions: () -> Actions

    var body: some View {
        HStack(spacing: 4) {
            Button(action: action) {
                Text(title)
                    .font(EonFonts.smallStrong)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            actions()
        }
        .padding(.leading, MacLook.rowPadding)
        .padding(.trailing, 2)
        .frame(height: MacLook.headingHeight)
        .padding(.top, MacLook.sectionGap)
        .padding(.bottom, MacLook.headingGap / 2)
    }
}

private struct EonSidebarDisclosureButton: View {
    let open: Bool
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            MacSymbol("chevron.right", size: 11, weight: .semibold)
                .rotationEffect(.degrees(open ? 90 : 0))
                .foregroundStyle(MacLook.Colors.secondary)
                .frame(width: 24, height: 24)
                .contentShape(Rectangle())
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius - 2, style: .continuous))))
        .accessibilityLabel(open ? "Hide \(label)" : "Show \(label)")
    }
}

private struct EonSidebarQuietNote: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(EonFonts.small)
            .foregroundStyle(MacLook.Colors.secondary)
            .padding(.leading, MacLook.rowPadding + MacLook.rowIconSlot + MacLook.rowIconGap)
            .frame(minHeight: MacLook.rowPitch, alignment: .leading)
    }
}

private struct EonSidebarLinkRow: View {
    let text: String
    let action: () -> Void
    init(_ text: String, action: @escaping () -> Void) {
        self.text = text
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(text)
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.leading, MacLook.rowPadding + MacLook.rowIconSlot + MacLook.rowIconGap)
                .frame(maxWidth: .infinity, minHeight: MacLook.rowHeight, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
        .padding(.vertical, MacLook.rowGap / 2)
    }
}

// MARK: - Native Note Tools Sidebar (100% Instrument Sans + Spectral)

extension Notification.Name {
    static let eonFocusNoteFind = Notification.Name("com.folevi.focusNoteFind")
}

@MainActor
private struct EonNoteToolsSidebar: View {
    enum ToolTab: String, CaseIterable, Identifiable {
        case contents, comments, tasks, attachments, find
        var id: String { rawValue }
        var label: String {
            switch self {
            case .contents: "Table of contents"
            case .comments: "Comments"
            case .tasks: "Tasks in this page"
            case .attachments: "Attachments and links"
            case .find: "Find in page"
            }
        }
        var symbol: String {
            switch self {
            case .contents: "list.bullet.indent"
            case .comments: "bubble.left"
            case .tasks: "checkmark.circle"
            case .attachments: "paperclip"
            case .find: "magnifyingglass"
            }
        }
    }

    enum CommentFilter: String, CaseIterable, Identifiable {
        case open, resolved
        var id: String { rawValue }
    }

    @Bindable var model: FrameModel
    let noteId: String
    let scrollDivider: EonScrollDividerState

    @AppStorage("folevi.noteSidebar.tab") private var tabRaw = ToolTab.contents.rawValue
    @State private var focusFindRequestCount = 0

    private var tab: ToolTab { ToolTab(rawValue: tabRaw) ?? .contents }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EonToolsHeaderView(model: model, noteId: noteId)
            EonToolsTabTrack(model: model, noteId: noteId, selection: Binding(get: { tab }, set: { tabRaw = $0.rawValue }))

            ScrollView(.vertical) {
                LazyVStack(alignment: .leading, spacing: 6) {
                    panelBody
                }
                .padding(.horizontal, MacLook.sidebarInset)
                .padding(.top, MacLook.Space.xs)
                .padding(.bottom, MacLook.Space.l)
                .frame(maxWidth: .infinity, alignment: .topLeading)
            }
            .scrollIndicators(.never)
            .eonSoftTopScrollEdge()
            .onScrollGeometryChange(for: Bool.self) { geo in
                geo.contentOffset.y + geo.contentInsets.top > 4
            } action: { _, s in
                scrollDivider.update(s)
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .eonFocusNoteFind)) { note in
            guard note.object as AnyObject === model else { return }
            tabRaw = ToolTab.find.rawValue
            focusFindRequestCount &+= 1
        }
    }

    @ViewBuilder
    private var panelBody: some View {
        switch tab {
        case .contents:
            EonToolsContentsTab(model: model, noteId: noteId)
        case .comments:
            EonToolsCommentsTab(model: model, noteId: noteId)
        case .tasks:
            EonToolsTasksTab(model: model, noteId: noteId)
        case .attachments:
            EonToolsAttachmentsTab(model: model, noteId: noteId)
        case .find:
            EonToolsFindTab(model: model, focusRequestCount: focusFindRequestCount)
        }
    }
}

@MainActor
private struct EonToolsHeaderView: View {
    @Bindable var model: FrameModel
    let noteId: String

    private var tools: NoteToolsEvent? { model.noteTools[noteId] }
    private var noteName: String {
        (tools?.title).flatMap { $0.isEmpty ? nil : $0 }
            ?? model.activeNote.map { $0.title.isEmpty ? "Untitled" : $0.title }
            ?? "Untitled"
    }

    private var resolvedTrail: [NoteToolsCrumb] {
        if let trail = tools?.trail, !trail.isEmpty { return trail }
        if let f = model.activeNote?.folder {
            return [NoteToolsCrumb(href: "/folders/\(f.id)", label: f.name)]
        }
        return [NoteToolsCrumb(href: "/documents", label: "Drafts")]
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 3) {
                Text(noteName)
                    .font(EonFonts.display(size: 15, weight: 600))
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(2)
                    .truncationMode(.tail)

                HStack(spacing: 3) {
                    Text("In")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                    ForEach(Array(resolvedTrail.enumerated()), id: \.offset) { i, crumb in
                        if i > 0 {
                            Text("›")
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                        }
                        Button {
                            model.open(FrameRoute(path: crumb.href), .replace, fromPage: false)
                        } label: {
                            Text(crumb.label)
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .lineLimit(1)
                                .truncationMode(.tail)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.horizontal, MacLook.sidebarInset + MacLook.rowPadding)
            .padding(.top, MacLook.Space.s)
            .padding(.bottom, MacLook.Space.m)

            if let pages = tools?.pages, pages.count > 1 {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Pages")
                        .font(EonFonts.smallStrong)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .tracking(0.5)
                        .padding(.horizontal, MacLook.rowPadding)
                        .padding(.bottom, 2)
                    ForEach(pages, id: \.id) { page in
                        let current = page.id == noteId
                        Button {
                            if !current { model.open(.note(page.id), .replace, fromPage: false) }
                        } label: {
                            HStack(spacing: 6) {
                                MacSymbol("doc.text", size: 12)
                                    .foregroundStyle(current ? MacLook.Colors.label : MacLook.Colors.secondary)
                                Text(page.title.isEmpty ? "Untitled" : page.title)
                                    .font(current ? EonFonts.bodyMedium : EonFonts.body)
                                    .foregroundStyle(current ? MacLook.Colors.label : MacLook.Colors.secondary)
                                    .lineLimit(1)
                                    .truncationMode(.tail)
                                Spacer(minLength: 0)
                            }
                            .padding(.leading, MacLook.rowPadding + CGFloat(page.depth) * 12)
                            .padding(.trailing, MacLook.rowPadding)
                            .frame(height: 28)
                            .background(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous).fill(current ? MacLook.Colors.selection : .clear))
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
                    }
                    if tools?.pagesTruncated == true {
                        Text("Showing first pages")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .padding(.horizontal, MacLook.rowPadding)
                    }
                }
                .padding(.horizontal, MacLook.sidebarInset)
                .padding(.bottom, MacLook.Space.m)
            }
        }
    }
}

@MainActor
private struct EonToolsTabTrack: View {
    @Bindable var model: FrameModel
    let noteId: String
    @Binding var selection: EonNoteToolsSidebar.ToolTab

    private var hasUnreadComments: Bool {
        model.noteTools[noteId]?.comments.threads.contains(where: { $0.status == .open && $0.unread }) == true
    }

    var body: some View {
        CapsuleTrack(EonNoteToolsSidebar.ToolTab.allCases, selection: $selection) { item, selected in
            ZStack(alignment: .topTrailing) {
                MacSymbol(item.symbol, size: 13)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(maxWidth: .infinity)
                if item == .comments && hasUnreadComments {
                    Circle()
                        .fill(MacLook.Colors.red)
                        .frame(width: 5, height: 5)
                        .offset(x: -5, y: 1)
                }
            }
            .foleviTooltip(item.label)
            .accessibilityLabel(item.label)
        }
        .padding(.horizontal, MacLook.sidebarInset)
        .padding(.bottom, MacLook.Space.s)
    }
}

@MainActor
private struct EonToolsContentsTab: View {
    @Bindable var model: FrameModel
    let noteId: String

    private var tools: NoteToolsEvent? { model.noteTools[noteId] }
    private var noteName: String {
        (tools?.title).flatMap { $0.isEmpty ? nil : $0 }
            ?? model.activeNote.map { $0.title.isEmpty ? "Untitled" : $0.title }
            ?? "Untitled"
    }

    var body: some View {
        EonToolsSectionTitle("Table of contents")
        let currentHeading = tools?.current
        Button {
            model.editor(.scrollToTop)
        } label: {
            Text(noteName)
                .font(EonFonts.bodyMedium)
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(1)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, MacLook.rowPadding)
                .frame(height: 28)
                .background(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous).fill(currentHeading == nil ? MacLook.Colors.selection : .clear))
        }
        .buttonStyle(.plain)

        let outline = tools?.outline ?? []
        if outline.isEmpty {
            EonToolsEmptyHint("Add headings or nested pages and they’ll appear here.")
        } else {
            ForEach(outline, id: \.id) { item in
                let isPage = item.kind == .page
                let active = !isPage && currentHeading == item.id
                Button {
                    if isPage, let docId = item.documentId {
                        model.open(.note(docId), .replace, fromPage: false)
                    } else {
                        model.editor(.blockJump(blockId: item.id))
                    }
                } label: {
                    HStack(spacing: 5) {
                        if isPage {
                            Text("↳")
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                        }
                        Text(item.text.isEmpty ? "Untitled" : item.text)
                            .font(active ? EonFonts.bodyMedium : EonFonts.body)
                            .foregroundStyle(active ? MacLook.Colors.label : MacLook.Colors.secondary)
                            .lineLimit(1)
                            .truncationMode(.tail)
                        Spacer(minLength: 0)
                    }
                    .padding(.leading, CGFloat(max(0, (isPage ? 1 : item.level) - 1)) * 12 + MacLook.rowPadding)
                    .padding(.trailing, MacLook.rowPadding)
                    .frame(maxWidth: .infinity, minHeight: 28, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous).fill(active ? MacLook.Colors.selection : .clear))
                    .contentShape(Rectangle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
            }
        }
    }
}

@MainActor
private struct EonToolsCommentsTab: View {
    @Bindable var model: FrameModel
    let noteId: String
    @State private var commentFilter: EonNoteToolsSidebar.CommentFilter = .open

    var body: some View {
        let c = model.noteTools[noteId]?.comments
        if let c, !c.available {
            EonToolsSectionTitle("Comments")
            VStack(spacing: 8) {
                WebIconView(.messageSquare, size: 16)
                    .foregroundStyle(MacLook.Colors.secondary)
                Text("Sign in to collaborate")
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
                Text("Comments and replies sync with your Folevi account.")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .multilineTextAlignment(.center)
                Button("Sign in…") { model.host?.frameSignInAnotherAccount() }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.small)
            }
            .frame(maxWidth: .infinity)
            .padding(14)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(MacLook.Colors.panel))
        } else if let c, !c.loaded {
            EonToolsSectionTitle("Comments")
            EonToolsEmptyHint("Loading comments…")
        } else {
            let allThreads = c?.threads ?? []
            let openThreads = allThreads.filter { $0.status == .open }
            let resolvedThreads = allThreads.filter { $0.status == .resolved }
            let shown = commentFilter == .open ? openThreads : resolvedThreads

            HStack {
                EonToolsSectionTitle("Comments")
                Spacer()
            }

            if !allThreads.isEmpty {
                CapsuleTrack(EonNoteToolsSidebar.CommentFilter.allCases, selection: $commentFilter) { item, selected in
                    let count = item == .open ? openThreads.count : resolvedThreads.count
                    let label = item == .open ? "Open (\(count))" : "Resolved (\(count))"
                    Text(label)
                        .font(selected ? EonFonts.smallMedium : EonFonts.small)
                        .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity)
                }
                .padding(.bottom, 4)
            }

            if let c, !c.canComment {
                Text("You have view-only access to comments.")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .padding(.horizontal, MacLook.rowPadding)
            }

            if shown.isEmpty {
                EonToolsEmptyHint(commentFilter == .open ? "No open comments on this note." : "No resolved comments yet.")
            } else {
                ForEach(shown, id: \.id) { thread in
                    Button {
                        model.editor(.threadOpen(threadId: thread.id))
                    } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            if !thread.anchor.isEmpty {
                                Text(thread.anchor)
                                    .font(EonFonts.smallMedium)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .lineLimit(1)
                            }
                            HStack(spacing: 7) {
                                EonAvatarView(name: thread.author.isEmpty ? "C" : thread.author, url: thread.avatarUrl, size: 20)
                                Text(thread.author.isEmpty ? "Comment" : thread.author)
                                    .font(EonFonts.smallStrong)
                                    .foregroundStyle(MacLook.Colors.label)
                                    .lineLimit(1)
                                Spacer(minLength: 4)
                                if thread.unread && thread.status == .open {
                                    Circle().fill(MacLook.Colors.red).frame(width: 6, height: 6)
                                }
                                Text(AgeText.relative(Date(timeIntervalSince1970: thread.lastActivityAt / 1000)))
                                    .font(EonFonts.small)
                                    .foregroundStyle(MacLook.Colors.secondary)
                            }
                            if thread.deleted {
                                Text("Comment deleted")
                                    .font(EonFonts.small)
                                    .italic()
                                    .foregroundStyle(MacLook.Colors.secondary)
                            } else if !thread.text.isEmpty {
                                Text(thread.text)
                                    .font(EonFonts.small)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .lineLimit(3)
                            }
                            HStack(spacing: 8) {
                                if thread.replies > 0 {
                                    Text(thread.replies == 1 ? "1 reply" : "\(thread.replies) replies")
                                        .font(EonFonts.smallMedium)
                                        .foregroundStyle(MacLook.Colors.secondary)
                                }
                                if let by = thread.resolvedBy, thread.status == .resolved {
                                    Text("Resolved by \(by)")
                                        .font(EonFonts.small)
                                        .foregroundStyle(MacLook.Colors.secondary)
                                        .lineLimit(1)
                                }
                            }
                        }
                        .padding(9)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(MacLook.Colors.panel))
                        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.45), lineWidth: 0.5))
                        .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous))))
                }
            }
        }
    }
}

@MainActor
private struct EonToolsTasksTab: View {
    @Bindable var model: FrameModel
    let noteId: String

    var body: some View {
        let tools = model.noteTools[noteId]
        let tasks = tools?.tasks ?? []
        let doneCount = tasks.filter(\.checked).count
        let readOnly = tools?.readOnly == true

        HStack {
            EonToolsSectionTitle("Tasks in this page")
            Spacer()
            if !tasks.isEmpty {
                Text("\(doneCount) of \(tasks.count) done")
                    .font(EonFonts.smallMedium)
                    .monospacedDigit()
                    .foregroundStyle(MacLook.Colors.secondary)
            }
        }

        if tasks.isEmpty {
            EonToolsEmptyHint("No tasks in this page yet.")
        } else {
            ForEach(tasks, id: \.id) { task in
                HStack(alignment: .top, spacing: 7) {
                    Button {
                        guard !readOnly else { return }
                        model.editor(.taskToggle(blockId: task.id))
                    } label: {
                        MacSymbol(task.checked ? "checkmark.circle.fill" : "circle", size: 14)
                            .foregroundStyle(task.checked ? MacLook.Colors.accent : MacLook.Colors.secondary)
                            .frame(width: 20, height: 20)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(readOnly)

                    Button {
                        model.editor(.blockJump(blockId: task.id))
                    } label: {
                        Text(task.text.isEmpty ? "Untitled task" : task.text)
                            .font(EonFonts.body)
                            .strikethrough(task.checked)
                            .foregroundStyle(task.checked ? MacLook.Colors.secondary : MacLook.Colors.label)
                            .lineLimit(2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, 2)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, MacLook.rowPadding)
                .padding(.vertical, 3)
                .background(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous).fill(.clear))
            }
        }
    }
}

@MainActor
private struct EonToolsAttachmentsTab: View {
    @Bindable var model: FrameModel
    let noteId: String

    var body: some View {
        let tools = model.noteTools[noteId]
        let files = tools?.attachments ?? []
        let links = tools?.links ?? []

        EonToolsSectionTitle("Attachments")
        if files.isEmpty {
            Text("No attachments in this note.")
                .font(EonFonts.small)
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.horizontal, MacLook.rowPadding)
                .padding(.bottom, 8)
        } else {
            ForEach(files, id: \.id) { file in
                Button {
                    model.editor(.blockJump(blockId: file.id))
                } label: {
                    HStack(spacing: 8) {
                        MacSymbol(attachmentSymbol(file.kind), size: 13)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .frame(width: 16)
                        Text(file.name.isEmpty ? "Attachment" : file.name)
                            .font(EonFonts.body)
                            .foregroundStyle(MacLook.Colors.label)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                    .padding(.horizontal, MacLook.rowPadding)
                    .frame(maxWidth: .infinity, minHeight: 28, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
            }
        }

        EonToolsSectionTitle("Links")
            .padding(.top, 8)
        if links.isEmpty {
            Text("No links in this note.")
                .font(EonFonts.small)
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.horizontal, MacLook.rowPadding)
        } else {
            ForEach(links, id: \.key) { link in
                Button {
                    if link.internal {
                        model.open(FrameRoute(path: link.href), .replace, fromPage: false)
                    } else if let url = URL(string: link.href) {
                        model.host?.frameOpenExternal(url)
                    } else {
                        model.editor(.blockJump(blockId: link.blockId))
                    }
                } label: {
                    HStack(spacing: 8) {
                        MacSymbol(link.internal ? "doc.text" : "link", size: 13)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .frame(width: 16)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(link.label.isEmpty ? link.href : link.label)
                                .font(EonFonts.body)
                                .foregroundStyle(MacLook.Colors.label)
                                .lineLimit(1)
                                .truncationMode(.tail)
                            if !link.internal, let host = URL(string: link.href)?.host, !host.isEmpty {
                                Text(host)
                                    .font(EonFonts.small)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .lineLimit(1)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, MacLook.rowPadding)
                    .padding(.vertical, 4)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
            }
        }
    }

    private func attachmentSymbol(_ kind: String) -> String {
        switch kind.lowercased() {
        case "image": return "photo"
        case "audio": return "waveform"
        default: return "paperclip"
        }
    }
}

@MainActor
private struct EonToolsFindTab: View {
    let model: FrameModel
    let focusRequestCount: Int

    @State private var findQuery = ""
    @State private var findResult: FindResult?
    @State private var findSeq = 0
    @FocusState private var findFocused: Bool

    var body: some View {
        EonToolsSectionTitle("Find in page")
        HStack(spacing: 6) {
            MacSymbol("magnifyingglass", size: 12).foregroundStyle(MacLook.Colors.secondary)
            TextField("Find in note…", text: $findQuery)
                .textFieldStyle(.plain)
                .font(EonFonts.body)
                .focused($findFocused)
                .onSubmit {
                    let shift = NSEvent.modifierFlags.contains(.shift)
                    if let r = findResult, r.count > 0 {
                        let next = (r.current + (shift ? -1 : 1) + r.count) % r.count
                        runFind(index: next)
                    } else {
                        runFind(index: 0)
                    }
                }
                .onKeyPress(.escape) {
                    findQuery = ""
                    findResult = nil
                    Task { _ = try? await model.client.editor(.findClear) }
                    findFocused = false
                    return .handled
                }
            if !findQuery.isEmpty {
                Button {
                    findQuery = ""
                    findResult = nil
                    Task { _ = try? await model.client.editor(.findClear) }
                } label: {
                    MacSymbol("xmark", size: 10, weight: .semibold).foregroundStyle(MacLook.Colors.secondary)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 10)
        .frame(height: 32)
        .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(MacLook.Colors.panel))
        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.55), lineWidth: 0.5))
        .task(id: findQuery) {
            let trimmed = findQuery.trimmingCharacters(in: .whitespaces)
            if trimmed.isEmpty {
                findSeq &+= 1
                findResult = nil
                _ = try? await model.client.editor(.findClear)
                return
            }
            try? await Task.sleep(for: .milliseconds(120))
            guard !Task.isCancelled else { return }
            runFind(index: 0)
        }
        .onAppear {
            registerFindStepper()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { findFocused = true }
        }
        .onChange(of: focusRequestCount) { _, _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { findFocused = true }
        }
        .onDisappear {
            model.stepSidebarFind = nil
            findResult = nil
            if !findQuery.isEmpty {
                Task { _ = try? await model.client.editor(.findClear) }
            }
        }

        if let r = findResult {
            HStack(spacing: 6) {
                let countLabel = r.count == 0
                    ? "No matches"
                    : "\(r.current + 1) of \(r.count)\(r.truncated ? "+" : "")"
                Text(countLabel)
                    .font(EonFonts.small)
                    .monospacedDigit()
                    .foregroundStyle(MacLook.Colors.secondary)
                Spacer()
                if r.count > 1 {
                    Button { runFind(index: (r.current - 1 + r.count) % r.count) } label: {
                        MacSymbol("chevron.up", size: 11, weight: .semibold)
                            .frame(width: 22, height: 22)
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 5, style: .continuous))))
                    Button { runFind(index: (r.current + 1) % r.count) } label: {
                        MacSymbol("chevron.down", size: 11, weight: .semibold)
                            .frame(width: 22, height: 22)
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 5, style: .continuous))))
                }
            }
            .padding(.horizontal, 2)
            .padding(.top, 2)

            if !r.matches.isEmpty {
                LazyVStack(alignment: .leading, spacing: 2) {
                    ForEach(Array(r.matches.enumerated()), id: \.offset) { idx, match in
                        let current = idx == r.current
                        Button {
                            runFind(index: idx)
                        } label: {
                            (Text(match.before).foregroundStyle(MacLook.Colors.secondary)
                             + Text(match.hit).fontWeight(.semibold).foregroundStyle(MacLook.Colors.label)
                             + Text(match.after).foregroundStyle(MacLook.Colors.secondary))
                            .font(EonFonts.small)
                            .lineLimit(2)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, MacLook.rowPadding)
                            .padding(.vertical, 6)
                            .background(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous).fill(current ? MacLook.Colors.selection : .clear))
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
                    }
                }
                .padding(.top, 4)
            }
        }
    }

    private func registerFindStepper() {
        model.stepSidebarFind = { delta in
            guard let r = self.findResult, r.count > 0 else { return false }
            let next = (r.current + delta + r.count) % r.count
            self.runFind(index: next)
            return true
        }
    }

    private func runFind(index: Int?) {
        let q = findQuery.trimmingCharacters(in: .whitespaces)
        findSeq &+= 1
        let seq = findSeq
        guard !q.isEmpty else {
            findResult = nil
            Task { _ = try? await model.client.editor(.findClear) }
            return
        }
        Task {
            let res = try? await model.client.editor(.find(query: q, index: index))
            guard self.findSeq == seq else { return }
            self.findResult = res
        }
    }
}

private struct EonToolsSectionTitle: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(EonFonts.smallStrong)
            .foregroundStyle(MacLook.Colors.secondary)
            .padding(.horizontal, MacLook.rowPadding)
            .padding(.bottom, 2)
    }
}

private struct EonToolsEmptyHint: View {
    let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .font(EonFonts.small)
            .foregroundStyle(MacLook.Colors.secondary)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.horizontal, MacLook.rowPadding)
            .padding(.vertical, 16)
    }
}

/// Isolated Account / Place header leaf so session/places updates never invalidate the rest of the sidebar.
@MainActor
private struct EonSidebarAccountHeader: View {
    @Bindable var model: FrameModel
    let onOpenAccount: @MainActor (NSView?) -> Void
    @State private var accountAnchor: NSView?

    var body: some View {
        let info = EonAccountHeaderModel.resolve(
            session: model.session.value,
            places: model.places.value
        )

        return Button {
            onOpenAccount(accountAnchor)
        } label: {
            HStack(spacing: 8) {
                if info.isLocal {
                    WebIconView(.laptop, size: 13)
                        .foregroundStyle(MacLook.Colors.label)
                        .frame(width: 22, height: 22)
                        .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(MacLook.Colors.hover))
                } else {
                    EonAvatarView(name: info.avatarName, url: info.avatarUrl, size: 22)
                }

                Text(info.title)
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .truncationMode(.tail)

                MacSymbol("chevron.down", size: 10, weight: .semibold)
                    .foregroundStyle(MacLook.Colors.secondary)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, MacLook.rowPadding)
            .frame(height: 30)
            .contentShape(Rectangle())
            .background(EonSidebarAnchor { v in if accountAnchor !== v { accountAnchor = v } })
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
        .accessibilityLabel("Account and places: \(info.title)")
    }
}

/// Leaf search bar pinned at the top of the left sidebar (matching the web's "Search or jump to… [⌘K]" trigger).
private struct EonSidebarSearchBar: View {
    let action: @MainActor () -> Void
    @State private var hovered = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        Button(action: action) {
            HStack(spacing: MacLook.rowIconGap) {
                MacSymbol("magnifyingglass", size: 13, weight: .medium)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: MacLook.rowIconSlot, height: MacLook.rowIconSlot)
                ViewThatFits(in: .horizontal) {
                    Text("Search or jump to…")
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .lineLimit(1)
                        .fixedSize(horizontal: true, vertical: false)
                    Text("Search…")
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Text("⌘K")
                    .font(EonFonts.smallMedium)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .padding(.horizontal, 5)
                    .frame(height: 19)
                    .background(
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .fill(scheme == .dark ? Color.white.opacity(0.08) : Color.white.opacity(0.85))
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .strokeBorder(MacLook.Colors.separator.opacity(0.5), lineWidth: 0.5)
                    )
            }
            .padding(.leading, MacLook.rowPadding)
            .padding(.trailing, 6)
            .frame(height: 32)
            .background(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(hovered ? MacLook.Colors.hover : MacLook.Colors.hover.opacity(0.62))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .strokeBorder(MacLook.Colors.separator.opacity(hovered ? 0.7 : 0.45), lineWidth: 0.5)
            )
            .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
        .onHover { inside in if hovered != inside { hovered = inside } }
        .foleviTooltip("Search or Jump To (⌘K)")
        .accessibilityLabel("Search or jump to, Command K")
    }
}

/// Leaf row container holding its own hover state so pointer movement never re-evaluates the root EonSidebarView.
private struct EonSidebarRowView<Icon: View, Trailing: View>: View {
    let title: String
    let selected: Bool
    let level: Int
    let icon: Icon
    let trailing: Trailing
    @State private var hovered = false

    var body: some View {
        HStack(spacing: MacLook.rowIconGap) {
            icon
                .frame(width: MacLook.rowIconSlot, height: MacLook.rowIconSlot)
            Text(title)
                .font(selected ? EonFonts.bodyMedium : EonFonts.body)
                .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.label.opacity(0.86))
                .lineLimit(1)
                .truncationMode(.tail)
                .frame(maxWidth: .infinity, alignment: .leading)
            trailing
        }
        .padding(.leading, MacLook.rowPadding + CGFloat(level) * MacLook.rowIndent)
        .padding(.trailing, MacLook.rowPadding)
        .frame(maxWidth: .infinity, minHeight: MacLook.rowHeight, maxHeight: MacLook.rowHeight, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous)
                .fill(selected ? MacLook.Colors.selection : (hovered ? MacLook.Colors.hover.opacity(0.55) : .clear))
        )
        .padding(.vertical, MacLook.rowGap / 2)
        .contentShape(Rectangle())
        .onHover { inside in
            if hovered != inside { hovered = inside }
        }
    }
}

private struct EonSidebarAnchor: NSViewRepresentable {
    let onView: @MainActor (NSView) -> Void
    func makeNSView(context: Context) -> NSView {
        let v = NSView()
        DispatchQueue.main.async { onView(v) }
        return v
    }
    func updateNSView(_ nsView: NSView, context: Context) {}
}

/// Reads the notes of a drop.
enum EonNoteDrops {
    @MainActor
    static func load(_ info: DropInfo, done: @escaping @MainActor ([NoteDragItem]) -> Void) -> Bool {
        let providers = info.itemProviders(for: [.foleviNoteRef])
        guard !providers.isEmpty else { return false }
        let total = providers.count
        final class Collector: @unchecked Sendable {
            let lock = NSLock()
            var items: [NoteDragItem] = []
            var seen = 0
            let total: Int
            let done: @MainActor ([NoteDragItem]) -> Void
            init(total: Int, done: @escaping @MainActor ([NoteDragItem]) -> Void) {
                self.total = total
                self.done = done
            }
            func add(_ item: NoteDragItem?) {
                lock.lock()
                if let item { items.append(item) }
                seen += 1
                let finished = seen == total
                let snapshot = items
                lock.unlock()
                if finished {
                    Task { @MainActor in done(snapshot) }
                }
            }
        }
        let collector = Collector(total: total, done: done)
        for p in providers {
            _ = p.loadDataRepresentation(forTypeIdentifier: UTType.foleviNoteRef.identifier) { data, _ in
                let item = data.flatMap { try? JSONDecoder().decode(NoteDragItem.self, from: $0) }
                collector.add(item)
            }
        }
        return true
    }
}

/// DropDelegate for macOS sidebar rows accepting dragged Folevi notes (Drafts, Bookmarks, Archive, Trash).
/// Uses `.copy` proposal and `loadDataRepresentation` so SwiftUI `.draggable` drops always decode reliably on macOS.
private struct EonNoteActionDrop: DropDelegate {
    let targetId: String
    let dropState: EonSidebarDropState
    let onNotes: @MainActor ([NoteDragItem]) -> Void

    func validateDrop(info: DropInfo) -> Bool {
        info.hasItemsConforming(to: [.foleviNoteRef])
    }

    func dropEntered(info: DropInfo) {
        if dropState.targetId != targetId { dropState.targetId = targetId }
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        if dropState.targetId != targetId { dropState.targetId = targetId }
        return DropProposal(operation: .copy)
    }

    func dropExited(info: DropInfo) {
        if dropState.targetId == targetId { dropState.targetId = nil }
    }

    func performDrop(info: DropInfo) -> Bool {
        if dropState.targetId == targetId { dropState.targetId = nil }
        return EonNoteDrops.load(info, done: onNotes)
    }
}

/// DropDelegate for the Folders header accepting dragged Folevi folders to promote back to top level.
private struct EonFolderTopLevelDrop: DropDelegate {
    let targetId: String
    let dropState: EonSidebarDropState
    let onFolder: @MainActor (FolderDragItem) -> Void

    func validateDrop(info: DropInfo) -> Bool {
        info.hasItemsConforming(to: [.foleviFolderRef])
    }

    func dropEntered(info: DropInfo) {
        if dropState.targetId != targetId { dropState.targetId = targetId }
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        if dropState.targetId != targetId { dropState.targetId = targetId }
        return DropProposal(operation: .copy)
    }

    func dropExited(info: DropInfo) {
        if dropState.targetId == targetId { dropState.targetId = nil }
    }

    func performDrop(info: DropInfo) -> Bool {
        if dropState.targetId == targetId { dropState.targetId = nil }
        guard let provider = info.itemProviders(for: [.foleviFolderRef]).first else { return false }
        _ = provider.loadDataRepresentation(forTypeIdentifier: UTType.foleviFolderRef.identifier) { data, _ in
            guard let data, let item = try? JSONDecoder().decode(FolderDragItem.self, from: data) else { return }
            Task { @MainActor in onFolder(item) }
        }
        return true
    }
}
