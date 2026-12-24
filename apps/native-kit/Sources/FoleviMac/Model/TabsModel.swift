// The Mac window's tab strip (Craft style, docs/MAC_POLISH_PLAN.md section 2.1 and 3.5), with the web's rules
// (apps/web/src/lib/app/tabs.tsx) so the website and the app behave the same:
//
// - Home is the pinned first tab; every other view gets one tab (one per view kind, one per tag) that follows you
//   inside it; every note opened from a list, Home, search or "+" gets its own tab.
// - Folders open like Finder (the owner, 6 November 2026): a folder or the Folders page shows in a folder tab, which
//   navigates rather than adding a tab. A plain click shows the folder in the folder tab on screen; from Home, a note
//   or any other view it reuses the folder tab used last (or opens one if there is none), so Home, notes and other
//   views are never replaced by a folder. A folder already shown in another tab switches to that tab instead.
//   "Open in new tab", a ⌘-click or a middle-click still add a folder tab behind the one on screen.
//   A folder tab's id is its own (`folders:` and a random key), not its folder's: it is a container that moves
//   between folders, as a joined tab's `join:` id is. Every page (a note, a view, a folder) is still in one tab at most.
// - Each tab keeps its own Back and Forward (Finder style): Back in a folder tab goes to the folder it showed
//   before, in the same tab; in a note's tab to the note a link replaced. Closing a tab drops it (⇧⌘T brings it
//   back with the tab). A page that is in another tab by then switches to that tab instead.
// - A tab opened from a page (Home's See all and cards, a folder card, a note from a list, search, a link)
//   remembers the tab it came from. Back with nowhere left to go in it closes it and shows that tab again, as
//   Safari does (the owner, 21 November 2026). The sidebar and "+" open fresh tabs, with no way back.
// - Opening a page from inside a note (a page link, a nested page) replaces the current note's tab.
// - At most 12 tabs besides Home: opening one more drops the oldest other tab.
// - Closing the tab on screen shows its right neighbour, else its left one, else Home.
// - Closed tabs can be reopened (⇧⌘T), newest first.
// - A pinned tab sits at the strip's start (after Home), half as wide, with no ×; closing others or all keeps it.
// - Notes joined side by side (two or three) are one tab, `join:` and a key; a note sits in at most one tab.
// - Each space (Personal, each workspace) has its own tabs, pinned ones too: switching puts the strip away and
//   brings back the other space's (just Home the first time), as the web keeps them per space.
//
// Pure model (no AppKit): FoleviMacTests drives it directly.
import Foundation
import Observation
import FoleviScreens

public struct FrameTab: Hashable, Sendable, Identifiable, Codable {
    public static let homeID = FrameRoute.homeTabKey
    /// A folder tab's id starts with this (then a random key): it moves between folders, so it isn't one folder's.
    public static let folderPrefix = "folders:"
    static func newFolderID() -> String { folderPrefix + String(UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "").prefix(8)) }
    /// The route's `tabKey`; a folder tab's own `folders:` id; a joined tab's `join:` id.
    public var id: String
    public var path: String
    /// Cached title (the strip draws before the engine answers).
    public var title: String
    /// An emoji for notes that have one.
    public var icon: String?
    /// Kept at the strip's start, half as wide, with no close button (unpin it first).
    public var pinned: Bool = false
    /// Notes joined side by side, left to right (the one with focus is the tab's `path`).
    public var panes: [String]?
    /// Each pane's share of the width (adding up to 1); nil is equal.
    public var sizes: [Double]?
    /// The tab's own Back and Forward (kept while the app runs, not saved; a closed tab keeps it for ⇧⌘T).
    public var history: RouteHistory
    /// The tab this one was opened from (a page's link, card or See all; not the sidebar or "+"): Back with nothing
    /// left in `history` closes this tab and shows that one (Safari's rule). Kept while the app runs, not saved.
    public var opener: String?

    public init(route: FrameRoute, title: String? = nil, icon: String? = nil) {
        id = route.isFolderBrowsing ? Self.newFolderID() : route.tabKey
        path = route.path
        self.title = title ?? route.fallbackTitle
        self.icon = icon
        history = RouteHistory(route)
    }

    /// A joined tab: `panes`, `at` the one with focus.
    public init(joined id: String, panes: [String], at: String, sizes: [Double]? = nil, pinned: Bool = false) {
        self.id = id
        path = FrameRoute.note(at).path
        title = ""
        self.panes = panes
        self.sizes = sizes
        self.pinned = pinned
        history = RouteHistory(.note(at))
    }

    enum CodingKeys: String, CodingKey { case id, path, title, icon, pinned, panes, sizes }

    public init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        path = try c.decode(String.self, forKey: .path)
        title = try c.decode(String.self, forKey: .title)
        icon = try c.decodeIfPresent(String.self, forKey: .icon)
        pinned = try c.decodeIfPresent(Bool.self, forKey: .pinned) ?? false
        panes = try c.decodeIfPresent([String].self, forKey: .panes)
        sizes = try c.decodeIfPresent([Double].self, forKey: .sizes)
        history = RouteHistory(FrameRoute(path: path))
    }

    // (The history is the session's, not part of what a tab is: two tabs that show the same are equal.)
    public static func == (a: FrameTab, b: FrameTab) -> Bool {
        a.id == b.id && a.path == b.path && a.title == b.title && a.icon == b.icon && a.pinned == b.pinned && a.panes == b.panes && a.sizes == b.sizes
    }

    public func hash(into h: inout Hasher) {
        h.combine(id)
        h.combine(path)
        h.combine(title)
        h.combine(icon)
        h.combine(pinned)
        h.combine(panes)
        h.combine(sizes)
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(path, forKey: .path)
        try c.encode(title, forKey: .title)
        try c.encodeIfPresent(icon, forKey: .icon)
        if pinned { try c.encode(true, forKey: .pinned) }
        try c.encodeIfPresent(panes, forKey: .panes)
        try c.encodeIfPresent(sizes, forKey: .sizes)
    }

    public var route: FrameRoute { FrameRoute(path: path) }
    public var isHome: Bool { id == Self.homeID }
    public var isJoined: Bool { (panes?.count ?? 0) > 1 }
    /// A folder tab (it shows a folder or the Folders page, and navigates between them).
    public var isFolderTab: Bool { id.hasPrefix(Self.folderPrefix) }
    /// Whether the tab holds a page (a route's `tabKey`): the one it shows, or one of its joined notes.
    public func holds(_ key: String) -> Bool { id == key || route.tabKey == key || panes?.contains(key) == true }
}

@MainActor
@Observable
public final class TabsModel {
    public static let maxTabs = 12
    /// The most notes joined side by side.
    public static let maxPanes = 3

    /// Home first, then the open tabs in strip order.
    public private(set) var tabs: [FrameTab] = [FrameTab(route: .home)]
    public private(set) var activeID: String = FrameTab.homeID {
        willSet {
            // (Still drawn as it was: the tab's picture is taken now, as Safari takes one when you leave a tab.)
            if newValue != activeID { willLeave?(activeID) }
        }
        didSet {
            guard activeID != oldValue else { return }
            useClock += 1
            usedAt[activeID] = useClock
        }
    }
    /// Called with the tab on screen just before another takes its place (the Tab Overview's pictures).
    @ObservationIgnored public var willLeave: (@MainActor (String) -> Void)?
    /// When each tab was last on screen (a clock that only goes up): a folder clicked from Home or a note reuses the
    /// folder tab used last.
    @ObservationIgnored private var usedAt: [String: Int] = [:]
    @ObservationIgnored private var useClock = 0
    /// Closed tabs, newest last (⇧⌘T).
    public private(set) var closed: [FrameTab] = []
    /// Joined notes' titles (a joined tab is named from them: "A + B").
    public private(set) var paneTitles: [String: String] = [:]
    /// The space the strip's tabs belong to (Personal or a workspace); nil until the engine says.
    public private(set) var space: String?
    /// The other spaces' tabs, put away while this window shows another space.
    private var away: [String: Away] = [:]
    private struct Away {
        var saved: Saved
        var closed: [FrameTab]
    }
    /// The most spaces whose tabs a window keeps.
    static let maxSpaces = 50

    public init() {}

    public var active: FrameTab { tabs.first { $0.id == activeID } ?? tabs[0] }
    public var activeRoute: FrameRoute { active.route }
    public var activeIndex: Int { tabs.firstIndex { $0.id == activeID } ?? 0 }

    public enum Opening: Sendable {
        /// From a list, Home, search, the sidebar or "+": its own tab (or the one it already has).
        case newTab
        /// From inside a note (a page link, a nested page, a breadcrumb): the current note tab follows it.
        case replace
    }

    /// Shows a route, following the web's tab rules. Returns the route now on screen.
    /// `fromPage`: opened from the page on screen (it becomes a new tab's opener); false from the sidebar or "+".
    @discardableResult
    public func show(_ route: FrameRoute, _ opening: Opening = .newTab, fromPage: Bool = true) -> FrameRoute {
        let from = fromPage ? activeID : nil
        if route.isFolderBrowsing { return showFolder(route, from: from) }
        let key = route.tabKey
        if let i = tabs.firstIndex(where: { $0.holds(key) }) {
            // A view's tab follows you inside the view (a search with new words, Tasks' lists); a joined tab's focus
            // follows the note shown.
            if tabs[i].path != route.path {
                tabs[i].path = route.path
                tabs[i].history.push(route)
            }
            activeID = tabs[i].id
            return route
        }
        if opening == .replace, route.isNote, let i = tabs.firstIndex(where: { $0.id == activeID }), !tabs[i].isHome, tabs[i].route.isNote {
            if let panes = tabs[i].panes, let from = tabs[i].route.noteId, let j = panes.firstIndex(of: from) {
                // A link inside a joined note opens in that note's place.
                tabs[i].panes![j] = key
                tabs[i].path = route.path
                tabs[i].history.push(route)
            } else {
                var t = FrameTab(route: route)
                t.pinned = tabs[i].pinned
                t.history = tabs[i].history
                t.opener = tabs[i].opener
                t.history.push(route)
                tabs[i] = t
                activeID = key
            }
            return route
        }
        var t = FrameTab(route: route)
        t.opener = from
        tabs.append(t)
        activeID = key
        trim(keeping: key)
        return route
    }

    /// A folder or the Folders page (Finder style, see the top): the tab that already shows it comes forward;
    /// otherwise the folder tab on screen goes there, else the folder tab used last does, else a new one opens.
    private func showFolder(_ route: FrameRoute, from: String?) -> FrameRoute {
        if let i = tabs.firstIndex(where: { $0.holds(route.tabKey) }) {
            activeID = tabs[i].id
            return route
        }
        if let i = active.isFolderTab ? activeIndex : lastFolderTab() {
            go(i, to: route)
            tabs[i].history.push(route)
            activeID = tabs[i].id
            return route
        }
        var t = FrameTab(route: route)
        t.opener = from
        tabs.append(t)
        activeID = t.id
        trim(keeping: t.id)
        return route
    }

    /// The folder tab on screen last (the rightmost when none has been yet, as after a launch).
    private func lastFolderTab() -> Int? {
        tabs.indices.filter { tabs[$0].isFolderTab }.max { (usedAt[tabs[$0].id] ?? 0, $0) < (usedAt[tabs[$1].id] ?? 0, $1) }
    }

    /// Moves tab `i` to `route` in place (its history is the caller's): a folder tab or a view's tab follows it,
    /// a joined tab's pane with focus becomes it, any other tab becomes that page's tab.
    private func go(_ i: Int, to route: FrameRoute) {
        var t = tabs[i]
        let key = route.tabKey
        if t.isFolderTab, route.isFolderBrowsing {
            guard t.path != route.path else { return }
            t.path = route.path
            // Named again by the engine (FrameModel.updateViewTitles); the icon is the route's.
            t.title = route.fallbackTitle
            t.icon = nil
        } else if !t.isFolderTab, t.holds(key) {
            t.path = route.path
        } else if route.isNote, let panes = t.panes, let from = t.route.noteId, let j = panes.firstIndex(of: from) {
            t.panes![j] = key
            t.path = route.path
        } else {
            var n = FrameTab(route: route)
            n.pinned = t.pinned
            n.history = t.history
            n.opener = t.opener
            t = n
        }
        tabs[i] = t
    }

    /// Back in the tab on screen (its own history; then, in a tab opened from a page, the tab it came from).
    /// Returns the route now on screen, or nil when there's nowhere to go.
    @discardableResult
    public func goBack() -> FrameRoute? { travel(back: true) }

    /// Whether Back goes anywhere: back in the tab's own history, or to the tab it was opened from.
    public var canGoBack: Bool { active.history.canGoBack || openerTab(of: active) != nil }

    /// The open tab `t` came from, if it's still open (Home always is).
    private func openerTab(of t: FrameTab) -> FrameTab? {
        guard let o = t.opener, o != t.id else { return nil }
        return tabs.first { $0.id == o }
    }

    /// Forward in the tab on screen.
    @discardableResult
    public func goForward() -> FrameRoute? { travel(back: false) }

    private func travel(back: Bool) -> FrameRoute? {
        let i = activeIndex
        var h = tabs[i].history
        guard let r = back ? h.back() : h.forward() else {
            // Nothing left in this tab: one opened from a page closes and its opener comes back (Safari's rule).
            guard back, let o = openerTab(of: tabs[i]) else { return nil }
            closed.append(tabs.remove(at: i))
            if closed.count > 20 { closed.removeFirst(closed.count - 20) }
            activeID = o.id
            return o.route
        }
        // A page that's in another tab by now (a page is in one tab at a time): that tab comes forward instead, and
        // this tab stays where it was.
        if let j = tabs.firstIndex(where: { $0.id != tabs[i].id && $0.holds(r.tabKey) }) {
            activeID = tabs[j].id
            return tabs[j].route
        }
        tabs[i].history = h
        go(i, to: r)
        activeID = tabs[i].id
        return r
    }

    /// A page that's gone (a note in the Trash) leaves every tab's history.
    public func forgetInHistory(_ route: FrameRoute) {
        for i in tabs.indices { tabs[i].history.forget(route, fallback: tabs[i].route) }
        for i in closed.indices { closed[i].history.forget(route, fallback: closed[i].route) }
    }

    /// Adds a route's tab behind the one on screen ("Open in new tab", a middle-click on a folder, a sidebar ⌘-click,
    /// a selection's Open in new tabs), as a browser opens a background tab; the tab on screen stays. A page that has a tab already keeps it (a page is
    /// in one tab at a time; a plain click then switches to it). The new tab's id, or nil when none was added.
    @discardableResult
    public func addInBackground(_ route: FrameRoute, fromPage: Bool = true) -> String? {
        guard !tabs.contains(where: { $0.holds(route.tabKey) }) else { return nil }
        var t = FrameTab(route: route)
        if fromPage { t.opener = activeID }
        tabs.append(t)
        trim(keeping: t.id, alsoKeeping: activeID)
        return t.id
    }

    /// Keeps the strip bounded: drops the oldest tabs other than `keeping` (Home never goes).
    private func trim(keeping key: String, alsoKeeping other: String? = nil) {
        while tabs.count - 1 > Self.maxTabs {
            guard let i = tabs.firstIndex(where: { !$0.isHome && !$0.pinned && $0.id != key && $0.id != other }) else { break }
            tabs.remove(at: i)
        }
    }

    /// Closes a tab. Returns the route to show when the closed tab was on screen (nil otherwise).
    @discardableResult
    public func close(_ id: String) -> FrameRoute? {
        guard id != FrameTab.homeID, let i = tabs.firstIndex(where: { $0.id == id }) else { return nil }
        let gone = tabs.remove(at: i)
        closed.append(gone)
        if closed.count > 20 { closed.removeFirst(closed.count - 20) }
        guard gone.id == activeID else { return nil }
        let neighbor = i < tabs.count ? tabs[i] : tabs[i - 1]
        activeID = neighbor.id
        return neighbor.route
    }

    /// Closes every tab but `id` (and Home, and pinned tabs). Returns the route to show if the one on screen went.
    @discardableResult
    public func closeOthers(_ id: String) -> FrameRoute? {
        let others = tabs.filter { !$0.isHome && !$0.pinned && $0.id != id }.map(\.id)
        return closeMany(others, then: id)
    }

    /// Closes the tabs to the right of `id` (pinned ones stay).
    @discardableResult
    public func closeToTheRight(of id: String) -> FrameRoute? {
        guard let i = tabs.firstIndex(where: { $0.id == id }) else { return nil }
        return closeMany(tabs[(i + 1)...].filter { !$0.pinned }.map(\.id), then: id)
    }

    /// Closes the tabs to the left of `id` (Home and pinned ones stay).
    @discardableResult
    public func closeToTheLeft(of id: String) -> FrameRoute? {
        guard let i = tabs.firstIndex(where: { $0.id == id }) else { return nil }
        return closeMany(tabs[..<i].filter { !$0.pinned && !$0.isHome }.map(\.id), then: id)
    }

    /// Closes every tab but Home and the pinned ones.
    @discardableResult
    public func closeAll() -> FrameRoute? {
        closeMany(tabs.filter { !$0.isHome && !$0.pinned }.map(\.id))
    }

    @discardableResult
    public func closeMany(_ ids: [String], then: String? = nil) -> FrameRoute? {
        let gone = Set(ids).subtracting([FrameTab.homeID])
        guard !gone.isEmpty else { return nil }
        let wasActive = gone.contains(activeID)
        closed.append(contentsOf: tabs.filter { gone.contains($0.id) })
        if closed.count > 20 { closed.removeFirst(closed.count - 20) }
        tabs.removeAll { gone.contains($0.id) }
        guard wasActive else { return nil }
        let stay = then.flatMap { t in tabs.first { $0.id == t } } ?? tabs[0]
        activeID = stay.id
        return stay.route
    }

    /// Brings the last closed tab back (⇧⌘T).
    @discardableResult
    public func reopenClosed() -> FrameRoute? {
        while let last = closed.popLast() {
            if tabs.contains(where: { $0.id == last.id || $0.holds(last.route.tabKey) || last.panes?.contains(where: $0.holds) == true || $0.panes?.contains(last.id) == true }) { continue }
            tabs.append(last)
            activeID = last.id
            trim(keeping: last.id)
            return last.route
        }
        return nil
    }

    /// Moves a tab to another place in the strip (drag, or the keyboard). Home stays first; pinned tabs stay among
    /// pinned ones, the others among the others.
    public func move(_ id: String, to index: Int) {
        guard id != FrameTab.homeID, let from = tabs.firstIndex(where: { $0.id == id }) else { return }
        let pins = tabs.filter(\.pinned).count
        let range = tabs[from].pinned ? 1...max(1, pins) : (1 + pins)...max(1 + pins, tabs.count - 1)
        let to = min(range.upperBound, max(range.lowerBound, index))
        guard from != to else { return }
        let tab = tabs.remove(at: from)
        tabs.insert(tab, at: to)
    }

    /// Pins a tab (to the end of the pinned ones) or unpins it (to the start of the others).
    public func setPinned(_ id: String, _ pinned: Bool) {
        guard id != FrameTab.homeID, let i = tabs.firstIndex(where: { $0.id == id }), tabs[i].pinned != pinned else { return }
        var t = tabs.remove(at: i)
        t.pinned = pinned
        let edge = 1 + tabs.filter(\.pinned).count
        tabs.insert(t, at: min(edge, tabs.count))
    }

    // MARK: joined notes (the web's tabs.tsx: join, unjoin, setSizes, movePane, detachPane)

    private func newJoinID() -> String { "join:" + String(UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "").prefix(8)) }

    /// Joins a note to a note's tab, as a new pane on its right (the note's own tab merges in), and shows it.
    @discardableResult
    public func join(_ id: String, note: String) -> FrameRoute? {
        guard let i = tabs.firstIndex(where: { $0.id == id }), !tabs[i].isHome, let at = tabs[i].route.noteId else { return nil }
        let t = tabs[i]
        let panes = t.panes ?? [at]
        guard panes.count < Self.maxPanes, !panes.contains(note) else { return nil }
        // The notes' names as their own tabs knew them (a joined tab is named from them).
        for p in panes where paneTitles[p] == nil { if t.panes == nil, !t.title.isEmpty { paneTitles[p] = t.title } }
        if paneTitles[note] == nil, let own = tabs.first(where: { $0.id == note }), !own.title.isEmpty { paneTitles[note] = own.title }
        var joined = FrameTab(joined: t.panes != nil ? t.id : newJoinID(), panes: panes + [note], at: note, pinned: t.pinned)
        joined.history = t.history
        joined.history.push(.note(note))
        tabs[i] = joined
        tabs.removeAll { $0.id != joined.id && !$0.isJoined && ($0.id == note || $0.route.noteId == note) }
        activeID = joined.id
        return .note(note)
    }

    /// Splits a joined tab at the gap after pane `gap`: each side becomes its own tab (a note's, or still joined).
    public func unjoin(_ id: String, gap: Int) {
        guard let i = tabs.firstIndex(where: { $0.id == id }), let panes = tabs[i].panes, gap >= 0, gap < panes.count - 1 else { return }
        let t = tabs[i]
        let focus = t.route.noteId
        func side(_ p: [String], _ sizes: [Double]?, keep: Bool) -> FrameTab {
            let at = focus.flatMap { p.contains($0) ? $0 : nil } ?? p[0]
            if p.count == 1 {
                var one = FrameTab(route: .note(p[0]), title: paneTitles[p[0]])
                one.pinned = t.pinned
                return one
            }
            let total = sizes?.reduce(0, +) ?? 0
            var joined = FrameTab(joined: keep ? t.id : newJoinID(), panes: p, at: at, sizes: total > 0 ? sizes!.map { $0 / total } : nil, pinned: t.pinned)
            if keep { joined.history = t.history }
            return joined
        }
        let left = side(Array(panes[...gap]), t.sizes.map { Array($0.prefix(gap + 1)) }, keep: true)
        let right = side(Array(panes[(gap + 1)...]), t.sizes.map { Array($0.dropFirst(gap + 1)) }, keep: false)
        tabs.replaceSubrange(i...i, with: [left, right])
        if activeID == t.id, let focus { activeID = left.holds(focus) ? left.id : right.id }
    }

    /// Splits a joined tab into one tab per note.
    public func unjoinAll(_ id: String) {
        guard let n = tabs.first(where: { $0.id == id })?.panes?.count, n > 1 else { return }
        for g in stride(from: n - 2, through: 0, by: -1) { unjoin(id, gap: g) }
    }

    /// A joined tab's pane widths (shares adding up to 1; nil is equal).
    public func setSizes(_ id: String, _ sizes: [Double]?) {
        guard let i = tabs.firstIndex(where: { $0.id == id }), let n = tabs[i].panes?.count else { return }
        tabs[i].sizes = sizes?.count == n ? sizes : nil
    }

    /// Moves a joined tab's pane to another place among its panes (its width goes with it).
    public func movePane(_ id: String, from: Int, to: Int) {
        guard let i = tabs.firstIndex(where: { $0.id == id }), var panes = tabs[i].panes, from != to, panes.indices.contains(from), panes.indices.contains(to) else { return }
        panes.insert(panes.remove(at: from), at: to)
        tabs[i].panes = panes
        if var sizes = tabs[i].sizes, sizes.count == panes.count {
            sizes.insert(sizes.remove(at: from), at: to)
            tabs[i].sizes = sizes
        }
    }

    /// Takes one note out of a joined tab into its own tab, just after it (the rest stay joined, or become one
    /// note's tab). Returns the route to show when the note with focus went out.
    @discardableResult
    public func detachPane(_ id: String, note: String) -> FrameRoute? {
        guard let i = tabs.firstIndex(where: { $0.id == id }), let panes = tabs[i].panes, let j = panes.firstIndex(of: note) else { return nil }
        let t = tabs[i]
        let rest = panes.filter { $0 != note }
        let own = FrameTab(route: .note(note), title: paneTitles[note])
        let wasFocus = t.route.noteId == note
        let kept: FrameTab
        if rest.count == 1 {
            var one = FrameTab(route: .note(rest[0]), title: paneTitles[rest[0]])
            one.pinned = t.pinned
            kept = one
        } else {
            let sizes = t.sizes.map { s in s.enumerated().filter { $0.offset != j }.map(\.element) }
            let total = sizes?.reduce(0, +) ?? 0
            var joined = FrameTab(joined: t.id, panes: rest, at: wasFocus ? rest[0] : (t.route.noteId ?? rest[0]), sizes: total > 0 ? sizes!.map { $0 / total } : nil, pinned: t.pinned)
            joined.history = t.history
            kept = joined
        }
        tabs.replaceSubrange(i...i, with: [kept, own])
        guard activeID == t.id else { return nil }
        activeID = kept.id
        return kept.route
    }

    /// ⌘1 to ⌘8 pick that tab (⌘1 is Home); ⌘9 the last one, as browsers do.
    @discardableResult
    public func select(number n: Int) -> FrameRoute? {
        guard n >= 1 else { return nil }
        let i = n == 9 ? tabs.count - 1 : n - 1
        guard tabs.indices.contains(i) else { return nil }
        activeID = tabs[i].id
        return tabs[i].route
    }

    @discardableResult
    public func select(id: String) -> FrameRoute? {
        guard let t = tabs.first(where: { $0.id == id }) else { return nil }
        activeID = id
        return t.route
    }

    /// ⌃Tab and ⌃⇧Tab, wrapping around.
    @discardableResult
    public func selectNext(_ step: Int = 1) -> FrameRoute {
        let i = (activeIndex + step % tabs.count + tabs.count) % tabs.count
        activeID = tabs[i].id
        return tabs[i].route
    }

    /// The engine said more about a tab's page (note.meta, a folder's name).
    public func setTitle(_ title: String, icon: String? = nil, for id: String) {
        if tabs.contains(where: { $0.panes?.contains(id) == true }) {
            let t = title.isEmpty ? "Untitled" : title
            if paneTitles[id] != t { paneTitles[id] = t }
        }
        guard let i = tabs.firstIndex(where: { $0.id == id }) else { return }
        let t = title.isEmpty ? tabs[i].route.fallbackTitle : title
        if tabs[i].title != t { tabs[i].title = t }
        if tabs[i].icon != icon { tabs[i].icon = icon }
    }

    /// A note went away (moved to Trash, deleted elsewhere): its tab closes.
    @discardableResult
    public func forget(noteId: String) -> FrameRoute? {
        if let t = tabs.first(where: { $0.panes?.contains(noteId) == true }) { return detachAndClose(t.id, noteId) }
        return close(noteId)
    }

    private func detachAndClose(_ id: String, _ note: String) -> FrameRoute? {
        let shown = detachPane(id, note: note)
        let gone = close(note)
        return gone ?? shown
    }

    /// A tab's name: a joined tab's from its notes ("A + B").
    public func label(_ t: FrameTab) -> String {
        if let panes = t.panes { return panes.map { paneTitles[$0] ?? "Untitled" }.joined(separator: " + ") }
        // (A tab kept from an older version has the old "Shared with me" saved with it.)
        if t.id == FrameRoute.shared.tabKey { return FrameRoute.shared.fallbackTitle }
        return t.title.isEmpty ? "Untitled" : t.title
    }

    // MARK: spaces

    /// The window shows another space: this one's tabs (and its closed ones) are put away and that space's come
    /// back, or only Home the first time. The first space named adopts the tabs as they are. Returns whether the
    /// strip changed.
    @discardableResult
    public func enter(space new: String) -> Bool {
        guard let old = space else { space = new; return false }
        guard old != new else { return false }
        away[old] = Away(saved: Saved(tabs: tabs.filter { !$0.isHome }, active: activeID), closed: closed)
        let back = away.removeValue(forKey: new)
        while away.count > Self.maxSpaces, let k = away.keys.first { away.removeValue(forKey: k) }
        place(back?.saved ?? Saved(tabs: [], active: FrameTab.homeID))
        closed = back?.closed ?? []
        space = new
        return true
    }

    // MARK: restoration

    public struct Saved: Codable, Equatable, Sendable {
        public var tabs: [FrameTab]
        public var active: String
        /// The space these tabs belong to (nil before spaces had their own tabs).
        public var space: String?
        /// The other spaces' tabs, by space (only on the window's own save).
        public var spaces: [String: Saved]?
        public init(tabs: [FrameTab], active: String, space: String? = nil, spaces: [String: Saved]? = nil) {
            self.tabs = tabs
            self.active = active
            self.space = space
            self.spaces = spaces
        }
    }

    public var saved: Saved {
        Saved(tabs: tabs.filter { !$0.isHome }, active: activeID, space: space, spaces: away.isEmpty ? nil : away.mapValues(\.saved))
    }

    public func restore(_ saved: Saved) {
        place(saved)
        space = saved.space
        away = [:]
        for (k, v) in (saved.spaces ?? [:]).prefix(Self.maxSpaces) where k != saved.space {
            away[k] = Away(saved: Saved(tabs: v.tabs, active: v.active), closed: [])
        }
    }

    /// Puts saved tabs on the strip (checked again when they come back: a hand-edited file can't break it).
    private func place(_ saved: Saved) {
        var seen = Set<String>([FrameTab.homeID])
        var list = [FrameTab(route: .home)]
        var active = saved.active
        for t in saved.tabs.prefix(Self.maxTabs) where !seen.contains(t.id) {
            let route = FrameRoute(path: t.path)
            if t.panes == nil, route.isFolderBrowsing {
                // A folder tab. One saved when each folder had its own tab (`view:folder:<id>`, or the Folders
                // page's `view:web:/folders`) becomes a folder tab with an id of its own; a folder is in one tab.
                guard t.isFolderTab || t.id == route.tabKey, !seen.contains(route.tabKey) else { continue }
                var f = t
                if !t.isFolderTab {
                    f.id = FrameTab.newFolderID()
                    if active == t.id { active = f.id }
                }
                seen.insert(f.id)
                seen.insert(route.tabKey)
                list.append(f)
                continue
            }
            // A tab's id must be what its path says (a hand-edited file can't make two tabs one).
            if let panes = t.panes {
                guard t.id.hasPrefix("join:"), (2...Self.maxPanes).contains(panes.count), Set(panes).count == panes.count,
                      let at = FrameRoute(path: t.path).noteId, panes.contains(at), panes.allSatisfy({ !seen.contains($0) }) else { continue }
                seen.insert(t.id)
                seen.formUnion(panes)
                list.append(t)
                continue
            }
            guard route.tabKey == t.id else { continue }
            seen.insert(t.id)
            list.append(t)
        }
        tabs = [list[0]] + list.dropFirst().filter(\.pinned) + list.dropFirst().filter { !$0.pinned }
        activeID = list.contains(where: { $0.id == active }) ? active : FrameTab.homeID
    }
}
