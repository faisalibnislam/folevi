// Folevi's full-width macOS 26 Liquid Glass title bar:
// - Dynamic lead width bound live to EonChromeState.effectiveSidebarWidth (238 pt default, drag-resizable 188...380 pt)
//   so Back/Forward and the tab strip always align cleanly with the content card's leading edge.
// - Spans the entire window width (including above the docked native Note Inspector).
// - Finder-style Liquid Glass capsule tabs with left-aligned close button, pinned tabs, joined notes, middle-click
//   to close, drag-to-reorder, sideways wheel scroll + overflow chevrons, hover tab previews, and native context menu.
// - New Note prominent Liquid Glass capsule pill, Sync status popover button, and Notifications bell popover button.
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

@MainActor
final class EonTabFrameRegistry {
    var stripFrames: [String: CGRect] = [:]
    /// The track the tabs scroll in, in the strip's own space.
    var trackFrame: CGRect?

    /// Whether a tab is on show `x` points into it, not scrolled out past the track's edge.
    func shows(_ id: String, at x: CGFloat) -> Bool {
        guard let track = trackFrame, let tab = stripFrames[id] else { return true }
        return track.minX...track.maxX ~= tab.minX + x
    }
}

@MainActor
@Observable
private final class EonTabDragState {
    var draggingId: String?
    var dragOffset: CGFloat = 0
    var dragSwapDelta: CGFloat = 0
}

@MainActor
private struct EonTabDragOffsetModifier: ViewModifier {
    let tabId: String
    let dragState: EonTabDragState

    func body(content: Content) -> some View {
        let isDragging = dragState.draggingId == tabId
        content
            .zIndex(isDragging ? 5 : 0)
            .offset(x: isDragging ? dragState.dragOffset : 0)
    }
}

@MainActor
struct EonTopBar: View {
    let model: FrameModel
    let chrome: EonChromeState

    @Environment(\.appearsActive) private var appearsActive

    private static let stripSpace = "eon.tabstrip"
    private static let trackInset = MacLook.capsuleInset
    private static var trackHeight: CGFloat { MacLook.tabHeight + trackInset * 2 }
    private static let tabGap: CGFloat = 2
    private static let closeButtonSize: CGFloat = 18
    private static let closeLeading: CGFloat = 9
    private static let closeClear: CGFloat = 31

    var body: some View {
        HStack(spacing: 0) {
            EonTopBarLead(model: model, chrome: chrome)
            tail
        }
        .padding(.trailing, MacLook.containerMargin)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background { EonWindowDragBackground() }
        .macClickThrough()
    }

    private var tail: some View {
        HStack(spacing: 6) {
            EonHistoryButtons(model: model)
                .padding(.trailing, 2)

            if chrome.columnsOn {
                Spacer(minLength: 0)
                    .frame(maxWidth: .infinity)
                    .layoutPriority(1)
            } else {
                EonTabStripView(
                    model: model,
                    preview: chrome.tabPreview,
                    windowActive: appearsActive,
                    trackInset: Self.trackInset,
                    trackHeight: Self.trackHeight,
                    tabGap: Self.tabGap,
                    closeButtonSize: Self.closeButtonSize,
                    closeLeading: Self.closeLeading,
                    closeClear: Self.closeClear,
                    stripSpace: Self.stripSpace
                )
                .frame(maxWidth: .infinity, alignment: .leading)
                .layoutPriority(1)
                .padding(.trailing, 2)
            }

            EonNewNoteButton(model: model, chrome: chrome, windowActive: appearsActive, trackHeight: Self.trackHeight)
                .padding(.horizontal, 2)

            EonSyncButton(model: model)
            EonBellButtonSlot(model: model, windowActive: appearsActive)
        }
    }
}

@MainActor
private struct EonBellButtonSlot: View {
    @Bindable var model: FrameModel
    let windowActive: Bool

    var body: some View {
        if model.session.value?.mode != .local {
            EonBellButton(model: model, windowActive: windowActive)
        }
    }
}

@MainActor
private struct EonOverviewButton: View {
    @Bindable var model: FrameModel
    let trackHeight: CGFloat

    var body: some View {
        let on = model.overviewShown
        Button {
            model.overviewShown.toggle()
        } label: {
            MacSymbol("square.grid.2x2", size: 14, weight: .medium)
                .frame(width: trackHeight, height: trackHeight)
                .contentShape(Circle())
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle()), active: !on))
        .background(on ? MacLook.Colors.hover : MacLook.Colors.track, in: Circle())
        .foregroundStyle(on ? MacLook.Colors.label : MacLook.Colors.secondary)
        .foleviTooltip("Show All Tabs (⌘⇧\\)")
        .accessibilityLabel("Show all tabs")
    }
}

@MainActor
struct EonTabStripView: View {
    @Bindable var model: FrameModel
    let preview: EonTabPreviewController
    let windowActive: Bool
    let trackInset: CGFloat
    let trackHeight: CGFloat
    let tabGap: CGFloat
    let closeButtonSize: CGFloat
    let closeLeading: CGFloat
    let closeClear: CGFloat
    let stripSpace: String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var dragState = EonTabDragState()
    @State private var frameRegistry = EonTabFrameRegistry()
    @State private var scrollOffset: CGFloat = 0
    @State private var visibleTrackWidth: CGFloat = 0
    @State private var totalTrackWidth: CGFloat = 0

    var body: some View {
        let nonHome = model.tabs.tabs.filter { !$0.isHome }
        return HStack(spacing: MacLook.barSpacing) {
            if let home = model.tabs.tabs.first(where: \.isHome) {
                tabView(home, separator: false, width: trackHeight)
                    .fixedSize()
            }

            EonOverviewButton(model: model, trackHeight: trackHeight)
                .fixedSize()

            if !nonHome.isEmpty {
                tabsTrack(nonHome)
                    .layoutPriority(1)
            }
        }
        .coordinateSpace(name: stripSpace)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Tabs")
    }

    private func tabsTrack(_ listed: [FrameTab]) -> some View {
        let canScrollLeft = scrollOffset > 1
        let canScrollRight = totalTrackWidth - visibleTrackWidth - scrollOffset > 1
        let hasOverflow = canScrollLeft || canScrollRight

        return GeometryReader { geo in
            let maxTrackW = geo.size.width
            let avail = max(0, maxTrackW - trackInset * 2 - (hasOverflow ? 44 : 0))
            let widths = Self.tabWidths(for: listed, available: avail, tabGap: tabGap, trackHeight: trackHeight)
            let contentW = widths.reduce(0, +) + CGFloat(max(0, listed.count - 1)) * tabGap
            let fittedTrackW = min(maxTrackW, contentW + trackInset * 2 + (hasOverflow ? 44 : 0))
            let maxScroll = max(0, contentW - avail)
            let clampedScroll = min(maxScroll, max(0, scrollOffset))

            // (The container draws its glass, and every tab in it, itself: a clip or a mask inside it is ignored, and
            // tabs scrolled out of the track ran on over Back, Home, the sidebar's button and the traffic lights.
            // So the container goes inside the clip.)
            GlassEffectContainer(spacing: 4) {
            HStack(spacing: tabGap) {
                ForEach(Array(listed.enumerated()), id: \.element.id) { idx, t in
                    let prev = idx > 0 ? listed[idx - 1] : nil
                    let pinBoundary = prev != nil && prev!.pinned && !t.pinned
                    let sep = idx > 0 && t.id != model.tabs.activeID && listed[idx - 1].id != model.tabs.activeID
                    tabView(t, separator: sep, strongSeparator: pinBoundary, width: widths[idx])
                        .modifier(EonTabDragOffsetModifier(tabId: t.id, dragState: dragState))
                }
            }
            .animation(EonMotion.dragRelease(reduceMotion: reduceMotion), value: listed.map(\.id))
            .offset(x: -clampedScroll)
            .padding(.horizontal, trackInset)
            .frame(width: fittedTrackW, height: trackHeight, alignment: .leading)
            }
            .modifier(EonConditionalEdgeFade(enabled: hasOverflow, leading: canScrollLeft, trailing: canScrollRight, trailingInset: hasOverflow ? 46 : 0))
            .clipped()
            .overlay(alignment: .trailing) {
                if hasOverflow {
                    HStack(spacing: 0) {
                        scrollChevron("chevron.left", "Scroll tabs left", enabled: canScrollLeft) {
                            stepScroll(-1)
                        }
                        scrollChevron("chevron.right", "Scroll tabs right", enabled: canScrollRight) {
                            stepScroll(1)
                        }
                    }
                    .padding(.trailing, trackInset)
                }
            }
            .overlay {
                if hasOverflow {
                    EonSidewaysScrollView { dx in
                        let limit = max(0, totalTrackWidth - visibleTrackWidth)
                        scrollOffset = min(limit, max(0, scrollOffset + dx))
                    }
                }
            }
            .background(MacLook.Colors.track)
            .clipShape(Capsule())
            // (A clip only hides: the tabs scrolled out of the track went on taking clicks over the sidebar's button,
            // Back and Home, and a click there opened a tab nobody could see.)
            .contentShape(Capsule())
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .named(stripSpace)) } action: { frameRegistry.trackFrame = $0 }
            .onHover { inside in
                if !inside { preview.hide() }
            }
            .onAppear {
                visibleTrackWidth = avail
                totalTrackWidth = contentW
            }
            .onChange(of: avail) { _, next in
                visibleTrackWidth = next
                let limit = max(0, totalTrackWidth - next)
                if scrollOffset > limit { scrollOffset = limit }
            }
            .onChange(of: contentW) { _, next in
                totalTrackWidth = next
                let limit = max(0, next - visibleTrackWidth)
                if scrollOffset > limit { scrollOffset = limit }
            }
            .onChange(of: model.tabs.activeID) { _, active in
                revealTab(active, in: listed, widths: widths, available: avail)
            }
            .onChange(of: listed.count) { _, _ in
                let validIds = Set(listed.map(\.id))
                frameRegistry.stripFrames = frameRegistry.stripFrames.filter { validIds.contains($0.key) }
                revealTab(model.tabs.activeID, in: listed, widths: widths, available: avail)
            }
        }
        .frame(height: trackHeight)
    }

    private func scrollChevron(_ symbol: String, _ label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            MacSymbol(symbol, size: 12, weight: .semibold)
                .frame(width: 20, height: MacLook.tabHeight)
                .contentShape(Rectangle())
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.35)
        .foleviTooltip(label)
        .accessibilityLabel(label)
    }

    private func stepScroll(_ dir: CGFloat) {
        let step = max(120, visibleTrackWidth * 0.65)
        let limit = max(0, totalTrackWidth - visibleTrackWidth)
        withAnimation(MacLook.animation(reduceMotion)) {
            scrollOffset = min(limit, max(0, scrollOffset + dir * step))
        }
    }

    /// Where the strip scrolls to show a tab at `x`: unmoved while the tab is clear of both fades.
    static func revealOffset(x: CGFloat, width w: CGFloat, offset: CGFloat, available: CGFloat, limit: CGFloat, fade: CGFloat = 26) -> CGFloat {
        if x - (offset > 0 ? fade : 0) < offset { return min(limit, max(0, x - fade)) }
        if x + w + (offset < limit ? fade : 0) > offset + available { return max(0, min(limit, x + w + fade - available)) }
        return offset
    }

    private func revealTab(_ id: String, in listed: [FrameTab], widths: [CGFloat], available: CGFloat) {
        guard let idx = listed.firstIndex(where: { $0.id == id }) else { return }
        var x: CGFloat = 0
        for i in 0..<idx { x += widths[i] + tabGap }
        let w = widths[idx]
        let limit = max(0, totalTrackWidth - available)
        // (Clear of the fade at either end, not only of the edge: a tab brought just inside it showed half faded.)
        let next = Self.revealOffset(x: x, width: w, offset: scrollOffset, available: available, limit: limit)
        if next != scrollOffset {
            withAnimation(MacLook.animation(reduceMotion)) { scrollOffset = next }
        }
    }

    private static func tabWidths(for listed: [FrameTab], available: CGFloat, tabGap: CGFloat, trackHeight: CGFloat) -> [CGFloat] {
        guard !listed.isEmpty else { return [] }
        let gaps = CGFloat(max(0, listed.count - 1)) * tabGap
        let compactTotal = listed.reduce(CGFloat(0)) { acc, t in
            acc + (t.pinned ? (t.isJoined ? 52 : trackHeight) : 0)
        }
        let flexCount = listed.reduce(0) { $0 + ($1.pinned ? 0 : ($1.isJoined ? 2 : 1)) }
        let remaining = max(0, available - gaps - compactTotal)
        let perFlex: CGFloat = flexCount > 0
            ? min(MacLook.tabMaxWidth, max(MacLook.tabMinWidth, remaining / CGFloat(flexCount)))
            : MacLook.tabMinWidth
        return listed.map { t in
            if t.pinned { return t.isJoined ? 52 : trackHeight }
            return t.isJoined ? min(MacLook.tabMaxWidth * 1.9, perFlex * 2) : perFlex
        }
    }

    private func tabView(_ t: FrameTab, separator: Bool, strongSeparator: Bool = false, width: CGFloat) -> some View {
        let active = t.id == model.tabs.activeID
        return EonTabCellView(
            model: model,
            preview: preview,
            tab: t,
            active: active,
            windowActive: windowActive,
            separator: separator,
            strongSeparator: strongSeparator,
            width: width,
            trackHeight: trackHeight,
            tabGap: tabGap,
            closeButtonSize: closeButtonSize,
            closeLeading: closeLeading,
            closeClear: closeClear,
            stripSpace: stripSpace,
            frameRegistry: frameRegistry,
            menuProvider: { tabContextMenu(for: t) },
            onDragChanged: { translationX, locationX in
                guard !t.isHome else { return }
                preview.hide()
                if dragState.draggingId != t.id {
                    dragState.draggingId = t.id
                    dragState.dragSwapDelta = 0
                }
                dragState.dragOffset = translationX - dragState.dragSwapDelta
                handleTabReorder(draggedId: t.id, locationX: locationX)
            },
            onDragEnded: {
                dragState.draggingId = nil
                dragState.dragOffset = 0
                dragState.dragSwapDelta = 0
            }
        )
    }

    private func handleTabReorder(draggedId: String, locationX: CGFloat) {
        let all = model.tabs.tabs
        guard let currentIdx = all.firstIndex(where: { $0.id == draggedId }), currentIdx > 0 else { return }
        let nonHome = all.filter { !$0.isHome }
        for (offset, candidate) in nonHome.enumerated() where candidate.id != draggedId {
            guard let frame = frameRegistry.stripFrames[candidate.id] else { continue }
            let targetIdx = offset + 1
            if targetIdx < currentIdx, locationX < frame.midX {
                withAnimation(EonMotion.dragRelease(reduceMotion: reduceMotion)) {
                    model.moveTab(draggedId, to: targetIdx)
                }
                EonHaptics.alignment()
                dragState.dragSwapDelta -= (frame.width + tabGap)
                dragState.dragOffset = 0
                return
            } else if targetIdx > currentIdx, locationX > frame.midX {
                withAnimation(EonMotion.dragRelease(reduceMotion: reduceMotion)) {
                    model.moveTab(draggedId, to: targetIdx)
                }
                EonHaptics.alignment()
                dragState.dragSwapDelta += (frame.width + tabGap)
                dragState.dragOffset = 0
                return
            }
        }
    }

    private func tabContextMenu(for t: FrameTab) -> NSMenu {
        let menu = NSMenu()
        let tabs = model.tabs.tabs
        let idx = tabs.firstIndex(where: { $0.id == t.id })
        let hasOtherClosable = tabs.contains { $0.id != t.id && !$0.isHome && !$0.pinned }
        let hasLeftClosable = idx.map { i in tabs[..<i].contains { !$0.isHome && !$0.pinned } } ?? false
        let hasRightClosable = idx.map { i in i + 1 < tabs.count && tabs[(i + 1)...].contains { !$0.isHome && !$0.pinned } } ?? false

        if !t.isHome {
            menu.addItem(EonClosureMenuItem(title: t.pinned ? "Unpin Tab" : "Pin Tab") { [model] in
                model.setTabPinned(t.id, !t.pinned)
            })
            if let noteId = t.route.noteId, model.host?.frameCanFloatNotes == true {
                let alreadyFloating = model.floatingNotes.contains(noteId)
                menu.addItem(EonClosureMenuItem(title: alreadyFloating ? "Show Floating Note" : "Float This Note") { [model] in
                    model.floatNote(noteId)
                })
            }
            if t.isJoined {
                menu.addItem(EonClosureMenuItem(title: "Separate Joined Notes") { [model] in
                    model.unjoinTab(t.id)
                })
            }
            menu.addItem(EonClosureMenuItem(title: "Open in New Window") { [model] in
                model.host?.frameOpenInNewWindow(t.route)
            })
            menu.addItem(.separator())
            if !t.pinned {
                menu.addItem(EonClosureMenuItem(title: "Close Tab") { [model] in
                    model.closeTab(t.id)
                })
            }
        }
        let closeOthers = EonClosureMenuItem(title: "Close Other Tabs") { [model] in
            model.closeOtherTabs(t.id)
        }
        closeOthers.isEnabled = hasOtherClosable
        menu.addItem(closeOthers)
        if !t.isHome {
            let closeLeft = EonClosureMenuItem(title: "Close Tabs to the Left") { [model] in
                model.closeTabsToTheLeft(of: t.id)
            }
            closeLeft.isEnabled = hasLeftClosable
            menu.addItem(closeLeft)

            let closeRight = EonClosureMenuItem(title: "Close Tabs to the Right") { [model] in
                model.closeTabsToTheRight(of: t.id)
            }
            closeRight.isEnabled = hasRightClosable
            menu.addItem(closeRight)
        }
        if tabs.contains(where: { !$0.isHome && !$0.pinned }) {
            menu.addItem(EonClosureMenuItem(title: "Close All Tabs") { [model] in
                model.closeAllTabs()
            })
        }
        return menu
    }
}

extension EonTopBar {
    nonisolated static func wearsFlower(_ route: FrameRoute) -> Bool {
        if case .catchUp = route { return true }
        if case .web(let p) = route, p == "/ai" || p.hasPrefix("/ai/") { return true }
        return false
    }

    nonisolated static func icon(for route: FrameRoute) -> WebIcon {
        switch route {
        case .home: return .house
        case .note: return .fileText
        case .folder: return .folder
        case .tag: return .hash
        case .search: return .search
        case .tasks: return .squareCheckBig
        case .calendar: return .calendarDays
        case .shared: return .share2
        case .changes: return .fileDiff
        case .catchUp: return .sparkles
        case .notes(let view):
            switch view {
            case .unsorted: return .inbox
            case .starred: return .bookmark
            case .archive: return .archive
            case .trash: return .trash
            case .templates: return .layoutTemplate
            default: return .files
            }
        case .web(let p):
            if p.hasPrefix("/folders") { return .folder }
            if p.hasPrefix("/tags") { return .hash }
            if p.hasPrefix("/settings") { return .settings }
            if p.hasPrefix("/graph") { return .waypoints }
            if p.hasPrefix("/review") { return .layers }
            if p.hasPrefix("/vault") { return .lock }
            if p.hasPrefix("/help") { return .circleQuestionMark }
            return .fileText
        }
    }
}

// MARK: - Isolated Top Bar Leaf Views (Zero Root Invalidations on Hover / Resize / History)

@MainActor
private struct EonTopBarLead: View {
    @Bindable var model: FrameModel
    @Bindable var chrome: EonChromeState
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var sidebarAnchor: NSView?

    var body: some View {
        let hidden = model.sidebarHidden
        let targetWidth = hidden
            // (Its button clear of the zoom light: 10 pt, the button, 8 pt.)
            ? MacLook.trafficLightsRoom + 10 + MacLook.stripButtonWidth + 8
            : chrome.effectiveSidebarWidth
        return HStack(spacing: 0) {
            Color.clear.frame(width: MacLook.trafficLightsRoom)
            Spacer(minLength: 0)
            Button {
                if let win = sidebarAnchor?.window ?? WindowManager.shared.frontMain?.window {
                    EonSidebarMenuPopover.shared.toggle(model: model, chrome: chrome, in: win, anchor: sidebarAnchor)
                }
            } label: {
                MacSymbol("sidebar.left", size: MacLook.iconButtonSymbol)
                    .frame(width: MacLook.stripButtonWidth, height: MacLook.iconButton)
                    .contentShape(Rectangle())
                    .background(EonViewAnchor { v in if sidebarAnchor !== v { sidebarAnchor = v } })
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
            .foregroundStyle(MacLook.Colors.secondary)
            .foleviTooltip("Sidebar & Layout")
            .accessibilityLabel("Sidebar and layout")
            .padding(.trailing, 8)
        }
        .frame(width: targetWidth)
    }
}

@MainActor
private struct EonHistoryButtons: View {
    @Bindable var model: FrameModel

    var body: some View {
        HStack(spacing: 0) {
            eonStripIconButton(symbol: "chevron.left", label: "Back", help: "Back (⌘[)") {
                model.goBack()
            }
            .disabled(!model.canGoBack)
            .opacity(model.canGoBack ? 1 : 0.35)

            eonStripIconButton(symbol: "chevron.right", label: "Forward", help: "Forward (⌘])") {
                model.goForward()
            }
            .disabled(!model.history.canGoForward)
            .opacity(model.history.canGoForward ? 1 : 0.35)
        }
    }
}

@MainActor
private func eonStripIconButton(symbol: String, label: String, help: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
        MacSymbol(symbol, size: MacLook.iconButtonSymbol)
            .frame(width: MacLook.stripButtonWidth, height: MacLook.iconButton)
            .contentShape(Rectangle())
    }
    .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
    .foregroundStyle(MacLook.Colors.secondary)
    .foleviTooltip(help)
    .accessibilityLabel(label)
}

@MainActor
private final class EonCatcherRef {
    weak var view: TabClickCatcherView?
}

@MainActor
private struct EonTabCellView: View {
    let model: FrameModel
    let preview: EonTabPreviewController
    let tab: FrameTab
    let active: Bool
    let windowActive: Bool
    let separator: Bool
    let strongSeparator: Bool
    let width: CGFloat
    let trackHeight: CGFloat
    let tabGap: CGFloat
    let closeButtonSize: CGFloat
    let closeLeading: CGFloat
    let closeClear: CGFloat
    let stripSpace: String
    let frameRegistry: EonTabFrameRegistry
    let menuProvider: () -> NSMenu
    let onDragChanged: (CGFloat, CGFloat) -> Void
    let onDragEnded: () -> Void

    @State private var hovered = false
    @State private var didPress = false
    @State private var didDrag = false
    @State private var catcherRef = EonCatcherRef()

    var body: some View {
        let route = tab.route
        let flower = EonTopBar.wearsFlower(route)
        let label = model.tabs.label(tab)
        let compact = tab.isHome || tab.pinned
        let showsClose = !compact && (active || hovered)

        return Group {
            if compact {
                HStack(spacing: 5) {
                    if tab.isJoined, let panes = tab.panes {
                        ForEach(panes, id: \.self) { _ in MacSymbol("doc.text", size: 11) }
                    } else if flower {
                        AiMarkGlyph(size: 13)
                    } else {
                        WebIconView(EonTopBar.icon(for: route), size: 15, strokeWidth: active ? 2.3 : 2)
                    }
                }
            } else if tab.isJoined, let panes = tab.panes {
                joinedTabContent(panes: panes, showIcon: !showsClose)
                    .padding(.horizontal, 10)
            } else {
                let showIcon = width >= 132 || !showsClose
                HStack(spacing: 5) {
                    ZStack {
                        if flower {
                            AiMarkGlyph(size: 12)
                        } else {
                            WebIconView(EonTopBar.icon(for: route), size: 14)
                        }
                    }
                    .frame(width: 16, height: 16)
                    .opacity(showIcon ? 1 : 0)

                    Text(label)
                        .font(active ? EonFonts.bodyMedium : EonFonts.body)
                        .lineLimit(1)
                        .truncationMode(.tail)

                    if let id = route.noteId, model.floatingNotes.contains(id) {
                        Button { model.floatNote(id) } label: {
                            MacSymbol("macwindow", size: 10)
                                .frame(width: 18, height: 18)
                                .contentShape(Circle())
                        }
                        .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                        .foregroundStyle(MacLook.Colors.secondary)
                        .foleviTooltip("Floating in Its Own Window")
                        .accessibilityLabel("Floating in Its Own Window")
                    }
                }
                .padding(.horizontal, width >= 132 ? closeClear : 10)
            }
        }
        .foregroundStyle(active ? (windowActive ? MacLook.Colors.label : MacLook.Colors.secondary) : MacLook.Colors.secondary)
        .frame(width: width, height: tab.isHome ? trackHeight : MacLook.tabHeight, alignment: .center)
        .contentShape(Capsule())
        .gesture(
            DragGesture(minimumDistance: 0, coordinateSpace: .named(stripSpace))
                .onChanged { value in
                    if !didPress {
                        didPress = true
                        preview.hide()
                        if !active {
                            model.selectTab(tab.id)
                        }
                    }
                    if !tab.isHome && (didDrag || abs(value.translation.width) >= 6) {
                        didDrag = true
                        onDragChanged(value.translation.width, value.location.x)
                    }
                }
                .onEnded { _ in
                    if didDrag {
                        onDragEnded()
                    }
                    didPress = false
                    didDrag = false
                }
        )
        .overlay(alignment: .leading) {
            if !compact {
                closeButton(label: label, visible: showsClose)
                    .padding(.leading, closeLeading)
            }
        }
        .background {
            if !active {
                if tab.isHome {
                    Capsule().fill(MacLook.Colors.track)
                    if hovered { Capsule().fill(MacLook.Colors.hover.opacity(0.5)) }
                } else if hovered {
                    Capsule().fill(MacLook.Colors.hover.opacity(0.5))
                }
            }
        }
        .glassEffect(active ? (windowActive ? .regular.interactive() : .regular) : .identity, in: Capsule())
        .overlay(alignment: .leading) {
            if strongSeparator || (separator && !hovered) {
                Capsule()
                    .fill(MacLook.Colors.separator)
                    .opacity(strongSeparator ? 0.9 : 0.6)
                    .frame(width: 1, height: strongSeparator ? 16 : 14)
                    .offset(x: -(tabGap + 1) / 2)
                    .allowsHitTesting(false)
            }
        }
        .overlay {
            EonTabInteractionOverlay(
                catcherRef: catcherRef,
                takes: { [frameRegistry, id = tab.id, isHome = tab.isHome] x in isHome || frameRegistry.shows(id, at: x) },
                onMiddleClick: {
                    if !tab.isHome && !tab.pinned { model.closeTab(tab.id) }
                },
                menuProvider: menuProvider
            )
        }
        .onGeometryChange(for: CGRect.self) { proxy in
            let r = proxy.frame(in: .named(stripSpace))
            return CGRect(x: r.origin.x.rounded(), y: r.origin.y.rounded(), width: r.size.width.rounded(), height: r.size.height.rounded())
        } action: { _, next in
            frameRegistry.stripFrames[tab.id] = next
        }
        .onHover { inside in
            if hovered != inside { hovered = inside }
            if inside {
                if let barFrame = catcherRef.view?.barSpaceRect() {
                    preview.enter(tab.id, frame: barFrame, active: active)
                }
            } else {
                preview.leaveTab(tab.id)
            }
        }
        // (The other tabs show their preview under the pointer instead.)
        .foleviTooltip(active ? (tab.isHome ? "Home" : label) : nil)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(tab.isHome ? "Home" : label)
    }

    private func joinedTabContent(panes: [String], showIcon: Bool) -> some View {
        let focus = active ? tab.route.noteId : nil
        return HStack(spacing: 0) {
            ForEach(Array(panes.enumerated()), id: \.element) { i, id in
                if i > 0 {
                    Rectangle().fill(MacLook.Colors.separator).frame(width: 1, height: 14).padding(.horizontal, 4)
                }
                let here = id == focus
                if active {
                    Button { model.open(.note(id)) } label: {
                        HStack(spacing: 5) {
                            MacSymbol("doc.text", size: 11)
                                .opacity(i == 0 && !showIcon ? 0 : 1)
                            Text(model.tabs.paneTitles[id] ?? "Untitled")
                                .font(here ? EonFonts.headline : EonFonts.body)
                                .lineLimit(1)
                                .truncationMode(.tail)
                                .opacity(!here ? 0.85 : 1)
                        }
                        .padding(.horizontal, 2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                } else {
                    HStack(spacing: 5) {
                        MacSymbol("doc.text", size: 11)
                            .opacity(i == 0 && !showIcon ? 0 : 1)
                        Text(model.tabs.paneTitles[id] ?? "Untitled")
                            .font(EonFonts.body)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                    .padding(.horizontal, 2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }

    private func closeButton(label: String, visible: Bool) -> some View {
        Button { model.closeTab(tab.id) } label: {
            MacSymbol("xmark", size: 10, weight: .semibold)
                .frame(width: closeButtonSize, height: closeButtonSize)
                .padding(3)
                .contentShape(Rectangle())
                .padding(-3)
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
        .foregroundStyle(MacLook.Colors.secondary)
        .opacity(visible ? 1 : 0)
        .onHover { if $0 { preview.hide() } }
        .allowsHitTesting(visible)
        .foleviTooltip(visible ? "Close Tab (⌘W)" : nil)
        .accessibilityLabel("Close \(label)")
    }
}

@MainActor
private struct EonNewNoteButton: View {
    let model: FrameModel
    let chrome: EonChromeState
    let windowActive: Bool
    let trackHeight: CGFloat
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let dark = scheme == .dark
        let tint: Color = windowActive
            ? (dark ? Color.white.opacity(0.92) : Color.black.opacity(0.88))
            : MacLook.Colors.hover
        let ink: Color = windowActive ? (dark ? Color.black : Color.white) : MacLook.Colors.secondary
        Button {
            if chrome.columnsOn {
                let folderId = chrome.activeColumnList?.folderId
                model.perform {
                    let r = try await model.client.command(.noteCreate(folderId: folderId))
                    if let list = chrome.activeColumnList {
                        EonColumnsPreferences.rememberNote(r.id, for: list)
                    }
                    model.open(.note(r.id), .replace, title: "Untitled", fromPage: false)
                    _ = try? await model.client.editor(.noteShow(id: r.id, focus: true))
                }
            } else {
                model.newNote()
            }
        } label: {
            HStack(spacing: 5) {
                MacSymbol("plus", size: 13, weight: .semibold)
                Text("New note")
                    .font(EonFonts.headline)
            }
            .foregroundStyle(ink)
            .padding(.horizontal, 13)
            .frame(height: MacLook.tabHeight)
            .contentShape(Capsule())
        }
        .buttonStyle(EonPressScaleButtonStyle())
        // Genuine macOS 26 tinted interactive Liquid Glass (no opaque .background fill or hand-rolled hover underneath).
        .glassEffect(.regular.tint(tint).interactive(), in: Capsule())
        .animation(EonMotion.subtle(reduceMotion: reduceMotion), value: windowActive)
        .fixedSize()
        .foleviTooltip("New Note (⌘N)")
        .accessibilityLabel("New note")
        .accessibilityIdentifier("strip.newNote")
    }
}

@MainActor
private struct EonSyncButton: View {
    @Bindable var model: FrameModel
    @State private var anchor: NSView?

    var body: some View {
        let s = model.sync.value
        let state = s?.indicator ?? .syncing()
        let headline = s?.headline ?? "Connecting…"
        Button {
            if let win = anchor?.window ?? WindowManager.shared.frontMain?.window {
                EonSyncPopover.shared.toggle(model: model, in: win, anchor: anchor)
            } else {
                model.showSync?(anchor)
            }
        } label: {
            ZStack(alignment: .bottomTrailing) {
                MacSymbol("icloud", size: MacLook.iconButtonSymbol)
                    .foregroundStyle(MacLook.Colors.secondary)
                Circle()
                    .fill(Self.syncTone(state))
                    .frame(width: 6, height: 6)
                    .offset(x: 1, y: 1)
            }
            .frame(width: MacLook.stripButtonWidth, height: MacLook.iconButton)
            .contentShape(Rectangle())
            .background(EonViewAnchor { v in if anchor !== v { anchor = v } })
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
        .foleviTooltip(headline)
        .accessibilityLabel("Sync status: \(headline)")
    }

    private static func syncTone(_ state: SyncIndicator) -> Color {
        switch state {
        case .saved: MacLook.Colors.green
        case .saving, .syncing: MacLook.Colors.orange
        case .offline: MacLook.Colors.secondary
        case .conflict, .error: MacLook.Colors.red
        }
    }
}

@MainActor
private struct EonBellButton: View {
    @Bindable var model: FrameModel
    let windowActive: Bool
    @State private var anchor: NSView?

    var body: some View {
        let unread = model.unreadCount
        Button {
            if let win = anchor?.window ?? WindowManager.shared.frontMain?.window {
                EonNotificationsPopover.shared.toggle(model: model, in: win, anchor: anchor)
            } else {
                model.showNotifications?(anchor)
            }
        } label: {
            ZStack(alignment: .topTrailing) {
                MacSymbol("bell", size: MacLook.iconButtonSymbol)
                    .foregroundStyle(MacLook.Colors.secondary)
                if unread > 0 {
                    Circle()
                        .fill(MacLook.Colors.red)
                        .opacity(windowActive ? 1 : 0.45)
                        .frame(width: 6, height: 6)
                        .offset(x: 2, y: -1)
                }
            }
            .frame(width: MacLook.stripButtonWidth, height: MacLook.iconButton)
            .contentShape(Rectangle())
            .background(EonViewAnchor { v in if anchor !== v { anchor = v } })
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
        .foleviTooltip("Notifications")
        .accessibilityLabel(unread > 0 ? "Notifications, \(unread) unread" : "Notifications")
    }
}

// MARK: - Supporting NSView & SwiftUI Helpers

private struct EonConditionalEdgeFade: ViewModifier {
    let enabled: Bool
    let leading: Bool
    let trailing: Bool
    let trailingInset: CGFloat

    func body(content: Content) -> some View {
        if enabled {
            content.mask {
                EonEdgeFadeMask(leading: leading, trailing: trailing, trailingInset: trailingInset)
            }
        } else {
            content
        }
    }
}

private struct EonPressScaleButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Face(configuration: configuration)
    }

    private struct Face: View {
        let configuration: Configuration
        @Environment(\.accessibilityReduceMotion) private var reduceMotion

        var body: some View {
            configuration.label
                .scaleEffect(configuration.isPressed ? 0.975 : 1)
                .animation(EonMotion.press(reduceMotion: reduceMotion), value: configuration.isPressed)
        }
    }
}

private struct EonEdgeFadeMask: View {
    let leading: Bool
    let trailing: Bool
    let trailingInset: CGFloat

    var body: some View {
        GeometryReader { g in
            let w = max(1, g.size.width)
            let fade: CGFloat = 22
            let leadStop = leading ? min(0.18, fade / w) : 0
            let trailEnd = max(leadStop, min(1, (w - trailingInset) / w))
            let trailStart = trailing ? max(leadStop, trailEnd - min(0.18, fade / w)) : trailEnd

            LinearGradient(
                stops: [
                    .init(color: leading ? .clear : .black, location: 0),
                    .init(color: .black, location: leadStop),
                    .init(color: .black, location: trailStart),
                    .init(color: trailing ? .clear : .black, location: trailEnd),
                    .init(color: .clear, location: 1),
                ],
                startPoint: .leading,
                endPoint: .trailing
            )
        }
    }
}

private final class EonFlippedAnchorView: NSView {
    override var isFlipped: Bool { true }
}

private struct EonViewAnchor: NSViewRepresentable {
    let onView: @MainActor (NSView) -> Void
    func makeNSView(context: Context) -> NSView {
        let v = EonFlippedAnchorView()
        DispatchQueue.main.async { onView(v) }
        return v
    }
    func updateNSView(_ nsView: NSView, context: Context) {}
}

private struct EonWindowDragBackground: NSViewRepresentable {
    func makeNSView(context: Context) -> EonTitleDragView { EonTitleDragView() }
    func updateNSView(_ nsView: EonTitleDragView, context: Context) {}
}

@MainActor
final class EonTitleDragView: NSView {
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

private struct EonSidewaysScrollView: NSViewRepresentable {
    let onScroll: @MainActor (CGFloat) -> Void
    func makeNSView(context: Context) -> SidewaysWheelNSView {
        let v = SidewaysWheelNSView()
        v.onScroll = onScroll
        return v
    }
    func updateNSView(_ nsView: SidewaysWheelNSView, context: Context) {
        nsView.onScroll = onScroll
    }
}

@MainActor
private final class SidewaysWheelNSView: NSView {
    var onScroll: (@MainActor (CGFloat) -> Void)?
    override func hitTest(_ point: NSPoint) -> NSView? { nil }
    private var monitor: Any?

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        if let m = monitor { NSEvent.removeMonitor(m); monitor = nil }
        guard window != nil else { return }
        monitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { [weak self] event in
            guard let self, let win = self.window, event.window === win else { return event }
            let pt = self.convert(event.locationInWindow, from: nil)
            guard self.bounds.contains(pt) else { return event }
            let dx = abs(event.scrollingDeltaX) > 0.2 ? -event.scrollingDeltaX : -event.scrollingDeltaY
            guard abs(dx) > 0.2 else { return event }
            self.onScroll?(dx)
            return nil
        }
    }

    deinit {
        if let m = monitor { NSEvent.removeMonitor(m) }
    }
}

private struct EonTabInteractionOverlay: NSViewRepresentable {
    let catcherRef: EonCatcherRef
    /// Whether the tab shows `x` points into it (a tab half out of the track takes no clicks where it's hidden).
    let takes: @MainActor (CGFloat) -> Bool
    let onMiddleClick: @MainActor () -> Void
    let menuProvider: @MainActor () -> NSMenu

    func makeNSView(context: Context) -> TabClickCatcherView {
        let v = TabClickCatcherView()
        v.takes = takes
        v.onMiddleClick = onMiddleClick
        v.menuProvider = menuProvider
        catcherRef.view = v
        return v
    }

    func updateNSView(_ nsView: TabClickCatcherView, context: Context) {
        nsView.takes = takes
        nsView.onMiddleClick = onMiddleClick
        nsView.menuProvider = menuProvider
        if catcherRef.view !== nsView {
            catcherRef.view = nsView
        }
    }
}

@MainActor
private final class TabClickCatcherView: NSView {
    var onMiddleClick: (@MainActor () -> Void)?
    var menuProvider: (@MainActor () -> NSMenu)?
    var takes: (@MainActor (CGFloat) -> Bool)?

    func barSpaceRect() -> CGRect? {
        guard let window else { return nil }
        // Walk up to the topBar hosting view (child of NSSplitView / split container).
        var host: NSView = self
        while let sup = host.superview, sup !== window.contentView {
            let name = NSStringFromClass(type(of: sup))
            if name.contains("SplitView") || name.contains("NSThemeFrame") { break }
            host = sup
        }
        var rect = convert(bounds, to: host)
        if !host.isFlipped {
            rect.origin.y = host.bounds.height - rect.maxY
        }
        return CGRect(x: rect.origin.x.rounded(), y: rect.origin.y.rounded(), width: rect.width.rounded(), height: rect.height.rounded())
    }

    override func hitTest(_ point: NSPoint) -> NSView? {
        guard bounds.contains(point), takes?(point.x) ?? true else { return nil }
        if let e = NSApp.currentEvent {
            if e.type == .rightMouseDown || e.type == .otherMouseDown || (e.type == .leftMouseDown && e.modifierFlags.contains(.control)) {
                return self
            }
        }
        return nil
    }

    override func otherMouseDown(with event: NSEvent) {
        if event.buttonNumber == 2 {
            onMiddleClick?()
        } else {
            super.otherMouseDown(with: event)
        }
    }

    override func menu(for event: NSEvent) -> NSMenu? {
        menuProvider?()
    }
}

@MainActor
private final class EonClosureMenuItem: NSMenuItem {
    private let handler: @MainActor () -> Void

    init(title: String, handler: @escaping @MainActor () -> Void) {
        self.handler = handler
        super.init(title: title, action: #selector(trigger), keyEquivalent: "")
        target = self
    }

    @available(*, unavailable)
    required init(coder: NSCoder) { fatalError("not from a nib") }

    @objc private func trigger() {
        handler()
    }
}

// MARK: - Liquid Glass Sync Status Popover (Toggleable)

@MainActor
final class EonSyncPopover: NSObject, NSWindowDelegate {
    static let shared = EonSyncPopover()

    private(set) var panel: NSPanel?
    private weak var anchorView: NSView?
    private var lastClosedAt: TimeInterval = 0
    private var keyMonitor: Any?
    private var localMouseMonitor: Any?
    private var globalMouseMonitor: Any?

    var isShown: Bool { panel?.isVisible == true }

    private override init() { super.init() }

    func toggle(model: FrameModel, in window: NSWindow, anchor: NSView?) {
        if isShown {
            close()
            return
        }
        if ProcessInfo.processInfo.systemUptime - lastClosedAt < 0.25 {
            return
        }
        show(model: model, in: window, anchor: anchor)
    }

    func show(model: FrameModel, in window: NSWindow, anchor: NSView?) {
        EonNotificationsPopover.shared.close()
        EonAccountMenu.shared.close()
        EonSidebarMenuPopover.shared.close()
        close()
        self.anchorView = anchor

        let content = EonSyncPopoverContent(model: model)
            .macNativeChrome()
            .environment(\.nativeChrome, EonFonts.brandChrome)
            .font(EonFonts.body)

        let host = NSHostingView(rootView: AnyView(content))
        host.safeAreaRegions = []
        host.sizingOptions = .intrinsicContentSize

        let panelWidth: CGFloat = 280
        let fitting = host.fittingSize
        let panelHeight = max(84, ceil(fitting.height > 1 ? fitting.height : 96))
        let panelSize = NSSize(width: panelWidth, height: panelHeight)
        host.sizingOptions = []
        host.frame = NSRect(origin: .zero, size: panelSize)
        host.autoresizingMask = [.width, .height]

        let origin = computeOrigin(panelSize: panelSize, in: window, anchor: anchor)
        let outerFrame = EonGlassPanel.panelFrame(forCardOrigin: origin, cardSize: panelSize)
        let p = EonSyncPopoverPanel(
            contentRect: outerFrame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        p.isFloatingPanel = true
        p.level = .popUpMenu
        p.isMovableByWindowBackground = false
        p.hidesOnDeactivate = false
        p.collectionBehavior = [.transient, .ignoresCycle, .fullScreenAuxiliary]
        p.delegate = self

        EonGlassPanel.install(
            content: host,
            in: p,
            cardSize: panelSize,
            cornerRadius: 14,
            appearance: window.effectiveAppearance
        )
        p.setFrame(outerFrame, display: true)

        self.panel = p
        installMonitors()

        if !EonMotion.reduceMotion {
            p.alphaValue = 0
        }
        p.orderFront(nil)
        if !EonMotion.reduceMotion {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.14
                ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
                p.animator().alphaValue = 1
            }
        }
    }

    func close() {
        let wasShown = panel?.isVisible == true
        removeMonitors()
        if let p = panel {
            p.delegate = nil
            p.contentView = nil
            p.orderOut(nil)
            p.close()
        }
        panel = nil
        anchorView = nil
        if wasShown {
            lastClosedAt = ProcessInfo.processInfo.systemUptime
        }
    }

    func windowDidResignKey(_ notification: Notification) {
        guard let resigned = notification.object as? NSWindow, resigned === panel else { return }
        close()
    }

    private func computeOrigin(panelSize: NSSize, in window: NSWindow, anchor: NSView?) -> NSPoint {
        let visible = (window.screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let insetVisible = visible.insetBy(dx: 8, dy: 8)

        let anchorRect: NSRect
        if let anchor, anchor.window === window {
            let inWindow = anchor.convert(anchor.bounds, to: nil)
            anchorRect = window.convertToScreen(inWindow)
        } else {
            let wf = window.frame
            anchorRect = NSRect(x: wf.maxX - 80, y: wf.maxY - MacLook.titleBarHeight, width: 32, height: 28)
        }

        // Open cleanly 8 pt below the top-bar cloud button so it never overlaps "+ New note" or the cloud icon.
        let desiredX = anchorRect.maxX - panelSize.width + 12
        let desiredY = anchorRect.minY - 8 - panelSize.height

        let clampedX = min(max(desiredX, insetVisible.minX), max(insetVisible.minX, insetVisible.maxX - panelSize.width))
        let clampedY = min(max(desiredY, insetVisible.minY), max(insetVisible.minY, insetVisible.maxY - panelSize.height))
        return NSPoint(x: clampedX.rounded(), y: clampedY.rounded())
    }

    private func installMonitors() {
        removeMonitors()
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self, let panel = self.panel, panel.isVisible else { return event }
            if event.keyCode == 53 { // Escape
                self.close()
                return nil
            }
            return event
        }
        localMouseMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] event in
            guard let self, let panel = self.panel, panel.isVisible else { return event }
            if !EonGlassPanel.isEventInsideCard(event, panel: panel) {
                let clickedAnchor: Bool = {
                    guard let anchor = self.anchorView, event.window === anchor.window else { return false }
                    let pt = anchor.convert(event.locationInWindow, from: nil)
                    return anchor.bounds.contains(pt)
                }()
                self.close()
                // Consume clicks on the cloud button itself so SwiftUI's Button does not immediately re-open it.
                return clickedAnchor ? nil : event
            }
            return event
        }
        globalMouseMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            Task { @MainActor in
                self?.close()
            }
        }
    }

    private func removeMonitors() {
        if let m = keyMonitor { NSEvent.removeMonitor(m); keyMonitor = nil }
        if let m = localMouseMonitor { NSEvent.removeMonitor(m); localMouseMonitor = nil }
        if let m = globalMouseMonitor { NSEvent.removeMonitor(m); globalMouseMonitor = nil }
    }
}

private final class EonSyncPopoverPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

@MainActor
private struct EonSyncPopoverContent: View {
    @Bindable var model: FrameModel

    var body: some View {
        let s = model.sync.value
        let state = s?.indicator ?? .syncing()
        // A library kept on this Mac has no Folevi server to be saved to.
        let local = model.session.value?.mode == .local && state == .saved
        VStack(alignment: .leading, spacing: MacLook.Space.s) {
            HStack(spacing: MacLook.Space.s) {
                MacSymbol(Self.symbol(state), size: 15, weight: .medium)
                    .foregroundStyle(Self.tone(state))
                    .accessibilityHidden(true)
                Text(local ? "Saved on this Mac" : s?.headline ?? "Connecting\u{2026}")
                    .font(EonFonts.headline)
                    .foregroundStyle(MacLook.Colors.label)
            }
            Text(local ? "Your notes are files in your library folder. Settings \u{203A} Library shows where it is." : s?.detail ?? "Folevi is starting.")
                .font(EonFonts.body)
                .foregroundStyle(MacLook.Colors.secondary)
                .fixedSize(horizontal: false, vertical: true)
            if let s, s.conflicts > 0 {
                HStack(spacing: 6) {
                    MacSymbol("exclamationmark.triangle.fill", size: 12)
                        .foregroundStyle(MacLook.Colors.orange)
                    Text(s.conflicts == 1 ? "1 sync conflict needs attention" : "\(s.conflicts) sync conflicts need attention")
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.label)
                }
            }
            if let s, s.authRequired {
                HStack(spacing: 6) {
                    MacSymbol("person.crop.circle.badge.exclamationmark", size: 12)
                        .foregroundStyle(MacLook.Colors.red)
                    Text("Sign in again to resume cloud sync")
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.red)
                }
            }
            if let s, s.pending > 0 {
                Text("\(s.pending) waiting on this Mac")
                    .font(EonFonts.small)
                    .foregroundStyle(MacLook.Colors.tertiary)
            }
            if let spaces = s?.spaces, !spaces.isEmpty, !local {
                Divider()
                    .opacity(0.45)
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(spaces, id: \.space) { info in
                        let spaceName = model.session.value?.spaces.first(where: { $0.id == info.space })?.name ?? info.space
                        HStack(spacing: 6) {
                            Circle()
                                .fill(Self.spaceColor(info.state))
                                .frame(width: 6, height: 6)
                            Text(spaceName)
                                .font(EonFonts.smallMedium)
                                .foregroundStyle(MacLook.Colors.label)
                                .lineLimit(1)
                            Spacer(minLength: 4)
                            Text(Self.spaceStatusText(info))
                                .font(EonFonts.small)
                                .monospacedDigit()
                                .foregroundStyle(MacLook.Colors.secondary)
                        }
                        if info.state == .downloading, let total = info.total, total > 0 {
                            ProgressView(value: Double(info.have), total: Double(total))
                                .tint(MacLook.Colors.accent)
                        }
                    }
                }
            }
            if s?.canRetry == true || s?.authRequired == true {
                Button("Retry") {
                    model.retrySync()
                }
                .buttonBorderShape(.capsule)
                .accessibilityIdentifier("sync.retry")
            }
        }
        .padding(MacLook.Space.l)
        .frame(width: 280, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("popover.sync")
    }

    private static func spaceColor(_ state: SpaceSyncInfo.State) -> Color {
        switch state {
        case .ready: MacLook.Colors.green
        case .downloading, .opening: MacLook.Colors.orange
        case .locked: MacLook.Colors.secondary
        }
    }

    private static func spaceStatusText(_ info: SpaceSyncInfo) -> String {
        switch info.state {
        case .opening: return "Opening…"
        case .downloading:
            if let total = info.total, total > 0 {
                return "\(info.have) of \(total)"
            }
            return "Downloading…"
        case .ready:
            return info.have > 0 ? "\(info.have) synced" : "Ready"
        case .locked:
            return "Locked"
        }
    }

    private static func symbol(_ state: SyncIndicator) -> String {
        switch state {
        case .saved: "checkmark.icloud"
        case .saving, .syncing: "arrow.triangle.2.circlepath.icloud"
        case .offline: "icloud.slash"
        case .conflict, .error: "exclamationmark.icloud"
        }
    }

    private static func tone(_ state: SyncIndicator) -> Color {
        switch state {
        case .saved: MacLook.Colors.green
        case .saving, .syncing: MacLook.Colors.orange
        case .offline: MacLook.Colors.secondary
        case .conflict, .error: MacLook.Colors.red
        }
    }
}

// MARK: - Liquid Glass Sidebar & Layout Menu Popover (matches web SidebarMenu.tsx)

@MainActor
final class EonSidebarMenuPopover: NSObject, NSWindowDelegate {
    static let shared = EonSidebarMenuPopover()

    private(set) var panel: NSPanel?
    private weak var anchorView: NSView?
    private var lastClosedAt: TimeInterval = 0
    private var keyMonitor: Any?
    private var localMouseMonitor: Any?
    private var globalMouseMonitor: Any?

    var isShown: Bool { panel?.isVisible == true }

    private override init() { super.init() }

    func toggle(model: FrameModel, chrome: EonChromeState, in window: NSWindow, anchor: NSView?) {
        if isShown {
            close()
            return
        }
        if ProcessInfo.processInfo.systemUptime - lastClosedAt < 0.25 {
            return
        }
        show(model: model, chrome: chrome, in: window, anchor: anchor)
    }

    func show(model: FrameModel, chrome: EonChromeState, in window: NSWindow, anchor: NSView?) {
        EonNotificationsPopover.shared.close()
        EonAccountMenu.shared.close()
        EonSyncPopover.shared.close()
        close()
        self.anchorView = anchor

        let content = EonSidebarMenuContent(
            model: model,
            chrome: chrome,
            dismiss: { [weak self] in self?.close() }
        )
        .macNativeChrome()
        .environment(\.nativeChrome, EonFonts.brandChrome)
        .font(EonFonts.body)

        let host = NSHostingView(rootView: AnyView(content))
        host.safeAreaRegions = []
        host.sizingOptions = .intrinsicContentSize

        let panelWidth: CGFloat = 232
        let fitting = host.fittingSize
        let panelHeight = max(140, ceil(fitting.height > 1 ? fitting.height : 200))
        let panelSize = NSSize(width: panelWidth, height: panelHeight)
        host.sizingOptions = []
        host.frame = NSRect(origin: .zero, size: panelSize)
        host.autoresizingMask = [.width, .height]

        let origin = computeOrigin(panelSize: panelSize, in: window, anchor: anchor)
        let outerFrame = EonGlassPanel.panelFrame(forCardOrigin: origin, cardSize: panelSize)
        let p = EonSyncPopoverPanel(
            contentRect: outerFrame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        p.isFloatingPanel = true
        p.level = .popUpMenu
        p.isMovableByWindowBackground = false
        p.hidesOnDeactivate = false
        p.collectionBehavior = [.transient, .ignoresCycle, .fullScreenAuxiliary]
        p.delegate = self

        EonGlassPanel.install(
            content: host,
            in: p,
            cardSize: panelSize,
            cornerRadius: 14,
            appearance: window.effectiveAppearance
        )
        p.setFrame(outerFrame, display: true)

        self.panel = p
        installMonitors()

        if !EonMotion.reduceMotion { p.alphaValue = 0 }
        p.orderFront(nil)
        if !EonMotion.reduceMotion {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.14
                ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
                p.animator().alphaValue = 1
            }
        }
    }

    func close() {
        let wasShown = panel?.isVisible == true
        removeMonitors()
        if let p = panel {
            p.delegate = nil
            p.contentView = nil
            p.orderOut(nil)
            p.close()
        }
        panel = nil
        anchorView = nil
        if wasShown { lastClosedAt = ProcessInfo.processInfo.systemUptime }
    }

    func windowDidResignKey(_ notification: Notification) {
        guard let resigned = notification.object as? NSWindow, resigned === panel else { return }
        close()
    }

    private func computeOrigin(panelSize: NSSize, in window: NSWindow, anchor: NSView?) -> NSPoint {
        let visible = (window.screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let insetVisible = visible.insetBy(dx: 8, dy: 8)
        let anchorRect: NSRect
        if let anchor, anchor.window === window {
            let inWindow = anchor.convert(anchor.bounds, to: nil)
            anchorRect = window.convertToScreen(inWindow)
        } else {
            let wf = window.frame
            anchorRect = NSRect(x: wf.minX + 190, y: wf.maxY - MacLook.titleBarHeight, width: 32, height: 28)
        }
        let desiredX = anchorRect.minX
        let desiredY = anchorRect.minY - 8 - panelSize.height
        let clampedX = min(max(desiredX, insetVisible.minX), max(insetVisible.minX, insetVisible.maxX - panelSize.width))
        let clampedY = min(max(desiredY, insetVisible.minY), max(insetVisible.minY, insetVisible.maxY - panelSize.height))
        return NSPoint(x: clampedX.rounded(), y: clampedY.rounded())
    }

    private func installMonitors() {
        removeMonitors()
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self, let panel = self.panel, panel.isVisible else { return event }
            if event.keyCode == 53 {
                self.close()
                return nil
            }
            return event
        }
        localMouseMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] event in
            guard let self, let panel = self.panel, panel.isVisible else { return event }
            if !EonGlassPanel.isEventInsideCard(event, panel: panel) {
                let clickedAnchor: Bool = {
                    guard let anchor = self.anchorView, event.window === anchor.window else { return false }
                    let pt = anchor.convert(event.locationInWindow, from: nil)
                    return anchor.bounds.contains(pt)
                }()
                self.close()
                return clickedAnchor ? nil : event
            }
            return event
        }
        globalMouseMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            Task { @MainActor in self?.close() }
        }
    }

    private func removeMonitors() {
        if let m = keyMonitor { NSEvent.removeMonitor(m); keyMonitor = nil }
        if let m = localMouseMonitor { NSEvent.removeMonitor(m); localMouseMonitor = nil }
        if let m = globalMouseMonitor { NSEvent.removeMonitor(m); globalMouseMonitor = nil }
    }
}

@MainActor
private struct EonSidebarMenuContent: View {
    @Bindable var model: FrameModel
    @Bindable var chrome: EonChromeState
    let dismiss: @MainActor () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            menuRow(
                symbol: "sidebar.left",
                title: model.sidebarHidden ? "Show Sidebar" : "Hide Sidebar",
                shortcut: "⌘\\"
            ) {
                dismiss()
                model.toggleSidebar()
            }

            menuRow(
                symbol: "arrow.up.left.and.arrow.down.right",
                title: "Focus Mode",
                shortcut: "⌥⌘\\",
                checked: model.focusMode,
                disabled: !model.route.isNote
            ) {
                dismiss()
                if model.route.isNote {
                    model.editor(.focusToggle)
                }
            }

            Divider()
                .padding(.vertical, 4)

            Text("LAYOUT")
                .font(EonFonts.smallStrong)
                .tracking(0.7)
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.horizontal, 10)
                .padding(.top, 2)
                .padding(.bottom, 2)

            menuRow(
                symbol: "square.grid.2x2",
                title: "Cards and rows",
                checked: !chrome.columnsOn
            ) {
                chrome.setColumns(false)
                dismiss()
            }

            menuRow(
                symbol: "rectangle.split.3x1",
                title: "Columns",
                checked: chrome.columnsOn
            ) {
                chrome.setColumns(true)
                dismiss()
            }

            if model.route.isNote && !chrome.isColumnActive {
                Divider()
                    .padding(.vertical, 4)
                let tools = model.noteToolsShown
                menuRow(
                    symbol: tools ? "folder" : "list.bullet.rectangle",
                    title: tools ? "Show Folders" : "Show Document"
                ) {
                    dismiss()
                    if model.sidebarHidden {
                        model.sidebarCollapsed = false
                        WebSidebarController.setNoteTools(model, shown: true)
                    } else {
                        WebSidebarController.setNoteTools(model, shown: !tools)
                    }
                }
            }
        }
        .padding(8)
        .frame(width: 232, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("popover.sidebarMenu")
    }

    private func menuRow(
        symbol: String,
        title: String,
        shortcut: String? = nil,
        checked: Bool = false,
        disabled: Bool = false,
        action: @escaping @MainActor () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                MacSymbol(symbol, size: 13, weight: .medium)
                    .frame(width: 16)
                    .foregroundStyle(disabled ? MacLook.Colors.tertiary : MacLook.Colors.secondary)
                Text(title)
                    .font(EonFonts.body)
                    .foregroundStyle(disabled ? MacLook.Colors.tertiary : MacLook.Colors.label)
                Spacer(minLength: 6)
                if let shortcut {
                    Text(shortcut)
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.tertiary)
                }
                if checked {
                    MacSymbol("checkmark", size: 11.5, weight: .semibold)
                        .foregroundStyle(MacLook.Colors.accent)
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 8, style: .continuous))))
        .disabled(disabled)
    }
}
