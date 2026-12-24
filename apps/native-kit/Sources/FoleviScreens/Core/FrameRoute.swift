// Where a window is, on the Mac or in an iPhone or iPad tab (docs/NATIVE_APP_PLAN.md section 4.5; shared since
// the iOS rebuild, docs/IOS_REBUILD_PLAN.md): a native screen (Home, a list, a folder, search)
// or a note in the Page View. Routes travel as the web's own paths (`/d/<id>`, `/folders/<id>`, `/drafts`), so
// window restoration, `navigate.request`, Home's rows (`HomeRow.route`) and folevi:// links all speak one
// language with the web router (apps/web/src/lib/app/router.tsx `parseRoute`).
import Foundation
import FoleviDesign
import FoleviEngine

/// A place inside a note, as the web's links name it: `/d/<id>#block-<id>` or `/d/<id>#comment-<thread>`. A route only
/// says which note (its tab is the note's, wherever in it you are); this goes along with it (`FrameModel.openNote`).
public struct FrameNoteSpot: Hashable, Sendable {
    public var noteId: String
    public var blockId: String?
    public var threadId: String?

    public init(noteId: String, blockId: String? = nil, threadId: String? = nil) {
        self.noteId = noteId
        self.blockId = blockId
        self.threadId = threadId
    }

    /// The spot a web path names; nil for one that names only a note, or no note.
    public init?(path: String) {
        guard let hash = path.firstIndex(of: "#"), let note = FrameRoute(path: String(path[..<hash])).noteId else { return nil }
        let raw = String(path[path.index(after: hash)...])
        let place = raw.removingPercentEncoding ?? raw
        if place.hasPrefix("block-"), place.count > 6 {
            self.init(noteId: note, blockId: String(place.dropFirst(6)))
        } else if place.hasPrefix("comment-"), place.count > 8 {
            self.init(noteId: note, threadId: String(place.dropFirst(8)))
        } else {
            return nil
        }
    }
}

public enum FrameRoute: Hashable, Sendable {
    case home
    /// Home's Catch me up / Your week card on its own screen.
    case catchUp
    /// All notes, Drafts (`unsorted`), Starred, Archive, Trash, Templates.
    case notes(NotesListView)
    case folder(String)
    case tag(String)
    case shared
    case changes
    /// Tasks on one of its views (Inbox, Today, Upcoming, All, Completed, Mine).
    case tasks(TaskViewName)
    /// The calendar on a day (YYYY-MM-DD), or today.
    case calendar(String?)
    /// Search over the open place (native until the search screen lands, N11).
    case search(String)
    case note(String)
    /// A web route native has no screen for (shown as a placeholder that names it).
    case web(String)

    /// The web path (what restoration saves and links carry).
    public var path: String {
        switch self {
        case .home: return "/documents"
        case .catchUp: return "/catch-up"
        case .notes(let v):
            switch v {
            case .all: return "/notes"
            case .unsorted: return "/drafts"
            case .starred: return "/starred"
            case .archive: return "/archive"
            case .trash: return "/trash"
            case .templates: return "/templates"
            case .folder, .tag: return "/notes"
            }
        case .folder(let id): return "/folders/\(Self.escape(id))"
        case .tag(let id): return "/tags/\(Self.escape(id))"
        case .shared: return "/shared"
        case .changes: return "/changes"
        case .tasks(let v): return "/tasks/\(v.rawValue)"
        case .calendar(let d): return d.map { "/calendar?date=\($0)" } ?? "/calendar"
        case .search(let q):
            var c = URLComponents()
            c.path = "/search"
            if !q.isEmpty { c.queryItems = [URLQueryItem(name: "q", value: q)] }
            return c.string ?? "/search"
        case .note(let id): return "/d/\(Self.escape(id))"
        case .web(let path): return path
        }
    }

    /// Reads a web path (the web router's heads; unknown ones become `.web`). Never fails: "/" is Home.
    public init(path raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespaces)
        let comps = URLComponents(string: trimmed.hasPrefix("/") ? trimmed : "/" + trimmed)
        let parts = (comps?.path ?? trimmed).split(separator: "/").map { String($0).removingPercentEncoding ?? String($0) }
        let a = parts.count > 1 ? parts[1] : nil
        switch parts.first {
        case nil, "documents", "home": self = .home
        case "catch-up": self = .catchUp
        case "notes": self = .notes(.all)
        case "drafts", "unsorted": self = .notes(.unsorted)
        case "starred": self = .notes(.starred)
        case "archive": self = .notes(.archive)
        case "trash": self = .notes(.trash)
        case "templates": self = .notes(.templates)
        case "shared": self = a.map { .web("/shared/\(Self.escape($0))") } ?? .shared
        case "changes": self = .changes
        case "inbox": self = .tasks(.inbox)
        case "tasks": self = .tasks(a.flatMap(TaskViewName.init(rawValue:)) ?? .today)
        case "calendar":
            let date = comps?.queryItems?.first { $0.name == "date" }?.value ?? a
            self = .calendar(date.flatMap { $0.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil ? $0 : nil })
        case "search": self = .search(comps?.queryItems?.first { $0.name == "q" }?.value ?? "")
        case "folders": self = a.map { .folder($0) } ?? .web("/folders")
        case "tags": self = a.map { .tag($0) } ?? .web("/tags")
        case "d": self = a.map { .note($0) } ?? .home
        // A Settings section's pushed screen keeps its `screen` (SettingsKit.tsx's ?screen=<id>).
        case "settings":
            let screen = comps?.queryItems?.first { $0.name == "screen" }?.value
            self = .web((comps?.path ?? trimmed) + (screen.map { "?screen=\($0.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? $0)" } ?? ""))
        // Foli DNA keeps the note it's opened around and a saved view (`/graph?note=<id>`, `?view=<id>`): they were
        // dropped here, so "Foli DNA of this note" showed the whole map (or the last note's).
        case "graph":
            let keep = (comps?.queryItems ?? []).filter { ["note", "depth", "view"].contains($0.name) && !($0.value ?? "").isEmpty }
            var c = URLComponents()
            c.path = "/graph"
            if !keep.isEmpty { c.queryItems = keep }
            self = .web(c.string ?? "/graph")
        // Reviews keeps the note it reviews (`/review?note=<id>`, a note menu's "Review 3 cards in this note").
        case "review":
            let note = comps?.queryItems?.first { $0.name == "note" }?.value.flatMap { $0.isEmpty ? nil : $0 }
            var c = URLComponents()
            c.path = "/review"
            if let note { c.queryItems = [URLQueryItem(name: "note", value: note)] }
            self = .web(c.string ?? "/review")
        default: self = .web(comps?.path ?? trimmed)
        }
    }

    public var noteId: String? {
        if case .note(let id) = self { return id }
        return nil
    }

    public var isNote: Bool { noteId != nil }
    /// Search (it covers the whole screen, the tab bar too).
    public var isSearch: Bool { if case .search = self { true } else { false } }

    /// Folder browsing: a folder, or the Folders page. On the Mac's tab strip these show in a folder tab that
    /// navigates (Finder style, TabsModel) instead of each getting a tab of its own.
    public var isFolderBrowsing: Bool {
        switch self {
        case .folder: return true
        case .web(let p): return p == "/folders"
        default: return false
        }
    }

    /// Home's tab, the pinned first one (the Mac's and the iPad's tab strip).
    public static let homeTabKey = "home"

    /// The page a route shows, as the tab strip knows it (web tabs.tsx `viewKey`): a note's own id; one per view
    /// kind; one per folder or tag. A tab shows one page at a time and a page is in at most one tab. Most tabs are
    /// named by their page's key; a folder tab has an id of its own (`folders:`), since it moves between folders.
    /// Home is the pinned first tab.
    public var tabKey: String {
        switch self {
        case .home: return Self.homeTabKey
        case .note(let id): return id
        case .folder(let id): return "view:folder:\(id)"
        case .tag(let id): return "view:tag:\(id)"
        case .notes(let v): return "view:\(v.rawValue)"
        case .catchUp: return "view:catch-up"
        case .shared: return "view:shared"
        case .changes: return "view:changes"
        case .tasks: return "view:tasks"
        case .calendar: return "view:calendar"
        case .search: return "view:search"
        // The Vault is one tab whichever section a link opened (as the web's route "vault").
        case .web(let p) where p == "/vault" || p.hasPrefix("/vault/"): return "view:vault"
        // Foli DNA is one tab, whichever note it's around (the web's `view:graph`): the tab follows you.
        case .web(let p) where p == "/graph" || p.hasPrefix("/graph?"): return "view:graph"
        // Foli AI is one tab: a new chat keeps its tab when it gets its address (/ai to /ai/<id>), as on the web.
        // Settings is one tab whichever section is open (it follows you between them).
        case .web(let p): return p == "/ai" || p.hasPrefix("/ai/") ? "view:ai" : p.hasPrefix("/settings") ? "view:settings" : "view:web:\(p)"
        }
    }

    /// A title before anything better is known (folder and tag names, note titles come from the engine).
    public var fallbackTitle: String {
        switch self {
        case .home: return "Home"
        case .catchUp: return "Catch me up"
        case .notes(let v):
            switch v {
            case .all: return "All notes"
            case .unsorted: return "Drafts"
            case .starred: return "Bookmarks"
            case .archive: return "Archive"
            case .trash: return "Trash"
            case .templates: return "Templates"
            case .folder: return "Folder"
            case .tag: return "Tag"
            }
        case .folder: return "Folder"
        case .tag: return "Tag"
        case .shared: return "Shared with Me"
        case .changes: return "Changes"
        case .tasks: return "Tasks"
        case .calendar: return "Calendar"
        case .search(let q): return q.isEmpty ? "Search" : "Search: \(q)"
        case .note: return "Untitled"
        case .web(let p) where p == "/vault" || p.hasPrefix("/vault/"): return "Vault"
        case .web("/folders"): return "Folders"
        case .web("/tags"): return "Tags"
        case .web(let p):
            if p.hasPrefix("/settings") { return "Settings" }
            if p.hasPrefix("/help") { return "Help" }
            if p.hasPrefix("/graph") { return "Foli DNA" }
            if p.hasPrefix("/review") { return "Reviews" }
            if p.hasPrefix("/shared/") { return "Shared folder" }
            return "Folevi"
        }
    }

    /// The SF Symbol for the route's tab and sidebar row.
    public var symbol: String {
        switch self {
        case .home: return "house"
        // (Drawn as Foli AI's flower where it shows: the tab strip and the sidebar.)
        case .catchUp: return "newspaper"
        case .notes(let v):
            switch v {
            case .all: return "doc.text"
            case .unsorted: return "tray"
            case .starred: return FoleviGlyph.name(.bookmark)
            case .archive: return "archivebox"
            case .trash: return "trash"
            case .templates: return "square.on.square"
            case .folder: return "folder"
            case .tag: return "number"
            }
        case .folder: return "folder"
        case .tag: return "number"
        case .shared: return "person.2"
        case .changes: return "clock.arrow.circlepath"
        case .tasks: return "checklist"
        case .calendar: return "calendar"
        case .search: return "magnifyingglass"
        case .note: return "doc"
        case .web: return "globe"
        }
    }

    private static func escape(_ id: String) -> String {
        id.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed.subtracting(CharacterSet(charactersIn: "/"))) ?? id
    }
}
