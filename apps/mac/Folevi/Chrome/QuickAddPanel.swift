// Quick Add from any app (docs/MAC_POLISH_PLAN.md §3.8): a floating panel that takes the keyboard without making
// Folevi the active app, so the app in front stays in front and a full-screen Space doesn't switch (Things' Quick
// Entry, Raycast). The popover material (light or dark, as the page's theme) is under a clear page, which draws
// the field (WM4's one growing field, under <html data-mac-panel="quick-add" data-vibrancy="hud">). It opens on
// the screen with the pointer, 28 % from the top, grows with the page (foleviDesktop.sizeQuickAdd), and goes away
// on Escape (the page) or a click elsewhere. It shows the Quick Add place's page (docs/MULTI_ACCOUNT_PLAN.md §6):
// picking another place there opens it again in that place. Its page is made when it's first opened and let go a
// while after it closes (`releaseAfter`, docs/MAC_WEBKIT_PLAN.md "Memory": 60 MB otherwise kept all day), unless
// something is still in its field or it has no connection (an offline task waits in its page's queue).
import AppKit
import WebKit

final class QuickAddWindow: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }

    /// Keys typed while a new page is still on its way are kept, then typed into its field (nothing is lost when
    /// someone types the moment the panel shows).
    override func sendEvent(_ event: NSEvent) {
        if MainActor.assumeIsolated({ QuickAddPanel.shared.hold(event) }) { return }
        super.sendEvent(event)
    }

    /// Escape that the page didn't take.
    override func cancelOperation(_ sender: Any?) {
        MainActor.assumeIsolated { QuickAddPanel.shared.hide() }
    }
}

@MainActor
final class QuickAddPanel: NSObject, NSWindowDelegate {
    static let shared = QuickAddPanel()

    static let width: CGFloat = 640
    static let minHeight: CGFloat = 56
    /// Today's labelled form is taller than the one growing field (160 at most) that replaces it.
    static let maxHeight: CGFloat = 640
    static let radius: CGFloat = 18

    private(set) var panel: QuickAddWindow?
    private(set) var view: FoleviWebView?
    private var material: NSVisualEffectView?
    private var height: CGFloat = 320
    private var placesObserver: NSObjectProtocol?
    private var release: DispatchWorkItem?

    /// When it was last asked to show (Debug: how long a cold open takes).
    private(set) var shownAt: Date?
    /// Whether the page's field has the keyboard (false while a new page is on its way); keys wait in `held`.
    private(set) var ready = false
    private var held: [NSEvent] = []

    /// How long its page stays after it closes (FOLEVI_QUICK_ADD_RELEASE seconds for test runs).
    static let releaseAfter: TimeInterval = ProcessInfo.processInfo.environment["FOLEVI_QUICK_ADD_RELEASE"].flatMap(TimeInterval.init).map { max(1, $0) } ?? 90

    /// The place Quick Add adds to: the one picked there last, or the open place.
    var place: String? {
        let q = ShellPlaces.state.quickAdd
        return q.flatMap { ShellPlaces.has($0) ? $0 : nil } ?? WindowManager.shared.currentPlace()
    }

    var isShown: Bool { panel?.isVisible == true }

    /// Counts the times the panel was shown (a hide's fade-out ends only if none came since).
    private var shows = 0

    func toggle() {
        if let panel, panel.isVisible, panel.isKeyWindow { hide() } else { show() }
    }

    func show() {
        // Before the first launch's choice there's nothing to add to: the main window says what to do.
        guard ShellMode.current != "unset" else {
            WindowManager.shared.showMain()
            return
        }
        let panel = self.panel ?? makePanel()
        // A hide still fading out (the shortcut pressed twice quickly) mustn't order out the panel shown now.
        shows += 1
        release?.cancel()
        release = nil
        shownAt = Date()
        if view == nil || view?.place != place { load() }
        position(panel)
        // In with a quick fade, as Spotlight comes (it goes with one too, in hide()).
        let fading = !panel.isVisible
        if fading { panel.alphaValue = 0 }
        panel.makeKeyAndOrderFront(nil)
        if fading {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.1
                panel.animator().alphaValue = 1
            }
        } else {
            // Shown already, or caught mid fade-out: back in (an animation of its own replaces the one going out).
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.1
                panel.animator().alphaValue = 1
            }
        }
        if let view { panel.makeFirstResponder(view) }
        if let view { Chrome.whenLoaded(view) { Events.command(["type": "quick-add-shown"], to: $0) } }
    }

    func hide() {
        guard let panel, panel.isVisible else { return }
        let shown = shows
        NSAnimationContext.runAnimationGroup({ ctx in
            ctx.duration = 0.15
            panel.animator().alphaValue = 0
        }, completionHandler: {
            MainActor.assumeIsolated {
                guard QuickAddPanel.shared.shows == shown else { return }
                panel.orderOut(nil)
                panel.alphaValue = 1
                QuickAddPanel.shared.releaseLater()
            }
        })
    }

    /// Lets the page go `releaseAfter` after it closed (opening again first cancels it).
    private func releaseLater(_ delay: TimeInterval = QuickAddPanel.releaseAfter) {
        release?.cancel()
        guard view != nil else { return }
        let work = DispatchWorkItem { MainActor.assumeIsolated { QuickAddPanel.shared.releaseNow() } }
        release = work
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }

    /// The page goes, unless it's showing, something is in its field (kept for when it opens again) or it's
    /// offline (a task added then is still in its page's queue): then it's asked again later.
    func releaseNow() {
        release = nil
        guard let view, !isShown else { return }
        view.callAsyncJavaScript("const f = document.getElementById('qa-title'); return navigator.onLine && !(f && f.value.trim());", arguments: [:], in: nil, in: .page) { result in
            MainActor.assumeIsolated {
                let q = QuickAddPanel.shared
                guard q.view === view, !q.isShown else { return }
                guard case .success(let free as Bool) = result, free else { return q.releaseLater() }
                Chrome.forget(view)
                view.configuration.userContentController.removeScriptMessageHandler(forName: Self.focusMessage, contentWorld: .page)
                view.load(URLRequest(url: URL(string: "about:blank")!))
                view.removeFromSuperview()
                q.view = nil
                if let panel = q.panel {
                    EonGlassPanel.replaceContent(NSView(frame: .zero), in: panel, cornerRadius: Self.radius)
                }
            }
        }
    }

    /// The material follows the page's theme (Settings > Appearance), not only the Mac's.
    func setMaterialAppearance(_ appearance: NSAppearance?) {
        panel?.appearance = appearance
        material?.appearance = appearance
    }

    /// The page's height (CSS px): the panel grows downwards, its top staying put.
    func size(height h: Double) {
        let next = min(Self.maxHeight, max(Self.minHeight, CGFloat(h) * (view?.pageZoom ?? 1))).rounded()
        let expectedOuterHeight = next + EonGlassPanel.shadowInset * 2
        guard next != height || panel?.frame.height != expectedOuterHeight else { return }
        height = next
        guard let panel else { return }
        let inset = EonGlassPanel.shadowInset
        let currentCardTop = panel.frame.maxY - inset
        let currentCardMinX = panel.frame.minX + inset
        let cardFrame = NSRect(x: currentCardMinX, y: currentCardTop - next, width: Self.width, height: next)
        panel.setFrame(EonGlassPanel.panelFrame(forCardFrame: cardFrame), display: true, animate: false)
    }

    // MARK: making it

    private func makePanel() -> QuickAddWindow {
        let initialCardSize = NSSize(width: Self.width, height: height)
        let initialOuter = EonGlassPanel.panelFrame(forCardOrigin: .zero, cardSize: initialCardSize)
        let panel = QuickAddWindow(contentRect: initialOuter, styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient, .ignoresCycle]
        panel.becomesKeyOnlyIfNeeded = false
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.isMovableByWindowBackground = false
        panel.animationBehavior = .utilityWindow
        panel.title = "Quick Add"
        panel.delegate = self

        EonGlassPanel.install(
            content: NSView(frame: NSRect(origin: .zero, size: initialCardSize)),
            in: panel,
            cardSize: initialCardSize,
            cornerRadius: Self.radius,
            appearance: nil
        )
        material = nil
        self.panel = panel

        placesObserver = NotificationCenter.default.addObserver(forName: ShellPlaces.changed, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { QuickAddPanel.shared.placeChanged() }
        }
        return panel
    }

    /// Another place picked for Quick Add, or the open place changed (Places.quickAddChanged, Places.switched): its
    /// page, in that place.
    func placeChanged() {
        if view != nil, view?.place != place { load() }
    }

    /// The page of the Quick Add place, new (a place change makes a new view: its session and data are that place's).
    private func load() {
        guard let panel, let cardView = EonGlassPanel.cardView(of: panel) else { return }
        let place = self.place
        let path = place.map { "/quick-add?place=\($0.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")" } ?? "/quick-add"
        let old = view
        let next = WebViewFactory.make(place: place, role: .quickAdd, bootstrap: WindowManager.shared.bootstrapOf(place, .quickAdd), frame: cardView.bounds, window: { [weak panel] in panel })
        if let old {
            Chrome.forget(old)
            old.configuration.userContentController.removeScriptMessageHandler(forName: Self.focusMessage, contentWorld: .page)
            old.load(URLRequest(url: URL(string: "about:blank")!))
            old.removeFromSuperview()
        }
        EonGlassPanel.replaceContent(next, in: panel, cornerRadius: Self.radius)
        view = next
        ready = false
        held = []
        watchReady(next, until: Date().addingTimeInterval(5))
        next.load(URLRequest(url: Links.appURL(path)))
    }

    /// Opens the page a task went to in the main window (the Inbox when it has none) and closes the panel.
    func openPage(_ noteId: String?) {
        hide()
        WindowManager.shared.showMain(path: noteId.map { "/d/\($0)" } ?? "/tasks/inbox")
        NSApp.activate()
    }

    static let focusMessage = "foleviQuickAddFocus"
    /// Tells the app when the page's field (#qa-title) takes the keyboard, in place of a 20 ms poll (energy, 2026-11-28).
    static let focusScript = """
    document.addEventListener('focusin',function(e){if(e.target&&e.target.id==='qa-title'){try{window.webkit.messageHandlers.\(focusMessage).postMessage(true)}catch(_){}}},true);
    """
    private lazy var focusHandler: QuickAddFocusHandler = {
        let h = QuickAddFocusHandler()
        h.onFocus = { webView in
            let q = QuickAddPanel.shared
            guard let v = q.view, v === webView else { return }
            q.readyNow(v)
        }
        return h
    }()

    /// Once the new page's field has the keyboard (the page's focusin message), the keys typed meanwhile go to it, in
    /// order; after `until` they go anyway.
    private func watchReady(_ v: FoleviWebView, until: Date) {
        guard view === v, !ready else { return }
        let ucc = v.configuration.userContentController
        ucc.addUserScript(WKUserScript(source: Self.focusScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        ucc.add(focusHandler, contentWorld: .page, name: Self.focusMessage)
        let wait = max(0, until.timeIntervalSinceNow)
        DispatchQueue.main.asyncAfter(deadline: .now() + wait) { MainActor.assumeIsolated { QuickAddPanel.shared.readyNow(v) } }
    }

    private func readyNow(_ v: FoleviWebView) {
        guard view === v, !ready else { return }
        ready = true
        let keys = held
        held = []
        for e in keys { panel?.sendEvent(e) }
    }

    /// Keeps a key the page isn't ready for (true: kept). Escape goes through (it closes the panel).
    func hold(_ event: NSEvent) -> Bool {
        guard event.type == .keyDown || event.type == .keyUp, event.keyCode != 53 else { return false }
        guard !ready, view != nil else { return false }
        held.append(event)
        return true
    }

    /// On the screen with the pointer, centred, its top 28 % down the screen.
    private func position(_ panel: NSPanel) {
        let mouse = NSEvent.mouseLocation
        let screen = NSScreen.screens.first { NSMouseInRect(mouse, $0.frame, false) } ?? NSScreen.main ?? NSScreen.screens.first
        guard let area = screen?.visibleFrame else { return }
        let top = area.maxY - area.height * 0.28
        let cardFrame = NSRect(x: (area.midX - Self.width / 2).rounded(), y: (top - height).rounded(), width: Self.width, height: height)
        panel.setFrame(EonGlassPanel.panelFrame(forCardFrame: cardFrame), display: false)
    }

    /// A 9-slice rounded rectangle for the material's corners.
    static func roundedMask(radius: CGFloat) -> NSImage {
        let edge = radius * 2 + 1
        let image = NSImage(size: NSSize(width: edge, height: edge), flipped: false) { rect in
            NSColor.black.setFill()
            NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
            return true
        }
        image.capInsets = NSEdgeInsets(top: radius, left: radius, bottom: radius, right: radius)
        image.resizingMode = .stretch
        return image
    }

    // MARK: NSWindowDelegate

    /// A click elsewhere puts it away, like Spotlight.
    /// (Not when its own popover or menu took the keys: the due date's calendar and the time list are Folevi panels
    /// over it, MAC-02. The new key window is known once this notification has gone round.)
    func windowDidResignKey(_ notification: Notification) {
        Task { @MainActor [weak self] in
            guard let self else { return }
            if let key = NSApp.keyWindow, key === self.panel || key.parent === self.panel { return }
            self.hide()
        }
    }
}

/// QuickAddPanel.focusScript's messages: the page's field took the keyboard.
@MainActor
final class QuickAddFocusHandler: NSObject, WKScriptMessageHandler {
    var onFocus: ((WKWebView?) -> Void)?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        onFocus?(message.webView)
    }
}
