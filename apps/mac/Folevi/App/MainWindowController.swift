// One main window for Folevi: a seamless translucent macOS 26 window hosting the native frame
// (EonWindowRootViewController -> FrameRootViewController + native right-side EonNoteInspector).
// The single WKWebView inside runs the web data/sync engine and draws only the Tiptap note editor canvas.
import AppKit
import WebKit
import FoleviMac

@MainActor
final class MainWindowController: NSWindowController, NSWindowDelegate {
    private(set) var view: FoleviWebView
    private(set) var place: String?
    /// Folevi's native frame controller (always active unless FOLEVI_WEB_FRAME=1).
    private(set) var frame: FrameController?

    init(place: String?, path: String, tabs: TabsModel.Saved? = nil) {
        self.place = place
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.title = "Folevi"
        window.minSize = NativeFrame.enabled ? MacLook.minWindowSize : NSSize(width: 800, height: 480)
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        window.collectionBehavior.insert(.fullScreenPrimary)
        let boot = WindowManager.shared.bootstrapOf(place, .main)
        view = WebViewFactory.make(
            place: place,
            role: .main,
            bootstrap: boot,
            frame: window.contentView?.bounds ?? .zero,
            nativeFrame: NativeFrame.enabled,
            window: { [weak window] in window }
        )
        super.init(window: window)
        window.delegate = self
        if NativeFrame.enabled {
            makeFrame(start: path, tabs: tabs)
        } else {
            install(view)
        }
        if WindowManager.shared.mains.isEmpty {
            if !window.setFrameUsingName("FoleviMain") { window.center() }
            window.setFrameAutosaveName("FoleviMain")
        } else if let front = WindowManager.shared.frontMain?.window {
            window.setFrame(front.frame.offsetBy(dx: 24, dy: -24), display: false)
        } else {
            window.center()
        }
        view.load(URLRequest(url: Links.appURL(frame == nil ? path : "/native")))
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not from a nib") }

    private func install(_ view: FoleviWebView) {
        guard let content = window?.contentView else { return }
        view.frame = content.bounds
        view.autoresizingMask = [.width, .height]
        content.addSubview(view)
    }

    /// Installs the native frame and native right-side Note Inspector around this window's Page View.
    private func makeFrame(start: String?, tabs: TabsModel.Saved?) {
        guard let window else { return }
        view.configuration.userContentController.addUserScript(FrameController.markerScript(place: place))
        let controller = FrameController(window: window, view: view, place: place, start: start, tabs: tabs)
        let size = window.contentRect(forFrameRect: window.frame).size
        controller.container.view.frame = NSRect(origin: .zero, size: size)
        window.contentViewController = controller.container
        window.setContentSize(size)
        frame = controller
        EonModalFixer.attachFrame(controller.model, window: window)
        TitleBar.adoptNative(window)
    }

    /// Rebuilds the Page View from a fresh bootstrap (mode or place switch), preserving tabs in the same place.
    func rebuild(place newPlace: String?? = nil, path: String? = nil) {
        if let old = frame {
            let samePlace = newPlace == nil || newPlace! == place
            let tabs = samePlace ? old.model.tabs.saved : nil
            if let newPlace { place = newPlace }
            old.stop()
            let previous = view
            let next = WebViewFactory.make(
                place: place,
                role: .main,
                bootstrap: WindowManager.shared.bootstrapOf(place, .main),
                frame: previous.frame,
                nativeFrame: true,
                window: { [weak self] in self?.window }
            )
            Chrome.forget(previous)
            PageClosing.flush(previous) { previous.load(URLRequest(url: URL(string: "about:blank")!)) }
            previous.removeFromSuperview()
            view = next
            frame = nil
            makeFrame(start: samePlace ? nil : path, tabs: tabs)
            next.load(URLRequest(url: Links.appURL("/native")))
            return
        }
        if let newPlace { place = newPlace }
        let at = path ?? view.url.flatMap { Links.isAppUrl($0) ? $0 : nil }.map { u -> String in
            var s = u.path(percentEncoded: true)
            if let q = u.query(percentEncoded: true) { s += "?" + q }
            return s.isEmpty ? "/" : s
        } ?? "/"
        let old = view
        let next = WebViewFactory.make(place: place, role: .main, bootstrap: WindowManager.shared.bootstrapOf(place, .main), frame: old.frame, window: { [weak self] in self?.window })
        // The old page saves what was typed a moment ago and leaves (its databases and locks close, PageClosing);
        // the new one takes its spot.
        Chrome.forget(old)
        PageClosing.flush(old) { old.load(URLRequest(url: URL(string: "about:blank")!)) }
        install(next)
        old.removeFromSuperview()
        view = next
        next.load(URLRequest(url: Links.appURL(at)))
    }

    func windowDidBecomeKey(_ notification: Notification) {
        if let frame, let window {
            EonModalFixer.attachFrame(frame.model, window: window)
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        WindowManager.shared.shouldClose?(self) ?? true
    }

    func windowWillClose(_ notification: Notification) {
        // The window goes from the screen now; its page stays a moment longer, told that it is closing, so the
        // words typed just before (still waiting for their save) are written. Then the view is let go.
        frame?.stop()
        PageClosing.flush(view)
        WindowManager.shared.closed(self)
    }

    /// What window restoration saves: the active native route path.
    var restorePath: String {
        if let frame { return frame.model.route.path }
        return WindowRestore.restorablePath(view.url)
    }
}
