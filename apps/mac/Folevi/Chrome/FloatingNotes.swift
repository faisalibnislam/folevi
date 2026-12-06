// Native Floating Notes for Folevi: each floating note sits in its own native NSPanel with FoleviMac's
// native FloatingNoteBar (pin always on top, open in main window, close), full Tiptap editing in native chrome
// mode, per-note frame persistence, and live synchronization with main windows' tab indicators.
import AppKit
import WebKit
import SwiftUI
import FoleviEngine
import FoleviMac
import FoleviScreens

@MainActor
enum FloatingNotes {
    struct Saved: Codable, Equatable {
        var id: String
        var place: String?
        var onTop: Bool
    }

    private static let key = "folevi.floatingNotes"
    private(set) static var open: [FloatingNoteController] = []
    private static var quitting = false
    private static var installed = false

    static var windows: [NSWindow] { open.compactMap(\.window) }

    static func controller(for window: NSWindow?) -> FloatingNoteController? {
        guard let window else { return nil }
        return open.first { $0.window === window }
    }

    /// Floats a note of a place, or brings its existing floating panel forward.
    static func float(_ id: String, place: String?) {
        install()
        if let c = open.first(where: { $0.noteId == id && $0.place == place }) {
            c.showWindow(nil)
            c.window?.makeKeyAndOrderFront(nil)
            NSApp.activate()
            return
        }
        let c = FloatingNoteController(noteId: id, place: place, onTop: true, after: open.last?.window)
        open.append(c)
        c.showWindow(nil)
        c.window?.makeKeyAndOrderFront(nil)
        NSApp.activate()
        changed()
    }

    /// Restores floating notes from the previous session.
    static func restore() {
        install()
        for s in load() where !open.contains(where: { $0.noteId == s.id && $0.place == s.place }) {
            if let place = s.place, !ShellPlaces.has(place) { continue }
            let c = FloatingNoteController(noteId: s.id, place: s.place, onTop: s.onTop, after: open.last?.window)
            open.append(c)
            c.window?.orderFront(nil)
        }
        changed()
    }

    static func closed(_ c: FloatingNoteController) {
        guard !quitting else { return }
        open.removeAll { $0 === c }
        changed()
    }

    static func changed() {
        save()
        for main in WindowManager.shared.mains {
            guard let model = main.frame?.model else { continue }
            let ids = ids(place: main.place)
            if model.floatingNotes != ids { model.floatingNotes = ids }
        }
    }

    static func ids(place: String?) -> Set<String> {
        Set(open.filter { $0.place == place }.map(\.noteId))
    }

    private static func save() {
        guard !quitting else { return }
        let all = open.map { Saved(id: $0.noteId, place: $0.place, onTop: $0.state.onTop) }
        if let data = try? JSONEncoder().encode(all) { Paths.defaults.set(data, forKey: key) }
    }

    static func load() -> [Saved] {
        guard let data = Paths.defaults.data(forKey: key), let all = try? JSONDecoder().decode([Saved].self, from: data) else { return [] }
        return Array(all.filter { !$0.id.isEmpty && $0.id.count <= 64 }.prefix(20))
    }

    private static func install() {
        guard !installed else { return }
        installed = true
        NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated {
                FloatingNotes.save()
                FloatingNotes.quitting = true
            }
        }
    }
}

/// One floating note panel: native FloatingNoteBar over the note's Page View.
@MainActor
final class FloatingNoteController: NSWindowController, NSWindowDelegate, FrameHost {
    let noteId: String
    let place: String?
    let view: FoleviWebView
    let model: FrameModel
    let state: FloatingNoteState
    private let transport: MacEngineTransport?
    private var observers: [Observer] = []
    private var barHost: NSView?

    static let defaultSize = NSSize(width: 380, height: 480)

    init(noteId: String, place: String?, onTop: Bool, after: NSWindow?) {
        self.noteId = noteId
        self.place = place
        let panel = NSPanel(
            contentRect: NSRect(origin: .zero, size: Self.defaultSize),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        panel.titlebarAppearsTransparent = true
        panel.titleVisibility = .hidden
        panel.isReleasedWhenClosed = false
        panel.hidesOnDeactivate = false
        panel.becomesKeyOnlyIfNeeded = false
        panel.isExcludedFromWindowsMenu = false
        panel.tabbingMode = .disallowed
        panel.minSize = NSSize(width: 280, height: 220)
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.backgroundColor = NSColor(name: nil) { a in
            a.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua ? NSColor(red: 0x10 / 255, green: 0x10 / 255, blue: 0x11 / 255, alpha: 1) : .white
        }
        view = WebViewFactory.make(
            place: place,
            role: .main,
            bootstrap: WindowManager.shared.bootstrapOf(place, .main),
            frame: .zero,
            nativeFrame: true,
            window: { [weak panel] in panel }
        )
        view.configuration.userContentController.addUserScript(FrameController.markerScript(place: place))
        let client: EngineClient
        if NativeFrame.demo {
            client = DemoEngine().client()
            transport = nil
        } else {
            let t = MacEngineTransport(view: view)
            transport = t
            client = EngineClient(
                transport: t,
                place: place ?? "",
                app: AppInfo(platform: .macos, version: Paths.version, build: Paths.build, protocol: EngineContract.protocolVersion, schemaHash: EngineContract.schemaHash)
            )
        }
        model = FrameModel(client: client)
        state = FloatingNoteState(onTop: onTop)
        super.init(window: panel)
        panel.delegate = self
        model.host = self
        layOut(panel)
        position(panel, after: after)
        applyOnTop()
        model.open(.note(noteId))
        watch()
        view.load(URLRequest(url: Links.appURL("/native")))
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not from a nib") }

    private func layOut(_ panel: NSPanel) {
        let content = EonFloatingHoverContainer(frame: NSRect(origin: .zero, size: Self.defaultSize))
        content.onHoverChanged = { [weak self] inside in
            guard let bar = self?.barHost else { return }
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = inside ? 0.14 : 0.22
                bar.animator().alphaValue = inside ? 1 : 0.34
            }
        }
        panel.contentView = content
        state.barHeight = max(28, panel.frame.height - panel.contentLayoutRect.height)
        if let zoom = panel.standardWindowButton(.zoomButton) { state.buttonsWidth = zoom.frame.maxX + 4 }
        let bar = ClickThroughHostingView(rootView: FloatingNoteBar(model: model, state: state) { [weak self] in self?.toggleOnTop() }
            .environment(\.nativeChrome, EonFonts.brandChrome)
            .font(EonFonts.body)
            .macClickThrough())
        bar.safeAreaRegions = []
        bar.sizingOptions = []
        bar.translatesAutoresizingMaskIntoConstraints = false
        barHost = bar
        view.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(view)
        content.addSubview(bar)
        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: content.topAnchor),
            bar.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            bar.heightAnchor.constraint(equalToConstant: state.barHeight),
            view.topAnchor.constraint(equalTo: bar.bottomAnchor),
            view.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            view.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            view.bottomAnchor.constraint(equalTo: content.bottomAnchor),
        ])
    }

    private func position(_ panel: NSPanel, after: NSWindow?) {
        let name = "FoleviFloat-\(noteId)"
        if panel.setFrameUsingName(name) {
            panel.setFrame(WindowRestore.onScreen(panel.frame), display: false)
        } else if let after {
            panel.setFrame(WindowRestore.onScreen(after.frame.offsetBy(dx: -24, dy: -24)), display: false)
        } else if let screen = (NSApp.keyWindow?.screen ?? NSScreen.main)?.visibleFrame {
            panel.setFrameOrigin(NSPoint(x: screen.maxX - Self.defaultSize.width - 24, y: screen.maxY - Self.defaultSize.height - 24))
        }
        panel.setFrameAutosaveName(name)
    }

    private func watch() {
        observers.append(Observer { [weak self] in
            guard let self else { return }
            let title = FloatingNoteBar.title(self.model)
            if self.window?.title != title { self.window?.title = title }
        })
        observers.append(Observer { [weak self] in
            guard let self else { return }
            let pinned = FrameController.appearance(self.model.session.value?.appearance)
            if self.window?.appearance?.name != pinned?.name { self.window?.appearance = pinned }
        })
        observers.append(Observer { [weak self] in
            guard let self else { return }
            let route = self.model.route
            guard route.noteId != self.noteId else { return }
            DispatchQueue.main.async { [weak self] in self?.sendAway(route) }
        })
    }

    private func sendAway(_ route: FrameRoute) {
        guard model.route.noteId != noteId else { return }
        if route != .home { WindowManager.shared.showMain(path: route.path) }
        model.open(.note(noteId))
        model.closeOtherTabs(model.tabs.activeID)
    }

    func setOnTop(_ on: Bool) {
        state.onTop = on
        applyOnTop()
        FloatingNotes.changed()
    }

    private func toggleOnTop() {
        setOnTop(!state.onTop)
    }

    private func applyOnTop() {
        guard let panel = window as? NSPanel else { return }
        panel.isFloatingPanel = state.onTop
        panel.level = state.onTop ? .floating : .normal
    }

    func windowDidBecomeKey(_ notification: Notification) {
        if window?.firstResponder === window { window?.makeFirstResponder(view) }
    }

    func windowWillClose(_ notification: Notification) {
        for o in observers { o.cancel() }
        observers.removeAll()
        let closingView = view
        Chrome.forget(closingView)
        model.stop()
        transport?.detach()
        PageClosing.flush(closingView) { [weak self] in
            closingView.load(URLRequest(url: URL(string: "about:blank")!))
            self?.window?.contentView = nil
        }
        FloatingNotes.closed(self)
    }

    // MARK: - FrameHost

    private var main: FrameController? {
        WindowManager.shared.showMain()
        return NativeFrame.controller(for: WindowManager.shared.frontMain?.view)
    }

    func frameOpenSettings(section: String?) { SettingsWindow.shared.show(section: section) }
    func frameSwitchPlace(_ place: String, space: String?) { main?.frameSwitchPlace(place, space: space) }
    func frameSignInAnotherAccount() { main?.frameSignInAnotherAccount() }
    func frameSignOut(place: String) { main?.frameSignOut(place: place) }
    func frameSignOutConfirmed(place: String) { main?.frameSignOutConfirmed(place: place) }
    func frameDownloadFile(_ id: String) { main?.frameDownloadFile(id) }
    func frameMoveOrCopy() { main?.frameMoveOrCopy() }
    func frameOpenHelp() { WindowManager.shared.showMain(path: "/help") }

    func frameOpenExternal(_ url: URL) {
        guard let scheme = url.scheme?.lowercased(), ["http", "https", "mailto"].contains(scheme) else { return }
        switch Links.target(url) {
        case .app(let path): WindowManager.shared.showMain(path: path)
        case .browser: Navigation.shared.openExternally(url)
        case .ignore: break
        }
    }

    func frameOpenInNewWindow(_ route: FrameRoute) {
        WindowManager.shared.openMain(path: route.path)
        NSApp.activate()
    }

    func frameStateChanged() {}
}

/// Tracks pointer hover over a floating note window so its top bar gently dims into a calm reference sheet at rest.
@MainActor
private final class EonFloatingHoverContainer: NSView {
    var onHoverChanged: (@MainActor (Bool) -> Void)?
    private var tracking: NSTrackingArea?

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        tracking = area
    }

    override func mouseEntered(with event: NSEvent) { onHoverChanged?(true) }
    override func mouseExited(with event: NSEvent) { onHoverChanged?(false) }
}
