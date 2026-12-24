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
import FoleviScreens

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
    /// In Columns the note list is always there (docs/NOTE_COLUMNS.md), so beside it and the inspector the note may be
    /// this narrow, and the inspector a little narrower than its own width.
    public static let columnsMinContent: CGFloat = 300
    public static let columnsMinInspector: CGFloat = 260

    public struct Frames: Equatable {
        public var strip: CGRect
        public var sidebar: CGRect
        public var noteColumn: CGRect?
        public var columnDivider: CGRect?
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
        focusBarHidden: Bool = false,
        columnsOn: Bool = false,
        columnActive: Bool = false,
        columnWidth: CGFloat = EonColumnsLogic.columnDefaultWidth
    ) -> Frames {
        let m = MacLook.containerMargin
        let top = MacLook.titleBarHeight
        let below = max(0, bounds.height - top)
        let strip = CGRect(x: 0, y: below, width: bounds.width, height: top)
        let showColumn = columnsOn && columnActive && !focusBarHidden
        // The sidebar and the note list give way to the inspector, down to their least widths, before anything is covered.
        var sw = clampSidebarWidth(sidebarWidth, windowWidth: bounds.width)
        if inspectorShown, !sidebarHidden {
            let room = bounds.width - MacLook.inspectorWidth - MacLook.inspectorMinContent - (showColumn ? EonColumnsLogic.columnMinWidth : 0)
            sw = max(minSidebarWidth, min(sw, room.rounded(.down)))
        }
        let sidebar = CGRect(x: 0, y: 0, width: sw, height: below)
        let left = sidebarHidden ? m : sw
        let divider: CGRect? = sidebarHidden
            ? nil
            : CGRect(x: sw - dividerHitWidth / 2, y: 0, width: dividerHitWidth, height: below)

        let noteColumn: CGRect?
        let columnDivider: CGRect?
        let cardLeft: CGFloat
        if showColumn {
            let cw = EonColumnsLogic.clampColumnWidth(columnWidth, availableWidth: bounds.width - left - m - (inspectorShown ? MacLook.inspectorWidth : 0))
            noteColumn = CGRect(x: left, y: 0, width: cw, height: below)
            columnDivider = CGRect(x: left + cw - dividerHitWidth / 2, y: 0, width: dividerHitWidth, height: below)
            cardLeft = left + cw
        } else {
            noteColumn = nil
            columnDivider = nil
            cardLeft = left
        }

        let cardHeight = focusBarHidden ? max(0, bounds.height - m * 2) : max(0, below - m)

        guard inspectorShown else {
            let card = CGRect(x: cardLeft, y: m, width: max(0, bounds.width - cardLeft - m), height: cardHeight)
            return Frames(
                strip: strip,
                sidebar: sidebar,
                noteColumn: noteColumn,
                columnDivider: columnDivider,
                card: card,
                divider: divider,
                inspector: nil,
                isInspectorOverlay: false,
                effectiveSidebarWidth: sw
            )
        }

        var iw = MacLook.inspectorWidth
        var least = MacLook.inspectorMinContent
        if showColumn {
            least = columnsMinContent
            iw = min(iw, max(columnsMinInspector, bounds.width - cardLeft - least))
        }
        let remaining = bounds.width - cardLeft - iw
        if remaining >= least {
            let card = CGRect(x: cardLeft, y: m, width: max(0, remaining), height: cardHeight)
            let inspector = CGRect(x: bounds.width - iw, y: 0, width: iw, height: below)
            return Frames(
                strip: strip,
                sidebar: sidebar,
                noteColumn: noteColumn,
                columnDivider: columnDivider,
                card: card,
                divider: divider,
                inspector: inspector,
                isInspectorOverlay: false,
                effectiveSidebarWidth: sw
            )
        } else {
            let card = CGRect(x: cardLeft, y: m, width: max(0, bounds.width - cardLeft - m), height: cardHeight)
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
                noteColumn: noteColumn,
                columnDivider: columnDivider,
                card: card,
                divider: divider,
                inspector: inspector,
                isInspectorOverlay: true,
                effectiveSidebarWidth: sw
            )
        }
    }
}

/// Room for the inspector in a narrow window. The panel never covers the note's words: when the sidebar, the note and
/// the inspector don't fit side by side, the sidebar steps aside for as long as the inspector is open, and comes back
/// with it closed or the window wider. Asking for the sidebar meanwhile puts the inspector away instead.
public enum EonInspectorRoom {
    public enum Step: Equatable { case none, hideSidebar, showSidebar, closeInspector, forget }

    /// The note would have less than its least width beside the inspector, with the sidebar at its narrowest.
    public static func isCrowded(width: CGFloat, columnActive: Bool) -> Bool {
        let column = columnActive ? EonColumnsLogic.columnMinWidth : 0
        return width - EonFrameLayout.minSidebarWidth - column - MacLook.inspectorWidth < MacLook.inspectorMinContent
    }

    public static func step(inspectorShown: Bool, sidebarCollapsed: Bool, steppedAside: Bool, crowded: Bool) -> Step {
        if steppedAside {
            if !sidebarCollapsed { return inspectorShown && crowded ? .closeInspector : .forget }
            return inspectorShown && crowded ? .none : .showSidebar
        }
        return inspectorShown && crowded && !sidebarCollapsed ? .hideSidebar : .none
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

    var columnsOn: Bool
    var preferredColumnWidth: CGFloat
    var isResizingColumn = false
    var activeColumnList: EonColumnsListKind?
    var columnEmpty = false
    var focusModeActive = false

    var isColumnActive: Bool {
        columnsOn && activeColumnList != nil && !focusModeActive
    }

    @ObservationIgnored let tabPreview = EonTabPreviewController()
    @ObservationIgnored let tabRowsCache = EonTabRowsCache()
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored nonisolated(unsafe) private var columnsObserver: NSObjectProtocol?

    init(defaults: UserDefaults = Paths.defaults) {
        self.defaults = defaults
        let stored = defaults.object(forKey: Self.sidebarWidthKey) as? Double
        let initial = stored.map { CGFloat($0) } ?? EonFrameLayout.defaultSidebarWidth
        let clamped = min(EonFrameLayout.maxSidebarWidth, max(EonFrameLayout.minSidebarWidth, initial.rounded()))
        preferredSidebarWidth = clamped
        effectiveSidebarWidth = clamped

        columnsOn = EonColumnsPreferences.isEnabled(defaults: defaults)
        preferredColumnWidth = EonColumnsPreferences.savedWidth(defaults: defaults)
        columnsObserver = NotificationCenter.default.addObserver(
            forName: EonColumnsPreferences.changedNotification,
            object: nil,
            queue: .main
        ) { [weak self, defaults] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                let next = EonColumnsPreferences.isEnabled(defaults: defaults)
                if self.columnsOn != next {
                    self.columnsOn = next
                }
            }
        }
    }

    deinit {
        if let columnsObserver {
            NotificationCenter.default.removeObserver(columnsObserver)
        }
    }

    func setColumns(_ enabled: Bool) {
        EonColumnsPreferences.setEnabled(enabled, defaults: defaults)
        if columnsOn != enabled {
            columnsOn = enabled
        }
    }

    func setColumnWidth(_ width: CGFloat, availableWidth: CGFloat, persist: Bool) {
        let clamped = EonColumnsLogic.clampColumnWidth(width, availableWidth: availableWidth)
        if preferredColumnWidth != clamped {
            preferredColumnWidth = clamped
        }
        if persist {
            EonColumnsPreferences.saveWidth(clamped, defaults: defaults)
        }
    }

    func resetColumnWidth(availableWidth: CGFloat) {
        setColumnWidth(EonColumnsLogic.columnDefaultWidth, availableWidth: availableWidth, persist: true)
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
    private var columnHost: ClickThroughHostingView<AnyView>?
    private var columnDividerView: EonSidebarDividerView?
    private var columnEmptyHost: ClickThroughHostingView<AnyView>?
    private var activeColumnModel: EonNoteColumnModel?
    private var pendingColumnRouteTarget: FrameRoute?
    private var lastSyncedRouteTabKey: String?
    /// A note whose details weren't here yet when its column opened (All notes meanwhile): its own list once they are.
    private var columnGuessedFor: String?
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
    /// The sidebar was put away to make room for the inspector (EonInspectorRoom), not by the person.
    private var sidebarSteppedAside = false
    private var lastLaidOut: (shown: Bool, sidebarHidden: Bool, focusHidden: Bool, columnActive: Bool)?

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
            EonSidebarView(model: model, chrome: chrome) { [weak self] anchor in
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

        let colDivider = EonSidebarDividerView()
        colDivider.setAccessibilityLabel("Resize note list")
        colDivider.isHidden = true
        colDivider.onBeginDrag = { [weak self] in
            self?.chrome.isResizingColumn = true
        }
        colDivider.onDragToX = { [weak self] rawX in
            guard let self else { return }
            let left = self.model.sidebarHidden ? MacLook.containerMargin : self.chrome.effectiveSidebarWidth
            let winW = self.frameRoot.split.view.bounds.width
            let avail = winW - left - MacLook.containerMargin
            let prev = self.chrome.preferredColumnWidth
            self.chrome.setColumnWidth(rawX - left, availableWidth: avail, persist: false)
            if self.chrome.preferredColumnWidth != prev {
                self.applySplitLayout()
            }
        }
        colDivider.onEndDrag = { [weak self] rawX in
            guard let self else { return }
            self.chrome.isResizingColumn = false
            let left = self.model.sidebarHidden ? MacLook.containerMargin : self.chrome.effectiveSidebarWidth
            let winW = self.frameRoot.split.view.bounds.width
            let avail = winW - left - MacLook.containerMargin
            self.chrome.setColumnWidth(rawX - left, availableWidth: avail, persist: true)
            self.applySplitLayout()
        }
        colDivider.onDoubleClick = { [weak self] in
            guard let self else { return }
            EonHaptics.alignment()
            let left = self.model.sidebarHidden ? MacLook.containerMargin : self.chrome.effectiveSidebarWidth
            let winW = self.frameRoot.split.view.bounds.width
            let avail = winW - left - MacLook.containerMargin
            self.chrome.resetColumnWidth(availableWidth: avail)
            self.relayoutSplit(animated: true)
        }
        if let previewLayer {
            splitView.addSubview(colDivider, positioned: .below, relativeTo: previewLayer)
        } else {
            splitView.addSubview(colDivider)
        }
        columnDividerView = colDivider

        // Inspector is mounted lazily on first open and torn down on close so a closed inspector
        // never observes model.editorState on keystrokes or consumes RAM.
        inspectorHost = nil

        let coord = EonLayoutCoordinatorView(frame: splitView.bounds)
        coord.autoresizingMask = [.width, .height]
        coord.onLayout = { [weak self] in self?.applySplitLayout() }
        splitView.addSubview(coord, positioned: .below, relativeTo: topBar)
        coordinatorView = coord

        let contentView = frameRoot.split.content.view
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
        tearDownColumnHosts()
        columnDividerView?.removeFromSuperview()
        columnDividerView = nil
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

    /// "Fix the headings" typed in the note's own Foli AI box: the inspector's agent makes the change.
    private func takeNoteChange() {
        Task { [weak self] in
            guard let self, let ask = try? await self.model.client.editor(.aiPending).ask else { return }
            self.inspectorState.noteChange = ask
            self.inspectorState.open(.ai)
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
            if tab == .ai { self.takeNoteChange() }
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

        // The inspector opened, closed, or the sidebar was asked for in a window too narrow for both.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            self.makeRoomForInspector()
        })

        // Smoothly re-layout whenever inspector visibility, sidebar collapse, Focus Mode, or Columns state changes.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            if self.chrome.focusModeActive != self.model.focusMode {
                self.chrome.focusModeActive = self.model.focusMode
            }
            let now = (self.isInspectorShown, self.model.sidebarHidden, self.isFocusBarHidden, self.chrome.isColumnActive)
            let changed = self.lastLaidOut.map({ $0 != now }) ?? true
            guard changed else { return }
            let first = self.lastLaidOut == nil
            self.lastLaidOut = now
            self.relayoutSplit(animated: !first && !self.chrome.isResizingSidebar && !self.chrome.isResizingColumn)
        })

        // Synchronize Columns mode list + active note whenever route, columns toggle, or noteMeta updates.
        observers.append(Observer { [weak self] in
            guard let self else { return }
            self.syncColumnsState()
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

    private var inspectorRoomStep: EonInspectorRoom.Step {
        let shown = isInspectorShown, collapsed = model.sidebarCollapsed, column = chrome.isColumnActive
        let width = frameRoot.split.view.bounds.width
        guard width > 0 else { return .none }
        return EonInspectorRoom.step(
            inspectorShown: shown,
            sidebarCollapsed: collapsed,
            steppedAside: sidebarSteppedAside,
            crowded: EonInspectorRoom.isCrowded(width: width, columnActive: column)
        )
    }

    private func makeRoomForInspector() {
        switch inspectorRoomStep {
        case .none: break
        case .hideSidebar:
            sidebarSteppedAside = true
            model.sidebarCollapsed = true
        case .showSidebar:
            sidebarSteppedAside = false
            model.sidebarCollapsed = false
        case .closeInspector:
            sidebarSteppedAside = false
            inspectorState.close()
        case .forget:
            sidebarSteppedAside = false
        }
    }

    private func relayoutSplit(animated: Bool) {
        let splitView = frameRoot.split.view
        chrome.tabPreview.quiet()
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
            focusBarHidden: focusHidden,
            columnsOn: chrome.columnsOn,
            columnActive: chrome.isColumnActive,
            columnWidth: chrome.preferredColumnWidth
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
        if let colFrame = result.noteColumn, chrome.isColumnActive, let colModel = activeColumnModel {
            let host = ensureColumnHost(for: colModel)
            host.isHidden = false
            if host.frame != colFrame {
                host.frame = colFrame
            }
            if let colDivFrame = result.columnDivider {
                columnDividerView?.isHidden = false
                if columnDividerView?.frame != colDivFrame {
                    columnDividerView?.frame = colDivFrame
                }
            } else {
                columnDividerView?.isHidden = true
            }
        } else {
            columnDividerView?.isHidden = true
            if let host = columnHost {
                host.isHidden = true
            }
        }
        if let emptyHost = columnEmptyHost {
            if emptyHost.frame != result.card {
                emptyHost.frame = result.card
            }
            emptyHost.isHidden = !(chrome.isColumnActive && chrome.columnEmpty)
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
        // (The window was resized: the sidebar steps aside or comes back after this layout pass, not inside it.)
        if inspectorRoomStep != .none {
            DispatchQueue.main.async { [weak self] in self?.makeRoomForInspector() }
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

    // MARK: - Three-Pane Columns Management

    private func syncColumnsState() {
        guard chrome.columnsOn else {
            if chrome.activeColumnList != nil || activeColumnModel != nil || chrome.columnEmpty {
                chrome.activeColumnList = nil
                chrome.columnEmpty = false
                pendingColumnRouteTarget = nil
                lastSyncedRouteTabKey = nil
                tearDownColumnHosts()
                relayoutSplit(animated: true)
            }
            return
        }

        let route = model.route
        let key = route.tabKey

        if let listKind = EonColumnsListKind(route: route) {
            if model.noteToolsShown {
                model.noteToolsShown = false
            }
            chrome.columnEmpty = false
            pendingColumnRouteTarget = route
            lastSyncedRouteTabKey = key
            activateColumn(listKind, keepNoteId: nil)
            return
        }

        if let noteId = route.noteId {
            if model.noteToolsShown {
                model.noteToolsShown = false
            }
            chrome.columnEmpty = false
            if pendingColumnRouteTarget == nil || lastSyncedRouteTabKey != key {
                lastSyncedRouteTabKey = key
                if chrome.activeColumnList == nil {
                    let known = model.noteMeta[noteId].flatMap { $0.found ? $0 : nil }
                    if known == nil { columnGuessedFor = noteId }
                    activateColumn(known.map(EonColumnsLogic.listForNote) ?? .all, keepNoteId: noteId)
                }
                if let list = chrome.activeColumnList {
                    EonColumnsPreferences.rememberNote(noteId, for: list)
                }
            }
            if let current = chrome.activeColumnList,
               let meta = model.noteMeta[noteId],
               meta.found,
               pendingColumnRouteTarget == nil {
                // (Opened from Search, Home or a link: its own list's column, with its row marked.)
                let guessed = columnGuessedFor == noteId
                columnGuessedFor = nil
                if let derived = EonColumnsLogic.columnToShow(
                    meta,
                    in: guessed ? nil : current,
                    // (In the column a moment ago: it moves on to the neighbor itself, moveOnIfNoteLeft.)
                    shown: activeColumnModel?.hasOrHadNote(noteId) ?? false,
                    complete: activeColumnModel?.isComplete ?? false
                ), derived != current {
                    activateColumn(derived, keepNoteId: noteId)
                }
            }
            return
        }

        // Templates, Home, Tasks, Calendar, Foli AI, Foli DNA, Settings, Review, etc.: hide the column.
        pendingColumnRouteTarget = nil
        lastSyncedRouteTabKey = key
        if chrome.activeColumnList != nil || chrome.columnEmpty {
            chrome.activeColumnList = nil
            chrome.columnEmpty = false
            tearDownColumnHosts()
        }
    }

    private func activateColumn(_ listKind: EonColumnsListKind, keepNoteId: String?) {
        if chrome.activeColumnList != listKind {
            chrome.activeColumnList = listKind
        }
        if activeColumnModel?.kind != listKind {
            activeColumnModel?.tearDown()
            columnHost?.removeFromSuperview()
            columnHost = nil

            let colModel = EonNoteColumnModel(kind: listKind, frame: model)
            colModel.onSelectNote = { [weak self] noteId in
                guard let self else { return }
                self.pendingColumnRouteTarget = nil
                self.chrome.columnEmpty = false
                self.updateEmptyColumnOverlay(shown: false, kind: listKind)
                if self.model.route.noteId != noteId {
                    self.model.open(.note(noteId), .replace, fromPage: false)
                }
            }
            colModel.onEmptyColumn = { [weak self] in
                guard let self, self.chrome.isColumnActive else { return }
                self.pendingColumnRouteTarget = nil
                self.chrome.columnEmpty = true
                self.updateEmptyColumnOverlay(shown: true, kind: listKind)
            }
            activeColumnModel = colModel
            _ = ensureColumnHost(for: colModel)
            relayoutSplit(animated: true)
            _ = colModel.ensureValidOpenNote(currentNoteId: keepNoteId)
        } else if let colModel = activeColumnModel, pendingColumnRouteTarget != nil {
            _ = colModel.ensureValidOpenNote(currentNoteId: keepNoteId)
        }
    }

    private func ensureColumnHost(for colModel: EonNoteColumnModel) -> ClickThroughHostingView<AnyView> {
        if let existing = columnHost {
            return existing
        }
        let splitView = frameRoot.split.view
        let host = ClickThroughHostingView(rootView: AnyView(
            EonNoteColumnView(column: colModel, frame: model)
                .defaultAppStorage(Paths.defaults)
                .macNativeChrome()
                .environment(\.nativeChrome, EonFonts.brandChrome)
                .font(EonFonts.body)
                .macClickThrough()
        ))
        host.safeAreaRegions = []
        host.sizingOptions = []
        host.clipsToBounds = true
        if let anchor = columnDividerView ?? topBarHost ?? previewHost {
            splitView.addSubview(host, positioned: .below, relativeTo: anchor)
        } else {
            splitView.addSubview(host)
        }
        columnHost = host
        return host
    }

    private func updateEmptyColumnOverlay(shown: Bool, kind: EonColumnsListKind) {
        if shown {
            if let existing = columnEmptyHost {
                existing.isHidden = false
                return
            }
            let splitView = frameRoot.split.view
            guard let colModel = activeColumnModel else { return }
            let placeholder = ClickThroughHostingView(rootView: AnyView(
                EonColumnEmptyNotePlaceholder(column: colModel)
                    .clipShape(RoundedRectangle(cornerRadius: MacLook.containerRadius, style: .continuous))
                    .macNativeChrome()
                    .environment(\.nativeChrome, EonFonts.brandChrome)
                    .font(EonFonts.body)
                    .macClickThrough()
            ))
            placeholder.safeAreaRegions = []
            placeholder.sizingOptions = []
            placeholder.frame = frameRoot.split.content.view.frame
            if let anchor = topBarHost ?? previewHost {
                splitView.addSubview(placeholder, positioned: .below, relativeTo: anchor)
            } else {
                splitView.addSubview(placeholder)
            }
            columnEmptyHost = placeholder
        } else {
            columnEmptyHost?.removeFromSuperview()
            columnEmptyHost = nil
        }
    }

    private func tearDownColumnHosts() {
        activeColumnModel?.tearDown()
        activeColumnModel = nil
        columnHost?.removeFromSuperview()
        columnHost = nil
        columnDividerView?.isHidden = true
        columnEmptyHost?.removeFromSuperview()
        columnEmptyHost = nil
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
