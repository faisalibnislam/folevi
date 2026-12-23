// Home's view model (plan 5.3; web IphoneHome.tsx and HomeDashboard.tsx): the `home` view (recents, Catch me
// up, counted rows, starred, top-level folders, tags) plus `session` (who, the space, what's allowed),
// `places.list` (the bell's unread count), `sync.status` and `folders.tree` (the nesting rules for drops and
// "New folder inside"). Every value comes from the engine; the launch snapshot draws the last Home at once.
import Foundation
import Observation
import FoleviDesign
import FoleviEngine

@MainActor
@Observable
public final class HomeModel {
    public let client: EngineClient
    public let actions: NoteActions
    public let home: ValueStore<HomeValue>
    public let session: ValueStore<SessionValue>
    public let places: ValueStore<PlacesValue>
    public let sync: ValueStore<SyncStatusValue>
    public let tree: ValueStore<FoldersTreeValue>
    /// Which folders are Always fully encrypted (R9.1; an error hides the menu item).
    public let locks: ValueStore<FolderLocksValue>
    #if os(iOS)
    /// Whether this person has a Vault here (vault.summary), for the phone Home's Vault row: the iPad and Mac show
    /// it in the sidebar instead (web Sidebar.tsx `vault !== null`).
    public let vault: ValueStore<VaultSummaryValue>
    public var hasVault: Bool { vault.value.map { $0.state != .none } ?? false }
    #endif
    /// The redesigned Home's blocks, At a glance, Today, My tasks, Foli DNA and the capture field (HomeDashboard.swift),
    /// made when a Home first draws them.
    @ObservationIgnored public private(set) lazy var dashboard = HomeDashboardModel(client: client, feedback: actions.feedback, space: actions.space)
    /// The folder menu's open dialog (rename, new folder, move, delete), shared by the screen and its toolbar.
    public let dialogs = FolderDialogState()

    /// The Catch me up command's own state while it runs (the `home` view's `catchUp` is the truth otherwise).
    public private(set) var catchUpRunning = false
    public private(set) var catchUpError: EngineError?
    public private(set) var refreshing = false

    public init(client: EngineClient, feedback: ScreenFeedback = ScreenFeedback(), space: SpaceRef? = nil) {
        self.client = client
        self.actions = NoteActions(client: client, feedback: feedback, space: space)
        let key = "home.\(client.place).\(space ?? "current")"
        self.home = client.watch(.home(space: space), snapshotKey: key)
        self.session = client.watch(.session, snapshotKey: "session.\(client.place)")
        self.places = client.watch(.placesList)
        self.sync = client.watch(.syncStatus)
        self.tree = client.watch(.foldersTree(space: space))
        self.locks = client.watch(PendingN7Views.FolderLocks(SpaceArgs(space: space)))
        #if os(iOS)
        self.vault = client.watch(.vaultSummary())
        #endif
    }

    // MARK: A note's long-press menu (Recent notes and Starred): the lists' menu (web NoteContextMenu), less Open
    // (a tap opens), Select and ordering, which only a list has.

    /// The notes Move to folder is choosing a folder for (`homeNoteSheets` shows the picker).
    public var movingNotes: [String]?

    public func noteMenu(for row: NoteRow) -> [[NotesListModel.RowAction]] {
        var first: [NotesListModel.RowAction] = [actions.isStarred(row) ? .unstar : .star]
        if row.kind != "template" && canEdit { first.append(.move) }
        first.append(.duplicate)
        first.append(row.archived ? .unarchive : .archive)
        return [first, [.trash]]
    }

    public func run(_ action: NotesListModel.RowAction, on row: NoteRow) async {
        let ids = [row.id]
        switch action {
        case .star: await actions.star(ids, true)
        case .unstar: await actions.star(ids, false)
        case .move: movingNotes = ids
        case .duplicate: _ = await actions.duplicate(row.id)
        case .archive: await actions.archive(ids, true)
        case .unarchive: await actions.archive(ids, false)
        case .trash: await actions.trash(ids)
        default: break
        }
    }

    public var moveTargets: [(target: FolderTarget, depth: Int, color: String?)] {
        [(FolderTarget.drafts, 0, nil)] + (tree.value?.folders ?? []).map { (FolderTarget(id: $0.id, name: $0.name), $0.depth, $0.color) }
    }

    public func move(_ ids: [String], to target: FolderTarget) async {
        movingNotes = nil
        var from: [String: String?] = [:]
        for row in recents + starred where ids.contains(row.id) { from[row.id] = row.folder?.id }
        await actions.move(ids, to: target, from: from)
    }

    // MARK: What the screen shows

    public var value: HomeValue? { home.value }
    public var isLoading: Bool { home.value == nil }
    public var recentsLoaded: Bool { home.value?.recentsLoaded ?? false }

    public var recents: [NoteRow] {
        (home.value?.recents ?? []).filter { !actions.isHidden($0.id) }
    }

    public var recentCards: [NoteCardModel] {
        recents.map { CardMapping.noteCard($0, starred: actions.isStarred($0)) }
    }

    /// "Personal" or the workspace's name: only a workspace names itself above the title (as the web does).
    public var eyebrow: String? {
        guard let s = session.value, let space = s.spaces.first(where: { $0.id == s.space }), space.kind == .workspace else { return nil }
        return space.name
    }

    public var spaceName: String { home.value?.spaceName ?? "Personal" }
    public var searchPrompt: String { "Search in \(spaceName)" }

    public var currentSpace: SpaceInfo? {
        guard let s = session.value else { return nil }
        return s.spaces.first { $0.id == s.space }
    }

    public var canEdit: Bool { currentSpace?.canEdit ?? true }
    public var aiOn: Bool { session.value?.capabilities.ai ?? false }
    /// Home's "…" offers Graph when Foli AI's graph is available.
    public var graphOn: Bool { session.value?.capabilities.graph ?? false }
    public var locked: Bool { currentSpace?.locked ?? false }

    public var unread: Int {
        guard let p = places.value else { return 0 }
        return p.places.first { $0.id == p.current }?.unread ?? 0
    }

    public var profileName: String { session.value?.profile.name ?? "" }

    /// The open workspace's name and logo, nil in Personal: the root screens' account button shows it (the web's and
    /// the iPad's sidebar show the workspace there too), with your picture in its corner.
    public var workspaceMark: (name: String, logoUrl: URL?)? {
        guard let s = session.value, let space = s.spaces.first(where: { $0.id == s.space }), space.kind == .workspace else { return nil }
        let current = places.value?.current ?? s.place ?? client.place
        let logo = places.value?.places.first { $0.id == current }?.workspaces.first { $0.id == space.id }?.logoUrl
        return (space.name, logo.flatMap { $0 }.flatMap(URL.init(string:)))
    }

    public var syncIndicator: SyncIndicator? { sync.value.map(CardMapping.sync) }

    /// The rows under the recents: All notes, Drafts, Shared with Me, Changes, Reviews (the engine leaves out
    /// what this place doesn't offer; counts of zero show none, as the web does).
    /// "3 cards to review, 2 more later today.", "All caught up. 2 cards later today." or "All caught up for today."
    public static func reviewsText(waiting: Int, later: Int) -> String {
        func cards(_ n: Int) -> String { n == 1 ? "1 card" : "\(n.formatted()) cards" }
        if waiting > 0 { return "\(cards(waiting)) to review\(later > 0 ? ", \(later.formatted()) more later today" : "")." }
        return later > 0 ? "All caught up. \(cards(later)) later today." : "All caught up for today."
    }

    public var rows: [HomeRow] { home.value?.rows ?? [] }

    public func count(_ row: HomeRow) -> Int? {
        guard let c = row.count, c > 0 else { return nil }
        return c
    }

    public static func symbol(for row: HomeRow.Id) -> String {
        switch row {
        case .notes: "doc.on.doc"
        case .drafts: "tray"
        case .shared: "person.2"
        case .changes: "arrow.triangle.2.circlepath.doc.on.clipboard"
        case .reviews: "rectangle.stack"
        }
    }

    public var starred: [NoteRow] {
        (home.value?.starred.rows ?? []).filter { !actions.isHidden($0.id) && actions.isStarred($0) }.prefix(6).map { $0 }
    }

    public var moreStarred: Bool { home.value?.starred.more ?? false }

    public var folders: [FolderCard] { home.value?.folders ?? [] }
    public var folderCards: [FolderCardModel] { folders.map { CardMapping.folderCard($0) } }
    public var tags: [TagRow] { home.value?.tags ?? [] }

    /// Folder links for the nesting rules (the tree when it has answered, else Home's top-level folders).
    public var folderLinks: [FolderRules.Link] {
        if let t = tree.value { return FolderRules.links(t.folders) }
        return folders.map { FolderRules.Link(id: $0.id, parentId: $0.parentId) }
    }

    // MARK: Catch me up

    public enum CatchUpPhase: Equatable, Sendable {
        case hidden
        /// One row: "Catch me up".
        case offer(error: String?)
        case running
        case ready(CatchUpBrief)
    }

    public var catchUp: CatchUpPhase {
        guard let card = home.value?.catchUp, card.available else { return .hidden }
        if catchUpRunning || card.state == .running { return .running }
        if card.state == .ready, let brief = card.brief { return .ready(brief) }
        let error = catchUpError ?? (card.state == .error ? card.error : nil)
        return .offer(error: error?.message)
    }

    public func runCatchUp() async {
        guard !catchUpRunning else { return }
        catchUpRunning = true
        catchUpError = nil
        defer { catchUpRunning = false }
        do {
            let card = try await client.command(.catchUpRun(space: actions.space))
            if card.state == .error { catchUpError = card.error }
        } catch let EngineFailure.engine(e) {
            catchUpError = e
        } catch {
            catchUpError = EngineError(code: "failed", message: ScreenErrors.message(error))
        }
    }

    public func closeCatchUp() async {
        catchUpError = nil
        do { try await client.command(.catchUpClear(space: actions.space)) } catch { actions.report(error) }
    }

    // MARK: Pull to refresh

    public func refresh() async {
        refreshing = true
        defer { refreshing = false }
        do { try await client.command(.engineRefresh) } catch { actions.report(error) }
    }

    /// Off screen for a minute pauses the views; back on screen resumes them (plan 3.2).
    public func setVisible(_ visible: Bool) {
        home.setVisible(visible)
        places.setVisible(visible)
        tree.setVisible(visible)
    }

    // MARK: Drops

    /// Notes dropped on a folder card move into it.
    public func dropNotes(_ items: [NoteDragItem], on folder: FolderCard) async {
        // A multi-selection with folders in it (a folder's page, the Folders page): all of it goes inside.
        if items.contains(where: { !$0.folders.isEmpty }) {
            await FolderDrops.dropItems(items, into: FolderTarget(id: folder.id, name: folder.name), links: folderLinks, actions: actions)
            return
        }
        let notes = items.flatMap(\.notes)
        var from: [String: String?] = [:]
        for n in notes { from[n.id] = n.folderId }
        await actions.move(notes.map(\.id), to: FolderTarget(id: folder.id, name: folder.name), from: from)
    }

    /// A selection of folders (the Folders page's Move to folder) into `target` (nil id: the top level), with one
    /// toast and Undo.
    public func moveFolders(_ ids: [String], to target: FolderTarget) async {
        let refs = ids.map { FolderRef(id: $0, name: "", parentId: nil) }
        await FolderDrops.dropItems([NoteDragItem(notes: [], folders: refs)], into: target, links: folderLinks, actions: actions)
    }

    /// A folder dropped on a folder card: before, inside or after it (by where on the card), or on the section
    /// itself (`target` nil): the top level.
    public func dropFolder(_ item: FolderDragItem, on target: FolderCard?, zone: FolderRules.Zone) async {
        await FolderDrops.drop(item, targetId: target?.id, targetName: target?.name, zone: zone, links: folderLinks, actions: actions)
    }
}

enum FolderDrops {
    @MainActor
    static func drop(_ item: FolderDragItem, targetId: String?, targetName: String?, zone: FolderRules.Zone, links: [FolderRules.Link], actions: NoteActions) async {
        switch FolderRules.resolveDrop(links, dragged: item.id, target: targetId, zone: zone) {
        case .refused(let problem):
            actions.feedback.haptic(.error)
            actions.feedback.toast(ScreenToast(FolderRules.message(problem), tone: .error))
        case .move(_, changed: false):
            return
        case .move(let place, changed: true):
            let message = place.parentId == nil ? (zone == .inside ? "Moved to the top level" : "Moved") : (zone == .inside ? "Moved to \(targetName ?? "the folder")" : "Moved")
            await actions.moveFolder(item.id, to: place, message: message)
        }
    }
}
