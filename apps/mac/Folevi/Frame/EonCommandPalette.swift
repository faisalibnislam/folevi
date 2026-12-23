// Folevi's floating macOS 26 Liquid Glass ⌘K Command Palette HUD with Live Preview:
// - Centered floating NSPanel (no full-window dim sheet), translucent vibrancy + continuous 18 pt corners +
//   crisp hairline specular rim + deep elevation shadow.
// - 100% Instrument Sans + Spectral typography.
// - Split-pane architecture: keyboard-navigable results (Recent notes, Documents, By meaning semantic hits,
//   Folders, Ask Foli AI, and Quick Actions) on the left + rich Live Note/Folder/Action Preview pane on the right.
// - Keyboard hints footer: ↑↓ Navigate, ↵ Open, ⌘↵ New Tab, ⎋ Close. Click outside or ⎋ closes cleanly and
//   restores keyboard focus to the note/window.
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

/// Pure framing geometry for Folevi's floating ⌘K HUD panel (unit-tested in FoleviTests).
public enum EonPaletteLayout {
    public static let splitWidth: CGFloat = 780
    public static let compactWidth: CGFloat = 540
    public static let height: CGFloat = 468
    public static let splitBreakpoint: CGFloat = 860

    public static func panelFrame(parent: CGRect, visibleScreen: CGRect? = nil) -> CGRect {
        let w = parent.width >= splitBreakpoint ? splitWidth : min(compactWidth, max(380, parent.width - 40))
        let h = min(height, max(320, parent.height - 96))
        let x = (parent.midX - w / 2).rounded()
        // 16% down from parent's top edge (AppKit origin is bottom-left).
        let topOffset = max(56, min(140, parent.height * 0.16))
        let y = (parent.maxY - topOffset - h).rounded()
        var rect = CGRect(x: x, y: y, width: w, height: h)
        if let screen = visibleScreen {
            rect.origin.x = min(screen.maxX - rect.width - 16, max(screen.minX + 16, rect.origin.x))
            rect.origin.y = min(screen.maxY - rect.height - 16, max(screen.minY + 16, rect.origin.y))
        }
        return rect
    }
}

/// Custom borderless key-capable NSPanel for the floating Liquid Glass Command Palette.
private final class EonPalettePanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
    override func cancelOperation(_ sender: Any?) {
        MainActor.assumeIsolated { EonCommandPalette.shared.close() }
    }
}

@MainActor
final class EonCommandPalette: NSObject, NSWindowDelegate {
    static let shared = EonCommandPalette()

    private(set) var panel: NSPanel?
    private var keyMonitor: Any?
    private var mouseMonitor: Any?
    private var state: EonPaletteState?
    private weak var parentWindow: NSWindow?
    private weak var previousResponder: NSResponder?

    var isShown: Bool { panel?.isVisible == true }

    func show(model: FrameModel, parent: NSWindow?, query: String = "") {
        let targetParent = parent ?? WindowManager.shared.frontMain?.window ?? NSApp.keyWindow ?? NSApp.mainWindow
        guard let targetParent else { return }

        // If already visible for the same window with no new query, toggle closed cleanly!
        if isShown, parentWindow === targetParent, query.isEmpty {
            close()
            return
        }

        close(restoreFocus: false)

        parentWindow = targetParent
        previousResponder = targetParent.firstResponder

        let paletteState = EonPaletteState(frame: model, initialQuery: query)
        state = paletteState

        let frame = EonPaletteLayout.panelFrame(
            parent: targetParent.frame,
            visibleScreen: targetParent.screen?.visibleFrame ?? NSScreen.main?.visibleFrame
        )
        let outerFrame = EonGlassPanel.panelFrame(forCardFrame: frame)
        let p = EonPalettePanel(
            contentRect: outerFrame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        p.isFloatingPanel = true
        p.hidesOnDeactivate = false
        p.level = .floating
        p.collectionBehavior = [.moveToActiveSpace, .transient, .ignoresCycle]
        p.isReleasedWhenClosed = false
        p.delegate = self

        let radius: CGFloat = 18
        let showPreview = frame.width >= EonPaletteLayout.splitWidth - 20
        let host = ClickThroughHostingView(rootView: AnyView(
            EonCommandPaletteView(
                state: paletteState,
                showPreview: showPreview,
                onOpen: { [weak self] item, inBackground in
                    self?.execute(item, inBackground: inBackground)
                },
                onClose: { [weak self] in
                    self?.close()
                }
            )
            .environment(\.coverArt, EonCoverImageCache.downsampledCoverArtProvider())
            .macClickThrough()
        ))
        host.safeAreaRegions = []
        host.sizingOptions = []

        EonGlassPanel.install(
            content: host,
            in: p,
            cardSize: frame.size,
            cornerRadius: radius,
            appearance: targetParent.effectiveAppearance
        )

        panel = p
        installKeyMonitor(for: p)
        targetParent.addChildWindow(p, ordered: .above)

        let reduceMotion = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        if reduceMotion {
            p.alphaValue = 1
            p.setFrame(outerFrame, display: true)
            p.makeKeyAndOrderFront(nil)
        } else {
            p.alphaValue = 0
            p.setFrame(outerFrame.offsetBy(dx: 0, dy: 8), display: false)
            p.makeKeyAndOrderFront(nil)
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.16
                ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
                p.animator().alphaValue = 1
                p.animator().setFrame(outerFrame, display: true)
            }
        }
    }

    func close(restoreFocus: Bool = true) {
        if let m = keyMonitor {
            NSEvent.removeMonitor(m)
            keyMonitor = nil
        }
        if let m = mouseMonitor {
            NSEvent.removeMonitor(m)
            mouseMonitor = nil
        }
        guard let p = panel else { return }
        // Detach delegate immediately so a fading-out panel can NEVER fire windowDidResignKey
        // and accidentally dismiss a newly opened palette panel during rapid open/close cycles.
        p.delegate = nil
        panel = nil
        state?.cancel()
        state = nil

        let parent = parentWindow
        parent?.removeChildWindow(p)
        let reduceMotion = NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        if reduceMotion || !p.isVisible {
            p.orderOut(nil)
            p.contentView = nil
            p.close()
        } else {
            NSAnimationContext.runAnimationGroup({ ctx in
                ctx.duration = 0.11
                p.animator().alphaValue = 0
            }, completionHandler: {
                MainActor.assumeIsolated {
                    p.orderOut(nil)
                    p.contentView = nil
                    p.close()
                }
            })
        }

        if restoreFocus, let parent {
            parent.makeKeyAndOrderFront(nil)
            if let prev = previousResponder as? NSView, prev.window === parent, !prev.isHiddenOrHasHiddenAncestor {
                parent.makeFirstResponder(prev)
            }
        }
        previousResponder = nil
        parentWindow = nil
    }

    /// A result is being dragged out: the panel gets out of the way of the sidebar under it, and closes when the drag
    /// ends. (It can't close at once: the drag comes from a view in it.)
    func stepAside() {
        guard let p = panel else { return }
        if let m = mouseMonitor { NSEvent.removeMonitor(m) }
        mouseMonitor = nil
        p.delegate = nil
        p.ignoresMouseEvents = true
        // (After the drag has its picture of the row.)
        Task { @MainActor [weak self, weak p] in
            try? await Task.sleep(for: .milliseconds(60))
            p?.alphaValue = 0
            while NSEvent.pressedMouseButtons & 1 != 0 { try? await Task.sleep(for: .milliseconds(80)) }
            guard let self, let p, self.panel === p else { return }
            self.close(restoreFocus: true)
        }
    }

    func windowDidResignKey(_ notification: Notification) {
        guard let resigned = notification.object as? NSWindow, resigned === panel else { return }
        if isShown { close(restoreFocus: false) }
    }

    private func execute(_ item: EonPaletteItem, inBackground: Bool) {
        guard let state else { return }
        EonHaptics.tap()
        close(restoreFocus: true)
        state.run(item, inBackground: inBackground)
    }

    private func installKeyMonitor(for panel: NSPanel) {
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self, weak panel] e in
            guard let self, let panel, e.window === panel, let state = self.state else { return e }
            let cmd = e.modifierFlags.contains(.command)
            if e.keyCode == 53 || (cmd && e.charactersIgnoringModifiers == ".") {
                self.close()
                return nil
            }
            // Down arrow
            if e.keyCode == 125 {
                state.move(1)
                return nil
            }
            // Up arrow
            if e.keyCode == 126 {
                state.move(-1)
                return nil
            }
            // Return / Enter (Cmd+Return opens in background/new tab)
            if e.keyCode == 36 || e.keyCode == 76 {
                if let current = state.selectedItem {
                    self.execute(current, inBackground: cmd)
                    return nil
                }
            }
            return e
        }
        mouseMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self, weak panel] event in
            guard let self, let panel, panel.isVisible else { return event }
            if !EonGlassPanel.isEventInsideCard(event, panel: panel) {
                self.close(restoreFocus: false)
            }
            return event
        }
    }
}

// MARK: - Palette Model & Items

enum EonPaletteFilterTab: String, CaseIterable, Identifiable {
    case all, notes, actions
    var id: String { rawValue }
    var title: String {
        switch self {
        case .all: "All"
        case .notes: "Notes"
        case .actions: "Actions"
        }
    }
}

/// Where a search result was found, beyond the note's own words: its place (All places) and the file inside it.
struct EonPaletteFound: Equatable {
    var place: String?
    /// "In PDF, page 3", "In image", "In handwriting".
    var file: String?
    var blockId: String?

    init(place: String? = nil, file: String? = nil, blockId: String? = nil) {
        self.place = place
        self.file = file
        self.blockId = blockId
    }

    init(hit: SearchHit, everywhere: Bool) {
        place = everywhere ? hit.spaceName : nil
        blockId = hit.blockId
        file = hit.matchIn == "file" ? Self.fileLabel(hit.source, page: hit.page) : nil
    }

    /// The web's words (fileTextLabel).
    static func fileLabel(_ source: String?, page: Int?) -> String {
        switch source {
        case "image": "In image"
        case "handwriting": "In handwriting"
        case "pdf": page.map { "In PDF, page \($0)" } ?? "In PDF"
        default: page.map { "In a file, page \($0)" } ?? "In a file"
        }
    }

    /// The row's second line when there's something to say here, the matched text after it.
    func line(snippet: String?) -> String? {
        guard place != nil || file != nil else { return nil }
        return [place, file, snippet].compactMap { $0?.isEmpty == false ? $0 : nil }.joined(separator: " · ")
    }
}

enum EonPaletteItem: Identifiable {
    case note(id: String, title: String, snippet: String?, folderName: String?, folderColor: String?, updatedAt: Double?, tags: [String], starred: Bool, meaning: Bool, found: EonPaletteFound = EonPaletteFound())
    case folder(id: String, name: String, color: String?, noteCount: Int)
    case action(id: String, title: String, subtitle: String, shortcut: String?, icon: WebIcon?, ai: Bool, run: @MainActor () -> Void)

    var id: String {
        switch self {
        case .note(let id, _, _, _, _, _, _, _, let m, _): "n:\(id):\(m ? "m" : "p")"
        case .folder(let id, _, _, _): "f:\(id)"
        case .action(let id, _, _, _, _, _, _): "a:\(id)"
        }
    }

    var isNote: Bool { if case .note = self { true } else { false } }
    var isMeaning: Bool { if case .note(_, _, _, _, _, _, _, _, let m, _) = self { m } else { false } }
    var isFolder: Bool { if case .folder = self { true } else { false } }
}

/// Isolated observable selection so arrow keys and hover updates do not recompute `state.items` or `filterStrip`.
@MainActor
@Observable
final class EonPaletteSelection {
    var index = 0
}

/// Lightweight debounced search state reading `frame.session`, `frame.home`, and `frame.folders` directly
/// (eliminating SearchModel's 4 redundant ValueStore watches on every Command Palette open).
@MainActor
@Observable
final class EonPaletteSearch {
    private let frame: FrameModel

    var text = "" { didSet { if text != oldValue { schedule() } } }
    var folderId: String? { didSet { if folderId != oldValue { schedule(now: true) } } }
    var tagId: String? { didSet { if tagId != oldValue { schedule(now: true) } } }
    var updated: SearchUpdated? { didSet { if updated != oldValue { schedule(now: true) } } }

    /// Who made it (a workspace's member id); Personal has nobody else to choose.
    var creatorId: String? { didSet { if creatorId != oldValue { schedule(now: true) } } }
    /// All places: Personal and every workspace at once. The filters belong to one place, so they wait meanwhile.
    var everywhere = false { didSet { if everywhere != oldValue { schedule(now: true) } } }
    /// The open workspace's members, for Created by.
    private(set) var members: ValueStore<MembersValue>?

    private(set) var result: SearchValue?
    private(set) var answeredText = ""
    private(set) var searching = false

    @ObservationIgnored private var pending: Task<Void, Never>?

    init(frame: FrameModel, text: String = "") {
        self.frame = frame
        self.text = text
        if let here = currentSpace, here.kind == .workspace { members = frame.client.watch(.members(space: here.id)) }
        if !trimmed.isEmpty { schedule(now: true) }
    }

    private var currentSpace: SpaceInfo? {
        frame.session.value.flatMap { s in s.spaces.first { $0.id == s.space } }
    }
    /// All places is offered with a workspace beside Personal.
    var manyPlaces: Bool { (frame.session.value?.spaces ?? []).contains { $0.kind == .workspace } }
    var people: [(id: String, name: String)] { (members?.value?.members ?? []).map { ($0.id, $0.isYou ? "Me" : $0.name) } }
    var creatorName: String? { creatorId.flatMap { id in people.first { $0.id == id }?.name } }

    /// What the engine is asked for: one place with its filters, or every place without them (and without the search
    /// by meaning, which reads one place).
    func args(_ q: String, meaning: Bool) -> SearchArgs {
        if everywhere { return SearchArgs(text: q, scope: .everywhere, limit: 25) }
        let after = updated.map { Int((ScreenClock.now().timeIntervalSince1970 - Double($0.days) * 86_400) / 3600) * 3600 * 1000 }
        return SearchArgs(text: q, scope: .place, folderId: folderId, tagId: tagId, updatedAfter: after, creatorId: creatorId, meaning: meaning ? true : nil, limit: 25)
    }

    var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    var hasFilters: Bool { !everywhere && (folderId != nil || tagId != nil || updated != nil || creatorId != nil) }
    var folders: [FolderNode] { frame.folders.value?.folders ?? [] }
    var tags: [TagRow] { frame.home.value?.tags ?? [] }
    var folderName: String? { folderId.flatMap { id in folders.first { $0.id == id }?.name } }
    var tagName: String? { tagId.flatMap { id in tags.first { $0.id == id }?.name } }

    var spaceName: String {
        if let s = frame.session.value, let sp = s.spaces.first(where: { $0.id == s.space }) {
            return sp.name
        }
        return frame.home.value?.spaceName ?? "Personal"
    }

    func clearFilters() {
        folderId = nil
        tagId = nil
        updated = nil
        creatorId = nil
    }

    func cancel() {
        pending?.cancel()
        pending = nil
        searching = false
        members?.cancel()
    }

    private func schedule(now: Bool = false) {
        pending?.cancel()
        let q = trimmed
        guard !q.isEmpty else {
            result = nil
            answeredText = ""
            searching = false
            return
        }
        searching = true
        let aiEnabled = frame.session.value?.capabilities.ai ?? false
        pending = Task { @MainActor [weak self] in
            if !now {
                try? await Task.sleep(for: .milliseconds(120))
            }
            guard let self, !Task.isCancelled else { return }
            let answer = try? await self.frame.client.query(Views.Search(self.args(q, meaning: aiEnabled)))
            guard !Task.isCancelled, self.trimmed == q else { return }
            if let answer {
                self.result = answer
                self.answeredText = q
            } else {
                self.answeredText = q
            }
            self.searching = false
        }
    }
}

@MainActor
@Observable
final class EonPaletteState {
    let frame: FrameModel
    let search: EonPaletteSearch
    let recent: ValueStore<RecentViewedValue>
    let selection = EonPaletteSelection()
    var filterTab: EonPaletteFilterTab = .all

    var activeIndex: Int {
        get { selection.index }
        set { selection.index = newValue }
    }

    init(frame: FrameModel, initialQuery: String = "") {
        self.frame = frame
        self.search = EonPaletteSearch(frame: frame, text: initialQuery)
        self.recent = frame.client.watch(.recentViewed(limit: 8))
    }

    func cancel() {
        search.cancel()
        recent.cancel()
    }

    var typed: String { search.text.trimmingCharacters(in: .whitespacesAndNewlines) }
    var answered: Bool { search.answeredText == typed && search.result != nil }

    private var isDark: Bool {
        NSApp.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
    }

    private func folderInfo(for folderId: String?) -> (name: String?, color: String?) {
        guard let folderId else { return (nil, nil) }
        guard let f = frame.folders.value?.folders.first(where: { $0.id == folderId }) else { return (nil, nil) }
        return (f.name, f.color)
    }

    /// Builds an O(1) lookup dictionary of cached Home/Starred note rows once per render pass.
    private func noteRowLookup() -> [String: NoteRow] {
        guard let home = frame.home.value else { return [:] }
        var map: [String: NoteRow] = [:]
        map.reserveCapacity(home.recents.count + home.starred.rows.count)
        for row in home.starred.rows { map[row.id] = row }
        for row in home.recents { map[row.id] = row }
        return map
    }

    /// Rich metadata lookup using a pre-built dictionary (O(1)) or fallback cache.
    func richPreview(for noteId: String, lookup: [String: NoteRow]? = nil) -> (excerpt: String?, folderName: String?, folderColor: String?, tags: [String], starred: Bool) {
        let map = lookup ?? noteRowLookup()
        if let row = map[noteId] {
            return (
                row.excerpt.isEmpty ? nil : row.excerpt,
                row.folder?.name,
                row.folder?.color,
                row.tags.map { $0.name },
                row.starred
            )
        }
        if let meta = frame.noteMeta[noteId] {
            return (nil, meta.folder?.name, meta.folder?.color, [], meta.starred)
        }
        return (nil, nil, nil, [], false)
    }

    private var allActions: [EonPaletteItem] {
        let dark = isDark
        var list: [EonPaletteItem] = [
            .action(id: "new", title: "New document", subtitle: "Create a blank note in a fresh tab", shortcut: "⌘N", icon: .plus, ai: false) { [frame] in
                frame.newNote()
            },
            .action(id: "tasks", title: "Go to Tasks · Today", subtitle: "View tasks due today and your inbox", shortcut: nil, icon: .squareCheckBig, ai: false) { [frame] in
                frame.open(.tasks(.today))
            },
            .action(id: "calendar", title: "Go to Calendar", subtitle: "See your schedule and dated notes", shortcut: nil, icon: .calendarDays, ai: false) { [frame] in
                frame.open(.calendar(nil))
            },
            .action(id: "review", title: "Go to Reviews", subtitle: "Practice spaced-repetition flashcards", shortcut: nil, icon: .layers, ai: false) { [frame] in
                frame.open(.web("/review"))
            },
            .action(id: "changes", title: "Go to Changes", subtitle: "Recent edits across your workspace", shortcut: nil, icon: .fileDiff, ai: false) { [frame] in
                frame.open(.changes)
            },
            .action(id: "graph", title: "Go to Foli DNA", subtitle: "Explore linked notes in your knowledge graph", shortcut: nil, icon: .waypoints, ai: false) { [frame] in
                frame.open(.web("/graph"))
            },
            .action(id: "home", title: "Go to Home", subtitle: "Return to your Home overview", shortcut: nil, icon: .house, ai: false) { [frame] in
                frame.open(.home)
            },
            .action(id: "focus", title: frame.focusMode ? "Exit Focus Mode" : "Enter Focus Mode", subtitle: "Hide window chrome for calm writing", shortcut: "⇧⌘F", icon: .maximize2, ai: false) { [frame] in
                frame.editor(.focusToggle)
            },
            .action(id: "settings", title: "Open Settings", subtitle: "Configure appearance, sync, AI, and library", shortcut: "⌘,", icon: .settings, ai: false) { [frame] in
                frame.host?.frameOpenSettings(section: nil)
            },
            .action(id: "theme", title: dark ? "Switch to Light Appearance" : "Switch to Dark Appearance", subtitle: "Toggle Folevi’s light and dark theme", shortcut: nil, icon: dark ? .sun : .moon, ai: false) { [frame, dark] in
                Task { _ = try? await frame.client.command(.settingsUpdate(appearance: dark ? .light : .dark)) }
            },
            .action(id: "trash", title: "Open Trash", subtitle: "Review or restore deleted notes", shortcut: nil, icon: .trash, ai: false) { [frame] in
                frame.open(.notes(.trash))
            },
        ]
        if frame.session.value?.capabilities.graph != true {
            list.removeAll { $0.id == "a:graph" }
        }
        if frame.session.value?.capabilities.changes != true {
            list.removeAll { $0.id == "a:changes" || $0.id == "a:review" }
        }
        if !frame.route.isNote {
            list.removeAll { $0.id == "a:focus" }
        }
        return list
    }

    var items: [EonPaletteItem] {
        let q = typed.lowercased()
        let lookup = noteRowLookup()
        var out: [EonPaletteItem] = []

        if filterTab != .actions {
            if typed.isEmpty {
                let viewed = recent.value?.rows ?? []
                if !viewed.isEmpty {
                    out += viewed.map { r in
                        let rich = richPreview(for: r.id, lookup: lookup)
                        return .note(id: r.id, title: r.title, snippet: rich.excerpt, folderName: rich.folderName, folderColor: rich.folderColor, updatedAt: r.updatedAt, tags: rich.tags, starred: rich.starred, meaning: false)
                    }
                } else {
                    let fallback: [NoteRow] = frame.home.value?.recents ?? []
                    out += fallback.prefix(6).map { r -> EonPaletteItem in
                        .note(id: r.id, title: r.title, snippet: r.excerpt.isEmpty ? nil : r.excerpt, folderName: r.folder?.name, folderColor: r.folder?.color, updatedAt: r.updatedAt, tags: r.tags.map(\.name), starred: r.starred, meaning: false)
                    }
                }
            } else if answered, let hits = search.result?.hits {
                let plain = hits.filter { $0.matchIn != "meaning" }
                let seen = Set(plain.map(\.id))
                out += plain.map { h in
                    let rich = richPreview(for: h.id, lookup: lookup)
                    return .note(id: h.id, title: h.title, snippet: h.snippet.isEmpty ? rich.excerpt : h.snippet, folderName: h.folder?.name ?? rich.folderName, folderColor: h.folder?.color ?? rich.folderColor, updatedAt: h.updatedAt, tags: rich.tags, starred: rich.starred, meaning: false, found: EonPaletteFound(hit: h, everywhere: search.everywhere))
                }
                out += hits.filter { $0.matchIn == "meaning" && !seen.contains($0.id) }.map { h in
                    let rich = richPreview(for: h.id, lookup: lookup)
                    return .note(id: h.id, title: h.title, snippet: h.snippet.isEmpty ? rich.excerpt : h.snippet, folderName: h.folder?.name ?? rich.folderName, folderColor: h.folder?.color ?? rich.folderColor, updatedAt: h.updatedAt, tags: rich.tags, starred: rich.starred, meaning: true)
                }
            }

            if !q.isEmpty {
                let matchedFolders = (frame.folders.value?.folders ?? []).filter { $0.name.lowercased().contains(q) }.prefix(4)
                out += matchedFolders.map { f in
                    .folder(id: f.id, name: f.name, color: f.color, noteCount: f.noteCount ?? 0)
                }
            }
        }

        if filterTab != .notes {
            if frame.session.value?.capabilities.ai ?? false {
                let qText = typed
                let label = qText.isEmpty ? "Ask Foli AI about your notes" : "Ask Foli AI: “\(qText)”"
                out.append(.action(id: "ask-ai", title: label, subtitle: "Open Foli AI to answer from your library", shortcut: "⌘J", icon: nil, ai: true) { [frame, qText] in
                    if qText.isEmpty {
                        frame.askAI()
                    } else {
                        frame.askAI(question: qText)
                    }
                })
            }
            let matching = q.isEmpty
                ? Array(allActions.prefix(5))
                : allActions.filter {
                    if case .action(_, let t, let sub, _, _, _, _) = $0 {
                        return t.lowercased().contains(q) || sub.lowercased().contains(q)
                    }
                    return false
                }
            out += matching
        }

        return out
    }

    func selectedItem(in list: [EonPaletteItem]) -> EonPaletteItem? {
        guard !list.isEmpty else { return nil }
        let idx = min(list.count - 1, max(0, activeIndex))
        return list[idx]
    }

    var selectedItem: EonPaletteItem? {
        selectedItem(in: items)
    }

    func move(_ delta: Int) {
        let count = items.count
        guard count > 0 else { return }
        let next = (activeIndex + delta + count) % count
        if next != activeIndex {
            activeIndex = next
        }
    }

    func run(_ item: EonPaletteItem, inBackground: Bool) {
        switch item {
        case .note(let id, let title, _, _, _, _, _, _, _, let found):
            if inBackground {
                frame.openInBackground(.note(id), title: title)
            } else {
                // (Found in a PDF, an image or handwriting: the note opens at that block.)
                frame.openNote(id, blockId: found.blockId, .newTab)
            }
        case .folder(let id, let name, _, _):
            if inBackground {
                frame.openInBackground(.folder(id), title: name)
            } else {
                frame.open(.folder(id))
            }
        case .action(_, _, _, _, _, _, let action):
            action()
        }
    }
}

// MARK: - SwiftUI HUD View (100% Instrument Sans + Spectral)

@MainActor
private struct EonCommandPaletteView: View {
    @Bindable var state: EonPaletteState
    let showPreview: Bool
    let onOpen: @MainActor (EonPaletteItem, Bool) -> Void
    let onClose: @MainActor () -> Void

    @FocusState private var fieldFocused: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let items = state.items
        VStack(spacing: 0) {
            EonPaletteSearchHeader(search: state.search, fieldFocused: $fieldFocused)
            hairline
            EonPaletteFilterStrip(state: state)
            hairline

            HStack(spacing: 0) {
                resultsColumn(items)
                    .frame(width: showPreview ? 360 : nil)
                    .frame(maxWidth: showPreview ? 360 : .infinity, maxHeight: .infinity)

                if showPreview {
                    Rectangle()
                        .fill(MacLook.Colors.separator)
                        .frame(width: 0.5)
                        .opacity(0.6)
                    EonPalettePreviewPane(state: state, selection: state.selection, items: items, scheme: scheme, onOpen: onOpen, onClose: onClose)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .frame(maxHeight: .infinity)

            hairline
            footerHints
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background {
            // Balanced frosted clarity backing over NSGlassEffectView so text and bottom keyboard hints
            // remain crisp over dense note cards in both Light and Dark mode while preserving glass translucency.
            if #available(macOS 26.0, *) {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(scheme == .dark ? Color(nsColor: .windowBackgroundColor).opacity(0.76) : Color(nsColor: .windowBackgroundColor).opacity(0.84))
            } else {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(scheme == .dark ? Color(nsColor: .windowBackgroundColor).opacity(0.84) : Color(nsColor: .windowBackgroundColor).opacity(0.90))
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .task {
            try? await Task.sleep(for: .milliseconds(40))
            fieldFocused = true
        }
        .onChange(of: state.search.text) { _, _ in state.selection.index = 0 }
        .onChange(of: state.filterTab) { _, _ in state.selection.index = 0 }
    }

    private var hairline: some View {
        Rectangle()
            .fill(MacLook.Colors.separator)
            .frame(height: 0.5)
            .opacity(0.6)
    }

    // MARK: Results Column

    private func resultsColumn(_ items: [EonPaletteItem]) -> some View {
        EonPaletteResultsColumn(state: state, selection: state.selection, items: items, onOpen: onOpen)
    }

    // MARK: Keyboard Hints Footer

    private var footerHints: some View {
        HStack(spacing: 14) {
            keyHint("↑↓", "Navigate")
            keyHint("↵", "Open")
            keyHint("⌘↵", "New Tab")
            Spacer(minLength: 0)
            keyHint("⎋", "Close")
        }
        .padding(.horizontal, 16)
        .frame(height: 32)
    }

    private func keyHint(_ key: String, _ label: String) -> some View {
        HStack(spacing: 5) {
            Text(key)
                .font(EonFonts.sans(size: 10, weight: 600))
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.horizontal, 5)
                .padding(.vertical, 2)
                .background(RoundedRectangle(cornerRadius: 4, style: .continuous).fill(MacLook.Colors.hover.opacity(0.8)))
            Text(label)
                .font(EonFonts.small)
                .foregroundStyle(MacLook.Colors.secondary)
        }
    }
}

private struct EonPalettePressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Face(configuration: configuration)
    }

    private struct Face: View {
        let configuration: Configuration
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            configuration.label
                .scaleEffect(configuration.isPressed ? 0.97 : 1)
                .animation(EonMotion.press(reduceMotion: reduceMotion), value: configuration.isPressed)
        }
    }
}

@MainActor
private struct EonPaletteSearchHeader: View {
    @Bindable var search: EonPaletteSearch
    @FocusState.Binding var fieldFocused: Bool

    var body: some View {
        HStack(spacing: 10) {
            if search.searching {
                ProgressView()
                    .controlSize(.small)
                    .frame(width: 16, height: 16)
            } else {
                MacSymbol("magnifyingglass", size: 15)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: 16, height: 16)
            }

            TextField("Search notes, folders, or type a command…", text: $search.text)
                .textFieldStyle(.plain)
                .font(EonFonts.sans(size: 16, weight: 400))
                .foregroundStyle(MacLook.Colors.label)
                .focused($fieldFocused)

            if !search.text.isEmpty {
                Button {
                    search.text = ""
                } label: {
                    MacSymbol("xmark.circle.fill", size: 14)
                        .foregroundStyle(MacLook.Colors.tertiary)
                }
                .buttonStyle(.plain)
                .foleviTooltip("Clear search")
                .accessibilityLabel("Clear search")
            }

            if search.manyPlaces {
                Menu {
                    whereItem(search.spaceName, everywhere: false)
                    whereItem("All places", everywhere: true)
                } label: {
                    (Text(search.everywhere ? "All places" : search.spaceName).font(EonFonts.smallMedium)
                        + Text(" ") + Text(Image(systemName: "chevron.down")).font(.system(size: 8.5, weight: .semibold)))
                        .lineLimit(1)
                        .foregroundStyle(search.everywhere ? MacLook.Colors.label : MacLook.Colors.secondary)
                }
                .menuStyle(.borderlessButton)
                .menuIndicator(.hidden)
                .fixedSize()
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(Capsule().fill(search.everywhere ? MacLook.Colors.selection : MacLook.Colors.hover.opacity(0.7)))
                .accessibilityLabel("Where")
                .accessibilityValue(search.everywhere ? "All places" : search.spaceName)
            } else {
                Text(search.spaceName)
                    .font(EonFonts.smallMedium)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(Capsule().fill(MacLook.Colors.hover.opacity(0.7)))
            }
        }
        .padding(.horizontal, 18)
        .frame(height: 54)
    }

    @ViewBuilder
    private func whereItem(_ title: String, everywhere: Bool) -> some View {
        Button { search.everywhere = everywhere } label: {
            if search.everywhere == everywhere { Label(title, systemImage: "checkmark") } else { Text(title) }
        }
    }
}

@MainActor
private struct EonPaletteFilterStrip: View {
    @Bindable var state: EonPaletteState

    var body: some View {
        let folders = state.search.folders
        HStack(spacing: 8) {
            HStack(spacing: 2) {
                ForEach(EonPaletteFilterTab.allCases) { tab in
                    let on = state.filterTab == tab
                    Button {
                        state.filterTab = tab
                    } label: {
                        Text(tab.title)
                            .font(on ? EonFonts.smallStrong : EonFonts.small)
                            .foregroundStyle(on ? MacLook.Colors.label : MacLook.Colors.secondary)
                            .padding(.horizontal, 10)
                            .frame(height: 22)
                            .background(Capsule().fill(on ? MacLook.Colors.raised : .clear))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(2)
            .background(Capsule().fill(MacLook.Colors.hover.opacity(0.65)))

            Spacer(minLength: 4)

            // (Folders, tags, people and dates belong to one place: with All places they're put away.)
            if state.filterTab != .actions, !state.search.everywhere {
                filterMenu(
                    label: state.search.folderName ?? "Folder",
                    active: state.search.folderId != nil,
                    options: [("", "Any folder")] + folders.map { f in
                        let indent = f.depth > 0 ? String(repeating: "  ", count: f.depth) + "↳ " : ""
                        return (f.id, indent + f.name)
                    },
                    selection: Binding(get: { state.search.folderId ?? "" }, set: { state.search.folderId = $0.isEmpty ? nil : $0 })
                )

                filterMenu(
                    label: state.search.tagName.map { "#\($0)" } ?? "Tag",
                    active: state.search.tagId != nil,
                    options: [("", "Any tag")] + state.search.tags.map { ($0.id, "#\($0.name)") },
                    selection: Binding(get: { state.search.tagId ?? "" }, set: { state.search.tagId = $0.isEmpty ? nil : $0 })
                )

                if !state.search.people.isEmpty {
                    filterMenu(
                        label: state.search.creatorName ?? "Created by",
                        active: state.search.creatorId != nil,
                        options: [("", "Anyone")] + state.search.people.map { ($0.id, $0.name) },
                        selection: Binding(get: { state.search.creatorId ?? "" }, set: { state.search.creatorId = $0.isEmpty ? nil : $0 })
                    )
                }

                filterMenu(
                    label: state.search.updated?.title ?? "Updated",
                    active: state.search.updated != nil,
                    options: [("", "Any time")] + SearchUpdated.allCases.map { ($0.rawValue, $0.title) },
                    selection: Binding(get: { state.search.updated?.rawValue ?? "" }, set: { state.search.updated = SearchUpdated(rawValue: $0) })
                )

                if state.search.hasFilters {
                    Button("Clear") {
                        state.search.clearFilters()
                    }
                    .buttonStyle(.plain)
                    .font(EonFonts.smallMedium)
                    .foregroundStyle(MacLook.Colors.secondary)
                }
            }
        }
        .padding(.horizontal, 16)
        .frame(height: 38)
    }

    private func filterMenu(label: String, active: Bool, options: [(String, String)], selection: Binding<String>) -> some View {
        Menu {
            ForEach(options, id: \.0) { opt in
                Button {
                    selection.wrappedValue = opt.0
                } label: {
                    if selection.wrappedValue == opt.0 {
                        Label(opt.1, systemImage: "checkmark")
                    } else {
                        Text(opt.1)
                    }
                }
            }
        } label: {
            (Text(label)
                .font(active ? EonFonts.smallStrong : EonFonts.small)
             + Text(" ")
             + Text(Image(systemName: "chevron.down"))
                .font(.system(size: 8.5, weight: .semibold)))
            .lineLimit(1)
            .foregroundStyle(active ? MacLook.Colors.label : MacLook.Colors.secondary)
        }
        .menuStyle(.borderlessButton)
        .menuIndicator(.hidden)
        .fixedSize()
        .padding(.horizontal, 9)
        .frame(height: 24)
        .background(Capsule().fill(active ? MacLook.Colors.selection : MacLook.Colors.hover.opacity(0.65)))
    }
}

@MainActor
private struct EonPaletteResultsColumn: View {
    let state: EonPaletteState
    @Bindable var selection: EonPaletteSelection
    let items: [EonPaletteItem]
    let onOpen: @MainActor (EonPaletteItem, Bool) -> Void

    @State private var lastPointerLoc: NSPoint = .zero

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.vertical) {
                LazyVStack(alignment: .leading, spacing: 2) {
                    if !state.typed.isEmpty && !state.answered && state.search.searching {
                        Text("Searching…")
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 8)
                    } else if items.isEmpty {
                        Text("No matches for “\(state.typed)”")
                            .font(EonFonts.body)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 16)
                    }

                    ForEach(Array(items.enumerated()), id: \.element.id) { idx, item in
                        sectionHeadingIfNeeded(at: idx, in: items)
                        EonPaletteResultRow(item: item, idx: idx, selection: selection)
                            .id(item.id)
                            .onHover { inside in
                                guard inside else { return }
                                let loc = NSEvent.mouseLocation
                                if abs(loc.x - lastPointerLoc.x) > 1 || abs(loc.y - lastPointerLoc.y) > 1 {
                                    lastPointerLoc = loc
                                    if selection.index != idx { selection.index = idx }
                                }
                            }
                            .onTapGesture {
                                let cmd = NSEvent.modifierFlags.contains(.command)
                                onOpen(item, cmd)
                            }
                            .modifier(EonPaletteDragOut(item: item, enabled: !state.search.everywhere))
                            .contextMenu {
                                if case .note(let noteId, _, _, _, _, _, _, _, _, _) = item {
                                    if state.frame.host?.frameCanFloatNotes == true {
                                        Button("Float This Note") {
                                            state.frame.host?.frameFloatNote(noteId)
                                        }
                                    }
                                    if !EonColumnsPreferences.isEnabled() {
                                        Button("Open in New Tab") {
                                            onOpen(item, true)
                                        }
                                    }
                                }
                            }
                    }
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
            }
            .scrollIndicators(.automatic)
            .eonSoftTopScrollEdge()
            .onChange(of: selection.index) { _, i in
                if items.indices.contains(i) {
                    withAnimation(.easeOut(duration: 0.1)) {
                        proxy.scrollTo(items[i].id, anchor: .center)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func sectionHeadingIfNeeded(at idx: Int, in items: [EonPaletteItem]) -> some View {
        let item = items[idx]
        let prev: EonPaletteItem? = idx > 0 ? items[idx - 1] : nil
        if item.isNote && !item.isMeaning && (prev == nil || !prev!.isNote) {
            listHeading(state.typed.isEmpty ? "Recent" : "Documents")
        } else if item.isMeaning && !(prev?.isMeaning ?? false) {
            listHeading("By meaning")
        } else if item.isFolder && !(prev?.isFolder ?? false) {
            listHeading("Folders")
        } else if !item.isNote && !item.isFolder && (prev == nil || prev!.isNote || prev!.isFolder) {
            listHeading("Actions")
        }
    }

    private func listHeading(_ title: String) -> some View {
        Text(title)
            .font(EonFonts.smallStrong)
            .foregroundStyle(MacLook.Colors.secondary)
            .padding(.horizontal, 8)
            .padding(.top, 8)
            .padding(.bottom, 3)
    }
}

/// A note dragged out of the results onto a folder in the sidebar (or anywhere else notes can go).
private struct EonPaletteDragOut: ViewModifier {
    let item: EonPaletteItem
    let enabled: Bool

    func body(content: Content) -> some View {
        if enabled, case .note(let id, let title, _, _, _, _, _, _, _, _) = item {
            content.onDrag {
                MainActor.assumeIsolated { EonCommandPalette.shared.stepAside() }
                let p = NSItemProvider()
                p.register(NoteDragItem(id: id, title: title, folderId: nil))
                return p
            } preview: {
                Text(title.isEmpty ? "Untitled" : title)
                    .font(EonFonts.bodyMedium)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(MacLook.Colors.container))
            }
        } else {
            content
        }
    }
}

@MainActor
private struct EonPaletteResultRow: View {
    let item: EonPaletteItem
    let idx: Int
    @Bindable var selection: EonPaletteSelection

    var body: some View {
        let selected = selection.index == idx
        HStack(spacing: 10) {
            switch item {
            case .note(_, let title, let snippet, let folderName, _, let updatedAt, _, _, _, let found):
                MacSymbol("doc.text", size: 14)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(width: 18)
                VStack(alignment: .leading, spacing: 1) {
                    Text(title.isEmpty ? "Untitled" : title)
                        .font(selected ? EonFonts.bodyMedium : EonFonts.body)
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                    if let sub = found.line(snippet: snippet) ?? folderName ?? snippet ?? updatedAt.map({ "Edited \(AgeText.relative(Date(timeIntervalSince1970: $0 / 1000)))" }) {
                        Text(sub)
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if selected {
                    MacSymbol("return", size: 10, weight: .semibold)
                        .foregroundStyle(MacLook.Colors.secondary)
                }

            case .folder(_, let name, let color, let noteCount):
                FolderGlyph(colorId: color, size: 15, kind: .notes)
                    .frame(width: 18)
                Text(name)
                    .font(selected ? EonFonts.bodyMedium : EonFonts.body)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if noteCount > 0 {
                    Text("\(noteCount)")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                }

            case .action(_, let title, _, let shortcut, let icon, let ai, _):
                Group {
                    if ai {
                        AiMarkGlyph(size: 15)
                    } else if let icon {
                        WebIconView(icon, size: 14)
                            .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    }
                }
                .frame(width: 18)
                Text(title)
                    .font(selected ? EonFonts.bodyMedium : EonFonts.body)
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let shortcut {
                    Text(shortcut)
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.secondary)
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(selected ? MacLook.Colors.selection : .clear)
        )
        .contentShape(Rectangle())
    }
}

@MainActor
private struct EonPalettePreviewPane: View {
    let state: EonPaletteState
    @Bindable var selection: EonPaletteSelection
    let items: [EonPaletteItem]
    let scheme: ColorScheme
    let onOpen: @MainActor (EonPaletteItem, Bool) -> Void
    let onClose: @MainActor () -> Void

    /// Where a hit was found: its place, or the file that has the words.
    private func foundChip(_ text: String) -> some View {
        Text(text)
            .font(EonFonts.smallMedium)
            .foregroundStyle(MacLook.Colors.secondary)
            .lineLimit(1)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Capsule().fill(MacLook.Colors.hover.opacity(0.65)))
    }

    var body: some View {
        if let item = state.selectedItem(in: items) {
            switch item {
            case .note(let id, let title, let snippet, let folderName, let folderColor, let updatedAt, let tags, let starred, let meaning, let found):
                VStack(alignment: .leading, spacing: 0) {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 6) {
                            if let folderName {
                                HStack(spacing: 5) {
                                    FolderGlyph(colorId: folderColor, size: 12, kind: .notes)
                                    Text(folderName)
                                        .font(EonFonts.smallMedium)
                                        .foregroundStyle(MacLook.Colors.secondary)
                                }
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Capsule().fill(MacLook.Colors.hover.opacity(0.65)))
                            }
                            if let place = found.place { foundChip(place) }
                            if let file = found.file { foundChip(file) }
                            if meaning {
                                Text("Matched by meaning")
                                    .font(EonFonts.smallMedium)
                                    .foregroundStyle(MacLook.Colors.secondary)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(Capsule().fill(MacLook.Colors.hover.opacity(0.65)))
                            }
                            Spacer(minLength: 0)
                            if starred {
                                MacSymbol("bookmark", size: 12)
                                    .foregroundStyle(MacLook.Colors.secondary)
                            }
                        }

                        Text(title.isEmpty ? "Untitled" : title)
                            .font(EonFonts.display(size: 21, weight: 600))
                            .foregroundStyle(MacLook.Colors.label)
                            .lineLimit(3)
                            .fixedSize(horizontal: false, vertical: true)

                        if let updatedAt {
                            Text("Edited \(AgeText.relative(Date(timeIntervalSince1970: updatedAt / 1000)))")
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.tertiary)
                        }

                        if let snippet, !snippet.isEmpty {
                            Text(snippet)
                                .font(EonFonts.sans(size: 13.5, weight: 400))
                                .lineSpacing(4)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .lineLimit(9)
                                .fixedSize(horizontal: false, vertical: true)
                                .padding(.top, 2)
                        } else {
                            Text("Empty note")
                                .font(EonFonts.sans(size: 13, weight: 400, italic: true))
                                .foregroundStyle(MacLook.Colors.tertiary)
                                .padding(.top, 4)
                        }

                        if !tags.isEmpty {
                            HStack(spacing: 6) {
                                ForEach(tags.prefix(4), id: \.self) { tag in
                                    Text("#\(tag)")
                                        .font(EonFonts.small)
                                        .foregroundStyle(MacLook.Colors.secondary)
                                        .padding(.horizontal, 7)
                                        .padding(.vertical, 2)
                                        .background(Capsule().fill(MacLook.Colors.hover.opacity(0.55)))
                                }
                            }
                            .padding(.top, 4)
                        }

                        Spacer(minLength: 0)
                    }
                    .padding(18)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .background(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .fill(MacLook.Colors.container.opacity(scheme == .dark ? 0.65 : 0.85))
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .strokeBorder(MacLook.Colors.separator.opacity(0.5), lineWidth: 0.5)
                    )

                    HStack(spacing: 8) {
                        previewAction("Open", shortcut: "↵", primary: true) { onOpen(item, false) }
                        previewAction("New Tab", shortcut: "⌘↵", primary: false) { onOpen(item, true) }
                        if state.frame.host?.frameCanFloatNotes == true {
                            previewAction("Float", shortcut: nil, primary: false) {
                                onClose()
                                state.frame.floatNote(id)
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.top, 12)
                }
                .padding(16)

            case .folder(_, let name, let color, let noteCount):
                VStack(spacing: 12) {
                    Spacer()
                    FolderGlyph(colorId: color, size: 38, kind: .stack)
                    Text(name)
                        .font(EonFonts.display(size: 20, weight: 600))
                        .foregroundStyle(MacLook.Colors.label)
                    Text("\(noteCount) \(noteCount == 1 ? "note" : "notes")")
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.secondary)
                    HStack(spacing: 8) {
                        previewAction("Open Folder", shortcut: "↵", primary: true) { onOpen(item, false) }
                        previewAction("New Tab", shortcut: "⌘↵", primary: false) { onOpen(item, true) }
                    }
                    .padding(.top, 4)
                    Spacer()
                }
                .padding(24)

            case .action(_, let title, let subtitle, let shortcut, let icon, let ai, _):
                VStack(spacing: 12) {
                    Spacer()
                    ZStack {
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .fill(MacLook.Colors.hover.opacity(0.75))
                            .frame(width: 52, height: 52)
                        if ai {
                            AiMarkGlyph(size: 26)
                        } else if let icon {
                            WebIconView(icon, size: 22)
                                .foregroundStyle(MacLook.Colors.label)
                        }
                    }
                    Text(title)
                        .font(EonFonts.display(size: 18, weight: 600))
                        .foregroundStyle(MacLook.Colors.label)
                        .multilineTextAlignment(.center)
                    Text(subtitle)
                        .font(EonFonts.body)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .multilineTextAlignment(.center)
                    previewAction("Run Command", shortcut: shortcut ?? "↵", primary: true) { onOpen(item, false) }
                        .padding(.top, 4)
                    Spacer()
                }
                .padding(28)
            }
        } else {
            VStack(spacing: 8) {
                MacSymbol("magnifyingglass", size: 22).foregroundStyle(MacLook.Colors.tertiary)
                Text("Select an item to preview")
                    .font(EonFonts.body)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private func previewAction(_ title: String, shortcut: String?, primary: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Text(title)
                    .font(EonFonts.smallStrong)
                if let shortcut {
                    Text(shortcut)
                        .font(EonFonts.small)
                        .opacity(primary ? 0.8 : 0.65)
                }
            }
            .foregroundStyle(primary ? MacLook.Colors.onAccent : MacLook.Colors.label)
            .padding(.horizontal, 12)
            .frame(height: 28)
            .background(Capsule().fill(primary ? MacLook.Colors.accent : MacLook.Colors.hover))
        }
        .buttonStyle(EonPalettePressStyle())
    }
}
