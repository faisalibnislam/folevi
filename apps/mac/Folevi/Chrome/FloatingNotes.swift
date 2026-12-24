// Native Floating Notes for Folevi: each floating note sits in its own native NSPanel with FoleviMac's
// native FloatingNoteBar (pin always on top, open in main window, close), full Tiptap editing in native chrome
// mode, per-note frame persistence, and live synchronization with main windows' tab indicators.
import AppKit
import WebKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

/// Pure full-bleed geometry for the native Floating Note window and its overlay bar.
public enum EonFloatingLayout {
    public struct Frames: Equatable {
        public var webView: CGRect
        public var overlayBar: CGRect
        public var editorTopInset: CGFloat
    }

    public static func layout(bounds: CGRect, titleBarHeight: CGFloat) -> Frames {
        let h = titleBarHeight + 8
        let overlay = CGRect(
            x: 0,
            y: max(0, bounds.height - h),
            width: bounds.width,
            height: h
        )
        return Frames(
            webView: bounds,
            overlayBar: overlay,
            editorTopInset: titleBarHeight + 6
        )
    }
}

@MainActor
@Observable
private final class EonFloatingChromeState {
    var isHovered = false
}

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
    private let chromeState = EonFloatingChromeState()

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
        panel.isMovableByWindowBackground = false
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
        view.setValue(false, forKey: "drawsBackground")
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
            guard let self else { return }
            self.chromeState.isHovered = inside
        }
        panel.contentView = content
        let titleBarH = max(32, panel.frame.height - panel.contentLayoutRect.height)
        state.barHeight = titleBarH
        if let zoom = panel.standardWindowButton(.zoomButton) { state.buttonsWidth = zoom.frame.maxX + 8 }
        let noteId = self.noteId
        let bar = ClickThroughHostingView(rootView: EonFloatingNoteBar(
            model: model,
            state: state,
            chrome: chromeState,
            toggleOnTop: { [weak self] in self?.toggleOnTop() },
            openInMain: { [weak self] in self?.showInMain("/d/\(noteId)") }
        )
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
            view.topAnchor.constraint(equalTo: content.topAnchor),
            view.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            view.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            view.bottomAnchor.constraint(equalTo: content.bottomAnchor),
            bar.topAnchor.constraint(equalTo: content.topAnchor),
            bar.leadingAnchor.constraint(equalTo: content.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: content.trailingAnchor),
            bar.heightAnchor.constraint(equalToConstant: titleBarH + 8),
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
            guard self.model.drawnNote == self.noteId || self.model.route.noteId == self.noteId else { return }
            let inset = EonFloatingLayout.layout(
                bounds: self.view.bounds,
                titleBarHeight: self.state.barHeight
            ).editorTopInset
            self.model.editor(.insets(top: Double(inset), bottom: 0))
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

    /// Opens a path in a main window of this note's own place. The front window can be in another one (a second account,
    /// a library on this Mac), where the note's address leads nowhere.
    private func showInMain(_ path: String) {
        let windows = WindowManager.shared
        guard let place, ShellPlaces.has(place), let front = windows.frontMain, front.place != place else { return windows.showMain(path: path) }
        guard let main = windows.mains.first(where: { $0.place == place }) else {
            windows.showMain()
            return Places.shared.switchTo(place, path: path, later: true)
        }
        main.showWindow(nil)
        main.window?.makeKeyAndOrderFront(nil)
        NSApp.activate()
        windows.navigate(main.view, to: path)
    }

    private func sendAway(_ route: FrameRoute) {
        guard model.route.noteId != noteId else { return }
        if route != .home { showInMain(route.path) }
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
    func frameMoveOrCopy(folders: [String], notes: [String]) { main?.frameMoveOrCopy(folders: folders, notes: notes) }
    func frameOpenHelp() { showInMain("/help") }

    func frameOpenExternal(_ url: URL) {
        guard let scheme = url.scheme?.lowercased(), ["http", "https", "mailto"].contains(scheme) else { return }
        switch Links.target(url) {
        case .app(let path): showInMain(path)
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

/// Tracks pointer hover over a floating note window so overlays gently appear when engaged and stay calm at rest.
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

/// Borderless overlay title strip for Floating Notes: transparent over the note canvas, drag + double-click aware,
/// with Liquid Glass pills for the note title (on hover) and top-right Pin / Open-in-Main actions.
@MainActor
private struct EonFloatingNoteBar: View {
    @Bindable var model: FrameModel
    let state: FloatingNoteState
    @Bindable var chrome: EonFloatingChromeState
    let toggleOnTop: @MainActor () -> Void
    let openInMain: @MainActor () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var title: String { FloatingNoteBar.title(model) }

    var body: some View {
        HStack(spacing: 6) {
            ZStack(alignment: .leading) {
                EonFloatingDragView()
                HStack(spacing: 6) {
                    Color.clear
                        .frame(width: state.buttonsWidth)
                    if !title.isEmpty {
                        Text(verbatim: title)
                            .font(EonFonts.smallStrong)
                            .foregroundStyle(MacLook.Colors.label)
                            .lineLimit(1)
                            .truncationMode(.tail)
                            .padding(.horizontal, 10)
                            .frame(height: 24)
                        .glassEffect(.regular, in: Capsule())
                        .opacity(chrome.isHovered ? 1 : 0)
                        .animation(EonMotion.subtle(reduceMotion: reduceMotion), value: chrome.isHovered)
                    }
                    Spacer(minLength: 0)
                }
                .allowsHitTesting(false)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            HStack(spacing: 2) {
                if chrome.isHovered {
                    Button(action: openInMain) {
                        WebIconView(.appWindowMac, size: 14)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .frame(width: 24, height: 24)
                            .contentShape(Circle())
                    }
                    .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                    .foleviTooltip("Open in the main window")
                    .accessibilityLabel("Open in the main window")
                    .transition(.opacity.combined(with: .scale(scale: 0.88)))
                }

                let on = state.onTop
                let hint = on ? "Stop keeping on top" : "Keep on top"
                Button(action: toggleOnTop) {
                    // (Folevi's pin, filled while the note stays on top.)
                    ZStack {
                        if on { WebIconShape(icon: .pin).fill().frame(width: 14, height: 14) }
                        WebIconView(.pin, size: 14)
                    }
                    .foregroundStyle(on ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .frame(width: 24, height: 24)
                        .contentShape(Circle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .foleviTooltip(hint)
                .accessibilityLabel(hint)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
            .padding(2)
            .glassEffect(.regular.interactive(), in: Capsule())
            .opacity(chrome.isHovered ? 1 : (state.onTop ? 0.82 : 0.72))
            .animation(EonMotion.subtle(reduceMotion: reduceMotion), value: chrome.isHovered)
            .padding(.trailing, 8)
        }
        .frame(height: state.barHeight)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color.clear)
    }
}

private struct EonFloatingDragView: NSViewRepresentable {
    func makeNSView(context: Context) -> EonFloatingDragNSView { EonFloatingDragNSView() }
    func updateNSView(_ nsView: EonFloatingDragNSView, context: Context) {}
}

@MainActor
private final class EonFloatingDragNSView: NSView {
    override var mouseDownCanMoveWindow: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func mouseDown(with event: NSEvent) {
        guard let window else { return }
        if event.clickCount == 2 {
            TitleBar.doubleClick(window)
        } else {
            window.performDrag(with: event)
        }
    }
}
