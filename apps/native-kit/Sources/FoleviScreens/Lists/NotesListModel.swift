// A note list's view model (plan 5.4; web DocumentBrowser.tsx and iphone/NoteList.tsx): All notes, Drafts,
// Starred, Archive, Trash, Templates, a folder (its subfolders above its notes) and a tag. The list is windowed
// (`notes.list` with a `ListStore`): the screen reports which positions are on screen and the store moves its
// window, so a library of thousands of notes holds a few hundred rows at a time. Sort and layout are kept per
// list, as the web keeps them; the filter field narrows what's loaded, as the web's does.
import Foundation
import Observation
import FoleviDesign
import FoleviEngine

/// Which list.
public struct NotesListKind: Hashable, Sendable {
    public var view: NotesListView
    public var folderId: String?
    public var tagId: String?
    public init(_ view: NotesListView, folderId: String? = nil, tagId: String? = nil) {
        self.view = view
        self.folderId = folderId
        self.tagId = tagId
    }
    public static func folder(_ id: String) -> NotesListKind { NotesListKind(.folder, folderId: id) }
    public static func tag(_ id: String) -> NotesListKind { NotesListKind(.tag, tagId: id) }
}

public enum NotesLayout: String, Sendable, CaseIterable { case cards, list }

/// The list's positions as the screen shows them, worked out when read (performance, 2026-11-28): a list of
/// thousands of notes no longer builds thousands of slots on the main thread on every update. Either the matches of
/// the filter (a few hundred at most, from the window), or every position of the list with the notes that just left
/// it skipped.
public struct NoteSlots: RandomAccessCollection, Sendable {
    private enum Storage: Sendable {
        case matches([NoteSlot])
        /// Every position of `state`, skipping `hidden` (positions of the whole list, ascending).
        case all(ListState<NoteRow>, hidden: [Int])
    }
    private let storage: Storage

    public init(_ slots: [NoteSlot]) { storage = .matches(slots) }

    init(state: ListState<NoteRow>, hidden: [Int]) { storage = .all(state, hidden: hidden) }

    public var startIndex: Int { 0 }
    public var endIndex: Int {
        switch storage {
        case .matches(let s): s.count
        case .all(let state, let hidden): Swift.max(0, state.total - hidden.count)
        }
    }

    public subscript(position: Int) -> NoteSlot {
        switch storage {
        case .matches(let s):
            return s[position]
        case .all(let state, let hidden):
            // The position in the whole list: one further on for each skipped position at or before it.
            var index = position
            for h in hidden {
                if h <= index { index += 1 } else { break }
            }
            return NoteSlot(index: index, row: state.row(at: index))
        }
    }

    /// Each slot with its position on screen, without copying the list.
    public var positioned: LazyMapCollection<Range<Int>, PositionedSlot> {
        (startIndex..<endIndex).lazy.map { PositionedSlot(at: $0, slot: self[$0]) }
    }
}

/// A slot and its position on screen (a card's wiggle alternates by it).
public struct PositionedSlot: Identifiable, Sendable {
    public let at: Int
    public let slot: NoteSlot
    public var id: String { slot.id }
}

/// One position of the list: a row when it's loaded, a placeholder otherwise.
public struct NoteSlot: Identifiable, Hashable, Sendable {
    public var index: Int
    public var row: NoteRow?
    public var id: String { row?.id ?? "#\(index)" }
}

/// What can be done to several notes (and, on the Mac and iPad, folders) at once (the selection bar), in the web's
/// order. Which a selection offers: ListSelection.actions.
public enum BulkAction: String, CaseIterable, Sendable, Identifiable {
    case openTabs, move, copy, star, unstar, tags, color, archive, unarchive, trash, restore, deleteForever, deleteFolders
    public var id: String { rawValue }

    public var title: String {
        switch self {
        case .openTabs: "Open in new tabs"
        case .move: "Move"
        case .copy: "Move or copy"
        case .tags: "Add tag"
        case .color: "Change color"
        case .deleteFolders: "Delete folders"
        case .star: "Bookmark"
        case .unstar: "Remove bookmark"
        case .archive: "Archive"
        case .unarchive: "Unarchive"
        case .trash: "Trash"
        case .restore: "Restore"
        case .deleteForever: "Delete"
        }
    }

    public var symbol: String {
        switch self {
        case .openTabs: "plus.rectangle.on.rectangle"
        case .move: "folder"
        case .copy: "plus.square.on.square"
        case .tags: "number"
        case .color: "paintpalette"
        case .deleteFolders: "trash"
        case .star: FoleviGlyph.name(.bookmark)
        case .unstar: FoleviGlyph.name(.bookmarkOff)
        case .archive: "archivebox"
        case .unarchive: "tray.and.arrow.up"
        case .trash, .deleteForever: "trash"
        case .restore: "arrow.uturn.backward"
        }
    }

    public var destructive: Bool { self == .trash || self == .deleteForever || self == .deleteFolders }
}

/// A note Add tag is for, with the tags it has now (a tag is added to them, `graph.tag`).
public struct TagTarget: Hashable, Sendable {
    public var id: String
    public var tagIds: [String]
    public init(id: String, tagIds: [String]) {
        self.id = id
        self.tagIds = tagIds
    }
}

/// What a confirmation asks before a destructive step.
public enum ListConfirmation: Identifiable, Hashable, Sendable {
    case deleteForever([String])
    case emptyTrash(Int)
    /// Deleting selected folders (their notes go to Drafts).
    case deleteFolders([String])
    public var id: String {
        switch self {
        case .deleteForever(let ids): "delete:\(ids.joined(separator: ","))"
        case .emptyTrash(let n): "empty:\(n)"
        case .deleteFolders(let ids): "folders:\(ids.joined(separator: ","))"
        }
    }
}

@MainActor
@Observable
public final class NotesListModel {
    public let client: EngineClient
    public let kind: NotesListKind
    public let actions: NoteActions
    private struct SlotsMemo {
        let store: ObjectIdentifier
        let version: Int
        let filter: String
        let hidden: Set<String>
        let slots: NoteSlots
        let identity: Int
    }
    @ObservationIgnored private var slotsMemo: SlotsMemo?
    private struct RowsMemo {
        let store: ObjectIdentifier
        let version: Int
        let hidden: Set<String>
        let rows: [NoteRow]
    }
    @ObservationIgnored private var rowsMemo: RowsMemo?
    public private(set) var store: ListStore<NoteRow>
    public let tree: ValueStore<FoldersTreeValue>
    public let session: ValueStore<SessionValue>
    public let places: ValueStore<PlacesValue>
    public let locks: ValueStore<FolderLocksValue>
    /// The folder screen's subfolder cards (with previews), once `folders.cards` answers.
    public let subfolderCards: ValueStore<FolderCardsValue>?
    /// Built-in templates (Templates only).
    public let builtIns: ValueStore<BuiltInTemplatesValue>?

    public var sort: NotesSort {
        didSet {
            guard sort != oldValue else { return }
            defaults.set(sort.rawValue, forKey: "folevi.sort.\(kind.view.rawValue)")
            restart()
        }
    }

    public var layout: NotesLayout {
        didSet { defaults.set(layout.rawValue, forKey: "folevi.layout.\(kind.view.rawValue)") }
    }

    /// The filter field ("Search" on the screen). The engine filters the list (up to 5,000 notes, so matches
    /// outside the window are found) a moment after typing stops; the loaded rows narrow at once meanwhile.
    public var filter = "" {
        didSet {
            guard filter != oldValue else { return }
            filterTask?.cancel()
            let wanted = filter.trimmingCharacters(in: .whitespacesAndNewlines)
            filterTask = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(250))
                guard !Task.isCancelled, let self, wanted != self.serverFilter else { return }
                self.serverFilter = wanted
                self.restart()
            }
        }
    }
    @ObservationIgnored private var filterTask: Task<Void, Never>?
    @ObservationIgnored private var serverFilter = ""
    public var selecting = false {
        didSet { if !selecting { selection.removeAll() } }
    }
    /// The selected notes and (on a folder's page) folders: Finder-style multi-select (ListSelection).
    public var selection: Set<String> = []
    /// Where a ⇧-click range starts (the last item ⌘-clicked).
    public var selectionAnchor: String?
    /// Folders the colour sheet is open for (a selection's Change color).
    public var coloring: [String]?
    /// Notes the move sheet is open for.
    public var moving: [String]?
    /// What the Move or copy to workspace sheet is open for.
    public var copying: PlaceItems?
    /// Notes the Add tag picker is open for, with the tags each has now (the selection's Add tag).
    public var tagging: [TagTarget]?
    /// A host that draws its own Move and Copy dialogs (the Mac's, matched to the web's): set, `moving` and
    /// `copying` go to it instead of the sheets (NotesListSheets).
    public var presentMove: (@MainActor ([String]) -> Void)?
    public var presentCopy: (@MainActor (PlaceItems) -> Void)?
    /// The same for Add tag (`tagging`) and Empty Trash (`confirmation`).
    public var presentTags: (@MainActor ([TagTarget]) -> Void)?
    public var presentEmptyTrash: (@MainActor () -> Void)?
    /// The Generate with Foli AI sheet (Templates).
    public var generating: GenerateModel?

    public func startGenerating() { generating = GenerateModel(kind: .template, client: client, space: space) }
    public var confirmation: ListConfirmation? {
        didSet {
            // Empty Trash says how many notes go, and how many stay: the server's count, not the rows loaded here.
            if case .emptyTrash = confirmation {
                if trashSummary == nil { trashSummary = client.watch(.trashSummary(space: space)) }
            } else if let s = trashSummary {
                s.cancel()
                trashSummary = nil
            }
        }
    }
    public private(set) var trashSummary: ValueStore<TrashSummaryValue>?
    /// The confirmation's button waits for the count, and has nothing to do when none of the notes can be deleted.
    public func canConfirm(_ c: ListConfirmation) -> Bool {
        guard case .emptyTrash = c else { return true }
        return (trashSummary?.value?.deletable ?? 0) > 0
    }

    /// The list couldn't load and has nothing to show (the web's LoadFailed).
    public var loadFailed: Bool { store.error != nil && store.total == 0 }
    public var loadFailedTitle: String {
        let what = switch kind.view {
        case .all: "your notes"
        case .starred: "your bookmarks"
        case .archive: "the archive"
        case .trash: "the trash"
        case .templates: "your templates"
        case .unsorted: "your drafts"
        case .folder: "this folder"
        case .tag: "this tag"
        }
        return "Couldn’t load \(what)"
    }
    public static let loadFailedMessage = "Folevi will keep trying. Check your connection, or try again now."
    /// Try again: asks for the list anew.
    public func retry() {
        store.cancel()
        restart()
    }
    /// The folder menu's open dialog (a folder's screen: its own menu and its subfolders' menus).
    public let dialogs = FolderDialogState()
    public private(set) var refreshing = false

    @ObservationIgnored private var visible = Set<Int>()
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let space: SpaceRef?

    public init(client: EngineClient, kind: NotesListKind, feedback: ScreenFeedback = ScreenFeedback(), space: SpaceRef? = nil, defaults: UserDefaults = .standard) {
        self.client = client
        self.kind = kind
        self.space = space
        self.defaults = defaults
        self.actions = NoteActions(client: client, feedback: feedback, space: space)
        let savedSort = defaults.string(forKey: "folevi.sort.\(kind.view.rawValue)").flatMap(NotesSort.init(rawValue:))
        let sort: NotesSort = (kind.view == .trash && savedSort == .manual) ? .updated : (savedSort ?? .updated)
        self.sort = sort
        self.layout = defaults.string(forKey: "folevi.layout.\(kind.view.rawValue)").flatMap(NotesLayout.init(rawValue:)) ?? ((kind.view == .trash || kind.view == .archive) ? .list : .cards)
        self.store = client.watchList(.notesList(space: space, view: kind.view, folderId: kind.folderId, tagId: kind.tagId, sort: sort), snapshotKey: Self.snapshotKey(client: client, space: space, kind: kind, sort: sort))
        self.tree = client.watch(.foldersTree(space: space))
        self.session = client.watch(.session, snapshotKey: "session.\(client.place)")
        self.places = client.watch(.placesList)
        self.locks = client.watch(PendingN7Views.FolderLocks(SpaceArgs(space: space)))
        self.subfolderCards = kind.view == .folder ? client.watch(.foldersCards(space: space, parentId: kind.folderId)) : nil
        self.builtIns = kind.view == .templates ? client.watch(.templatesBuiltIn) : nil
    }

    private func restart() {
        visible.removeAll()
        let filter = serverFilter.isEmpty ? nil : serverFilter
        // A filtered list isn't what launch draws: only the plain list keeps a snapshot.
        store = client.watchList(.notesList(space: space, view: kind.view, folderId: kind.folderId, tagId: kind.tagId, sort: sort, filter: filter), snapshotKey: filter == nil ? Self.snapshotKey(client: client, space: space, kind: kind, sort: sort) : nil)
    }

    /// The list's key in the launch snapshot (plan 4.6: the top of each list that was on screen).
    static func snapshotKey(client: EngineClient, space: SpaceRef?, kind: NotesListKind, sort: NotesSort) -> String {
        "list.\(client.place).\(space ?? "current").\(kind.view.rawValue).\(kind.folderId ?? kind.tagId ?? "-").\(sort.rawValue)"
    }

    // MARK: Title and state

    public var folder: FolderNode? {
        guard let id = kind.folderId else { return nil }
        return tree.value?.folders.first { $0.id == id }
    }

    public var title: String {
        switch kind.view {
        case .all: "All notes"
        case .unsorted: "Drafts"
        case .starred: "Bookmarks"
        case .archive: "Archive"
        case .trash: "Trash"
        case .templates: "Templates"
        case .folder: folder?.name ?? "Folder"
        case .tag: tree.value?.tags.first { $0.id == kind.tagId }?.name ?? "Tag"
        }
    }

    public var isTrash: Bool { kind.view == .trash }
    public var selectable: Bool { kind.view != .templates }
    /// Nothing to show yet: waiting for the first answer, or the engine still starting at launch with no answer so
    /// far (a list opened straight at launch said "Nothing here yet" for a moment).
    public var isLoading: Bool {
        store.total == 0 && (store.status == .loading || (store.status == .disconnected && store.version == 0))
    }
    public var total: Int { store.total }

    public var currentSpace: SpaceInfo? {
        guard let s = session.value else { return nil }
        return s.spaces.first { $0.id == s.space }
    }

    public var canEdit: Bool { currentSpace?.canEdit ?? true }
    /// Other spaces notes and folders can go to ("Move or copy to workspace…").
    public var copyTargets: [SpaceInfo] { session.value?.otherSpaces ?? [] }

    /// Manual order is offered where the web offers it, and rows move by drag only in it.
    public var canArrange: Bool { sort == .manual && canEdit && [.all, .unsorted, .folder].contains(kind.view) }
    /// The notes can be rearranged here by hand from any sort (the iPhone's Rearrange): finishing makes it manual order.
    public var canRearrange: Bool { canEdit && [.all, .unsorted, .folder].contains(kind.view) }

    public var sortOptions: [(NotesSort, String)] {
        let all: [(NotesSort, String)] = [(.updated, "Last edited"), (.created, "Created"), (.title, "Title"), (.manual, "Manual order")]
        return isTrash ? all.filter { $0.0 != .manual } : all
    }

    // MARK: Rows

    /// Every position of the list (placeholders where the window hasn't loaded), or the loaded rows that match
    /// the filter. Notes that just left the list are skipped until the engine's update arrives.
    public var slots: NoteSlots { currentSlots().slots }

    /// Changes exactly when the slots' ids do (their position, or a placeholder turning into a note), without
    /// making anyone compare the ids of every position.
    public var slotIdentity: Int { currentSlots().identity }

    /// The slots are worked out once per change of the list, not once per reader per update (a list of thousands
    /// builds that many slots each time, and several places read them in one update).
    private func currentSlots() -> SlotsMemo {
        let version = store.version
        let q = filter.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let hidden = actions.hidden
        let storeID = ObjectIdentifier(store)
        if let m = slotsMemo, m.store == storeID, m.version == version, m.filter == q, m.hidden == hidden { return m }
        let state = store.state
        var hasher = Hasher()
        let made: NoteSlots
        if !q.isEmpty {
            // The matches come from the window only (the engine filters the whole list a moment later).
            var out: [NoteSlot] = []
            for (i, row) in state.rows.enumerated() where !actions.isHidden(row.id) {
                if (row.title.isEmpty ? "untitled" : row.title.lowercased()).contains(q) || row.excerpt.lowercased().contains(q) {
                    out.append(NoteSlot(index: state.start + i, row: row))
                }
            }
            for slot in out { hasher.combine(slot.id) }
            made = NoteSlots(out)
        } else {
            // Every position, worked out when read; only the window's notes can be hidden. The identity covers
            // what decides the slots' ids (the size, where the window is, its notes, the hidden ones), so it changes
            // exactly when they do, at the cost of the window rather than the whole list.
            var hiddenAt: [Int] = []
            if !hidden.isEmpty {
                for i in 0..<state.order.count where hidden.contains(state.order[i]) && state.rowsById[state.order[i]] != nil {
                    hiddenAt.append(state.start + i)
                }
            }
            hasher.combine(state.total)
            hasher.combine(state.start)
            hasher.combine(state.order.count)
            for id in state.order { hasher.combine(state.rowsById[id] == nil ? "" : id) }
            hasher.combine(hiddenAt)
            made = NoteSlots(state: state, hidden: hiddenAt)
        }
        let memo = SlotsMemo(store: storeID, version: version, filter: q, hidden: hidden, slots: made, identity: hasher.finalize())
        slotsMemo = memo
        return memo
    }

    /// What a grid or list draws: the filter's matches, or every position of the list (a note that just left it
    /// still there, faded, until the engine's update takes it out: `slot(at:)`), each with its note's id as its
    /// identity (a position's own while it's a placeholder).
    public var drawnSlots: NoteSlots {
        isFiltering ? slots : NoteSlots(state: store.state, hidden: [])
    }

    /// The filter field has words in it (the screen shows `slots`, the matches, instead of every position).
    public var isFiltering: Bool { !filter.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    /// The slot at a position of the whole list, without building the whole list (what the screen draws).
    /// Every position is one view, so a list of thousands never has to count its rows; a note that just left
    /// the list shows faded until the engine's update takes it out.
    public func slot(at index: Int) -> NoteSlot {
        NoteSlot(index: index, row: store.state.row(at: index))
    }

    /// What dragging `row` carries: the whole selection when it's part of one, else just it.
    public func dragItem(for row: NoteRow) -> NoteDragItem {
        let many = selection.contains(row.id) && selection.count > 1
        let rows = many ? loadedRows.filter { selection.contains($0.id) } : [row]
        return NoteDragItem(notes: rows.map { NoteRef(id: $0.id, title: $0.title, folderId: $0.folder?.id) }, folders: many ? selectedFolderRefs : [])
    }

    /// What dragging a subfolder card carries when it's part of a selection of several: the whole selection (nil:
    /// just the folder, its own drag).
    public func selectionDragItem(forFolder id: String) -> NoteDragItem? {
        guard selection.contains(id), selection.count > 1 else { return nil }
        let rows = loadedRows.filter { selection.contains($0.id) }
        return NoteDragItem(notes: rows.map { NoteRef(id: $0.id, title: $0.title, folderId: $0.folder?.id) }, folders: selectedFolderRefs)
    }

    private var selectedFolderRefs: [FolderRef] {
        subfolders.filter { selection.contains($0.id) }.map { FolderRef(id: $0.id, name: $0.name, parentId: kind.folderId) }
    }

    /// The window's notes less the hidden ones, worked out once per change of the list (the select bar reads it in
    /// every body).
    public var loadedRows: [NoteRow] {
        let version = store.version
        let hidden = actions.hidden
        let storeID = ObjectIdentifier(store)
        if let m = rowsMemo, m.store == storeID, m.version == version, m.hidden == hidden { return m.rows }
        let rows = hidden.isEmpty ? store.rows : store.rows.filter { !hidden.contains($0.id) }
        rowsMemo = RowsMemo(store: storeID, version: version, hidden: hidden, rows: rows)
        return rows
    }

    public func card(_ row: NoteRow) -> NoteCardModel { CardMapping.noteCard(row, starred: actions.isStarred(row), inTrash: isTrash) }

    public func isStarred(_ row: NoteRow) -> Bool { actions.isStarred(row) }

    /// The row's second line: "5 mins ago · Trips", "Deleted 2 days ago", "· Not synced".
    public func subtitle(_ row: NoteRow) -> String {
        var s = CardMapping.timeText(row, inTrash: isTrash)
        if row.kind != "template" { s += row.folder.map { " · \($0.name)" } ?? " · Draft" }
        if row.sync != .saved { s += row.sync == .conflict ? " · Conflict" : " · Not synced" }
        return s
    }

    /// The screen saw a position appear or disappear: the window follows.
    public func slotAppeared(_ index: Int) {
        visible.insert(index)
        updateWindow()
    }

    public func slotDisappeared(_ index: Int) {
        visible.remove(index)
    }

    private func updateWindow() {
        guard let lo = visible.min(), let hi = visible.max() else { return }
        store.setVisibleRange(lo..<(hi + 1))
    }

    public func setVisible(_ on: Bool) {
        store.setVisible(on)
        tree.setVisible(on)
    }

    public func refresh() async {
        refreshing = true
        defer { refreshing = false }
        do { try await client.command(.engineRefresh) } catch { actions.report(error) }
    }

    // MARK: Subfolders (a folder's screen)

    public var subfolders: [FolderCardModel] {
        guard kind.view == .folder else { return [] }
        if let cards = subfolderCards?.value?.folders, subfolderCards?.error == nil { return cards.map { CardMapping.folderCard($0) } }
        return (tree.value?.folders ?? []).filter { $0.parentId == kind.folderId }.map(CardMapping.folderCard)
    }

    public var folderLinks: [FolderRules.Link] { FolderRules.links(tree.value?.folders ?? []) }

    public var folderContext: FolderMenuContext {
        FolderMenuContext(session: session.value, places: places.value, links: folderLinks, locks: locks.error == nil ? locks.value : nil)
    }

    public func menuFolder(_ id: String) -> MenuFolder? {
        if let node = tree.value?.folders.first(where: { $0.id == id }) { return MenuFolder(node) }
        if let card = subfolderCards?.value?.folders.first(where: { $0.id == id }) { return MenuFolder(card) }
        return nil
    }

    /// This folder's ancestors, outermost first (the path bar).
    public var ancestors: [FolderNode] {
        guard let folders = tree.value?.folders, var at = folder?.parentId else { return [] }
        var out: [FolderNode] = []
        while let node = folders.first(where: { $0.id == at }), out.count < 64 {
            out.insert(node, at: 0)
            guard let p = node.parentId else { break }
            at = p
        }
        return out
    }

    /// The parent of this folder (for the "up" drop target that un-nests a folder), when it has one.
    public var parentFolder: FolderNode? {
        guard let parent = folder?.parentId else { return nil }
        return tree.value?.folders.first { $0.id == parent }
    }

    /// Notes dropped on a subfolder card move into it (and leave this folder's list).
    public func dropNotes(_ items: [NoteDragItem], into folderId: String) async {
        guard let target = menuFolder(folderId) else { return }
        if items.contains(where: { !$0.folders.isEmpty }) {
            selection.removeAll()
            await FolderDrops.dropItems(items, into: FolderTarget(id: target.id, name: target.name), links: folderLinks, actions: actions, leavesList: kind.view == .folder || kind.view == .unsorted)
            return
        }
        let notes = items.flatMap(\.notes)
        var from: [String: String?] = [:]
        for n in notes { from[n.id] = n.folderId }
        await actions.move(notes.map(\.id), to: FolderTarget(id: target.id, name: target.name), from: from, leavesList: kind.view == .folder || kind.view == .unsorted)
    }

    /// A folder dropped on a subfolder card (before, inside or after it), or on the screen's "up" target
    /// (`targetId` nil with `toParent`: into this folder's parent; nil otherwise: the top level).
    public func dropFolder(_ item: FolderDragItem, on targetId: String?, zone: FolderRules.Zone) async {
        await FolderDrops.drop(item, targetId: targetId, targetName: targetId.flatMap { menuFolder($0)?.name }, zone: zone, links: folderLinks, actions: actions)
    }

    /// Where Move can put notes: Drafts, then every folder in tree order (indented by depth).
    public var moveTargets: [(target: FolderTarget, depth: Int, color: String?)] {
        [(FolderTarget.drafts, 0, nil)] + (tree.value?.folders ?? []).map { (FolderTarget(id: $0.id, name: $0.name), $0.depth, $0.color) }
    }

    // MARK: Actions on rows

    public enum RowAction: Hashable, Sendable {
        case open, openInNewTab, star, unstar, move, duplicate, copyTo, archive, unarchive, select, deselect, moveUp, moveDown, trash, restore, deleteForever, useTemplate, editTemplate
    }

    /// The long-press menu of a note (web NoteContextMenu), in the web's order.
    public func menu(for row: NoteRow, wide: Bool) -> [[RowAction]] {
        let selected = selection.contains(row.id)
        if isTrash {
            return [[.restore, selected ? .deselect : .select], [.deleteForever]]
        }
        var first: [RowAction] = []
        if row.kind == "template" {
            first.append(.useTemplate)
            first.append(.editTemplate)
        } else {
            first.append(.open)
        }
        var second: [RowAction] = [actions.isStarred(row) ? .unstar : .star]
        if row.kind != "template" && canEdit { second.append(.move) }
        second.append(.duplicate)
        if !copyTargets.isEmpty { second.append(.copyTo) }
        second.append(row.archived ? .unarchive : .archive)
        if selectable { second.append(selected ? .deselect : .select) }
        var groups = [first, second]
        if canArrange { groups.append([.moveUp, .moveDown]) }
        groups.append([.trash])
        return groups
    }

    public func title(of action: RowAction) -> String {
        switch action {
        case .open: "Open"
        case .openInNewTab: "Open in new tab"
        case .star: "Bookmark"
        case .unstar: "Remove bookmark"
        case .move: "Move to folder…"
        case .duplicate: "Duplicate"
        case .copyTo: PlaceItems.label
        case .archive: "Archive"
        case .unarchive: "Unarchive"
        case .select: "Select"
        case .deselect: "Deselect"
        case .moveUp: "Move up"
        case .moveDown: "Move down"
        case .trash: "Move to Trash"
        case .restore: "Restore"
        case .deleteForever: "Delete permanently…"
        case .useTemplate: "New page from template"
        case .editTemplate: "Edit template"
        }
    }

    public func symbol(of action: RowAction) -> String {
        switch action {
        case .open, .editTemplate: "arrow.up.forward.square"
        case .openInNewTab: "plus.rectangle.on.rectangle"
        case .star: FoleviGlyph.name(.bookmark)
        case .unstar: FoleviGlyph.name(.bookmarkOff)
        case .move: "folder"
        case .duplicate: "plus.square.on.square"
        case .copyTo: "square.on.square.dashed"
        case .archive: "archivebox"
        case .unarchive: "tray.and.arrow.up"
        case .select, .deselect: "checkmark.circle"
        case .moveUp: "arrow.up"
        case .moveDown: "arrow.down"
        case .trash, .deleteForever: "trash"
        case .restore: "arrow.uturn.backward"
        case .useTemplate: "doc.badge.plus"
        }
    }

    public func isDestructive(_ action: RowAction) -> Bool { action == .trash || action == .deleteForever }

    /// Runs a row action. Opening is the screen's job (it knows the card's frame); everything else is here.
    public func run(_ action: RowAction, on row: NoteRow) async {
        let ids = [row.id]
        switch action {
        case .open, .openInNewTab, .editTemplate: break
        case .star: await actions.star(ids, true)
        case .unstar: await actions.star(ids, false)
        case .move: moving = ids
        case .duplicate: await actions.duplicate(row.id)
        case .copyTo: copying = PlaceItems(notes: ids, noteTitle: row.title, canMove: canEdit)
        case .archive: await actions.archive(ids, true)
        case .unarchive: await actions.archive(ids, false, leavesList: kind.view == .archive)
        case .select:
            selecting = true
            selection.insert(row.id)
        case .deselect: selection.remove(row.id)
        case .moveUp: await nudge(row.id, -1)
        case .moveDown: await nudge(row.id, 1)
        case .trash: await actions.trash(ids)
        case .restore: await actions.restore(ids)
        case .deleteForever: confirmation = .deleteForever(ids)
        case .useTemplate: _ = await actions.create(folderId: nil, templateId: row.id, title: row.title)
        }
    }

    // MARK: Swipes (list rows): right to star, left to trash, archive or move; Trash: restore, delete.

    public func leadingSwipes(_ row: NoteRow) -> [RowAction] {
        if isTrash { return [.restore] }
        if row.kind == "template" { return [] }
        return [actions.isStarred(row) ? .unstar : .star]
    }

    public func trailingSwipes(_ row: NoteRow) -> [RowAction] {
        if isTrash { return [.deleteForever] }
        var out: [RowAction] = [.trash, row.archived ? .unarchive : .archive]
        if canEdit && row.kind != "template" { out.append(.move) }
        return out
    }

    // MARK: Select mode

    public var selectedIds: [String] {
        // In list order, so moves and Undo keep it (the selected notes only: a folder's page selects its folders too).
        let order = store.state.order
        let picked = order.filter { selection.contains($0) }
        return picked + selection.subtracting(picked).subtracting(subfolders.map(\.id)).sorted()
    }

    /// The selected folders (a folder's page), in the order they show.
    public var selectedFolderIds: [String] { subfolders.map(\.id).filter { selection.contains($0) } }

    /// Everything that can be selected here, as shown: a folder's subfolders first, then the loaded notes.
    public var selectableOrder: [String] {
        guard selectable else { return [] }
        return subfolders.map(\.id) + slots.compactMap(\.row?.id)
    }

    /// A ⌘-click (`range` false) or ⇧-click (`range` true) on an item.
    public func select(_ id: String, range: Bool) {
        var s = ListSelection(picked: selection, anchor: selectionAnchor)
        if range { s.extend(to: id, in: selectableOrder) } else { s.toggle(id) }
        selection = s.picked
        selectionAnchor = s.anchor
    }

    /// ⌘A: every item shown.
    public func selectAll() {
        selection = Set(selectableOrder)
        selectionAnchor = selectableOrder.first
    }

    /// "1 folder and 3 notes" (a right-click menu's name).
    public var selectionNoun: String { ListSelection.noun(notes: selectedIds.count, folders: selectedFolderIds.count) }

    public var allSelected: Bool {
        let shown = slots.compactMap(\.row?.id)
        return !shown.isEmpty && shown.allSatisfy { selection.contains($0) }
    }

    public func toggleSelectAll() {
        if allSelected { selection.removeAll() } else { selection = Set(slots.compactMap(\.row?.id)) }
    }

    public func toggle(_ id: String) {
        if selection.contains(id) { selection.remove(id) } else { selection.insert(id) }
        selectionAnchor = id
    }

    /// The selection bar's actions on the iPhone: no tabs, and Add tag as the web's phone bar has it.
    public var bulkActions: [BulkAction] { bulkActions(tabs: false, tags: true) }

    /// The selection bar's actions: only those every selected item can take (ListSelection.actions). `tabs`: there's
    /// a tab strip to open tabs in (the Mac and iPad); `tags`: Add tag is offered.
    public func bulkActions(tabs: Bool, tags: Bool = false) -> [BulkAction] {
        let rows = loadedRows.filter { selection.contains($0.id) }
        var items = rows.map { SelectedItem(.note, starred: actions.isStarred($0), archived: $0.archived, template: $0.kind == "template") }
        items += selectedFolderIds.map { _ in SelectedItem.folder }
        // (Notes selected but not loaded yet count as plain notes.)
        let unloaded = selectedIds.count - rows.count
        if unloaded > 0 { items += Array(repeating: SelectedItem(.note), count: unloaded) }
        // (Select mode with nothing picked yet, the iPhone's: the bar shows what notes take.)
        if items.isEmpty { items = [SelectedItem(.note)] }
        return ListSelection.actions(items, trash: isTrash, canEdit: canEdit, canCopy: !copyTargets.isEmpty, tabs: tabs, tags: tags)
    }

    /// The tags Add tag offers: the space's, in the sidebar's order.
    public var tagChoices: [TagRow] { tree.value?.tags ?? [] }

    /// Add tag picked `tag` for `notes` (useSelectionActions addTag): each note that hasn't it gets it, then one
    /// toast ("Tagged 2 notes #travel", or "Already tagged #travel").
    public func addTag(_ tag: TagRow, to notes: [TagTarget]) async {
        tagging = nil
        let picked = notes.filter { !$0.tagIds.contains(tag.id) }
        guard !picked.isEmpty else {
            actions.feedback.toast(ScreenToast("Already tagged #\(tag.name)"))
            return
        }
        do {
            let r = try await client.command(.graphTag(notes: picked.map { GraphTagNote(id: $0.id, tagIds: $0.tagIds) }, tagId: tag.id))
            actions.feedback.toast(ScreenToast(r.tagged > 0 ? "Tagged \(ListSelection.noun(notes: r.tagged, folders: 0)) #\(tag.name)" : "Already tagged #\(tag.name)", tone: .success))
        } catch {
            actions.feedback.toast(ScreenToast(ScreenErrors.message(error), tone: .error))
        }
    }

    public var selectionStatus: String {
        selection.isEmpty ? "Select notes" : "\(selection.count.formatted()) selected"
    }

    public func runBulk(_ action: BulkAction, copyTo space: SpaceInfo? = nil) async {
        let ids = selectedIds
        let folders = selectedFolderIds
        guard !ids.isEmpty || !folders.isEmpty else { return }
        switch action {
        case .openTabs:
            // The host opens the tabs (it has the tab strip): see the Mac's WebSelectionBar.
            return
        case .color:
            coloring = folders
            return
        case .deleteFolders:
            confirmation = .deleteFolders(folders)
            return
        case .move:
            moving = ids
            return
        case .copy:
            let named = Dictionary(subfolders.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
            copying = PlaceItems(notes: ids, folders: folders.map { .init(id: $0, name: named[$0] ?? "Folder") }, noteTitle: loadedRows.first { $0.id == ids.first }?.title, canMove: canEdit)
            return
        case .tags:
            // (Notes picked but not loaded yet have no tags known: they're tagged as having none.)
            let rows = Dictionary(loadedRows.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            tagging = ids.map { TagTarget(id: $0, tagIds: rows[$0]?.tags.map(\.id) ?? []) }
            return
        case .star: await actions.star(ids, true)
        case .unstar: await actions.star(ids, false)
        case .archive: await actions.archive(ids, true)
        case .unarchive: await actions.archive(ids, false, leavesList: kind.view == .archive)
        case .trash: await actions.trash(ids)
        case .restore: await actions.restore(ids)
        case .deleteForever:
            confirmation = .deleteForever(ids)
            return
        }
        selecting = false
    }

    /// The move sheet picked a folder.
    public func move(_ ids: [String], to target: FolderTarget) async {
        moving = nil
        var from: [String: String?] = [:]
        for row in store.rows where ids.contains(row.id) { from[row.id] = row.folder?.id }
        let leaves = (kind.view == .folder && target.id != kind.folderId) || (kind.view == .unsorted && target.id != nil)
        selecting = false
        await actions.move(ids, to: target, from: from, leavesList: leaves)
    }

    /// Moves the selection's notes and folders into `target` (nil: notes to Drafts, folders to the top level): one
    /// toast with one Undo for all of it.
    public func moveItems(notes ids: [String], folders: [String], to target: FolderTarget) async {
        moving = nil
        selecting = false
        selection.removeAll()
        var from: [String: String?] = [:]
        for row in store.rows where ids.contains(row.id) { from[row.id] = row.folder?.id }
        let notes = ids.map { id in NoteRef(id: id, title: "", folderId: from[id] ?? nil) }
        let refs = folders.map { FolderRef(id: $0, name: "", parentId: kind.folderId) }
        let leaves = (kind.view == .folder && target.id != kind.folderId) || (kind.view == .unsorted && target.id != nil)
        await FolderDrops.dropItems([NoteDragItem(notes: notes, folders: refs)], into: target, links: folderLinks, actions: actions, leavesList: leaves)
    }

    public func confirm(_ c: ListConfirmation) async {
        confirmation = nil
        switch c {
        case .deleteFolders(let ids):
            selection.removeAll()
            for id in ids { await actions.deleteFolder(id, quietly: true) }
            actions.feedback.toast(ScreenToast(ids.count == 1 ? "Folder deleted" : "Deleted \(ListSelection.noun(notes: 0, folders: ids.count))", tone: .success))
        case .deleteForever(let ids):
            selecting = false
            await actions.deleteForever(ids)
        case .emptyTrash:
            await actions.emptyTrash()
        }
    }

    public func confirmationText(_ c: ListConfirmation) -> (title: String, message: String, button: String) {
        switch c {
        case .deleteForever(let ids):
            return (ids.count == 1 ? "Delete permanently?" : "Delete \(notesText(ids.count)) permanently?",
                    "They’ll be deleted for everyone, with their nested pages, attachments and version history. This can’t be undone. Notes you don’t have permission to delete stay in Trash.",
                    "Delete permanently")
        case .deleteFolders(let ids):
            let name = ids.count == 1 ? subfolders.first { $0.id == ids[0] }.map { "“\($0.name)”" } : nil
            return ("Delete \(name ?? ListSelection.noun(notes: 0, folders: ids.count))?",
                    "The folders are removed. Their notes are kept and move to Drafts; folders inside them move up a level, with everything inside.",
                    "Delete folders")
        case .emptyTrash:
            return ("Empty Trash?", Self.emptyTrashText(trashSummary?.value), "Delete permanently")
        }
    }

    static func emptyTrashText(_ s: TrashSummaryValue?) -> String {
        guard let s else { return "Counting the notes in Trash…" }
        let kept = s.total - s.deletable
        return "\(s.deletable.formatted())\(s.more ? "+" : "") \(s.deletable == 1 && !s.more ? "note" : "notes") will be permanently deleted, including attachments and version history. This can’t be undone."
            + (kept > 0 ? " \(kept.formatted()) you don’t have permission to delete will stay in Trash." : "")
    }

    // MARK: Manual order

    private func nudge(_ id: String, _ delta: Int) async {
        let order = store.state.order
        guard let i = order.firstIndex(of: id) else { return }
        let j = i + delta
        guard j >= 0, j < order.count else { return }
        var next = order
        next.remove(at: i)
        next.insert(id, at: j)
        await actions.reorder(id, after: j > 0 ? next[j - 1] : nil, view: kind.view, folderId: kind.folderId)
    }

    /// A drag in manual order moved rows (positions in `slots`) to `destination`.
    public func reorder(from source: IndexSet, to destination: Int) async {
        let ids = slots.map(\.id)
        guard let first = source.first, first < ids.count else { return }
        var next = ids
        let moved = source.map { ids[$0] }
        for i in source.sorted(by: >) { next.remove(at: i) }
        let insertAt = destination - source.filter { $0 < destination }.count
        next.insert(contentsOf: moved, at: max(0, min(insertAt, next.count)))
        for id in moved where !id.hasPrefix("#") {
            guard let at = next.firstIndex(of: id) else { continue }
            await actions.reorder(id, after: at > 0 ? next[at - 1] : nil, view: kind.view, folderId: kind.folderId)
        }
    }

    /// Rearranging finished in another sort: the notes in the order they were left (`ids`, the loaded ones) become
    /// the manual order, top down, and the list switches to it, so nothing moves.
    public func adoptOrder(_ ids: [String]) async {
        var after: String?
        for id in ids where !id.hasPrefix("#") {
            await actions.reorder(id, after: after, view: kind.view, folderId: kind.folderId)
            after = id
        }
        sort = .manual
    }

    // MARK: The screen's "…" menu

    public enum ScreenAction: Hashable, Sendable { case newNote, newFolderInside, newTemplate, generateTemplate, emptyTrash, refresh }

    public var screenActions: [ScreenAction] {
        var out: [ScreenAction] = []
        if kind.view == .folder && canEdit {
            out.append(.newNote)
            if let id = kind.folderId, FolderRules.canNest(folderLinks, in: id) { out.append(.newFolderInside) }
        }
        if kind.view == .all && canEdit { out.append(.newNote) }
        if kind.view == .templates && canEdit {
            out.append(.newTemplate)
            if session.value?.capabilities.ai == true && session.value?.online != false { out.append(.generateTemplate) }
        }
        if isTrash && total > 0 { out.append(.emptyTrash) }
        return out
    }

    // MARK: Empty states (the web's EMPTY table)

    public var empty: (symbol: String, title: String, message: String) {
        switch kind.view {
        case .all: ("doc.on.doc", "Nothing here yet", "Starting a document takes one keystroke.")
        case .starred: (FoleviGlyph.name(.bookmark), "No bookmarks yet", "Bookmark a note to keep it close at hand.")
        case .archive: ("archivebox", "Archive is empty", "Archived notes stay here, out of your lists.")
        case .trash: ("trash", "Trash is empty", "Deleted notes stay here for 30 days.")
        case .templates: ("rectangle.on.rectangle", "No templates of your own yet", (builtIns?.value?.templates.isEmpty == false) ? "Save any note as a template from its menu, or start from a built-in one above." : "Save any document as a template from its menu.")
        case .unsorted: ("tray", "No drafts", "Every note is in a folder.")
        case .folder:
            subfolders.isEmpty
                ? ("folder", "This folder is empty", "Start a document here, or move one in with Move to folder.")
                : ("folder", "No notes directly in this folder yet", "The folders above hold the rest.")
        case .tag: ("number", "No documents carry this tag yet", "Add tags to a document from its Info panel.")
        }
    }

    public var emptyOffersNewNote: Bool { (kind.view == .all || kind.view == .folder) && canEdit }

    public var filterEmptyTitle: String { "No notes match “\(filter.trimmingCharacters(in: .whitespacesAndNewlines))”" }

    /// The Templates page's count (the web's lib/format templatesCountText): the built-in gallery and your own
    /// templates apart, so an empty "Your templates" doesn't read as "0 templates" over a gallery of 26.
    nonisolated public static func templatesCountText(builtIn: Int, custom: Int) -> String {
        let own = "\(custom) custom \(custom == 1 ? "template" : "templates")"
        return builtIn > 0 ? "\(builtIn) built-in · \(own)" : own
    }
}
