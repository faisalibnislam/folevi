// Folevi's main window root view controller: embeds FoleviMac's FrameRootViewController full-bounds and
// coordinates Folevi's 100% Instrument Sans + Spectral EonSidebarView, magnetic 238 pt drag-resizable
// sidebar (with drag-to-collapse < 120 pt & double-click reset), full-width macOS 26 Liquid Glass EonTopBar,
// hover-reveal Focus Mode, and native single-note right-side Note Inspector (EonNoteInspectorView) on
// FrameSplitViewController's single continuous WindowMaterialView.
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac

/// Pure layout geometry for Folevi's resizable sidebar, content card, top strip, Focus Mode, and inspector.
public enum EonFrameLayout {
    /// Default sidebar width: 50 pt narrower than FoleviMac's 288 pt default.
    public static let defaultSidebarWidth: CGFloat = 238
    public static let minSidebarWidth: CGFloat = 188
    public static let maxSidebarWidth: CGFloat = 380
    public static let dividerHitWidth: CGFloat = 8
    /// Magnetic snap radius around the 238 pt default while dragging.
    public static let magneticDetentRadius: CGFloat = 6
    /// Dragging the sidebar edge narrower than this collapses the sidebar (like Finder / Xcode).
    public static let collapseDragThreshold: CGFloat = 120

    public struct Frames: Equatable {
        public var strip: CGRect
        public var sidebar: CGRect
        public var card: CGRect
        public var divider: CGRect?
        public var inspector: CGRect?
        public var isInspectorOverlay: Bool
        public var effectiveSidebarWidth: CGFloat
    }

    /// Clamps a requested sidebar width to [188, 380] while always keeping at least inspectorMinContent (440 pt)
    /// plus containerMargin (12 pt) for the content card.
    public static func clampSidebarWidth(_ width: CGFloat, windowWidth: CGFloat) -> CGFloat {
        let maxForWindow = max(minSidebarWidth, windowWidth - MacLook.inspectorMinContent - MacLook.containerMargin)
        let upper = min(maxSidebarWidth, maxForWindow)
        return min(upper, max(minSidebarWidth, width.rounded()))
    }

    /// Applies the magnetic 238 pt detent during live drag and reports whether the pointer snapped to default.
    public static func magneticSidebarWidth(raw: CGFloat, windowWidth: CGFloat) -> (width: CGFloat, snapped: Bool) {
        let clamped = clampSidebarWidth(raw, windowWidth: windowWidth)
        if abs(clamped - defaultSidebarWidth) <= magneticDetentRadius {
            return (defaultSidebarWidth, true)
        }
        return (clamped, false)
    }

    public static func layout(
        bounds: CGRect,
        sidebarWidth: CGFloat = defaultSidebarWidth,
        sidebarHidden: Bool,
        inspectorShown: Bool,
        focusBarHidden: Bool = false
    ) -> Frames {
        let m = MacLook.containerMargin
        let top = MacLook.titleBarHeight
        let below = max(0, bounds.height - top)
        let strip = CGRect(x: 0, y: below, width: bounds.width, height: top)
        let sw = clampSidebarWidth(sidebarWidth, windowWidth: bounds.width)
        let sidebar = CGRect(x: 0, y: 0, width: sw, height: below)
        let left = sidebarHidden ? m : sw
        let divider: CGRect? = sidebarHidden
            ? nil
            : CGRect(x: sw - dividerHitWidth / 2, y: 0, width: dividerHitWidth, height: below)

        let cardHeight = focusBarHidden ? max(0, bounds.height - m * 2) : max(0, below - m)

        guard inspectorShown else {
            let card = CGRect(x: left, y: m, width: max(0, bounds.width - left - m), height: cardHeight)
            return Frames(
                strip: strip,
                sidebar: sidebar,
                card: card,
                divider: divider,
                inspector: nil,
                isInspectorOverlay: false,
                effectiveSidebarWidth: sw
            )
        }

        let iw = MacLook.inspectorWidth
        let remaining = bounds.width - left - iw
        if remaining >= MacLook.inspectorMinContent {
            let card = CGRect(x: left, y: m, width: max(0, remaining), height: cardHeight)
            let inspector = CGRect(x: bounds.width - iw, y: 0, width: iw, height: below)
            return Frames(
                strip: strip,
                sidebar: sidebar,
                card: card,
                divider: divider,
                inspector: inspector,
                isInspectorOverlay: false,
                effectiveSidebarWidth: sw
            )
        } else {
            let card = CGRect(x: left, y: m, width: max(0, bounds.width - left - m), height: cardHeight)
            let overlayWidth = min(iw, max(240, bounds.width - m * 2))
            let inspector = CGRect(
                x: bounds.width - overlayWidth - m,
                y: m,
                width: overlayWidth,
                height: max(0, below - m)
            )
            return Frames(
                strip: strip,
                sidebar: sidebar,
                card: card,
                divider: divider,
                inspector: inspector,
                isInspectorOverlay: true,
                effectiveSidebarWidth: sw
            )
        }
    }
}

/// Compatibility helper exposing inspector framing (also tested in FoleviTests).
public enum EonInspectorLayout {
    public struct Frames: Equatable {
        public var frameRoot: CGRect
        public var inspector: CGRect?
        public var isOverlay: Bool
    }

    public static func layout(
        bounds: CGRect,
        inspectorShown: Bool,
        sidebarHidden: Bool,
        sidebarWidth: CGFloat = EonFrameLayout.defaultSidebarWidth
    ) -> Frames {
        let f = EonFrameLayout.layout(
            bounds: bounds,
            sidebarWidth: sidebarWidth,
            sidebarHidden: sidebarHidden,
            inspectorShown: inspectorShown
        )
        let root = (f.inspector != nil && !f.isInspectorOverlay)
            ? CGRect(x: 0, y: 0, width: max(0, bounds.width - MacLook.inspectorWidth), height: bounds.height)
            : bounds
        return Frames(frameRoot: root, inspector: f.inspector, isOverlay: f.isInspectorOverlay)
    }
}

/// Observable chrome state shared between EonWindowRootViewController and EonTopBar.
@MainActor
@Observable
final class EonChromeState {
    static let sidebarWidthKey = "folevi.sidebarWidth"

    var preferredSidebarWidth: CGFloat
    var effectiveSidebarWidth: CGFloat
    var isResizingSidebar = false
    @ObservationIgnored let tabPreview = EonTabPreviewController()
    @ObservationIgnored let tabRowsCache = EonTabRowsCache()

    init(defaults: UserDefaults = Paths.defaults) {
        let stored = defaults.object(forKey: Self.sidebarWidthKey) as? Double
        let initial = stored.map { CGFloat($0) } ?? EonFrameLayout.defaultSidebarWidth
        let clamped = min(EonFrameLayout.maxSidebarWidth, max(EonFrameLayout.minSidebarWidth, initial.rounded()))
        preferredSidebarWidth = clamped
        effectiveSidebarWidth = clamped
    }

    func setSidebarWidth(_ width: CGFloat, windowWidth: CGFloat, persist: Bool, defaults: UserDefaults = Paths.defaults) {
        let clamped = EonFrameLayout.clampSidebarWidth(width, windowWidth: windowWidth)
        if preferredSidebarWidth != clamped {
            preferredSidebarWidth = clamped
        }
        if effectiveSidebarWidth != clamped {
            effectiveSidebarWidth = clamped
        }
        if persist {
            defaults.set(Double(clamped), forKey: Self.sidebarWidthKey)
        }
    }

    func resetSidebarWidth(windowWidth: CGFloat, defaults: UserDefaults = Paths.defaults) {
        setSidebarWidth(EonFrameLayout.defaultSidebarWidth, windowWidth: windowWidth, persist: true, defaults: defaults)
    }
}

@MainActor
final class EonWindowRootViewController: NSViewController {
    let model: FrameModel
    let frameRoot: FrameRootViewController
    let chrome = EonChromeState()
    let inspectorState = EonInspectorState()
    let onFloat: @MainActor @Sendable (String) -> Void

    private var coordinatorView: EonLayoutCoordinatorView?
    private var eonSidebarHost: ClickThroughHostingView<AnyView>?
    private var topBarHost: ClickThroughHostingView<AnyView>?
    private var topEdgeSensor: EonTopEdgeHoverView?
    private var dividerView: EonSidebarDividerView?
    private var inspectorHost: ClickThroughHostingView<AnyView>?
    private var overviewHost: ClickThroughHostingView<AnyView>?
    private var previewHost: NSView?
    private weak var pageView: NSView?
    private var inspectorCacheTrimTask: Task<Void, Never>?
    private var observers: [Observer] = []
    nonisolated(unsafe) private var frameObservers: [NSObjectProtocol] = []
    private var applyingLayout = false
    private var wasInDetent = false
    private var focusBarRevealed = false
    private var focusHideWork: DispatchWorkItem?
    private var lastNoteDrawnAt = Date.distantPast
    private var lastDrawnNoteId: String?
    private var lastLaidOut: (shown: Bool, sidebarHidden: Bool, focusHidden: Bool)?

    var isInspectorShown: Bool {
        inspectorState.isOpen && model.route.isNote && !model.focusMode && !model.tabs.active.isJoined
    }

    var isFocusBarHidden: Bool {
        model.focusMode && model.route.isNote && !focusBarRevealed
    }

    init(model: FrameModel, pageView: NSView, onFloat: @escaping @MainActor @Sendable (String) -> Void) {
        self.model = model
        self.pageView = pageView
        self.frameRoot = FrameRootViewController(model: model, pageView: pageView)
        self.onFloat = onFloat
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not from a nib") }

    override func loadView() {
        let root = NSView(frame: NSRect(x: 0, y: 0, width: 1280, height: 820))
        view = root

        addChild(frameRoot)
        frameRoot.view.frame = root.bounds
        frameRoot.view.autoresizingMask = [.width, .height]
        root.addSubview(frameRoot.view)

        installInsideSplit()
    }

    private func installInsideSplit() {
        let splitView = frameRoot.split.view
        // Detach FoleviMac's unused WebTopBar immediately; keep split.sidebar minimal until viewDidAppear
        // attaches AppContextMenu, then tear down its hidden SwiftUI hosting view completely.
        frameRoot.split.titleBar.isHidden = true
        frameRoot.split.titleBar.removeFromSuperview()
        frameRoot.split.sidebar.view.isHidden = true
        frameRoot.split.sidebar.view.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
        for sub in splitView.subviews {
            let className = NSStringFromClass(type(of: sub))
            if className.contains("WindowDragStrip") {
                sub.isHidden = true
            }
        }

        // Remove FoleviMac's heavy TabPreviewLayer and mount our lightweight zero-IPC EonTabPreviewLayer.
        for sub in splitView.subviews where NSStringFromClass(type(of: sub)).contains("PassThroughHostingView") {
            sub.removeFromSuperview()
        }
        let preview = EonPassThroughHostingView(rootView:
            EonTabPreviewLayer(
                model: model,
                preview: chrome.tabPreview,
                rowsCache: chrome.tabRowsCache
            )
                .environment(\.coverArt, EonCoverImageCache.downsampledCoverArtProvider())
                .macNativeChrome()
                .environment(\.nativeChrome, EonFonts.brandChrome)
                .font(EonFonts.body)
        )
        preview.safeAreaRegions = []
        preview.sizingOptions = []
        preview.frame = splitView.bounds
        preview.autoresizingMask = [.width, .height]
        splitView.addSubview(preview)
        previewHost = preview
        let previewLayer: NSView? = preview

        let sidebarHost = ClickThroughHostingView(rootView: AnyView(
            EonSidebarView(model: model) { [weak self] anchor in
                guard let self, let window = self.view.window else { return }
                EonAccountMenu.shared.toggle(model: self.model, in: window, anchor: anchor)
            }
            .defaultAppStorage(Paths.defaults)
            .environment(\.coverArt, EonCoverImageCache.downsampledCoverArtProvider())
            .macClickThrough()
        ))
        sidebarHost.safeAreaRegions = []
        sidebarHost.sizingOptions = []
        if let previewLayer {
            splitView.addSubview(sidebarHost, positioned: .below, relativeTo: previewLayer)
        } else {
            splitView.addSubview(sidebarHost)
        }
        eonSidebarHost = sidebarHost

        let topBar = ClickThroughHostingView(rootView: AnyView(
            EonTopBar(
                model: model,
                chrome: chrome
            )
            .macClickThrough()
        ))
        topBar.safeAreaRegions = []
        topBar.sizingOptions = []
        if let previewLayer {
            splitView.addSubview(topBar, positioned: .below, relativeTo: previewLayer)
        } else {
            splitView.addSubview(topBar)
        }
        topBarHost = topBar

        let sensor = EonTopEdgeHoverView()
        sensor.onHoverChanged = { [weak self] inside in
            self?.handleFocusTopHover(inside)
        }
        if let previewLayer {
            splitView.addSubview(sensor, positioned: .below, relativeTo: previewLayer)
        } else {
            splitView.addSubview(sensor)
        }
        topEdgeSensor = sensor

        let divider = EonSidebarDividerView()
        divider.onBeginDrag = { [weak self] in
            guard let self else { return }
            self.chrome.isResizingSidebar = true
            self.wasInDetent = abs(self.chrome.effectiveSidebarWidth - EonFrameLayout.defaultSidebarWidth) <= 0.5
        }
        divider.onDragToX = { [weak self] rawX in
            guard let self else { return }
            let winW = self.frameRoot.split.view.bounds.width
            if rawX < EonFrameLayout.collapseDragThreshold {
                return
            }
            let mag = EonFrameLayout.magneticSidebarWidth(raw: rawX, windowWidth: winW)
            if mag.snapped && !self.wasInDetent {
                EonHaptics.alignment()
            }
            self.wasInDetent = mag.snapped
            let prev = self.chrome.preferredSidebarWidth
            self.chrome.setSidebarWidth(mag.width, windowWidth: winW, persist: false)
            if self.chrome.preferredSidebarWidth != prev {
                self.applySplitLayout()
            }
        }
        divider.onEndDrag = { [weak self] rawX in
            guard let self else { return }
            let winW = self.frameRoot.split.view.bounds.width
            self.chrome.isResizingSidebar = false
            self.wasInDetent = false
            if rawX < EonFrameLayout.collapseDragThreshold {
                EonHaptics.tap()
                self.model.sidebarCollapsed = true
                return
            }
            let mag = EonFrameLayout.magneticSidebarWidth(raw: rawX, windowWidth: winW)
            self.chrome.setSidebarWidth(mag.width, windowWidth: winW, persist: true)
            self.applySplitLayout()
        }
        divider.onDoubleClick = { [weak self] in
            EonHaptics.alignment()
            self?.resetSidebarWidth(animated: true)
        }
        if let previewLayer {
            splitView.addSubview(divider, positioned: .below, relativeTo: previewLayer)
        } else {
            splitView.addSubview(divider)
        }
        dividerView = divider

        // Inspector is mounted lazily on first open and torn down on close so a closed inspector
        // never observes model.editorState on keystrokes or consumes RAM.
        inspectorHost = nil

        let coord = EonLayoutCoordinatorView(frame: splitView.bounds)
        coord.autoresizingMask = [.width, .height]
        coord.onLayout = { [weak self] in self?.applySplitLayout() }
        splitView.addSubview(coord, positioned: .below, relativeTo: topBar)
        coordinatorView = coord

        let contentView = frameRoot.split.content.view
        hideRedundantCardSearchButton(in: contentView)
        removeLegacyTabOverviewHost(in: contentView)
        contentView.postsFrameChangedNotifications = true
        let nc = NotificationCenter.default
        let token = nc.addObserver(forName: NSView.frameDidChangeNotification, object: contentView, queue: nil) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.applySplitLayout()
            }
        }
        frameObservers.append(token)
    }

    /// Clips out FoleviMac's redundant top-right CardSearch pill (`🔍 ⌄`) inside ContentViewController's
    /// clipped card container (`CardClipView`, masksToBounds = true) without modifying read-only FoleviMac.
    /// Extending the controls hosting view's trailing anchor by `CardSearch width (56 pt) + barSpacing (8 pt)`
    /// shifts every screen's trailing controls (`+`, Sort, Grid/List, `…`) flush to the right card margin
    /// (`12 pt`) while keeping `CardSearch` completely invisible and unreachable outside `CardClipView`.
    private func hideRedundantCardSearchButton(in contentView: NSView) {
        let searchSlotOffset: CGFloat = 56 + MacLook.barSpacing
        for clip in contentView.subviews {
            let clipClass = NSStringFromClass(type(of: clip))
            guard clipClass.contains("CardClipView") else { continue }
            for sub in clip.subviews {
                let subClass = NSStringFromClass(type(of: sub))
                guard subClass.contains("PassThroughControlsHostingView") else { continue }
                var updated = false
                for c in clip.constraints {
                    if (c.firstItem as? NSView) === sub,
                       (c.secondItem as? NSView) === clip,
                       c.firstAttribute == .trailing,
                       c.secondAttribute == .trailing {
                        c.constant = searchSlotOffset
                        updated = true
                    } else if (c.firstItem as? NSView) === clip,
                              (c.secondItem as? NSView) === sub,
                              c.firstAttribute == .trailing,
                              c.secondAttribute == .trailing {
                        c.constant = -searchSlotOffset
                        updated = true
                    }
                }
                if !updated {
                    sub.trailingAnchor.constraint(equalTo: clip.trailingAnchor, constant: searchSlotOffset).isActive = true
                }
            }
        }
    }

    func stop() {
        focusHideWork?.cancel()
        focusHideWork = nil
        inspectorCacheTrimTask?.cancel()
        inspectorCacheTrimTask = nil
        observers.forEach { $0.cancel() }
        observers.removeAll()
        let nc = NotificationCenter.default
        for token in frameObservers {
            nc.removeObserver(token)
        }
        frameObservers.removeAll()
        overviewHost?.removeFromSuperview()
        overviewHost = nil
        previewHost?.removeFromSuperview()
        previewHost = nil
        inspectorHost?.removeFromSuperview()
        inspectorHost = nil
        chrome.tabPreview.hide()
        chrome.tabRowsCache.stop()
    }

    private func removeLegacyTabOverviewHost(in contentView: NSView) {
        for clip in contentView.subviews where NSStringFromClass(type(of: clip)).contains("CardClipView") {
            for sub in clip.subviews where String(describing: type(of: sub)).contains("TabOverviewHost") {
                sub.removeFromSuperview()
            }
        }
    }

    deinit {
        let nc = NotificationCenter.default
        for token in frameObservers {
            nc.removeObserver(token)
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()

        // Track when a note finishes drawing so we ignore stale initial web panel auto-opens.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            let drawn = self.model.drawnNote
            if drawn != self.lastDrawnNoteId {
                self.lastDrawnNoteId = drawn
                self.lastNoteDrawnAt = Date()
            }
        })

        // Intercept web right-side panel requests on single notes only; joined side-by-side notes open and manage
        // their own individual sidebar directly inside each note pane.
        observers.append(Observer { [weak self] in
            guard let self, let panel = self.model.editorPanel else { return }
            guard !self.model.tabs.active.isJoined else { return }
            guard let tab = EonInspectorTab(panel: panel) else { return }
            self.model.editor(.panelClose)
            let settled = self.model.drawnNote != nil
                && self.model.drawnNote == self.model.route.noteId
                && Date().timeIntervalSince(self.lastNoteDrawnAt) > 1.2
            if settled {
                if self.inspectorState.isOpen && self.inspectorState.tab == tab {
                    self.inspectorState.close()
                } else {
                    self.inspectorState.open(tab)
                }
            }
        })

        // Close window-level inspector when navigating off a note, entering Focus mode, or joining notes side by side.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            if !self.model.route.isNote || self.model.focusMode || self.model.tabs.active.isJoined {
                if self.inspectorState.isOpen { self.inspectorState.close() }
            }
            if !self.model.focusMode && self.focusBarRevealed {
                self.focusBarRevealed = false
            }
        })

        // Proactively prefetch all account avatars and workspace logos so sidebar + switcher show immediately.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            EonAvatarCache.shared.prefetch(
                session: self.model.session.value,
                places: self.model.places.value
            )
        })

        // Mount EonTabOverview lazily when Show All Tabs opens and tear it down immediately when dismissed.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            if self.model.overviewShown {
                self.chrome.tabPreview.hide()
            }
            self.syncTabOverview(shown: self.model.overviewShown)
        })

        // Keep open note tabs' NoteRow data warmed once for instant covers/previews without persistent subscriptions.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            let openNoteIds = Set(self.model.tabs.tabs.flatMap { $0.panes ?? ($0.route.noteId.map { [$0] } ?? []) })
            self.chrome.tabRowsCache.prune(keeping: openNoteIds)
            var existing = Set<String>()
            if let home = self.model.home.value {
                for row in home.recents { existing.insert(row.id) }
                for row in home.starred.rows { existing.insert(row.id) }
            }
            self.chrome.tabRowsCache.ensureLoaded(for: openNoteIds, existing: existing, client: self.model.client)
        })

        // Smoothly re-layout whenever inspector visibility, sidebar collapse, or Focus Mode changes.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            let now = (self.isInspectorShown, self.model.sidebarHidden, self.isFocusBarHidden)
            guard self.lastLaidOut.map({ $0 != now }) ?? true else { return }
            let first = self.lastLaidOut == nil
            self.lastLaidOut = now
            self.relayoutSplit(animated: !first && !self.chrome.isResizingSidebar)
        })
    }

    override func viewDidAppear() {
        super.viewDidAppear()
        if let window = view.window {
            EonModalFixer.attachFrame(model, window: window)
        }
        // Once WebSidebarController.viewDidAppear has attached AppContextMenu, dismantle its hidden
        // SwiftUI WebSidebar hosting view completely so it never consumes CPU or RAM in the background.
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            let sb = self.frameRoot.split.sidebar
            if sb.view.superview != nil || type(of: sb.view) != NSView.self {
                sb.view.removeFromSuperview()
                let empty = NSView(frame: .zero)
                empty.isHidden = true
                sb.view = empty
            }
        }
        // Route search links & Cmd+K through Folevi's floating Liquid Glass HUD palette,
        // and Sync status through Folevi's toggleable Liquid Glass sync popover.
        let bindChrome: @MainActor () -> Void = { [weak self] in
            guard let self else { return }
            // Never stall tab switches or Show All Tabs with synchronous full-card software rasterization (`cacheDisplay`).
            self.model.tabs.willLeave = nil
            self.model.captureTab = nil
            self.model.searchInPalette = { [weak self] q in
                guard let self, let window = self.view.window else { return }
                EonCommandPalette.shared.show(model: self.model, parent: window, query: q)
            }
            self.model.showSync = { [weak self] anchor in
                guard let self, let window = self.view.window else { return }
                EonSyncPopover.shared.toggle(model: self.model, in: window, anchor: anchor)
            }
            self.model.showNotifications = { [weak self] anchor in
                guard let self, let window = self.view.window else { return }
                EonNotificationsPopover.shared.toggle(model: self.model, in: window, anchor: anchor)
            }
        }
        bindChrome()
        DispatchQueue.main.async { bindChrome() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { bindChrome() }
        applySplitLayout()
    }

    override func viewDidLayout() {
        super.viewDidLayout()
        applySplitLayout()
    }

    private func handleFocusTopHover(_ inside: Bool) {
        guard model.focusMode && model.route.isNote else { return }
        focusHideWork?.cancel()
        focusHideWork = nil
        if inside {
            if !focusBarRevealed {
                focusBarRevealed = true
                relayoutSplit(animated: true)
            }
        } else if focusBarRevealed {
            let work = DispatchWorkItem { [weak self] in
                MainActor.assumeIsolated {
                    guard let self, self.model.focusMode else { return }
                    self.focusBarRevealed = false
                    self.relayoutSplit(animated: true)
                }
            }
            focusHideWork = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: work)
        }
    }

    private func relayoutSplit(animated: Bool) {
        let splitView = frameRoot.split.view
        splitView.needsLayout = true
        if animated, !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, view.window != nil {
            if !isFocusBarHidden {
                topBarHost?.isHidden = false
            }
            NSAnimationContext.runAnimationGroup({ ctx in
                ctx.duration = 0.2
                ctx.allowsImplicitAnimation = true
                self.applySplitLayout(animatingBar: true)
            }, completionHandler: { [weak self] in
                MainActor.assumeIsolated {
                    guard let self, self.isFocusBarHidden else { return }
                    self.topBarHost?.isHidden = true
                }
            })
        } else {
            applySplitLayout(animatingBar: false)
        }
    }

    func applySplitLayout(animatingBar: Bool = false) {
        guard !applyingLayout else { return }
        applyingLayout = true
        defer { applyingLayout = false }

        let split = frameRoot.split
        let bounds = split.view.bounds
        guard bounds.width > 0, bounds.height > 0 else { return }

        let focusHidden = isFocusBarHidden
        let result = EonFrameLayout.layout(
            bounds: bounds,
            sidebarWidth: chrome.preferredSidebarWidth,
            sidebarHidden: model.sidebarHidden,
            inspectorShown: isInspectorShown,
            focusBarHidden: focusHidden
        )

        if abs(chrome.effectiveSidebarWidth - result.effectiveSidebarWidth) > 0.5 {
            chrome.effectiveSidebarWidth = result.effectiveSidebarWidth
        }
        if inspectorState.isOverlay != result.isInspectorOverlay {
            inspectorState.isOverlay = result.isInspectorOverlay
        }

        if frameRoot.split.sidebar.view.superview != nil {
            frameRoot.split.sidebar.view.removeFromSuperview()
        }
        eonSidebarHost?.isHidden = model.sidebarHidden
        if let eonSidebarHost, eonSidebarHost.frame != result.sidebar {
            eonSidebarHost.frame = result.sidebar
        }
        if split.content.view.frame != result.card {
            split.content.view.frame = result.card
        }
        if let topBarHost {
            if topBarHost.frame != result.strip {
                topBarHost.frame = result.strip
            }
            if !focusHidden {
                topBarHost.isHidden = false
            }
            topBarHost.alphaValue = focusHidden ? 0 : 1
            if !animatingBar, focusHidden {
                topBarHost.isHidden = true
            }
        }
        if let window = view.window {
            let trafficAlpha: CGFloat = focusHidden ? 0 : 1
            for kind in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
                if let btn = window.standardWindowButton(kind), btn.alphaValue != trafficAlpha {
                    btn.alphaValue = trafficAlpha
                }
            }
        }
        if let topEdgeSensor {
            let inFocus = model.focusMode && model.route.isNote
            topEdgeSensor.isHidden = !inFocus
            let sensorHeight: CGFloat = focusBarRevealed ? MacLook.titleBarHeight + 6 : 16
            let nextSensorFrame = CGRect(x: 0, y: max(0, bounds.height - sensorHeight), width: bounds.width, height: sensorHeight)
            if topEdgeSensor.frame != nextSensorFrame {
                topEdgeSensor.frame = nextSensorFrame
            }
        }
        if let divFrame = result.divider {
            dividerView?.isHidden = false
            if dividerView?.frame != divFrame {
                dividerView?.frame = divFrame
            }
        } else {
            dividerView?.isHidden = true
        }
        if let inspFrame = result.inspector {
            let host = ensureInspectorHost()
            host.isHidden = false
            if host.frame != inspFrame {
                host.frame = inspFrame
            }
        } else if let host = inspectorHost {
            host.removeFromSuperview()
            inspectorHost = nil
            scheduleInspectorCacheTrim()
        }
        if let overviewHost, overviewHost.frame != result.card {
            overviewHost.frame = result.card
        }
        if let previewHost, previewHost.frame != bounds {
            previewHost.frame = bounds
        }
    }

    private func syncTabOverview(shown: Bool) {
        if shown {
            if overviewHost == nil {
                let splitView = frameRoot.split.view
                let overview = ClickThroughHostingView(rootView: AnyView(
                    EonTabOverviewView(model: model, rowsCache: chrome.tabRowsCache) { [weak self] in
                        self?.model.overviewShown = false
                    }
                    .environment(\.coverArt, EonCoverImageCache.downsampledCoverArtProvider())
                    .macNativeChrome()
                    .environment(\.nativeChrome, EonFonts.brandChrome)
                    .font(EonFonts.body)
                    .macClickThrough()
                ))
                overview.safeAreaRegions = []
                overview.sizingOptions = []
                overview.wantsLayer = true
                overview.layer?.cornerRadius = MacLook.containerRadius
                overview.layer?.cornerCurve = .continuous
                overview.layer?.masksToBounds = true
                overview.frame = frameRoot.split.content.view.frame
                if let anchor = topBarHost ?? previewHost {
                    splitView.addSubview(overview, positioned: .below, relativeTo: anchor)
                } else {
                    splitView.addSubview(overview)
                }
                overviewHost = overview
            }
        } else if let existing = overviewHost {
            existing.removeFromSuperview()
            overviewHost = nil
            if model.route.isNote, let pageView {
                view.window?.makeFirstResponder(pageView)
            }
        }
    }

    private func scheduleInspectorCacheTrim() {
        inspectorCacheTrimTask?.cancel()
        inspectorCacheTrimTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(15))
            guard !Task.isCancelled, let self, self.inspectorHost == nil else { return }
            let anyInspectorOpen = WindowManager.shared.mains.contains { $0.frame?.container.isInspectorShown == true }
            if !anyInspectorOpen {
                EonCoverImageCache.shared.relieve()
            }
        }
    }

    private func ensureInspectorHost() -> ClickThroughHostingView<AnyView> {
        inspectorCacheTrimTask?.cancel()
        inspectorCacheTrimTask = nil
        if let existing = inspectorHost { return existing }
        let splitView = frameRoot.split.view
        let previewLayer = previewHost
        let inspector = ClickThroughHostingView(rootView: AnyView(
            EonNoteInspectorView(
                model: model,
                state: inspectorState,
                onClose: { [weak self] in self?.closeInspector() },
                onFloat: onFloat
            )
            .environment(\.coverArt, EonCoverImageCache.downsampledCoverArtProvider())
            .macClickThrough()
        ))
        inspector.safeAreaRegions = []
        inspector.sizingOptions = []
        inspector.clipsToBounds = true
        if let anchor = topBarHost ?? previewLayer {
            splitView.addSubview(inspector, positioned: .below, relativeTo: anchor)
        } else {
            splitView.addSubview(inspector)
        }
        inspectorHost = inspector
        return inspector
    }

    // MARK: - Public Controls (Menus, Shortcuts & Debug Eval)

    func setSidebarWidth(_ width: CGFloat, animated: Bool = false) {
        chrome.setSidebarWidth(width, windowWidth: frameRoot.split.view.bounds.width, persist: true)
        relayoutSplit(animated: animated)
    }

    func resetSidebarWidth(animated: Bool = true) {
        chrome.resetSidebarWidth(windowWidth: frameRoot.split.view.bounds.width)
        relayoutSplit(animated: animated)
    }

    func openInspector(_ tab: EonInspectorTab) {
        guard model.route.isNote, !model.tabs.active.isJoined else { return }
        model.editor(.panelClose)
        inspectorState.open(tab)
    }

    func toggleInspector(_ tab: EonInspectorTab? = nil) {
        guard model.route.isNote, !model.tabs.active.isJoined else { return }
        model.editor(.panelClose)
        inspectorState.toggle(tab)
    }

    func closeInspector() {
        inspectorState.close()
    }
}

/// Invisible top-edge hover sensor used in Focus Mode to smoothly reveal EonTopBar on pointer arrival.
@MainActor
private final class EonTopEdgeHoverView: NSView {
    var onHoverChanged: (@MainActor (Bool) -> Void)?
    private var tracking: NSTrackingArea?

    override func hitTest(_ point: NSPoint) -> NSView? { nil }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let tracking { removeTrackingArea(tracking) }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        tracking = area
    }

    override func mouseEntered(with event: NSEvent) { onHoverChanged?(true) }
    override func mouseExited(with event: NSEvent) { onHoverChanged?(false) }
}

/// Invisible pass-through observer view inside FrameSplitViewController.view so our custom layout runs right after
/// FrameSplitViewController.viewDidLayout() in the exact same AppKit layout pass.
@MainActor
private final class EonLayoutCoordinatorView: NSView {
    var onLayout: (@MainActor () -> Void)?
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    override func layout() {
        super.layout()
        onLayout?()
    }
}

/// Drag-to-resize handle on the trailing edge of the left sidebar:
/// - Invisible at rest (preserving the seamless macOS 26 translucent look with no hard divider).
/// - Shows a subtle 2 pt rounded indicator pill and resizeLeftRight cursor on hover or drag.
/// - Magnetic snap at 238 pt default (with Force Touch haptic tick), drag below 120 pt collapses,
///   and double-click resets back to 238 pt.
@MainActor
private final class EonSidebarDividerView: NSView {
    var onBeginDrag: (@MainActor () -> Void)?
    var onDragToX: (@MainActor (CGFloat) -> Void)?
    var onEndDrag: (@MainActor (CGFloat) -> Void)?
    var onDoubleClick: (@MainActor () -> Void)?

    private var hovered = false { didSet { updateIndicator() } }
    private var dragging = false { didSet { updateIndicator() } }
    private var trackingArea: NSTrackingArea?
    private let indicatorLayer = CALayer()

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        indicatorLayer.cornerRadius = 1
        indicatorLayer.opacity = 0
        layer?.addSublayer(indicatorLayer)
        setAccessibilityElement(true)
        setAccessibilityRole(.splitter)
        setAccessibilityLabel("Resize sidebar")
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not from a nib") }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }

    override func layout() {
        super.layout()
        let barHeight = max(0, bounds.height - 24)
        indicatorLayer.frame = CGRect(
            x: (bounds.width - 2) / 2,
            y: 12,
            width: 2,
            height: barHeight
        )
        updateIndicator()
    }

    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        updateIndicator()
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let trackingArea { removeTrackingArea(trackingArea) }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseEnteredAndExited, .activeInKeyWindow, .inVisibleRect, .cursorUpdate],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        trackingArea = area
    }

    override func resetCursorRects() {
        addCursorRect(bounds, cursor: .resizeLeftRight)
    }

    override func cursorUpdate(with event: NSEvent) {
        NSCursor.resizeLeftRight.set()
    }

    override func mouseEntered(with event: NSEvent) {
        hovered = true
        NSCursor.resizeLeftRight.set()
    }

    override func mouseExited(with event: NSEvent) {
        hovered = false
        if !dragging { NSCursor.arrow.set() }
    }

    override func mouseDown(with event: NSEvent) {
        if event.clickCount == 2 {
            onDoubleClick?()
            return
        }
        guard let window, let superview else { return }
        dragging = true
        NSCursor.resizeLeftRight.push()
        onBeginDrag?()

        var lastX = superview.convert(event.locationInWindow, from: nil).x
        while let next = window.nextEvent(matching: [.leftMouseDragged, .leftMouseUp]) {
            let pt = superview.convert(next.locationInWindow, from: nil)
            lastX = pt.x
            if next.type == .leftMouseDragged {
                onDragToX?(lastX)
            } else {
                break
            }
        }
        NSCursor.pop()
        dragging = false
        onEndDrag?(lastX)
    }

    private func updateIndicator() {
        let dark = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        let activeAlpha: CGFloat = dragging ? (dark ? 0.34 : 0.24) : (hovered ? (dark ? 0.2 : 0.14) : 0)
        indicatorLayer.backgroundColor = (dark ? NSColor.white : NSColor.black).withAlphaComponent(activeAlpha).cgColor
        CATransaction.begin()
        CATransaction.setAnimationDuration(dragging ? 0 : 0.12)
        indicatorLayer.opacity = (dragging || hovered) ? 1 : 0
        CATransaction.commit()
    }
}
