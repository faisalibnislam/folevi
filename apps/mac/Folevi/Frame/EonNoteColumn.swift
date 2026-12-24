// Three-pane Columns mode (docs/NOTE_COLUMNS.md, web lib/app/noteColumns.ts & components/views/NoteColumns.tsx):
// Keeps the open note beside a grouped scrollable list of notes in its current list (All notes, Drafts, Bookmarks,
// Archive, Trash, Folders, Folder, Tag, or Shared with me). Templates open on their own page outside Columns mode.
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

// MARK: - List Identification

public enum EonColumnsListKind: Hashable, Sendable {
    case all
    case drafts
    case starred
    case archive
    case trash
    case folder(String)
    case folders
    case tag(String)
    case shared

    /// Maps a `FrameRoute` to a column list kind, or `nil` for non-list/template routes.
    public init?(route: FrameRoute) {
        switch route {
        case .notes(.all): self = .all
        case .notes(.unsorted): self = .drafts
        case .notes(.starred): self = .starred
        case .notes(.archive): self = .archive
        case .notes(.trash): self = .trash
        case .notes(.templates): return nil
        case .folder(let id): self = .folder(id)
        case .tag(let id): self = .tag(id)
        case .shared: self = .shared
        case .web(let path):
            let clean = path.split(separator: "?").first.map(String.init) ?? path
            if clean == "/folders" { self = .folders } else { return nil }
        default:
            return nil
        }
    }

    /// Maps an arbitrary list path string (such as `?list=` query values) to a column list kind.
    public init?(listPath: String) {
        self.init(route: FrameRoute(path: listPath))
    }

    public var route: FrameRoute {
        switch self {
        case .all: .notes(.all)
        case .drafts: .notes(.unsorted)
        case .starred: .notes(.starred)
        case .archive: .notes(.archive)
        case .trash: .notes(.trash)
        case .folder(let id): .folder(id)
        case .folders: .web("/folders")
        case .tag(let id): .tag(id)
        case .shared: .shared
        }
    }

    public var listPath: String {
        switch self {
        case .all: "/notes"
        case .drafts: "/unsorted"
        case .starred: "/starred"
        case .archive: "/archive"
        case .trash: "/trash"
        case .folder(let id): "/folders/\(id)"
        case .folders: "/folders"
        case .tag(let id): "/tags/\(id)"
        case .shared: "/shared"
        }
    }

    /// Underlying `NotesListKind` used by `NotesListModel` (returns `.all` for `.folders` and `nil` for `.shared`).
    public var notesListKind: NotesListKind? {
        switch self {
        case .all: NotesListKind(.all)
        case .drafts: NotesListKind(.unsorted)
        case .starred: NotesListKind(.starred)
        case .archive: NotesListKind(.archive)
        case .trash: NotesListKind(.trash)
        case .folder(let id): NotesListKind.folder(id)
        case .folders: NotesListKind(.all)
        case .tag(let id): NotesListKind.tag(id)
        case .shared: nil
        }
    }

    public var folderId: String? {
        if case .folder(let id) = self { return id }
        return nil
    }

    public var tagId: String? {
        if case .tag(let id) = self { return id }
        return nil
    }

    public var hidesPinnedGroup: Bool {
        self == .starred
    }

    public var isTrash: Bool {
        self == .trash
    }

    public var symbol: String {
        switch self {
        case .all: "doc.on.doc"
        case .drafts: "tray"
        case .starred: "bookmark"
        case .archive: "archivebox"
        case .trash: "trash"
        case .folder: "folder"
        case .folders: "folder.fill"
        case .tag: "number"
        case .shared: "person.2"
        }
    }
}

// MARK: - Pure Column Logic (mirrors apps/web/src/lib/app/noteColumns.ts)

public struct EonColumnGroup<Item>: Identifiable {
    public let key: String
    public let title: String
    public let items: [Item]
    public var id: String { key }
}

public enum EonColumnsLogic {
    public static let columnMinWidth: CGFloat = 240
    public static let columnMaxWidth: CGFloat = 480
    public static let columnDefaultWidth: CGFloat = 300
    public static let maxRememberedLists = 200
    private static let minEditorRoom: CGFloat = 360

    public static func clampColumnWidth(_ width: CGFloat, availableWidth: CGFloat) -> CGFloat {
        let cap = min(columnMaxWidth, max(columnMinWidth, availableWidth - minEditorRoom))
        return min(cap, max(columnMinWidth, round(width)))
    }

    /// The list a note opened on its own shows in (docs/NOTE_COLUMNS.md): Trash or Archive while it's there, a note
    /// shared with you in Shared with me, else its folder, else Drafts.
    public static func listForNote(_ meta: NoteMeta) -> EonColumnsListKind {
        if meta.space == nil { return .shared }
        if meta.inTrash { return .trash }
        if meta.archived { return .archive }
        if let folderId = meta.folder?.id { return .folder(folderId) }
        return .drafts
    }

    /// Whether a note is one of a list's, by its own details; nil when they can't say (tags).
    public static func belongs(_ meta: NoteMeta, in kind: EonColumnsListKind) -> Bool? {
        let kept = meta.space != nil && !meta.inTrash && !meta.archived
        return switch kind {
        case .all: kept
        case .drafts: kept && meta.folder == nil
        case .starred: kept && meta.starred
        case .archive: meta.space != nil && meta.archived && !meta.inTrash
        case .trash: meta.space != nil && meta.inTrash
        case .folder(let id): kept && meta.folder?.id == id
        case .folders: kept && meta.folder != nil
        case .shared: meta.space == nil
        case .tag: nil
        }
    }

    /// The column to change to for a note opened from somewhere else (Search, Home, a link), or nil to keep the one
    /// that's open. `shown`: the column has its row. `complete`: every row of the column is loaded, so a missing row
    /// means a missing note. `current` nil: the open column was only a guess.
    public static func columnToShow(_ meta: NoteMeta, in current: EonColumnsListKind?, shown: Bool, complete: Bool) -> EonColumnsListKind? {
        guard meta.kind != "template" else { return nil }
        guard let current else { return listForNote(meta) }
        if shown || (belongs(meta, in: current) ?? !complete) { return nil }
        let own = listForNote(meta)
        return own == current ? nil : own
    }

    public static func dateGroup(
        timestampMs: Double,
        now: Date = Date(),
        calendar: Calendar = .current
    ) -> String {
        let date = Date(timeIntervalSince1970: timestampMs / 1000)
        let startToday = calendar.startOfDay(for: now)
        let startDate = calendar.startOfDay(for: date)
        let days = calendar.dateComponents([.day], from: startDate, to: startToday).day ?? 0
        if days <= 0 { return "Today" }
        if days == 1 { return "Yesterday" }
        if days <= 7 { return "Previous 7 days" }
        if days <= 30 { return "Previous 30 days" }
        let sameYear = calendar.component(.year, from: date) == calendar.component(.year, from: now)
        let formatter = DateFormatter()
        formatter.locale = .autoupdatingCurrent
        formatter.calendar = calendar
        formatter.dateFormat = sameYear ? "MMMM" : "MMMM yyyy"
        return formatter.string(from: date)
    }

    public static func groupNotes<Item>(
        _ items: [Item],
        isStarred: (Item) -> Bool,
        timestampMs: (Item) -> Double,
        includePinned: Bool,
        byDate: Bool = true,
        now: Date = Date(),
        calendar: Calendar = .current
    ) -> [EonColumnGroup<Item>] {
        var pinned: [Item] = []
        var rest: [Item] = []
        pinned.reserveCapacity(items.count)
        rest.reserveCapacity(items.count)
        for item in items {
            if includePinned && isStarred(item) {
                pinned.append(item)
            } else {
                rest.append(item)
            }
        }

        var groups: [EonColumnGroup<Item>] = []
        if !pinned.isEmpty {
            groups.append(EonColumnGroup(key: "__pinned__", title: "Pinned", items: pinned))
        }

        // Manual and Title order are one list, as sorted: dates would shuffle it.
        guard byDate else {
            if !rest.isEmpty { groups.append(EonColumnGroup(key: "__notes__", title: pinned.isEmpty ? "" : "Notes", items: rest)) }
            return groups
        }

        var byLabel: [String: [Item]] = [:]
        var labelOrder: [String] = []
        for item in rest {
            let label = dateGroup(timestampMs: timestampMs(item), now: now, calendar: calendar)
            if byLabel[label] == nil {
                labelOrder.append(label)
            }
            byLabel[label, default: []].append(item)
        }
        for label in labelOrder {
            if let bucket = byLabel[label] {
                groups.append(EonColumnGroup(key: label, title: label, items: bucket))
            }
        }
        return groups
    }

    /// Rows dropped above or below `target`: each moved note and the one it now follows (nil: it's first), in the
    /// order to send them. Nothing when the drop changes nothing.
    public static func arrangeSteps(moving: [String], target: String, below: Bool, order: [String]) -> [(id: String, after: String?)] {
        let held = Set(moving)
        let moved = order.filter { held.contains($0) }
        var rest = order.filter { !held.contains($0) }
        guard !moved.isEmpty, let at = rest.firstIndex(of: target) else { return [] }
        rest.insert(contentsOf: moved, at: below ? at + 1 : at)
        guard rest != order else { return [] }
        return moved.map { id in
            let i = rest.firstIndex(of: id)!
            return (id, i > 0 ? rest[i - 1] : nil)
        }
    }

    public static func pickNote(
        orderedIds: [String],
        currentId: String?,
        rememberedId: String?
    ) -> String? {
        guard !orderedIds.isEmpty else { return nil }
        if let currentId, orderedIds.contains(currentId) { return currentId }
        if let rememberedId, orderedIds.contains(rememberedId) { return rememberedId }
        return orderedIds.first
    }

    /// The note a column should show: the open one always stays, even when its row isn't in the column (an older note
    /// the list hasn't loaded, or one opened from Search). The column only picks when no note is open.
    public static func noteToShow(
        openId: String?,
        orderedIds: [String],
        rememberedId: String?
    ) -> String? {
        openId ?? pickNote(orderedIds: orderedIds, currentId: nil, rememberedId: rememberedId)
    }

    public static func noteAfterLeaving(leavingId: String, orderedIds: [String]) -> String? {
        guard let index = orderedIds.firstIndex(of: leavingId) else {
            return orderedIds.first
        }
        if index + 1 < orderedIds.count {
            return orderedIds[index + 1]
        }
        if index > 0 {
            return orderedIds[index - 1]
        }
        return nil
    }

    public static func stepNote(
        currentId: String?,
        orderedIds: [String],
        delta: Int
    ) -> String? {
        guard !orderedIds.isEmpty, delta != 0 else { return nil }
        guard let currentId, let idx = orderedIds.firstIndex(of: currentId) else {
            return delta > 0 ? orderedIds.first : orderedIds.last
        }
        let target = max(0, min(orderedIds.count - 1, idx + delta))
        guard target != idx else { return nil }
        return orderedIds[target]
    }

    public static func rememberNote(
        listPath: String,
        noteId: String,
        existing: [String: String]
    ) -> [String: String] {
        var next = existing
        next[listPath] = noteId
        if next.count > maxRememberedLists {
            let extra = next.count - maxRememberedLists
            for key in next.keys.sorted().prefix(extra) where key != listPath {
                next.removeValue(forKey: key)
            }
        }
        return next
    }
}

// MARK: - Preferences

public enum EonColumnsPreferences {
    public static let enabledKey = "folevi.noteColumns"
    public static let widthKey = "folevi.noteColumns.width"
    public static let lastNotesKey = "folevi.noteColumns.last"
    public static let changedNotification = Notification.Name("com.folevi.noteColumnsChanged")

    public static func isEnabled(defaults: UserDefaults? = nil) -> Bool {
        (defaults ?? Paths.defaults).bool(forKey: enabledKey)
    }

    public static func setEnabled(_ enabled: Bool, defaults: UserDefaults? = nil) {
        let store = defaults ?? Paths.defaults
        let prev = store.bool(forKey: enabledKey)
        store.set(enabled, forKey: enabledKey)
        if prev != enabled {
            NotificationCenter.default.post(name: changedNotification, object: nil)
        }
    }

    public static func toggle(defaults: UserDefaults? = nil) -> Bool {
        let next = !isEnabled(defaults: defaults)
        setEnabled(next, defaults: defaults)
        return next
    }

    public static func savedWidth(defaults: UserDefaults? = nil) -> CGFloat {
        let raw = (defaults ?? Paths.defaults).double(forKey: widthKey)
        return raw >= Double(EonColumnsLogic.columnMinWidth)
            ? CGFloat(raw)
            : EonColumnsLogic.columnDefaultWidth
    }

    public static func saveWidth(_ width: CGFloat, defaults: UserDefaults? = nil) {
        (defaults ?? Paths.defaults).set(Double(round(width)), forKey: widthKey)
    }

    public static func lastNotes(defaults: UserDefaults? = nil) -> [String: String] {
        guard let raw = (defaults ?? Paths.defaults).dictionary(forKey: lastNotesKey) as? [String: String] else {
            return [:]
        }
        return raw
    }

    public static func rememberedNote(for list: EonColumnsListKind, defaults: UserDefaults? = nil) -> String? {
        lastNotes(defaults: defaults)[list.listPath]
    }

    public static func rememberNote(
        _ noteId: String,
        for list: EonColumnsListKind,
        defaults: UserDefaults? = nil
    ) {
        let store = defaults ?? Paths.defaults
        let updated = EonColumnsLogic.rememberNote(
            listPath: list.listPath,
            noteId: noteId,
            existing: lastNotes(defaults: store)
        )
        store.set(updated, forKey: lastNotesKey)
    }
}

// MARK: - Column Model

public struct EonColumnRowItem: Identifiable, Hashable {
    public let id: String
    public let title: String
    public let icon: String?
    public let excerpt: String
    public let timestampMs: Double
    public let folderChip: FolderChip?
    public let starred: Bool
    public let encrypted: Bool
    public let archived: Bool
    public let inTrash: Bool
    public let sharedBy: String?
    public let noteRow: NoteRow?
    /// Changed here and not on the server yet.
    public var waiting = false
    /// In Trash: when it was deleted.
    public var deletedAtMs: Double?

    public var isTemplate: Bool {
        noteRow?.kind == "template"
    }
}

@MainActor
@Observable
public final class EonNoteColumnModel {
    public let kind: EonColumnsListKind
    public let frame: FrameModel
    public let notesModel: NotesListModel?
    public var sharedStore: ValueStore<SharedValue>?
    public var sharedFoldersStore: ValueStore<SharedFoldersValue>?

    public var sharedFilter = ""
    public var onSelectNote: (@MainActor (String) -> Void)?
    public var onEmptyColumn: (@MainActor () -> Void)?

    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var activeSlotIndices: Set<Int> = []
    /// The column's order the last time the open note was in it (moveOnIfNoteLeft).
    @ObservationIgnored private var idsWithOpenNote: [String] = []

    public init(
        kind: EonColumnsListKind,
        frame: FrameModel,
        defaults: UserDefaults? = nil
    ) {
        let resolvedDefaults = defaults ?? Paths.defaults
        self.kind = kind
        self.frame = frame
        self.defaults = resolvedDefaults

        if let listKind = kind.notesListKind {
            let feedback = ScreenFeedback(
                toast: { t in
                    let tone: FrameToast.Tone = switch t.tone {
                    case .info: .info
                    case .success: .success
                    case .error: .error
                    }
                    frame.toast(t.message, tone: tone, actionTitle: t.actionTitle, action: t.action)
                },
                copy: { text in
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(text, forType: .string)
                }
            )
            let list = NotesListModel(
                client: frame.client,
                kind: listKind,
                feedback: feedback,
                defaults: resolvedDefaults
            )
            list.presentMove = { [weak list, weak frame] (ids: [String]) in
                guard let frame else { return }
                let rows = list?.loadedRows.filter { ids.contains($0.id) } ?? []
                let folders = Set(rows.map { $0.folder?.id })
                EonDialogs.moveNotes(
                    frame,
                    ids: ids,
                    title: ids.count == 1 ? rows.first?.title : nil,
                    currentFolderId: rows.count == ids.count && folders.count == 1 ? .some(folders.first!) : nil
                )
            }
            FrameDialogs.presentTagsAndTrash(list, in: frame)
            list.presentCopy = { [weak list, weak frame] (items: PlaceItems) in
                guard let list, let frame else { return }
                FrameDialogs.moveOrCopy(frame, items, spaces: list.copyTargets, actions: list.actions) { list.selecting = false }
            }
            self.notesModel = list
            self.sharedStore = nil
            list.setVisible(true)
        } else {
            self.notesModel = nil
            self.sharedStore = frame.client.watch(.sharedList, snapshotKey: "shared.list")
            self.sharedFoldersStore = frame.client.watch(.sharedFolders)
        }
    }

    public func tearDown() {
        notesModel?.setVisible(false)
        notesModel?.store.cancel()
        notesModel?.tree.cancel()
        sharedStore?.cancel()
        sharedFoldersStore?.cancel()
    }

    /// Shared with me: the folders people shared, above the pages.
    public var sharedFolders: [SharedFolderRow] {
        let rows = sharedFoldersStore?.value?.rows ?? []
        let q = filterQuery.lowercased()
        return q.isEmpty ? rows : rows.filter { $0.name.lowercased().contains(q) }
    }

    /// Notes can be dragged into an order here, or moved up and down.
    public var canArrange: Bool { (notesModel?.canArrange ?? false) && filterQuery.isEmpty }

    /// A drag dropped `ids` above or below `target`.
    public func arrange(_ ids: [String], at target: String, below: Bool) async {
        guard canArrange, let list = notesModel else { return }
        for step in EonColumnsLogic.arrangeSteps(moving: ids, target: target, below: below, order: list.loadedRows.map(\.id)) {
            await list.actions.reorder(step.id, after: step.after, view: list.kind.view, folderId: list.kind.folderId)
        }
    }

    public var canSelectAll: Bool { notesModel?.selectable == true && !orderedIds.isEmpty }
    public var allSelected: Bool { !orderedIds.isEmpty && orderedIds.allSatisfy { notesModel?.selection.contains($0) == true } }
    /// Every note shown (not a folder's subfolders: the column has notes only).
    public func selectAll() {
        guard canSelectAll else { return }
        notesModel?.selection = Set(orderedIds)
        notesModel?.selectionAnchor = orderedIds.first
    }

    /// What the selection can do. (No tab strip in Columns, so no Open in new tabs.)
    public var bulkActions: [BulkAction] { notesModel?.bulkActions(tabs: false, tags: true) ?? [] }

    public func runBulk(_ action: BulkAction) {
        guard let list = notesModel else { return }
        let selected = list.selection
        let open = frame.route.noteId
        let leaves = action == .trash || action == .restore || (action == .archive && kind != .archive) || (action == .unarchive && kind == .archive) || (action == .unstar && kind == .starred)
        let neighbor = leaves ? open.flatMap { id in
            selected.contains(id) ? EonColumnsLogic.noteAfterLeaving(leavingId: id, orderedIds: orderedIds.filter { !selected.contains($0) || $0 == id }) : nil
        } : nil
        Task {
            await list.runBulk(action)
            if let neighbor { openNote(neighbor) }
        }
    }

    public var title: String {
        switch kind {
        case .folders: return "Folders"
        case .shared: return "Shared with me"
        default: return notesModel?.title ?? "Notes"
        }
    }

    public var isLoading: Bool {
        if let notesModel {
            return notesModel.isLoading
        }
        return sharedStore?.value == nil && sharedStore?.status == .loading
    }

    public var canCreateNote: Bool {
        guard let notesModel else { return false }
        switch kind {
        case .all, .drafts, .folder, .folders: return notesModel.canEdit
        default: return false
        }
    }

    public var filterBinding: Binding<String> {
        if let notesModel {
            return Binding(
                get: { notesModel.filter },
                set: { notesModel.filter = $0 }
            )
        }
        return Binding(
            get: { self.sharedFilter },
            set: { self.sharedFilter = $0 }
        )
    }

    public var filterQuery: String {
        (notesModel?.filter ?? sharedFilter).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    public var items: [EonColumnRowItem] {
        if let notesModel {
            let slots = notesModel.slots
            var out: [EonColumnRowItem] = []
            out.reserveCapacity(min(slots.count, 500))
            for slot in slots {
                guard let row = slot.row else { continue }
                if kind == .folders && row.folder == nil { continue }
                out.append(EonColumnRowItem(
                    id: row.id,
                    title: row.title.isEmpty ? "Untitled" : row.title,
                    icon: row.icon,
                    excerpt: row.excerpt,
                    timestampMs: kind == .trash ? row.deletedAt ?? row.updatedAt : notesModel.sort == .created ? row.createdAt : row.updatedAt,
                    folderChip: row.folder,
                    starred: notesModel.isStarred(row),
                    encrypted: row.encrypted,
                    archived: row.archived,
                    inTrash: row.inTrash,
                    sharedBy: nil,
                    noteRow: row,
                    waiting: row.sync != .saved,
                    deletedAtMs: kind == .trash ? row.deletedAt : nil
                ))
            }
            return out
        }

        let sharedRows = sharedStore?.value?.rows ?? []
        let query = sharedFilter.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let filtered = query.isEmpty
            ? sharedRows
            : sharedRows.filter {
                $0.title.lowercased().contains(query) || $0.excerpt.lowercased().contains(query)
            }
        return filtered.map { row in
            EonColumnRowItem(
                id: row.id,
                title: row.title.isEmpty ? "Untitled" : row.title,
                icon: row.icon,
                excerpt: row.excerpt,
                timestampMs: row.updatedAt,
                folderChip: nil,
                starred: false,
                encrypted: row.encrypted,
                archived: false,
                inTrash: false,
                sharedBy: row.ownerName ?? row.sharedBy,
                noteRow: nil
            )
        }
    }

    public var groups: [EonColumnGroup<EonColumnRowItem>] {
        EonColumnsLogic.groupNotes(
            items,
            isStarred: \.starred,
            timestampMs: \.timestampMs,
            includePinned: !kind.hidesPinnedGroup,
            byDate: notesModel.map { $0.sort == .updated || $0.sort == .created } ?? true
        )
    }

    public var orderedIds: [String] {
        groups.flatMap { $0.items.map(\.id) }
    }

    public var totalCount: Int {
        if kind == .shared { return items.count + sharedFolders.count }
        if kind == .folders || !filterQuery.isEmpty {
            return items.count
        }
        return notesModel?.total ?? items.count
    }

    public var emptyCopy: (symbol: String, title: String, message: String) {
        if !filterQuery.isEmpty {
            return ("magnifyingglass", "No notes match \"\(filterQuery)\"", "Try a different keyword or clear the filter.")
        }
        switch kind {
        case .folders:
            return ("folder", "No notes in folders yet", "Notes placed in a folder appear here.")
        case .shared:
            return ("person.2", "Nothing shared with you yet", "Notes someone shares with you appear here.")
        default:
            if let e = notesModel?.empty {
                return e
            }
            return ("doc.on.doc", "Nothing here yet", "Starting a document takes one keystroke.")
        }
    }

    public func rowAppeared(_ id: String) {
        guard let notesModel else { return }
        if let idx = notesModel.loadedRows.firstIndex(where: { $0.id == id }) {
            if activeSlotIndices.insert(idx).inserted {
                notesModel.slotAppeared(idx)
            }
        }
    }

    public func rowDisappeared(_ id: String) {
        guard let notesModel else { return }
        if let idx = notesModel.loadedRows.firstIndex(where: { $0.id == id }) {
            if activeSlotIndices.remove(idx) != nil {
                notesModel.slotDisappeared(idx)
            }
        }
    }

    /// Ensures an appropriate note from this column is active in the right pane when entering or updating the list.
    @discardableResult
    public func ensureValidOpenNote(currentNoteId: String?) -> String? {
        if let currentNoteId { return currentNoteId }
        let ids = orderedIds
        guard !ids.isEmpty else {
            if !isLoading && filterQuery.isEmpty {
                onEmptyColumn?()
            }
            return nil
        }
        let remembered = EonColumnsPreferences.rememberedNote(for: kind, defaults: defaults)
        guard let picked = EonColumnsLogic.noteToShow(
            openId: currentNoteId,
            orderedIds: ids,
            rememberedId: remembered
        ) else {
            return nil
        }
        EonColumnsPreferences.rememberNote(picked, for: kind, defaults: defaults)
        onSelectNote?(picked)
        return picked
    }

    /// The open note is in the column, or was until a moment ago.
    public func hasOrHadNote(_ id: String) -> Bool { idsWithOpenNote.contains(id) || orderedIds.contains(id) }

    /// Every row of the list is here, unfiltered.
    public var isComplete: Bool {
        guard filterQuery.isEmpty, !isLoading else { return false }
        return notesModel.map { $0.loadedRows.count >= $0.total } ?? true
    }

    /// The open note was trashed, archived or moved out of this column (from its own menu, the inspector or another device):
    /// the column moves to its neighbour, or to the list's own page when it was the last one. A note that was never in
    /// the column, or is only outside its loaded rows, stays open.
    public func moveOnIfNoteLeft(currentNoteId: String?) {
        let ids = orderedIds
        guard let currentNoteId else { return }
        if ids.contains(currentNoteId) {
            idsWithOpenNote = ids
            return
        }
        guard let meta = frame.noteMeta[currentNoteId], meta.found, EonColumnsLogic.belongs(meta, in: kind) == false,
              idsWithOpenNote.contains(currentNoteId) else { return }
        let next = EonColumnsLogic.noteAfterLeaving(
            leavingId: currentNoteId,
            orderedIds: idsWithOpenNote.filter { $0 == currentNoteId || ids.contains($0) }
        )
        idsWithOpenNote = []
        if let next {
            openNote(next)
        } else {
            frame.open(kind.route, .replace, fromPage: false)
        }
    }

    public func openNote(_ id: String) {
        EonColumnsPreferences.rememberNote(id, for: kind, defaults: defaults)
        onSelectNote?(id)
    }

    public func step(delta: Int, currentNoteId: String?) -> Bool {
        guard let next = EonColumnsLogic.stepNote(currentId: currentNoteId, orderedIds: orderedIds, delta: delta) else {
            return false
        }
        openNote(next)
        return true
    }

    public func handleRowClick(_ item: EonColumnRowItem) {
        let flags = NSEvent.modifierFlags
        if let notesModel, notesModel.selectable,
           let click = ListSelection.click(
               command: flags.contains(.command),
               shift: flags.contains(.shift),
               option: flags.contains(.option)
           ) {
            notesModel.select(item.id, range: click == .range)
            return
        }
        if notesModel?.selection.isEmpty == false {
            notesModel?.selection.removeAll()
        }
        openNote(item.id)
    }

    public func runRowAction(_ action: NotesListModel.RowAction, on row: NoteRow) {
        guard let notesModel else { return }
        let isLeaving = (action == .trash)
            || (action == .archive && !row.archived)
            || (action == .unarchive && row.archived && kind == .archive)
            || (action == .restore && kind == .trash)
            || (action == .unstar && kind == .starred)
        let neighbor = isLeaving && frame.route.noteId == row.id
            ? EonColumnsLogic.noteAfterLeaving(leavingId: row.id, orderedIds: orderedIds)
            : nil

        Task {
            await notesModel.run(action, on: row)
            if let neighbor {
                openNote(neighbor)
            }
        }
    }

    public func createNoteInColumn() {
        let folderId = kind.folderId
        frame.perform {
            let created = try await self.frame.client.command(.noteCreate(folderId: folderId))
            EonColumnsPreferences.rememberNote(created.id, for: self.kind, defaults: self.defaults)
            self.onSelectNote?(created.id)
            _ = try? await self.frame.client.editor(.noteShow(id: created.id, focus: true))
        }
    }
}

// MARK: - Column SwiftUI View

@MainActor
public struct EonNoteColumnView: View {
    @Bindable var column: EonNoteColumnModel
    @Bindable var frame: FrameModel

    @State private var keyMonitor: Any?
    @State private var scrollDivider = EonScrollDividerState()

    private var currentNoteId: String? { frame.route.noteId }

    /// Whether the open note isn't one of this list's now (its details can arrive after the list's change).
    private var openNoteLeft: Bool {
        guard let id = frame.route.noteId, let meta = frame.noteMeta[id], meta.found else { return false }
        return EonColumnsLogic.belongs(meta, in: column.kind) == false
    }

    public var body: some View {
        VStack(spacing: 0) {
            columnHeader
            filterAndSortBar
            EonScrollHairline(state: scrollDivider)
            columnListBody
            // What others share with you from their Vaults (nothing shows without any).
            if column.kind == .shared {
                VaultSharedSection(frame: frame).padding(.horizontal, 10).padding(.bottom, 10)
            }
        }
        .background(Color.clear)
        .overlay(alignment: .leading) {
            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.6))
                .frame(width: 0.5)
        }
        .overlay(alignment: .bottom) {
            if let list = column.notesModel, !list.selection.isEmpty {
                EonColumnSelectionBar(column: column, list: list)
                    .padding(.horizontal, 10)
                    .padding(.bottom, 10)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .modifier(EonColumnSheetsModifier(column: column, list: column.notesModel))
        .onAppear {
            column.notesModel?.setVisible(true)
            installArrowKeyMonitor()
        }
        .onDisappear {
            removeKeyMonitor()
            column.notesModel?.setVisible(false)
        }
        .onChange(of: column.notesModel?.slotIdentity ?? 0) { _, _ in
            if column.filterQuery.isEmpty {
                column.moveOnIfNoteLeft(currentNoteId: frame.route.noteId)
                column.ensureValidOpenNote(currentNoteId: frame.route.noteId)
            }
        }
        .onChange(of: openNoteLeft) { _, left in
            if left, column.filterQuery.isEmpty {
                column.moveOnIfNoteLeft(currentNoteId: frame.route.noteId)
            }
        }
        .onChange(of: column.sharedStore?.value?.rows.count ?? 0) { _, _ in
            if column.kind == .shared && column.filterQuery.isEmpty {
                column.ensureValidOpenNote(currentNoteId: frame.route.noteId)
            }
        }
        .onChange(of: frame.route.noteId, initial: true) { _, id in
            if let id, column.orderedIds.contains(id) {
                column.moveOnIfNoteLeft(currentNoteId: id)
                EonColumnsPreferences.rememberNote(id, for: column.kind)
            }
        }
    }

    /// The column's words all start here: the list's name, the group headings, the rows' titles. Its field's and rows'
    /// fills start `edge` in.
    fileprivate static let edge: CGFloat = 8
    fileprivate static let words: CGFloat = 18

    private var columnHeader: some View {
        HStack(spacing: 7) {
            listMark
            Text(column.title)
                .font(EonFonts.display(size: 17, weight: 600))
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(1)
                .truncationMode(.tail)
                .foleviTooltip(column.title)
                .accessibilityAddTraits(.isHeader)
            if !column.isLoading {
                Text(column.totalCount.formatted())
                    .font(EonFonts.body)
                    .monospacedDigit()
                    .foregroundStyle(MacLook.Colors.secondary)
                    .accessibilityLabel(column.totalCount == 1 ? "1 note" : "\(column.totalCount) notes")
            }
            Spacer(minLength: 4)
            if column.kind.isTrash, column.totalCount > 0, let list = column.notesModel {
                Button {
                    list.confirmation = .emptyTrash(column.totalCount)
                } label: {
                    Text("Empty Trash")
                        .font(EonFonts.bodyMedium)
                        .foregroundStyle(MacLook.Colors.red)
                        .padding(.horizontal, 10)
                        .frame(height: MacLook.iconButton)
                        .contentShape(Capsule())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
            } else if column.canCreateNote {
                Button {
                    EonHaptics.tap()
                    column.createNoteInColumn()
                } label: {
                    WebIconView(.squarePen, size: 16)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: MacLook.iconButton, height: MacLook.iconButton)
                        .contentShape(Circle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .foleviTooltip(column.kind.folderId == nil ? "New note" : "New note in \(column.title)")
                .accessibilityLabel(column.kind.folderId == nil ? "New note" : "New note in \(column.title)")
            }
        }
        .frame(height: MacLook.iconButton)
        .padding(.leading, Self.words)
        .padding(.trailing, Self.edge)
        .padding(.top, 8)
        .padding(.bottom, 8)
    }

    /// The list's mark: a folder in its own color, else the sidebar's icon for it.
    @ViewBuilder
    private var listMark: some View {
        if let id = column.kind.folderId {
            FolderGlyph(colorId: frame.folders.value?.folders.first { $0.id == id }?.color, size: 17)
        } else {
            MacSymbol(column.kind.symbol, size: 14, weight: .medium)
                .foregroundStyle(MacLook.Colors.secondary)
        }
    }

    private var filterAndSortBar: some View {
        HStack(spacing: 4) {
            PanelField(text: column.filterBinding, placeholder: "Filter notes", icon: .funnel, clears: true, onSubmit: openFirstMatch, onDown: { stepFromFilter() })

            if let list = column.notesModel {
                Menu {
                    ForEach(list.sortOptions, id: \.0.rawValue) { option, label in
                        Toggle(label, isOn: Binding(get: { list.sort == option }, set: { _ in list.sort = option }))
                    }
                } label: {
                    WebIconView(.arrowDownUp, size: 15)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: MacLook.iconButton, height: MacLook.iconButton)
                        .contentShape(Circle())
                }
                // (A borderless menu draws words and system images only, so the sort icon never showed.)
                .menuStyle(.button)
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .menuIndicator(.hidden)
                .fixedSize()
                .foleviTooltip("Sort: \(list.sortOptions.first { $0.0 == list.sort }?.1 ?? "Last edited")")
                .accessibilityLabel("Sort notes")
            }
        }
        .padding(.horizontal, Self.edge)
        .padding(.bottom, 8)
    }

    /// Return in the filter opens the first note it found.
    private func openFirstMatch() {
        guard !column.filterQuery.isEmpty, let first = column.orderedIds.first else { return }
        column.openNote(first)
    }

    /// The down arrow in the filter goes on into the list.
    private func stepFromFilter() {
        let ids = column.orderedIds
        let next = currentNoteId.flatMap { ids.contains($0) ? EonColumnsLogic.stepNote(currentId: $0, orderedIds: ids, delta: 1) : nil } ?? ids.first
        (frame.host as? FrameController)?.window?.makeFirstResponder(nil)
        if let next { column.openNote(next) }
    }

    @ViewBuilder
    private var columnListBody: some View {
        let groups = column.groups
        let folders = column.sharedFolders
        if let list = column.notesModel, list.loadFailed {
            VStack(spacing: 8) {
                WebIconView(.cloudOff, size: 22)
                    .foregroundStyle(MacLook.Colors.secondary)
                Text(list.loadFailedTitle)
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
                    .multilineTextAlignment(.center)
                Text(NotesListModel.loadFailedMessage)
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .multilineTextAlignment(.center)
                Button("Try again") { list.retry() }
                    .buttonStyle(EonCapsuleButtonStyle())
                    .padding(.top, 4)
            }
            .padding(20)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if column.isLoading && groups.isEmpty && folders.isEmpty {
            VStack(spacing: 10) {
                ProgressView()
                    .controlSize(.small)
                Text("Loading notes…")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if groups.isEmpty && folders.isEmpty {
            VStack(spacing: 8) {
                if column.filterQuery.isEmpty {
                    // (What the list is for is said in the note's place beside it: EonColumnEmptyNotePlaceholder.)
                    Text("No notes")
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.secondary)
                } else {
                    Text("No notes match “\(column.filterQuery)”")
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .multilineTextAlignment(.center)
                        .lineLimit(3)
                    Button("Clear filter") { column.filterBinding.wrappedValue = "" }
                        .buttonStyle(EonCapsuleButtonStyle())
                }
            }
            .padding(.horizontal, Self.words)
            .padding(.top, 28)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        } else {
            ScrollViewReader { proxy in
                ScrollView(.vertical) {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if !folders.isEmpty {
                            groupTitle("Folders")
                            ForEach(folders, id: \.id) { folder in
                                EonColumnSharedFolderRow(folder: folder) { frame.open(.web("/shared/\(folder.id)")) }
                            }
                            if !groups.isEmpty { groupTitle("Pages") }
                        }
                        ForEach(groups) { group in
                            if group.title.isEmpty {
                                Color.clear.frame(height: 8)
                            } else {
                                groupTitle(group.title)
                            }
                            ForEach(Array(group.items.enumerated()), id: \.element.id) { at, item in
                                let isCurrent = currentNoteId == item.id
                                let isSelected = column.notesModel?.selection.contains(item.id) ?? false
                                let above = at > 0 ? group.items[at - 1].id : nil
                                EonColumnNoteRow(
                                    item: item,
                                    isCurrent: isCurrent,
                                    isSelected: isSelected,
                                    showFolder: column.kind.folderId == nil && !item.isTemplate,
                                    // (A hairline between two rows, none beside a filled one.)
                                    ruled: above != nil && !isCurrent && !isSelected && above != currentNoteId && column.notesModel?.selection.contains(above ?? "") != true,
                                    dragItem: dragItem(for: item),
                                    onTap: { column.handleRowClick(item) },
                                    menuContent: { rowContextMenu(for: item) }
                                )
                                .modifier(EonColumnArrange(column: column, id: item.id))
                                .id(item.id)
                                .onAppear { column.rowAppeared(item.id) }
                                .onDisappear { column.rowDisappeared(item.id) }
                            }
                        }
                    }
                    .padding(.bottom, (column.notesModel?.selection.isEmpty == false) ? 96 : 14)
                }
                .scrollIndicators(.automatic)
                .onScrollGeometryChange(for: Bool.self) { $0.contentOffset.y + $0.contentInsets.top > 4 } action: { _, scrolled in
                    scrollDivider.update(scrolled)
                }
                // Only as far as it takes to show the open note's row: a click on a row in sight leaves the list still.
                .onChange(of: currentNoteId) { _, id in
                    if let id { withAnimation(.easeOut(duration: 0.16)) { proxy.scrollTo(id) } }
                }
                .onAppear { if let currentNoteId { proxy.scrollTo(currentNoteId) } }
            }
        }
    }

    private func groupTitle(_ title: String) -> some View {
        Text(title)
            .font(EonFonts.smallStrong)
            .foregroundStyle(MacLook.Colors.secondary)
            .padding(.horizontal, Self.words)
            .padding(.top, 14)
            .padding(.bottom, 5)
            .accessibilityAddTraits(.isHeader)
    }

    private func dragItem(for item: EonColumnRowItem) -> NoteDragItem {
        if let list = column.notesModel, list.selection.contains(item.id), list.selection.count > 1 {
            let selectedNotes = list.loadedRows
                .filter { list.selection.contains($0.id) }
                .map { NoteRef(id: $0.id, title: $0.title, folderId: $0.folder?.id) }
            if !selectedNotes.isEmpty {
                return NoteDragItem(notes: selectedNotes)
            }
        }
        return NoteDragItem(id: item.id, title: item.title, folderId: item.folderChip?.id)
    }

    @ViewBuilder
    private func rowContextMenu(for item: EonColumnRowItem) -> some View {
        // Notice: per docs/NOTE_COLUMNS.md, Columns mode has no tab strip, so never show "Open in New Tab".
        if let list = column.notesModel, list.selection.contains(item.id), list.selection.count > 1 {
            // One of several selected: the selection's own menu.
            ForEach(column.bulkActions) { action in
                if action.destructive { Divider() }
                Button(action == .tags ? "Add Tag…" : action.title, role: action.destructive ? .destructive : nil) { column.runBulk(action) }
            }
            Divider()
            Button("Clear Selection") { list.selection.removeAll() }
        } else if let row = item.noteRow, let list = column.notesModel {
            if list.isTrash {
                Button("Restore") { column.runRowAction(.restore, on: row) }
                selectButton(row, list)
                Divider()
                Button("Delete Permanently…", role: .destructive) { column.runRowAction(.deleteForever, on: row) }
            } else {
                if row.kind == "template" {
                    Button("New Page from Template") {
                        Task {
                            if let id = await list.actions.create(folderId: column.kind.folderId, templateId: row.id, title: row.title) {
                                column.openNote(id)
                            }
                        }
                    }
                }
                if frame.host?.frameCanFloatNotes == true {
                    Button("Float This Note") { frame.host?.frameFloatNote(row.id) }
                }
                Divider()
                let starred = list.isStarred(row)
                Button(starred ? "Remove Bookmark" : "Bookmark") {
                    column.runRowAction(starred ? .unstar : .star, on: row)
                }
                Button("Duplicate") { column.runRowAction(.duplicate, on: row) }
                if row.kind != "template" && list.canEdit {
                    Button("Move to Folder…") { column.runRowAction(.move, on: row) }
                }
                if !list.copyTargets.isEmpty {
                    Button("Move or Copy to Workspace…") { column.runRowAction(.copyTo, on: row) }
                }
                Button(row.archived ? "Unarchive" : "Archive") {
                    column.runRowAction(row.archived ? .unarchive : .archive, on: row)
                }
                Button("Copy Link") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(FoleviLinks.note(row.id), forType: .string)
                    frame.toast("Link copied", tone: .success)
                }
                selectButton(row, list)
                if column.canArrange {
                    Divider()
                    Button("Move Up") { column.runRowAction(.moveUp, on: row) }
                    Button("Move Down") { column.runRowAction(.moveDown, on: row) }
                }
                Divider()
                Button("Move to Trash", role: .destructive) {
                    column.runRowAction(.trash, on: row)
                }
            }
        } else {
            if frame.host?.frameCanFloatNotes == true {
                Button("Float This Note") { frame.host?.frameFloatNote(item.id) }
            }
            Button("Copy Link") {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(FoleviLinks.note(item.id), forType: .string)
                frame.toast("Link copied", tone: .success)
            }
        }
    }

    @ViewBuilder
    private func selectButton(_ row: NoteRow, _ list: NotesListModel) -> some View {
        if list.selectable {
            let on = list.selection.contains(row.id)
            Button(on ? "Deselect" : "Select") { list.toggle(row.id) }
        }
    }

    private func installArrowKeyMonitor() {
        removeKeyMonitor()
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            // Only intercept plain Up/Down arrow when a note list column itself holds keyboard focus (not inside Filter/Editor).
            // Only in the column's own window: Settings, floating notes and sheets keep their arrow keys.
            guard let window = (frame.host as? FrameController)?.window, event.window === window, window.attachedSheet == nil,
                  let key = EonColumnKey(event) else {
                return event
            }
            if let responder = window.firstResponder {
                if responder is NSTextView { return event }
                let cls = NSStringFromClass(type(of: responder))
                if cls.contains("WK") { return event }
            }
            switch key {
            case .step(let delta):
                return column.step(delta: delta, currentNoteId: frame.route.noteId) ? nil : event
            case .selectAll:
                guard column.canSelectAll else { return event }
                column.selectAll()
                return nil
            case .clear:
                // (The selection first, then the filter.)
                if column.notesModel?.selection.isEmpty == false {
                    column.notesModel?.selection.removeAll()
                } else if !column.filterQuery.isEmpty {
                    column.filterBinding.wrappedValue = ""
                } else {
                    return event
                }
                return nil
            }
        }
    }

    private func removeKeyMonitor() {
        if let keyMonitor {
            NSEvent.removeMonitor(keyMonitor)
            self.keyMonitor = nil
        }
    }
}

/// The keys a column answers while it, not a text field or the note, has them.
enum EonColumnKey: Equatable {
    case step(Int), selectAll, clear

    init?(_ event: NSEvent) {
        self.init(keyCode: event.keyCode, characters: event.charactersIgnoringModifiers, modifiers: event.modifierFlags)
    }

    init?(keyCode: UInt16, characters: String?, modifiers: NSEvent.ModifierFlags) {
        let held = modifiers.intersection([.command, .option, .control, .shift])
        if held == .command, characters?.lowercased() == "a" {
            self = .selectAll
        } else if held.isEmpty, keyCode == 125 || keyCode == 126 {
            self = .step(keyCode == 125 ? 1 : -1)
        } else if held.isEmpty, keyCode == 53 {
            self = .clear
        } else {
            return nil
        }
    }
}

/// Manual order: a row takes notes dropped on its upper or lower half, with a line where they land.
private struct EonColumnArrange: ViewModifier {
    let column: EonNoteColumnModel
    let id: String
    @State private var below: Bool?
    @State private var height: CGFloat = 0

    func body(content: Content) -> some View {
        if column.canArrange {
            content
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
                .overlay(alignment: below == true ? .bottom : .top) {
                    if below != nil {
                        Capsule().fill(MacLook.Colors.accent).frame(height: 2).padding(.horizontal, 12)
                    }
                }
                .onDrop(of: [.foleviNoteRef], delegate: EonColumnArrangeDrop(height: height, below: $below) { items, below in
                    let ids = items.flatMap(\.ids)
                    Task { await column.arrange(ids, at: id, below: below) }
                })
        } else {
            content
        }
    }
}

private struct EonColumnArrangeDrop: DropDelegate {
    let height: CGFloat
    @Binding var below: Bool?
    let onNotes: @MainActor ([NoteDragItem], Bool) -> Void

    private func side(_ info: DropInfo) -> Bool { info.location.y > height / 2 }

    func validateDrop(info: DropInfo) -> Bool { info.carries(.foleviNoteRef) }
    func dropUpdated(info: DropInfo) -> DropProposal? {
        let s = side(info)
        if below != s { below = s }
        return DropProposal(operation: .copy)
    }
    func dropExited(info: DropInfo) { below = nil }
    func performDrop(info: DropInfo) -> Bool {
        let s = side(info)
        below = nil
        return EonNoteDrops.load(info) { onNotes($0, s) }
    }
}

/// A folder someone shared, in Shared with me.
@MainActor
private struct EonColumnSharedFolderRow: View {
    let folder: SharedFolderRow
    let onTap: () -> Void
    @State private var hovered = false

    var body: some View {
        Button(action: onTap) {
            HStack(alignment: .top, spacing: 8) {
                FolderGlyph(colorId: folder.color, size: 15, kind: .notes).padding(.top, 1)
                VStack(alignment: .leading, spacing: 4) {
                    Text(folder.name.isEmpty ? "Untitled" : folder.name)
                        .font(EonFonts.display(size: 14, weight: 600))
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                    Text("Shared by \(folder.sharedBy) · \(folder.noteCount == 1 ? "1 note" : "\(folder.noteCount) notes")")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(RoundedRectangle(cornerRadius: 9, style: .continuous).fill(hovered ? PanelLook.fill : .clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 8)
        .onHover { hovered = $0 }
    }
}

// MARK: - Row & Selection Bar & Empty Pane

@MainActor
private struct EonColumnNoteRow<MenuContent: View>: View {
    let item: EonColumnRowItem
    let isCurrent: Bool
    let isSelected: Bool
    let showFolder: Bool
    let ruled: Bool
    let dragItem: NoteDragItem
    let onTap: () -> Void
    @ViewBuilder let menuContent: () -> MenuContent

    @State private var hovered = false

    private static var shape: RoundedRectangle { RoundedRectangle(cornerRadius: 9, style: .continuous) }

    /// As the web's row: the note's name in the serif, then its time and first line, then its folder.
    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Text(item.title)
                        .font(EonFonts.display(size: 14, weight: 600))
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    Spacer(minLength: 0)
                    if item.encrypted {
                        WebIconView(.lock, size: 12)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .accessibilityLabel("Encrypted")
                    }
                }

                HStack(spacing: 7) {
                    Text(EonColumnTime.text(item)).fixedSize()
                    Text(item.excerpt.isEmpty ? "No additional text" : item.excerpt)
                        .truncationMode(.tail)
                }
                .font(EonFonts.small)
                .foregroundStyle(MacLook.Colors.secondary)
                .lineLimit(1)
                .padding(.top, 2)

                if let sharedBy = item.sharedBy {
                    Text("Shared by \(sharedBy)")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .lineLimit(1)
                        .padding(.top, 4)
                } else if showFolder, let folder = item.folderChip {
                    HStack(spacing: 5) {
                        FolderGlyph(colorId: folder.color, size: 13)
                        Text(folder.name).lineLimit(1)
                    }
                    .font(EonFonts.smallMedium)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .padding(.horizontal, 7)
                    .frame(height: 20)
                    .background(PanelLook.fill, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                    .padding(.top, 5)
                    .accessibilityLabel("In folder \(folder.name)")
                }

                if item.waiting {
                    HStack(spacing: 5) {
                        Circle().fill(MacLook.Colors.secondary).frame(width: 5, height: 5)
                        Text("Waiting to sync")
                    }
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .padding(.top, 5)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 9)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background { background }
            .overlay(alignment: .top) {
                if ruled, !hovered {
                    Rectangle().fill(MacLook.Colors.separator.opacity(0.7)).frame(height: 0.5).padding(.horizontal, 10)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 8)
        .onHover { inside in
            if hovered != inside { hovered = inside }
        }
        .draggable(dragItem)
        .contextMenu {
            menuContent()
        }
        .accessibilityAddTraits(isCurrent || isSelected ? .isSelected : [])
    }

    @ViewBuilder
    private var background: some View {
        if isSelected {
            Self.shape.fill(PanelLook.hover)
                .overlay(Self.shape.strokeBorder(PanelLook.ring.opacity(0.75), lineWidth: 1.25))
        } else if isCurrent {
            // (The open note's row comes forward, as the open tab does.)
            Self.shape.fill(PanelLook.chosen)
                .overlay(Self.shape.strokeBorder(PanelLook.chosenEdge, lineWidth: 0.5))
                .nativeShadow(.raised)
        } else if hovered {
            Self.shape.fill(PanelLook.fill)
        }
    }
}

enum EonColumnTime {
    @MainActor static let formatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .abbreviated
        return f
    }()

    /// The row's time: when it changed, or in Trash "Deleted 2 days ago".
    @MainActor static func text(_ item: EonColumnRowItem) -> String {
        item.deletedAtMs.map { "Deleted \(relativeTime($0))" } ?? relativeTime(item.timestampMs)
    }

    @MainActor static func relativeTime(_ ms: Double) -> String {
        let date = Date(timeIntervalSince1970: ms / 1000)
        return formatter.localizedString(for: date, relativeTo: Date())
    }
}

@MainActor
private struct EonColumnSelectionBar: View {
    @Bindable var column: EonNoteColumnModel
    @Bindable var list: NotesListModel

    var body: some View {
        // Two lines: the column is too narrow for the count and every action on one.
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Text("\(list.selection.count) selected")
                    .font(EonFonts.smallStrong)
                    .monospacedDigit()
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .padding(.leading, 6)
                Spacer(minLength: 4)
                if !column.allSelected {
                    Button { column.selectAll() } label: {
                        Text("Select all")
                            .font(EonFonts.smallMedium)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .padding(.horizontal, 8)
                            .frame(height: 24)
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
                    .foleviTooltip("Select all (⌘A)")
                }
                Button {
                    list.selection.removeAll()
                } label: {
                    MacSymbol("xmark", size: 11, weight: .semibold)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 24, height: 24)
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .foleviTooltip("Clear selection (Esc)")
                .accessibilityLabel("Clear selection")
            }
            HStack(spacing: 2) {
                ForEach(column.bulkActions) { action in
                    Button { column.runBulk(action) } label: {
                        WebIconView(icon(for: action), size: 15)
                            .foregroundStyle(action.destructive ? MacLook.Colors.red : MacLook.Colors.label)
                            .frame(maxWidth: 32, minHeight: 28)
                            .contentShape(Circle())
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                    .foleviTooltip(action.title)
                    .accessibilityLabel(action.title)
                }
                Spacer(minLength: 0)
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .glassEffect(.regular, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func icon(for action: BulkAction) -> WebIcon {
        switch action {
        case .move: .folderInput
        case .copy: .copy
        case .star: .bookmark
        case .unstar: .bookmarkOff
        case .tags: .hash
        case .color: .palette
        case .archive: .archive
        case .unarchive, .restore: .archiveRestore
        case .trash, .deleteForever, .deleteFolders: .trash
        case .openTabs: .plus
        }
    }
}

private struct EonColumnSheetsModifier: ViewModifier {
    let column: EonNoteColumnModel
    let list: NotesListModel?

    func body(content: Content) -> some View {
        if let list {
            // Move, Move or copy, Add tag, Empty Trash and Delete permanently, as the list pages have them.
            content.notesListSheets(list)
        } else {
            content
        }
    }
}

/// The note's place beside a list with nothing in it: what the list is for, and a first note where one can be made.
@MainActor
struct EonColumnEmptyNotePlaceholder: View {
    let column: EonNoteColumnModel

    var body: some View {
        let empty = column.emptyCopy
        VStack(spacing: 6) {
            MacSymbol(empty.symbol, size: 24, weight: .regular)
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.bottom, 6)
            Text(empty.title)
                .font(EonFonts.display(size: 18, weight: 600))
                .foregroundStyle(MacLook.Colors.label)
            Text(empty.message)
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if column.canCreateNote {
                Button("New note") {
                    EonHaptics.tap()
                    column.createNoteInColumn()
                }
                .buttonStyle(EonCapsuleButtonStyle(prominent: true))
                .padding(.top, 10)
            }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: 360)
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(MacLook.Colors.container)
    }
}
