// One Mac window's frame state (docs/NATIVE_APP_PLAN.md section 4.5): its tabs and history, the live values the
// sidebar and bars show (session, home, folders, sync status, places), what the note page says about itself
// (note.meta, editor.state, editor.panel), toasts, and every action the frame offers. All data comes from the
// window's EngineClient (its Page View); native holds no authority. The views (FrameViews) only draw this and
// call its actions; the app (apps/mac) implements `FrameHost` for what belongs to the app (places, Settings,
// windows, sign-in).
#if os(macOS)
import AppKit
#endif
import Foundation
import Observation
import FoleviEngine
import FoleviDesign
import FoleviScreens

/// What the frame asks of the app around it.
@MainActor
public protocol FrameHost: AnyObject {
    /// Settings window (a section id from the web's Settings, or nil for the last one).
    func frameOpenSettings(section: String?)
    /// Opens another place in this Mac's windows (and a space in it).
    func frameSwitchPlace(_ place: String, space: String?)
    func frameSignInAnotherAccount()
    func frameSignOut(place: String)
    /// Sign out without asking again (the screen already warned about unsynced changes and the person confirmed).
    func frameSignOutConfirmed(place: String)
    /// A file a notification delivers (an export).
    func frameDownloadFile(_ id: String)
    func frameMoveOrCopy()
    /// "Move to another place…": the same dialog with these folders and notes picked.
    func frameMoveOrCopy(folders: [String], notes: [String])
    func frameOpenHelp()
    func frameOpenExternal(_ url: URL)
    func frameOpenInNewWindow(_ route: FrameRoute)
    /// Tabs or the route changed (window restoration saves).
    func frameStateChanged()
    /// Whether a note can float in its own small window (the Mac).
    var frameCanFloatNotes: Bool { get }
    /// Floats a note in its own small window, on top of other apps (the Mac), or brings its window forward.
    func frameFloatNote(_ id: String)
    /// This device's own app lock (the iPad's Face ID, Touch ID or passcode), shown as Settings > This device; nil
    /// where the app has none (the Mac).
    var frameDeviceLock: FrameDeviceLock? { get }
}

public extension FrameHost {
    func frameMoveOrCopy(folders: [String], notes: [String]) { frameMoveOrCopy() }
    var frameCanFloatNotes: Bool { false }
    func frameFloatNote(_ id: String) {}
    var frameDeviceLock: FrameDeviceLock? { nil }
}

/// A device's app lock as Settings > This device changes it (the iPhone's PhoneSettingsHost.lock).
public struct FrameDeviceLock {
    /// On, after how many seconds in the background it asks again, and how it unlocks ("faceID", "touchID",
    /// "opticID", "passcode", or "none" when the device has no passcode).
    public var state: @MainActor () -> (on: Bool, after: Int, method: String)
    /// Turns it on or off (on asks to unlock once first).
    public var set: @MainActor (Bool) async -> Void
    public var setAfter: @MainActor (Int) -> Void

    public init(state: @escaping @MainActor () -> (on: Bool, after: Int, method: String), set: @escaping @MainActor (Bool) async -> Void, setAfter: @escaping @MainActor (Int) -> Void) {
        self.state = state
        self.set = set
        self.setAfter = setAfter
    }
}

public struct FrameToast: Identifiable, Equatable, Sendable {
    public enum Tone: Sendable { case info, success, error }
    public let id: UUID
    public var message: String
    public var tone: Tone
    public var actionTitle: String?
    /// What the button does (opaque to views).
    let action: Action?

    enum Action: Sendable {
        case engine(String)
        case undo(ToastUndo)
        case retrySync
        /// A screen's own button (FoleviScreens' ScreenToast).
        case run(@MainActor @Sendable () -> Void)
    }

    public static func == (a: FrameToast, b: FrameToast) -> Bool { a.id == b.id }
}

/// Back and forward through the routes one tab showed (⌘[ and ⌘]): each tab keeps its own (FrameTab.history), as
/// Finder's tabs do.
public struct RouteHistory: Equatable, Sendable {
    public private(set) var items: [FrameRoute] = [.home]
    public private(set) var index = 0
    public static let limit = 100

    public init() {}

    /// A history that starts at `route` (a new tab's).
    public init(_ route: FrameRoute) { items = [route] }

    public var current: FrameRoute { items[index] }
    public var canGoBack: Bool { index > 0 }
    public var canGoForward: Bool { index < items.count - 1 }

    public mutating func push(_ route: FrameRoute) {
        guard route != current else { return }
        items.removeSubrange((index + 1)...)
        items.append(route)
        if items.count > Self.limit { items.removeFirst(items.count - Self.limit) }
        index = items.count - 1
    }

    public mutating func back() -> FrameRoute? {
        guard canGoBack else { return nil }
        index -= 1
        return items[index]
    }

    public mutating func forward() -> FrameRoute? {
        guard canGoForward else { return nil }
        index += 1
        return items[index]
    }

    /// A note that's gone (Trash) leaves the history (`fallback` stays if nothing else would).
    public mutating func forget(_ route: FrameRoute, fallback: FrameRoute = .home) {
        let cur = current
        items.removeAll { $0 == route }
        if items.isEmpty { items = [fallback] }
        index = items.lastIndex(of: cur) ?? (items.count - 1)
    }
}

/// The engine clients of the windows that are open, oldest first, held weakly: what the app-wide helpers (card
/// covers, card line breaks) ask, so none of them keeps one window's engine or asks one that has stopped.
@MainActor
enum LiveEngines {
    private final class Entry { weak var client: EngineClient?; init(_ c: EngineClient) { client = c } }
    private static var entries: [Entry] = []

    static func add(_ client: EngineClient) {
        entries.removeAll { $0.client == nil || $0.client === client }
        entries.append(Entry(client))
    }

    static func remove(_ client: EngineClient) {
        entries.removeAll { $0.client == nil || $0.client === client }
    }

    /// The first that is ready, else the first still open.
    static var first: EngineClient? {
        let live = entries.compactMap(\.client)
        return live.first { $0.state == .ready } ?? live.first
    }

    static var count: Int { entries.compactMap(\.client).count }
}

@MainActor
@Observable
public final class FrameModel {
    public let client: EngineClient
    public let tabs = TabsModel()
    /// Back and Forward of the tab on screen (each tab keeps its own).
    public var history: RouteHistory { tabs.active.history }
    @ObservationIgnored public weak var host: (any FrameHost)?
    /// Where a search route goes instead of a tab (the Mac's window: its command palette, MAC-61); nil: a tab.
    @ObservationIgnored public var searchInPalette: (@MainActor (String) -> Void)?

    // Live values (the engine's views).
    public let session: ValueStore<SessionValue>
    public let home: ValueStore<HomeValue>
    public let folders: ValueStore<FoldersTreeValue>
    public let sync: ValueStore<SyncStatusValue>
    public let places: ValueStore<PlacesValue>
    /// The sidebar's layout (its items on the sidebar or under More, in this person's order), watched once the
    /// sidebar or Customize sidebar first asks.
    @ObservationIgnored public private(set) lazy var sidebarLayout = SidebarLayoutStore(client: client) { [weak self] message in
        self?.toast(message, tone: .error)
    }

    /// What the note page said about each note it showed (titles, star, access), by id.
    public private(set) var noteMeta: [String: NoteMeta] = [:]
    public private(set) var editorState: EditorStateEvent?
    public private(set) var editorPanel: EditorPanel?
    /// What each note's own sidebar shows (`note.tools`, revision 14), by note id.
    public private(set) var noteTools: [String: NoteToolsEvent] = [:]
    /// The note the Page View shows now (after note.show answered).
    public private(set) var shownNote: String?
    /// The last note whose first frame the page drew (`note.ready`, or note.show answering `ready`): the content
    /// keeps what was on screen over the page until then, so a note never shows as a blank page first.
    public private(set) var drawnNote: String?
    /// What the page was last told of the shown note's tab.
    private var shownPanes: ShownNote?
    /// Where in the note being opened to go; told to the page once, with the note.
    @ObservationIgnored private var noteSpot: FrameNoteSpot?
    private struct ShownNote: Equatable {
        var id: String
        var panes: [String]?
        var sizes: [Double]?
        var tabs: [PaneTab]
    }
    /// Which full-screen web gate the page shows (sign in, onboarding, lock), as `gate.changed` says.
    /// Nil while the engine is up; "loading" while it isn't attached (signed out, switching places, a lock).
    public private(set) var gate: String?
    /// The whole last `gate.changed` (its words, fields and buttons), for the native gate screen.
    public var gateEvent: GateChangedEvent? { gateSeen ? lastGateEvent : client.hello?.gate }
    private var lastGateEvent: GateChangedEvent?
    public private(set) var toasts: [FrameToast] = []
    /// Notifications (`notifications.list`): nil until the engine answers.
    public private(set) var notifications: NotificationsValue?
    public private(set) var notificationsUnavailable = false

    /// The notes floating in their own windows (the Mac's Float Note): their tabs say so. The app keeps it current.
    public var floatingNotes: Set<String> = []

    /// Floats a note in its own small window (the tab's menu, Window > Float Note), or brings its window forward.
    public func floatNote(_ id: String) { host?.frameFloatNote(id) }

    /// The sidebar is collapsed (⌘\, View > Hide Sidebar).
    public var sidebarCollapsed = false
    /// iPad: the window is too narrow for the sidebar beside the content (portrait, Split View), so the sidebar
    /// slides over the content when asked for and goes again once something in it is picked.
    public var sidebarFloats = false
    /// iPad: the floating sidebar is out.
    public var sidebarOverlayShown = false
    /// When the window last started to change size (the app says, before it does: an iPhone Duo folding or opening,
    /// a rotation). The split view reports its columns as the size changes, and that report isn't the person hiding
    /// the sidebar (IPadFrameView).
    @ObservationIgnored public var windowResizedAt = Date.distantPast

    /// ⌘\ and the bar's sidebar button: the floating sidebar in or out on a narrow iPad, else collapse or expand.
    public func toggleSidebar() {
        if sidebarFloats { sidebarOverlayShown.toggle() } else { sidebarCollapsed.toggle() }
    }

    #if os(macOS) || os(iOS)
    /// The sidebar is hidden: by its button, ⌘\ or View > Hide Sidebar (`sidebarCollapsed`), or by Focus mode on a
    /// note.
    public var sidebarHidden: Bool { sidebarCollapsed || (route.isNote && focusMode) }
    /// The note's tools (its outline, comments, tasks, attachments, Find) in the inspector on the card's right.
    /// The top bar's Note Tools button shows or hides them; the frame keeps the choice.
    public var noteToolsShown = true
    /// Asks the top bar's search field for the keyboard (⌘K, Edit > Search All Notes): each ask counts up.
    public var barSearchFocus = 0
    /// The room the card's floating controls take at its top (MacLook.barHeight): screens and the note page start
    /// below it and run on under it.
    public var barHeight: CGFloat { MacLook.barHeight }
    /// Each screen's own controls for the card's glass controls (CardItems.swift), by the screen's tab key: the one on
    /// show is drawn before the search capsule.
    var cardItems: [String: CardItems] = [:]
    /// The title bar's bell: the notifications popover, anchored to it (the sidebar's controller shows it).
    @ObservationIgnored public var showNotifications: (@MainActor (NSView?) -> Void)?
    /// The title bar's sync status: the sync popover, anchored to it (the sidebar's controller shows it).
    @ObservationIgnored public var showSync: (@MainActor (NSView?) -> Void)?
    #endif
    /// This Mac's Touch ID for its encryption keys (the app sets it from E2eeKeys; nil in tests and the demo).
    public var touchId: TouchIdHook?
    #if DEBUG
    /// Each tab's frame in the window (top-left points), for scripts that click and drag tabs.
    @ObservationIgnored public var debugTabFrames: [String: CGRect] = [:]
    /// The tab strip's scroll and sizes (Debug: screens.mjs --strip reads them).
    @ObservationIgnored public var debugStrip: [String: CGFloat] = [:]
    #endif

    /// Titles of the note tabs (`notes.meta`, revision 8), so restored tabs and notes renamed elsewhere stay current.
    @ObservationIgnored private var tabMeta: ValueStore<NotesMetaValue>?
    @ObservationIgnored private var tabMetaIds: [String] = []
    @ObservationIgnored private var tabMetaObserver: Task<Void, Never>?

    @ObservationIgnored private var eventsTask: Task<Void, Never>?
    /// Follows the session's space, so the strip knows whose tabs it shows from the start.
    @ObservationIgnored private var spaceObserver: Task<Void, Never>?
    @ObservationIgnored private var closeNoteTask: Task<Void, Never>?
    /// How long a note stays mounted in the Page View after a native screen comes in front (plan 2.4).
    @ObservationIgnored public var keepNoteMounted: Duration = .seconds(30)

    public init(client: EngineClient) {
        self.client = client
        session = client.watch(.session, snapshotKey: "session")
        home = client.watch(.home(), snapshotKey: "home")
        folders = client.watch(.foldersTree(), snapshotKey: "folders.tree")
        sync = client.watch(.syncStatus)
        places = client.watch(.placesList, snapshotKey: "places.list")
        client.start()
        eventsTask = Task { [weak self] in
            guard let stream = self?.client.events() else { return }
            for await event in stream {
                guard let self else { return }
                self.handle(event)
            }
        }
        // (The model is never held over the wait: the store is, until the task is cancelled.)
        spaceObserver = Task { [weak self] in
            while !Task.isCancelled {
                guard let session = self?.session else { return }
                if let s = session.value?.space { self?.entered(space: s) }
                await nextChange { _ = session.value?.space }
            }
        }
        #if os(macOS) || os(iOS)
        pictures.frame = self
        #endif
        // Small web text drawn natively (a card's preview) takes the page's own line breaks (`text.layout`), as
        // WebKit sets the card's clamped, `text-wrap: pretty` paragraph. (The iPhone's frame sets its own.)
        // (These two are shared by every window, so whichever window's engine is up answers. They held the first
        // window's client: it outlived its window, and once that window closed every other window's cards asked a
        // stopped engine, so their covers and line breaks never came.)
        LiveEngines.add(client)
        if WebLineLayout.shared.requester == nil {
            WebLineLayout.shared.requester = { style, texts in
                guard let client = LiveEngines.first else { throw CancellationError() }
                let r = try await client.command(.textLayout(
                    texts: texts,
                    family: style.family == .display ? .display : .sans,
                    pxSize: Double(style.size), pxLineHeight: Double(style.lineHeight), weight: Int(style.weight),
                    pxLetterSpacing: Double(style.letterSpacing), pxWidth: Double(style.width),
                    wrap: style.wrap == .balance ? .balance : style.wrap == .wrap ? .wrap : .pretty,
                    pre: style.pre, clamp: style.clamp))
                return r.lines
            }
        }
        // Note cards with the person's own style image fetch it, and its colours, through `files.urls`.
        if CoverFiles.shared.loader == nil {
            CoverFiles.shared.loader = { ids in
                guard let client = LiveEngines.first else { throw CancellationError() }
                return try await CoverFiles.engineLoader(client)(ids)
            }
        }
    }

    /// Foli DNA's saved views for the sidebar, watched from the first time the sidebar shows them.
    @ObservationIgnored private var dnaViewsStore: ValueStore<GraphViewsValue>?
    public var dnaViews: ValueStore<GraphViewsValue> {
        if let s = dnaViewsStore { return s }
        let s = client.watch(.graphViews())
        dnaViewsStore = s
        return s
    }

    /// Ends the model's work (the window closed).
    public func stop() {
        eventsTask?.cancel()
        spaceObserver?.cancel()
        closeNoteTask?.cancel()
        tabMetaObserver?.cancel()
        tabMeta?.cancel()
        session.cancel()
        home.cancel()
        folders.cancel()
        sync.cancel()
        places.cancel()
        dnaViewsStore?.cancel()
        LiveEngines.remove(client)
        client.stop()
    }

    public var route: FrameRoute { tabs.activeRoute }
    /// The engine is up and no gate screen is asked for: the native frame shows (otherwise the page's own gate
    /// screens do, full window). Before any `gate.changed`, hello's `gate` says (revision 3).
    public var isEngineReady: Bool {
        guard client.state == .ready else { return false }
        return (gateSeen ? gate : client.hello?.gate.gate) == nil
    }

    private var gateSeen = false

    /// The sidebar's sections now.
    public var sidebar: [SidebarNode] { SidebarModel.sections(session: session.value, home: home.value, tree: folders.value) }

    /// The meta of the note on screen (nil on native screens).
    public var activeNote: NoteMeta? { route.noteId.flatMap { noteMeta[$0] } }

    /// The place and space for the sidebar's header and the account button.
    public var spaceName: String {
        guard let s = session.value else { return "Folevi" }
        if s.mode == .local { return "On this \(ThisDevice.noun)" }
        return s.spaces.first { $0.id == s.space }?.name ?? "Personal"
    }

    public var accountName: String {
        guard let s = session.value else { return "" }
        return s.profile.name.isEmpty ? s.profile.email : s.profile.name
    }

    /// Unread notifications in the open place (from places.list until the notifications view answers).
    public var unreadCount: Int {
        if let n = notifications { return n.unread }
        guard let p = places.value else { return 0 }
        return p.places.first { $0.id == p.current }?.unread ?? 0
    }

    // MARK: navigation

    /// Shows a route in this window (its own tab, or the one it has; a folder in a folder tab, TabsModel.show).
    /// Every caller gets the tab rules here: the sidebar, folder cards, the Folders page, a folder page's path,
    /// links from the page (`navigate.request`).
    /// `fromPage: false` for the sidebar and "+": a fresh tab with no way back (TabsModel.show).
    public func open(_ route: FrameRoute, _ opening: TabsModel.Opening = .newTab, title: String? = nil, icon: String? = nil, fromPage: Bool = true) {
        // The Mac searches in its command palette, the query filled in (a folevi://search link, /search?q=): not the
        // iPhone's search screen in a tab (MAC-61).
        if case .search(let q) = route, let searchInPalette { return searchInPalette(q) }
        // Settings are their own window on the Mac (docs/MAC_NATIVE_LOOK.md), their own sheet in the iPad's wide layout:
        // a /settings link opens it at its section.
        if Self.settingsApart, case .web(let p) = route, p == "/settings" || p.hasPrefix("/settings/") || p.hasPrefix("/settings?"), let host {
            return host.frameOpenSettings(section: MacSettingsSection(path: p)?.rawValue)
        }
        let shown = tabs.show(route, opening, fromPage: fromPage)
        // (A folder tab's id is its own; a joined note's name goes to its pane.)
        if let title { tabs.setTitle(title, icon: icon, for: shown.isFolderBrowsing ? tabs.activeID : shown.tabKey) }
        routeChanged()
    }

    /// Opens a note at a block (a task's to-do, a search match, a citation) or a comment thread, as the web's
    /// `/d/<id>#block-<id>` links do. With neither it's `open(.note(id))`.
    public func openNote(_ id: String, blockId: String? = nil, threadId: String? = nil, _ opening: TabsModel.Opening = .newTab) {
        let block = blockId.flatMap { $0.isEmpty ? nil : $0 }, thread = threadId.flatMap { $0.isEmpty ? nil : $0 }
        noteSpot = block == nil && thread == nil ? nil : FrameNoteSpot(noteId: id, blockId: block, threadId: thread)
        open(.note(id), opening)
    }

    /// Opens a web path, at the block or comment it names if it names one.
    public func open(path: String) {
        if let spot = FrameNoteSpot(path: path) { return openNote(spot.noteId, blockId: spot.blockId, threadId: spot.threadId) }
        open(FrameRoute(path: path))
    }

    /// Whether Settings open apart from the tabs (the Mac's window, the iPad's wide layout's sheet), not in a tab.
    static var settingsApart: Bool {
        #if os(macOS)
        true
        #else
        MacLook.padWide
        #endif
    }

    /// Adds a route's tab without going there (TabsModel.addInBackground), named `title` until the engine names it.
    public func openInBackground(_ route: FrameRoute, title: String? = nil, fromPage: Bool = true) {
        guard let id = tabs.addInBackground(route, fromPage: fromPage) else { return }
        if let title { tabs.setTitle(title, for: id) }
        updateViewTitles()
        host?.frameStateChanged()
    }

    /// Whether Back goes anywhere (the tab's own history, or the tab it was opened from).
    public var canGoBack: Bool { tabs.canGoBack }

    /// Back in the tab on screen (its own history, Finder style; then the tab it was opened from).
    public func goBack() {
        guard tabs.goBack() != nil else { return }
        routeChanged()
    }

    public func goForward() {
        guard tabs.goForward() != nil else { return }
        routeChanged()
    }

    /// Bumped by Reload (the right-click menu's): the native screen on show reads its data again.
    public private(set) var screenReloads = 0

    public func reloadScreen() { screenReloads += 1 }

    public func selectTab(_ id: String) {
        guard tabs.select(id: id) != nil else { return }
        routeChanged()
    }

    public func selectTab(number n: Int) {
        guard tabs.select(number: n) != nil else { return }
        routeChanged()
    }

    public func nextTab(_ step: Int = 1) {
        tabs.selectNext(step)
        routeChanged()
    }

    public func closeTab(_ id: String? = nil) {
        tabs.close(id ?? tabs.activeID)
        routeChanged()
    }

    public func closeOtherTabs(_ id: String) {
        tabs.closeOthers(id)
        routeChanged()
    }

    public func closeTabsToTheRight(of id: String) {
        tabs.closeToTheRight(of: id)
        routeChanged()
    }

    public func closeTabsToTheLeft(of id: String) {
        tabs.closeToTheLeft(of: id)
        routeChanged()
    }

    public func closeAllTabs() {
        tabs.closeAll()
        routeChanged()
    }

    public func setTabPinned(_ id: String, _ pinned: Bool) {
        tabs.setPinned(id, pinned)
        host?.frameStateChanged()
    }

    /// Whether the Tab Overview (every tab as a picture) is showing.
    public var overviewShown = false {
        willSet {
            // The tab on screen pictured as it is now, before the overview covers it.
            if newValue, !overviewShown { captureTab?() }
        }
        didSet {
            #if os(macOS) || os(iOS)
            if overviewShown { preview.hide() }
            #endif
        }
    }
    /// Pictures the tab on screen as it's drawn now (ContentViewController): the Tab Overview's picture of it.
    @ObservationIgnored public var captureTab: (@MainActor () -> Void)?
    /// The tab picture under the pointer in the strip, and the notes' pictures.
    #if os(macOS) || os(iOS)
    public let preview = TabPreviewState()
    public let pictures = TabPictureStore()
    #endif

    // MARK: joined notes

    /// Joins `note` to the tab `id`, on its right, and shows it there.
    public func joinNote(_ note: String, to id: String) {
        guard tabs.join(id, note: note) != nil else { return }
        routeChanged()
    }

    public func unjoinTab(_ id: String, gap: Int? = nil) {
        if let gap { tabs.unjoin(id, gap: gap) } else { tabs.unjoinAll(id) }
        routeChanged()
    }

    public func movePane(in id: String, from: Int, to: Int) {
        tabs.movePane(id, from: from, to: to)
        routeChanged()
    }

    public func detachPane(_ note: String, from id: String) {
        tabs.detachPane(id, note: note)
        routeChanged()
    }

    public func setPaneSizes(_ sizes: [Double]?, in id: String) {
        tabs.setSizes(id, sizes)
        host?.frameStateChanged()
    }

    public func reopenClosedTab() {
        guard tabs.reopenClosed() != nil else { return }
        routeChanged()
    }

    public func moveTab(_ id: String, to index: Int) {
        tabs.move(id, to: index)
        host?.frameStateChanged()
    }

    /// Restores this window's tabs (window restoration).
    public func restore(_ saved: TabsModel.Saved) {
        tabs.restore(saved)
        // Saved in another space than the one the engine is in now: that space's tabs come out.
        if let s = session.value?.space { swapTabs(to: s) }
        routeChanged()
    }

    /// The window shows a space (Personal or a workspace): its own tabs come out (each with its Back and Forward),
    /// the other's are put away. Floating notes stay as they are. Returns whether the strip changed.
    @discardableResult
    private func swapTabs(to space: String) -> Bool {
        tabs.enter(space: space)
    }

    private func entered(space: String) {
        guard swapTabs(to: space) else { return }
        shownNote = nil
        routeChanged()
    }

    /// The route on screen changed: the Page View shows the note (or lets it go a little later).
    private func routeChanged() {
        host?.frameStateChanged()
        if let id = route.noteId {
            closeNoteTask?.cancel()
            closeNoteTask = nil
            // The note's tab as the page draws it: its joined notes and their sizes, and the other notes open in tabs
            // (the Join picker's list). Sent again whenever any of it changes.
            let tab = tabs.active
            let others = tabs.tabs.filter { !$0.isHome && !$0.isJoined && $0.route.noteId != nil && $0.id != tab.id }
                .prefix(50).map { PaneTab(id: $0.route.noteId!, title: tabs.label($0)) }
            let shown = ShownNote(id: id, panes: tab.isJoined ? tab.panes : nil, sizes: tab.isJoined ? tab.sizes : nil, tabs: Array(others))
            let spot = noteSpot?.noteId == id ? noteSpot : nil
            noteSpot = nil
            guard shownNote != id || shownPanes != shown || spot != nil else { return }
            shownNote = id
            shownPanes = shown
            Task { [weak self] in
                guard let self else { return }
                do {
                    let reply = try await self.client.editor(.noteShow(id: id, panes: shown.panes, sizes: shown.sizes, tabs: shown.tabs.isEmpty ? nil : shown.tabs, blockId: spot?.blockId, threadId: spot?.threadId))
                    if reply.ready, self.drawnNote != reply.id { self.drawnNote = reply.id }
                    if let meta = try? await self.client.query(.noteMeta(id: id)) { self.took(meta) }
                } catch let f as EngineFailure {
                    // (Only for the note still asked for: one the person already left says nothing.)
                    guard self.shownNote == id else { return }
                    self.shownNote = nil
                    // (Shown again once the page is back: still at its block.)
                    if self.noteSpot == nil { self.noteSpot = spot }
                    if f.code != BridgeErrorCode.engineNotReady.rawValue, f.code != BridgeErrorCode.pageGone.rawValue { self.toast(f.message, tone: .error) }
                } catch {}
            }
        } else if shownNote != nil, closeNoteTask == nil {
            let wait = keepNoteMounted
            closeNoteTask = Task { [weak self] in
                try? await Task.sleep(for: wait)
                guard let self, !Task.isCancelled, self.route.noteId == nil else { return }
                self.closeNoteTask = nil
                self.shownNote = nil
                _ = try? await self.client.editor(.noteClose)
            }
        }
        updateViewTitles()
    }

    /// Folder and tag tabs take their names from the tree.
    private func updateViewTitles() {
        watchTabTitles()
        guard let tree = folders.value else { return }
        for t in tabs.tabs {
            switch t.route {
            case .folder(let id): if let f = tree.folders.first(where: { $0.id == id }) { tabs.setTitle(f.name, for: t.id) }
            case .tag(let id): if let g = tree.tags.first(where: { $0.id == id }) { tabs.setTitle("#\(g.name)", for: t.id) }
            default: break
            }
        }
    }

    /// Keeps a `notes.meta` view on the note tabs (one subscription for all of them, up to 200).
    private func watchTabTitles() {
        let ids = Array(tabs.tabs.flatMap { $0.panes ?? [$0.route.noteId].compactMap { $0 } }.prefix(200))
        guard ids != tabMetaIds else { return }
        tabMetaIds = ids
        forgetNotes(keeping: Set(tabs.tabs.flatMap { $0.panes ?? [$0.route.noteId].compactMap { $0 } }))
        tabMeta?.cancel()
        tabMetaObserver?.cancel()
        guard !ids.isEmpty else { tabMeta = nil; return }
        let store = client.watch(.notesMeta(ids: ids))
        tabMeta = store
        tabMetaObserver = Task { [weak self, weak store] in
            while !Task.isCancelled {
                guard let store, self != nil else { return }
                self?.applyTabMeta(store.value)
                await nextChange { _ = store.value }
            }
        }
    }

    /// What the page said of notes no tab shows any more goes (a note's outline, tasks, attachments, links and
    /// comments: these two grew with every note visited for as long as the window stayed open). A note opened again
    /// says it again.
    func forgetNotes(keeping open: Set<String>) {
        var keep = open
        if let id = route.noteId { keep.insert(id) }
        let meta = noteMeta.keys.filter { !keep.contains($0) }
        if !meta.isEmpty { for id in meta { noteMeta[id] = nil } }
        let tools = noteTools.keys.filter { !keep.contains($0) }
        if !tools.isEmpty { for id in tools { noteTools[id] = nil } }
    }

    func applyTabMeta(_ value: NotesMetaValue?) {
        for n in value?.notes ?? [] where n.found {
            tabs.setTitle(n.title.isEmpty ? "Untitled" : n.title, icon: n.icon, for: n.id)
            // A note moved to Trash elsewhere leaves the strip (unless it's on screen).
            if n.inTrash, route.noteId != n.id { _ = tabs.forget(noteId: n.id) }
        }
    }

    /// Re-reads names after the tree changed (the view calls it from its observer).
    public func refreshTitles() { updateViewTitles() }

    // MARK: events

    func handle(_ event: EngineEvent) {
        switch event {
        case .engineReady:
            // A reloaded page shows no note: show the one on screen again.
            shownNote = nil
            gate = nil
            lastGateEvent = nil
            gateSeen = true
            routeChanged()
            loadNotifications()
        case .gateChanged(let e):
            gateSeen = true
            lastGateEvent = e
            gate = e.gate
            if e.gate == nil { routeChanged() }
        case .noteMeta(let meta):
            took(meta)
        case .noteReady(let e):
            if drawnNote != e.id { drawnNote = e.id }
            if !e.title.isEmpty { tabs.setTitle(e.title, icon: noteMeta[e.id]?.icon, for: e.id) }
        case .editorState(let e):
            if editorState != e { editorState = e }
            if focusMode != e.focus { focusMode = e.focus }
        case .editorPanel(let e):
            if editorPanel != e.panel { editorPanel = e.panel }
        case .noteTools(let e):
            if noteTools[e.noteId] != e { noteTools[e.noteId] = e }
        case .panesChange(let e):
            panesChanged(e)
        case .navigateRequest(let e):
            if e.external, let url = URL(string: e.route) {
                host?.frameOpenExternal(url)
            } else {
                // A link inside a note replaces the note's tab; a link to a screen opens its tab.
                let r = FrameRoute(path: e.noteId.map { "/d/\($0)" } ?? e.route)
                let opening: TabsModel.Opening = r.isNote && route.isNote && !e.newTab ? .replace : .newTab
                if let spot = FrameNoteSpot(path: e.route), r.noteId == spot.noteId {
                    openNote(spot.noteId, blockId: spot.blockId, threadId: spot.threadId, opening)
                } else {
                    open(r, opening)
                }
            }
        case .toast(let e):
            var action: FrameToast.Action?
            var title: String?
            if let a = e.action {
                action = .engine(a.id)
                title = a.label
            } else if let u = e.undo {
                action = .undo(u)
                title = "Undo"
            }
            push(FrameToast(id: UUID(), message: e.message, tone: e.tone == .error ? .error : e.tone == .success ? .success : .info, actionTitle: title, action: action))
        case .placeChanged(let e):
            // Another space: its notes, folders and tabs. The views follow on their own; the strip swaps to that
            // space's tabs (kept per window, as the web keeps them per space).
            shownNote = nil
            swapTabs(to: e.space)
            routeChanged()
        case .syncStatus, .memoryRelieved, .unknown:
            break
        }
    }

    private func took(_ meta: NoteMeta) {
        // A save sends it again, mostly unchanged: writing the same value still woke everything that reads the map.
        guard noteMeta[meta.id] != meta else { return }
        noteMeta[meta.id] = meta
        if meta.found { tabs.setTitle(meta.title.isEmpty ? "Untitled" : meta.title, icon: meta.icon, for: meta.id) }
        if meta.inTrash, route.noteId != meta.id { _ = tabs.forget(noteId: meta.id) }
    }

    // MARK: toasts

    public func toast(_ message: String, tone: FrameToast.Tone = .info, actionTitle: String? = nil, action: (@MainActor @Sendable () -> Void)? = nil) {
        push(FrameToast(id: UUID(), message: message, tone: tone, actionTitle: action == nil ? nil : actionTitle, action: action.map { .run($0) }))
    }

    private func push(_ t: FrameToast) {
        toasts.append(t)
        if toasts.count > 3 { toasts.removeFirst(toasts.count - 3) }
        let id = t.id
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(t.actionTitle == nil ? 4 : 7))
            self?.dismissToast(id)
        }
    }

    public func dismissToast(_ id: UUID) { toasts.removeAll { $0.id == id } }

    /// The toast's button.
    public func runToastAction(_ toast: FrameToast) {
        dismissToast(toast.id)
        switch toast.action {
        case .engine(let id): perform { try await self.client.command(.toastAction(id: id)) }
        case .undo(let u): undo(u)
        case .retrySync: retrySync()
        case .run(let f): f()
        case nil: break
        }
    }

    /// Runs a toast's undo command (the commands the engine attaches undo to).
    private func undo(_ u: ToastUndo) {
        let args = JSONValue.object(u.args)
        func decode<A: Decodable>(_: A.Type) -> A? { (try? JSONEncoder().encode(args)).flatMap { try? JSONDecoder().decode(A.self, from: $0) } }
        switch u.command {
        case .noteStar: if let a = decode(NoteStarArgs.self) { perform { try await self.client.command(Commands.NoteStar(a)) } }
        case .noteArchive: if let a = decode(NoteArchiveArgs.self) { perform { try await self.client.command(Commands.NoteArchive(a)) } }
        case .noteMove: if let a = decode(NoteMoveArgs.self) { perform { try await self.client.command(Commands.NoteMove(a)) } }
        case .noteTrash: if let a = decode(NoteIdsArgs.self) { perform { try await self.client.command(Commands.NoteTrash(a)) } }
        case .noteRestore: if let a = decode(NoteIdsArgs.self) { perform { try await self.client.command(Commands.NoteRestore(a)) } }
        default: toast("That can't be undone from here.", tone: .error)
        }
    }

    // MARK: actions

    /// Runs an engine call; a refusal shows its message as a toast.
    public func perform(_ work: @escaping @MainActor () async throws -> Void) {
        Task { @MainActor in
            do { try await work() } catch let f as EngineFailure {
                let unknown = [BridgeErrorCode.unknownCommand.rawValue, BridgeErrorCode.unknownView.rawValue].contains(f.code)
                self.toast(unknown ? "That isn't available in this version yet." : f.message, tone: .error)
            } catch {
                self.toast("Something went wrong. Try again.", tone: .error)
            }
        }
    }

    /// New note (⌘N, "+"): in the folder on screen, else Drafts; opens it in a new tab ready to type.
    public func newNote(in folderId: String? = nil, template: String? = nil) {
        let folder = folderId ?? { if case .folder(let id) = route { return id } else { return nil } }()
        perform {
            let r = try await self.client.command(.noteCreate(folderId: folder, templateId: template))
            // The toolbar's New note ("+", the menu, the palette) opens a fresh tab; a folder page's keeps the way back.
            self.open(.note(r.id), title: "Untitled", fromPage: folderId != nil)
            _ = try? await self.client.editor(.noteShow(id: r.id, focus: true))
        }
    }

    /// A note made from text (Services, Shortcuts): its first line the title, the rest the body. Opens it.
    @discardableResult
    public func newNote(text: String) async throws -> String {
        let r = try await client.command(.noteCreate(text: text))
        open(.note(r.id))
        return r.id
    }

    /// A task in the Inbox (Shortcuts' Add Task); natural dates are the engine's.
    public func addTask(text: String, dueDate: String?) async throws -> TaskCreateResult {
        try await client.command(.taskCreate(text: text, dueDate: dueDate))
    }

    /// A banner's action (reply, read, done, snooze-hour, snooze-evening, snooze-tomorrow).
    public func notificationAction(id: String, action: String, text: String?, thread: String?) {
        perform { _ = try await self.client.command(.notificationAct(id: id, action: action, text: text, thread: thread)) }
    }

    /// Settings > Appearance from the View menu.
    public func setAppearance(_ a: SettingsUpdateArgs.Appearance) {
        perform { _ = try await self.client.command(.settingsUpdate(appearance: a)) }
    }

    public func newFolder(name: String = "New folder", parent: String? = nil, open: Bool = false) {
        perform {
            let made = try await self.client.command(.folderCreate(name: name, parentId: parent))
            if open { self.open(.folder(made.id)) }
        }
    }

    public func star(_ ids: [String], _ on: Bool) {
        perform { _ = try await self.client.command(.noteStar(ids: ids, starred: on)) }
    }

    public func archive(_ ids: [String], _ on: Bool = true) {
        perform { _ = try await self.client.command(.noteArchive(ids: ids, archived: on)) }
    }

    public func trash(_ ids: [String]) {
        perform {
            _ = try await self.client.command(.noteTrash(ids: ids))
            for id in ids {
                self.tabs.forgetInHistory(.note(id))
                self.tabs.forget(noteId: id)
            }
            self.routeChanged()
        }
    }

    public func move(notes ids: [String], to folderId: String?) {
        perform { _ = try await self.client.command(.noteMove(ids: ids, folderId: folderId)) }
    }

    /// A multi-selection's folders and notes dropped on a sidebar folder (ListSelection): the folders that can go
    /// there and every note move inside it, with one toast saying what went.
    public func move(items: [NoteDragItem], to folderId: String, name: String) {
        let notes = items.flatMap(\.ids)
        let plan = ListSelection.planFolderMoves(FolderRules.links(folders.value?.folders ?? []), ids: items.flatMap(\.folders).map(\.id), into: folderId)
        if let refused = plan.refused.first {
            toast("\(ListSelection.noun(notes: 0, folders: plan.refused.count)) couldn’t move. \(FolderRules.message(refused.problem))", tone: .error)
        }
        guard !plan.move.isEmpty || !notes.isEmpty else { return }
        perform {
            for id in plan.move { _ = try await self.client.command(.folderMove(id: id, parentId: folderId, afterId: nil)) }
            if !notes.isEmpty { _ = try await self.client.command(.noteMove(ids: notes, folderId: folderId)) }
            self.toast("Moved \(ListSelection.noun(notes: notes.count, folders: plan.move.count)) to \(name)", tone: .success)
        }
    }

    /// Nests, un-nests or reorders a folder (refused here first by the web's rules, so a drag never offers a move
    /// the engine would refuse).
    public func move(folder id: String, into parent: String?, after: String?) {
        if let refusal = FolderTree(folders.value?.folders ?? []).canMove(id, into: parent) {
            switch refusal {
            case .selfTarget, .descendant: toast("A folder can't go inside itself.", tone: .error)
            case .tooDeep: toast("Folders nest up to \(FolderTree.maxDepth) levels.", tone: .error)
            }
            return
        }
        perform { _ = try await self.client.command(.folderMove(id: id, parentId: parent, afterId: after)) }
    }

    /// Switches the space inside this place (Personal or a workspace).
    public func switchSpace(_ space: SpaceRef) {
        perform { _ = try await self.client.command(.spaceSwitch(space: space)) }
    }

    public func refresh() {
        perform { _ = try await self.client.command(.engineRefresh) }
    }

    public func retrySync() { refresh() }

    public func runCatchUp() {
        perform { _ = try await self.client.command(.catchUpRun()) }
    }

    /// Joined notes changed on the page (NotePanes: the Join picker, Unjoin, a pane's bar, a resize).
    private func panesChanged(_ e: PanesChangeEvent) {
        let id = tabs.activeID
        switch e.action {
        case .join: if let n = e.note { joinNote(n, to: id) }
        case .unjoin: if let g = e.gap { unjoinTab(id, gap: g) }
        case .move: if let f = e.from, let t = e.to { movePane(in: id, from: f, to: t) }
        case .detach: if let n = e.note { detachPane(n, from: id) }
        case .sizes:
            if case .set(let v) = e.sizes { setPaneSizes(v, in: id) } else { setPaneSizes(nil, in: id) }
            // (The page shows them already; this keeps what it was told in step, so nothing is sent back.)
            shownPanes?.sizes = tabs.active.isJoined ? tabs.active.sizes : nil
        }
    }

    // MARK: the note on screen

    /// Touch-down on a card (plan 4.2): the Page View starts drawing the note before the click ends.
    public func prepare(_ id: String) {
        guard shownNote != id, route.noteId == nil else { return }
        Task { [weak self] in _ = try? await self?.client.editor(.notePrepare(id: id)) }
    }

    public func editor<E: EngineEditorSpec>(_ command: E) {
        guard route.isNote else { return }
        perform { _ = try await self.client.editor(command) }
    }

    /// The note's "..." menu actions: native commands where the engine has them, the note page otherwise.
    public func noteMenu(_ action: NoteMenuAction) { editor(.noteMenu(action: action)) }

    /// The sidebar's Find tab while it shows: steps to the next (1) or the previous (-1) match and says true, or
    /// says false when it has no search going (Find Next and Find Previous then go to the page's own find bar).
    @ObservationIgnored public var stepSidebarFind: (@MainActor (Int) -> Bool)?

    /// Help is to open at its keyboard shortcuts (Help > Keyboard Shortcuts); the Help screen takes it as it shows.
    public var helpAtShortcuts = false

    /// Help > Keyboard Shortcuts: the Help page, scrolled to its shortcuts table.
    public func openHelpShortcuts() {
        helpAtShortcuts = true
        open(.web("/help"))
    }

    /// Focus mode, kept on its own: the title bar's tabs and the window's layout read it, and read through
    /// `editorState` they were all drawn again at every move of the caret (the state carries the block, the marks
    /// and the selection too).
    public private(set) var focusMode = false
    public var noteLocked: Bool { editorState?.locked ?? false }
    public var canLockNote: Bool { editorState?.canLock ?? false }

    /// The floating Ask Foli AI chat (⌘J off a note and off the AI page; FoliAI/AiAskPanel.swift).
    public var askAiOpen = false

    /// ⌘J: on a note its own Foli AI panel (in the note page), on the AI page its box, elsewhere the floating chat.
    public func askAI() {
        if route.isNote { return toggleNoteAI() }
        if route.tabKey == "view:ai" { return NotificationCenter.default.post(name: Self.focusAiComposer, object: nil) }
        askAiOpen.toggle()
    }

    /// A folder the floating chat opens about (its "Ask Foli AI about this folder…"), taken by the chat as it opens.
    public struct AskAbout: Equatable, Sendable {
        public let id: String
        public let name: String
    }

    public var askAbout: AskAbout?

    /// Ask Foli AI about this folder…: the floating chat, a new conversation about the folder (the web's openAsk).
    public func askAI(aboutFolder id: String, name: String) {
        askAbout = AskAbout(id: id, name: name)
        askAiOpen = true
    }

    /// A question the floating chat opens with, ready to send (Foli DNA's "Ask Foli AI" about notes or a cluster).
    public var askQuestion: String?

    /// The floating chat, a new conversation with `question` typed in its box (the web's openAsk(question)).
    public func askAI(question: String) {
        askQuestion = question
        askAiOpen = true
    }

    /// Asks the AI page's box to take the keys.
    public static let focusAiComposer = Notification.Name("FoleviAiFocusComposer")

    /// The Foli AI toggle on a note: its web panel opens or closes.
    public func toggleNoteAI() {
        if editorPanel == .ai { editor(.panelClose) } else { editor(.ai(action: .open)) }
    }

    // MARK: notifications

    public func loadNotifications() {
        Task { [weak self] in
            guard let self else { return }
            do {
                self.notifications = try await self.client.query(.notificationsList)
                self.notificationsUnavailable = false
            } catch {
                self.notificationsUnavailable = true
            }
        }
    }

    public func markNotificationsRead(_ ids: [String]) {
        perform {
            _ = try await self.client.command(.notificationMarkRead(ids: ids, read: true))
            self.loadNotifications()
        }
    }

    public func markAllNotificationsRead() {
        perform {
            _ = try await self.client.command(.notificationMarkAllRead)
            self.loadNotifications()
        }
    }
}

/// Touch ID before this Mac opens its encryption keys: whether it's on and can be, and turning it on (Touch ID asks).
public struct TouchIdHook {
    public let status: @MainActor () -> (on: Bool, available: Bool)
    public let turnOn: @MainActor () async throws -> Bool
    /// Turning it off; answers whether it's on afterwards, as `turnOn` does.
    public let turnOff: @MainActor () async throws -> Bool
    public init(status: @escaping @MainActor () -> (on: Bool, available: Bool), turnOn: @escaping @MainActor () async throws -> Bool, turnOff: @escaping @MainActor () async throws -> Bool = { false }) {
        self.status = status
        self.turnOn = turnOn
        self.turnOff = turnOff
    }
}
