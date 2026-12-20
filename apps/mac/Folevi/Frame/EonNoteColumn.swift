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

    public static func listForNote(_ meta: NoteMeta) -> EonColumnsListKind {
        if meta.inTrash { return .trash }
        if meta.archived { return .archive }
        if meta.space == nil { return .shared }
        if let folderId = meta.folder?.id { return .folder(folderId) }
        return .all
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
            list.presentCopy = { [weak list, weak frame] (ids: [String]) in
                guard let list, let frame else { return }
                FrameDialogs.copyNotes(frame, ids: ids, spaces: list.copyTargets) { space, folder in
                    list.selecting = false
                    await list.actions.copy(ids, to: space, folder: folder)
                }
            }
            self.notesModel = list
            self.sharedStore = nil
            list.setVisible(true)
        } else {
            self.notesModel = nil
            self.sharedStore = frame.client.watch(.sharedList, snapshotKey: "shared.list")
        }
    }

    public func tearDown() {
        notesModel?.setVisible(false)
        notesModel?.store.cancel()
        notesModel?.tree.cancel()
        sharedStore?.cancel()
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
                    timestampMs: notesModel.sort == .created ? row.createdAt : row.updatedAt,
                    folderChip: row.folder,
                    starred: notesModel.isStarred(row),
                    encrypted: row.encrypted,
                    archived: row.archived,
                    inTrash: row.inTrash,
                    sharedBy: nil,
                    noteRow: row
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
            includePinned: !kind.hidesPinnedGroup
        )
    }

    public var orderedIds: [String] {
        groups.flatMap { $0.items.map(\.id) }
    }

    public var totalCount: Int {
        if kind == .folders || kind == .shared || !filterQuery.isEmpty {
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

    /// The open note was trashed or archived out of this column (from its own menu, the inspector or another device):
    /// the column moves to its neighbour, or to the list's own page when it was the last one. A note that was never in
    /// the column, or is only outside its loaded rows, stays open.
    public func moveOnIfNoteLeft(currentNoteId: String?) {
        let ids = orderedIds
        guard let currentNoteId else { return }
        if ids.contains(currentNoteId) {
            idsWithOpenNote = ids
            return
        }
        guard let meta = frame.noteMeta[currentNoteId], meta.inTrash || meta.archived,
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
    @FocusState private var filterFocused: Bool

    private var currentNoteId: String? { frame.route.noteId }

    /// Whether the open note is in Trash or Archive now (its details can arrive after the list's change).
    private var openNoteLeft: Bool {
        guard let id = frame.route.noteId, let meta = frame.noteMeta[id] else { return false }
        return meta.inTrash || meta.archived
    }

    public var body: some View {
        VStack(spacing: 0) {
            columnHeader
            filterAndSortBar
            hairline
            columnListBody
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

    private var hairline: some View {
        Rectangle()
            .fill(MacLook.Colors.separator.opacity(0.6))
            .frame(height: 0.5)
    }

    private var columnHeader: some View {
        HStack(spacing: 8) {
            MacSymbol(column.kind.symbol, size: 14, weight: .medium)
                .foregroundStyle(MacLook.Colors.secondary)
            Text(column.title)
                .font(EonFonts.title3)
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(1)
                .truncationMode(.tail)
            Text("\(column.totalCount)")
                .font(EonFonts.small)
                .monospacedDigit()
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .background(Capsule().fill(MacLook.Colors.hover.opacity(0.85)))
            Spacer(minLength: 4)
            if column.kind.isTrash, column.totalCount > 0, let list = column.notesModel {
                Button {
                    list.confirmation = .emptyTrash(column.totalCount)
                } label: {
                    Text("Empty")
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(Color.red)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
                .foleviTooltip("Empty Trash")
                .accessibilityLabel("Empty Trash")
            } else if column.canCreateNote {
                Button {
                    EonHaptics.tap()
                    column.createNoteInColumn()
                } label: {
                    MacSymbol("square.and.pencil", size: 13, weight: .medium)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 26, height: 26)
                        .contentShape(Rectangle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .foleviTooltip("New Note in \(column.title)")
                .accessibilityLabel("New Note in \(column.title)")
            }
        }
        .padding(.horizontal, 12)
        .padding(.top, 10)
        .padding(.bottom, 8)
    }

    private var filterAndSortBar: some View {
        HStack(spacing: 6) {
            HStack(spacing: 6) {
                MacSymbol("magnifyingglass", size: 11.5, weight: .medium)
                    .foregroundStyle(MacLook.Colors.tertiary)
                TextField("Filter notes", text: column.filterBinding)
                    .textFieldStyle(.plain)
                    .font(EonFonts.body)
                    .focused($filterFocused)
                if !column.filterQuery.isEmpty {
                    Button {
                        column.filterBinding.wrappedValue = ""
                    } label: {
                        MacSymbol("xmark.circle.fill", size: 12)
                            .foregroundStyle(MacLook.Colors.tertiary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Clear filter")
                }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 5)
            .background(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(MacLook.Colors.hover.opacity(0.65))
            )

            if let list = column.notesModel {
                Menu {
                    ForEach(list.sortOptions, id: \.0.rawValue) { option, label in
                        Button {
                            list.sort = option
                        } label: {
                            HStack {
                                Text(label)
                                if list.sort == option {
                                    Image(systemName: "checkmark")
                                }
                            }
                        }
                    }
                } label: {
                    MacSymbol("arrow.up.arrow.down", size: 12, weight: .medium)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 26, height: 26)
                        .contentShape(Rectangle())
                }
                .menuStyle(.borderlessButton)
                .menuIndicator(.hidden)
                .fixedSize()
                .foleviTooltip("Sort notes")
                .accessibilityLabel("Sort notes")
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
    }

    @ViewBuilder
    private var columnListBody: some View {
        let groups = column.groups
        if column.isLoading && groups.isEmpty {
            VStack(spacing: 10) {
                ProgressView()
                    .controlSize(.small)
                Text("Loading notes…")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if groups.isEmpty {
            let empty = column.emptyCopy
            VStack(spacing: 8) {
                MacSymbol(empty.symbol, size: 22, weight: .regular)
                    .foregroundStyle(MacLook.Colors.tertiary)
                Text(empty.title)
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
                    .multilineTextAlignment(.center)
                Text(empty.message)
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .multilineTextAlignment(.center)
                if !column.filterQuery.isEmpty {
                    Button("Clear Filter") {
                        column.filterBinding.wrappedValue = ""
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                    .padding(.top, 4)
                }
            }
            .padding(20)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            ScrollViewReader { proxy in
                ScrollView(.vertical) {
                    LazyVStack(alignment: .leading, spacing: 2, pinnedViews: []) {
                        ForEach(groups) { group in
                            Text(group.title.uppercased())
                                .font(EonFonts.smallStrong)
                                .tracking(0.6)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .padding(.horizontal, 14)
                                .padding(.top, 12)
                                .padding(.bottom, 4)
                            ForEach(group.items) { item in
                                let isCurrent = currentNoteId == item.id
                                let isSelected = column.notesModel?.selection.contains(item.id) ?? false
                                EonColumnNoteRow(
                                    item: item,
                                    isCurrent: isCurrent,
                                    isSelected: isSelected,
                                    showFolderBadge: column.kind.folderId == nil && !item.isTemplate,
                                    dragItem: dragItem(for: item),
                                    onTap: { column.handleRowClick(item) },
                                    menuContent: { rowContextMenu(for: item) }
                                )
                                .id(item.id)
                                .onAppear { column.rowAppeared(item.id) }
                                .onDisappear { column.rowDisappeared(item.id) }
                            }
                        }
                    }
                    .padding(.bottom, (column.notesModel?.selection.isEmpty == false) ? 68 : 14)
                }
                .scrollIndicators(.automatic)
                .onChange(of: currentNoteId) { _, id in
                    if let id {
                        withAnimation(.easeOut(duration: 0.16)) {
                            proxy.scrollTo(id, anchor: .center)
                        }
                    }
                }
            }
        }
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
        if let row = item.noteRow, let list = column.notesModel {
            if list.isTrash {
                Button("Restore") { column.runRowAction(.restore, on: row) }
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
                    Button("Copy to…") { column.runRowAction(.copyTo, on: row) }
                }
                Button(row.archived ? "Unarchive" : "Archive") {
                    column.runRowAction(row.archived ? .unarchive : .archive, on: row)
                }
                Button("Copy Link") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(FoleviLinks.note(row.id), forType: .string)
                    frame.toast("Link copied", tone: .success)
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

    private func installArrowKeyMonitor() {
        removeKeyMonitor()
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            // Only intercept plain Up/Down arrow when a note list column itself holds keyboard focus (not inside Filter/Editor).
            // Only in the column's own window: Settings, floating notes and sheets keep their arrow keys.
            guard let window = (frame.host as? FrameController)?.window, event.window === window, window.attachedSheet == nil,
                  event.modifierFlags.intersection([.command, .option, .control, .shift]).isEmpty,
                  event.keyCode == 125 || event.keyCode == 126 else {
                return event
            }
            if let responder = window.firstResponder {
                if responder is NSTextView { return event }
                let cls = NSStringFromClass(type(of: responder))
                if cls.contains("WK") { return event }
            }
            let delta = event.keyCode == 125 ? 1 : -1
            if column.step(delta: delta, currentNoteId: frame.route.noteId) {
                return nil
            }
            return event
        }
    }

    private func removeKeyMonitor() {
        if let keyMonitor {
            NSEvent.removeMonitor(keyMonitor)
            self.keyMonitor = nil
        }
    }
}

// MARK: - Row & Selection Bar & Empty Pane

@MainActor
private struct EonColumnNoteRow<MenuContent: View>: View {
    let item: EonColumnRowItem
    let isCurrent: Bool
    let isSelected: Bool
    let showFolderBadge: Bool
    let dragItem: NoteDragItem
    let onTap: () -> Void
    @ViewBuilder let menuContent: () -> MenuContent

    @State private var hovered = false

    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    if let emoji = item.icon, !emoji.isEmpty {
                        Text(emoji)
                            .font(.system(size: 13))
                    }
                    Text(item.title)
                        .font(EonFonts.sans(size: 13.5, weight: isCurrent ? 600 : 500))
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if item.encrypted {
                        MacSymbol("lock.fill", size: 10, weight: .medium)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    if item.starred {
                        MacSymbol("bookmark.fill", size: 10, weight: .medium)
                            .foregroundStyle(MacLook.Colors.accent)
                    }
                }

                if !item.excerpt.isEmpty {
                    Text(item.excerpt)
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .lineLimit(2)
                        .truncationMode(.tail)
                }

                HStack(spacing: 6) {
                    Text(EonColumnTime.relativeTime(item.timestampMs))
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.tertiary)
                    if let sharedBy = item.sharedBy {
                        Text("Shared by \(sharedBy)")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.tertiary)
                            .lineLimit(1)
                    } else if showFolderBadge {
                        WebFolderBadge(name: item.folderChip?.name, colorId: item.folderChip?.color)
                    }
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(rowBackground)
            .overlay(selectionBorder)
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
    }

    private var rowBackground: some View {
        let fill: Color = if isSelected {
            MacLook.Colors.accent.opacity(0.14)
        } else if isCurrent {
            MacLook.Colors.selection
        } else if hovered {
            MacLook.Colors.hover.opacity(0.6)
        } else {
            .clear
        }
        return RoundedRectangle(cornerRadius: 9, style: .continuous).fill(fill)
    }

    @ViewBuilder
    private var selectionBorder: some View {
        if isSelected {
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .strokeBorder(MacLook.Colors.accent.opacity(0.6), lineWidth: 1.5)
        }
    }
}

private enum EonColumnTime {
    static let formatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .abbreviated
        return f
    }()

    static func relativeTime(_ ms: Double) -> String {
        let date = Date(timeIntervalSince1970: ms / 1000)
        return formatter.localizedString(for: date, relativeTo: Date())
    }
}

@MainActor
private struct EonColumnSelectionBar: View {
    @Bindable var column: EonNoteColumnModel
    @Bindable var list: NotesListModel

    var body: some View {
        HStack(spacing: 4) {
            Text("\(list.selection.count) selected")
                .font(EonFonts.smallStrong)
                .monospacedDigit()
                .foregroundStyle(MacLook.Colors.label)
                .padding(.leading, 6)
            Spacer(minLength: 4)
            let actions = list.bulkActions(tabs: false, tags: false)
            ForEach(actions.prefix(4)) { action in
                Button {
                    let selectedSet = list.selection
                    let noteId = column.frame.route.noteId
                    let neighbor = noteId.flatMap { selectedSet.contains($0) ? EonColumnsLogic.noteAfterLeaving(leavingId: $0, orderedIds: column.orderedIds.filter { !selectedSet.contains($0) || $0 == noteId }) : nil }
                    Task {
                        await list.runBulk(action)
                        if let neighbor, (action == .trash || action == .archive || action == .restore) {
                            column.openNote(neighbor)
                        }
                    }
                } label: {
                    MacSymbol(symbol(for: action), size: 12.5, weight: .medium)
                        .foregroundStyle(action.destructive ? Color.red : MacLook.Colors.label)
                        .frame(width: 26, height: 26)
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .foleviTooltip(action.title)
                .accessibilityLabel(action.title)
            }
            Button {
                list.selection.removeAll()
            } label: {
                MacSymbol("xmark", size: 11, weight: .semibold)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: 24, height: 24)
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
            .foleviTooltip("Clear selection")
            .accessibilityLabel("Clear selection")
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .glassEffect(.regular, in: Capsule())
    }

    private func symbol(for action: BulkAction) -> String {
        switch action {
        case .move: "folder"
        case .copy: "square.on.square"
        case .star: "bookmark"
        case .unstar: "bookmark.slash"
        case .archive: "archivebox"
        case .unarchive: "tray.and.arrow.up"
        case .trash, .deleteForever: "trash"
        case .restore: "arrow.uturn.backward"
        default: "ellipsis"
        }
    }
}

private struct EonColumnSheetsModifier: ViewModifier {
    let column: EonNoteColumnModel
    let list: NotesListModel?

    func body(content: Content) -> some View {
        if let list {
            content.alert(
                list.confirmation.map { list.confirmationText($0).title } ?? "",
                isPresented: Binding(
                    get: { list.confirmation != nil },
                    set: { if !$0 { list.confirmation = nil } }
                ),
                presenting: list.confirmation
            ) { confirmation in
                Button("Cancel", role: .cancel) { list.confirmation = nil }
                Button(list.confirmationText(confirmation).button, role: .destructive) {
                    Task { await list.confirm(confirmation) }
                }
            } message: { confirmation in
                Text(list.confirmationText(confirmation).message)
            }
        } else {
            content
        }
    }
}

/// Right-pane empty state shown when Columns mode is active on an empty list.
@MainActor
public struct EonColumnEmptyNotePlaceholder: View {
    public let kind: EonColumnsListKind
    public let canCreate: Bool
    public let onCreate: @MainActor () -> Void

    public var body: some View {
        VStack(spacing: 10) {
            MacSymbol(kind.symbol, size: 28, weight: .regular)
                .foregroundStyle(MacLook.Colors.tertiary)
            Text("No note selected")
                .font(EonFonts.title3)
                .foregroundStyle(MacLook.Colors.label)
            Text("Pick a note from the list or start a new one.")
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.secondary)
            if canCreate {
                Button {
                    EonHaptics.tap()
                    onCreate()
                } label: {
                    Label("New Note", systemImage: "plus")
                        .font(EonFonts.bodyMedium)
                }
                .buttonStyle(.borderedProminent)
                .tint(MacLook.Colors.accent)
                .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
