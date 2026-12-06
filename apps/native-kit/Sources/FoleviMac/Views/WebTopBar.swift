// The content's top bar. On the Mac, the native look (WebTopBar+Mac.swift, docs/MAC_NATIVE_LOOK.md): glass capsules
// in the card's top bar. On the iPad, as the web app draws it (apps/web/src/components/app/TabStrip.tsx and BackForward.tsx,
// as Folevi for Mac shows them), from the live app's computed styles ("frame.topbar.*", "frame.tab*"): a glass
// bar inside the content's card with Back and Forward, a divider, the tabs (Home first, then one per open page,
// the open one raised), and New note at the end. Home is pinned: it stays put after Back and Forward and only the
// tabs after it scroll (the owner, 2026-10-30, for the Mac; the web keeps Home in the list). While the sidebar is
// hidden, the window buttons' room and the sync state come first, as on the web.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

@MainActor
public struct WebTopBar: View {
    @Bindable var model: FrameModel
    @Environment(\.colorScheme) private var scheme
    @State var hoveredTab: String? // axiom-ignore: internal for WebTopBar+Mac.swift's extension
    /// Each tab's frame in the strip (for dragging one among the others).
    @State var tabFrames: [String: CGRect] = [:] // axiom-ignore: internal for WebTopBar+Mac.swift's extension
    /// The tab being dragged: how far it's moved from its own place, and where the pointer took hold of it.
    @State var dragging: (id: String, dx: CGFloat, grab: CGFloat)? // axiom-ignore: internal for WebTopBar+Mac.swift's extension
    /// The list of tabs' scroll and measures, in one object the layout's reports and the timers change directly.
    @State var scroller = TabScroller()
    /// The open tab's raised pill, one view that slides from tab to tab (FoleviSpring.slide).
    @Namespace var tabPill

    /// The Mac's search field: what's typed (it opens the palette with it) and whether it has the keyboard.
    @State var searchText = ""
    @FocusState var searchFocused: Bool
    /// The bar's width (the Mac's search field narrows in a narrow card).
    @State var barWidth: CGFloat = 0
    #if os(macOS)
    /// Whether the window is active (the prominent New note follows the system's inactive look).
    @Environment(\.controlActiveState) var barActive
    #endif
    /// The title bar's bell, for the notifications popover's place.
    @State var bellAnchor: NSView?
    /// The room iPadOS's own window buttons take at the strip's leading end (a resizable window's; none full screen).
    @State var windowControlsRoom: CGFloat = 0
    #if os(iOS)
    /// Where iPhone Duo's fold crosses the tabs row, partly closed (FoldSpan): the tabs end before it.
    @State var fold: FoldSpan?
    #endif

    /// The iPad's native window (the owner, 2026-11-24): only the tabs (Home, Show All Tabs and the tab track), in a
    /// row of their own under the system toolbar, as Safari's on iPadOS.
    var tabsOnly = false
    /// The iPad's wide layout as today's tablet app has it (the owner, 2026-11-25): the web strip's tabs alone (Home's
    /// pill and the open tabs, each with its icon, title and ×), held in the system toolbar between Back and Forward
    /// and Foli AI and New note.
    var stripOnly = false

    public init(model: FrameModel, tabsOnly: Bool = false, stripOnly: Bool = false) {
        self.model = model
        self.tabsOnly = tabsOnly
        self.stripOnly = stripOnly
    }

    /// The bar's coordinate space (a tab's picture is placed from its tab's frame in it).
    static let space = "frame.topbar"

    func style(_ id: String) -> WebComputedStyle { WebStyles.named(id).resolve(scheme) }

    /// The native look (the Mac's, and the iPad's wide layout's since the owner's 2026-11-19 decision).
    @Environment(\.macNativeLook) private var native

    public var body: some View {
        #if os(macOS)
        macBody
        #else
        if stripOnly {
            strip
                .frame(maxWidth: .infinity, alignment: .leading)
                .coordinateSpace(name: Self.space)
        } else if tabsOnly { tabsBody } else if native { macBody } else { webBody }
        #endif
    }

    /// The web's bar (the iPad's).
    var webBody: some View {
        let bar = style("frame.topbar")
        return HStack(spacing: bar.gap) {
            if model.sidebarFloats {
                // A narrow iPad: the sidebar slides over the content (IPadFrameView).
                SidebarToggleButton(model: model)
                divider
            } else if model.sidebarCollapsed {
                // (The Mac's window buttons sit in this corner; an iPad has none.)
                if !WebStyles.isPad { Color.clear.frame(width: 60, height: 1) }
                SidebarMenuButton(model: model)
                SyncDot(model: model)
                divider
            }
            historyButton(.arrowLeft, "Back", enabled: model.canGoBack, style: "frame.topbar.back") { model.goBack() }
                .padding(.trailing, -bar.gap)
            historyButton(.arrowRight, "Forward", enabled: model.history.canGoForward, style: "frame.topbar.forward") { model.goForward() }
            // The Mac's strip on the iPad too (the owner, 2026-11-01: the iPad follows the Mac's tab rules): Tab Overview
            // and its divider, Home pinned as its house, the arrows while the tabs overflow.
            overviewButton
            divider
            strip.layoutPriority(1)
            Spacer(minLength: 0)
            if WebStyles.isPad {
                // Foli AI (the Mac's floating pill has no place on an iPad) and New note as round glass buttons, a
                // finger's size: the Mac's small "New note" text button is a pointer's.
                #if os(iOS)
                if model.session.value?.capabilities.ai ?? false {
                    WebPillButton("Foli AI", action: { model.askAI() }) { AiMarkGlyph(size: 20) }
                }
                if let parent = newFolderParent {
                    WebPillButton(parent == nil ? "New folder" : "New folder in this folder", action: { newFolder(in: parent) }) { WebIconView(.folderPlus, size: 20, strokeWidth: 2) }
                }
                WebPillButton("New note", action: { model.newNote() }) { WebIconView(.plus, size: 22, strokeWidth: 2.2) }
                #endif
            } else {
                if let parent = newFolderParent {
                    WebButton("New folder", icon: .folderPlus, iconSize: 14, variant: .secondary, size: .sm, height: style("frame.tab").height) { newFolder(in: parent) }
                        .foleviTooltip(parent == nil ? nil : "New folder in this folder")
                        .fixedSize()
                }
                // The web's <Button size="sm"> with <Plus size={14} />, as the top bar measures it (its icon at 70%).
                WebButton("New note", icon: .plus, iconSize: 14, iconOpacity: style("frame.topbar.new.icon").opacity, styleName: "frame.topbar.new", variant: .primary, size: .sm, height: style("frame.tab").height) { model.newNote() }
                    // The button says "New note": its tooltip is the shortcut alone (tooltips never repeat what shows).
                    .foleviTooltip("(⌘⌥N)")
                    .fixedSize()
                    .padding(.trailing, newNoteInset - bar.padding.right)
            }
        }
        .padding(bar.padding.edgeInsets)
        .frame(height: bar.height)
        .frame(maxWidth: .infinity)
        .webBox(WebStyles.named("frame.topbar"))
        .coordinateSpace(name: Self.space)
        // Over the Vault (drawn in the other theme), the strip sits on the surface, so its tabs stay readable (the web's
        // `!bg-surface` on the Vault route).
        .background {
            if case .web(let path) = model.route, path.hasPrefix("/vault") {
                RoundedRectangle(cornerRadius: style("frame.topbar").radius, style: .continuous).fill(WebStyles.vars["color-surface"]?.resolve(scheme).color ?? .clear)
            }
        }
        // The bar moves the window, as the web's .ui-drag bars do (its buttons still take their clicks).
        .contentShape(Rectangle())
        .windowDrag()
        // A tab or button clicked in an inactive window acts at once (MAC-05).
        .macClickThrough()
    }

    /// Where the top bar's New folder makes one (the owner, 4 November 2026, "like Finder"): on a folder's page inside
    /// it; nil where there's no New folder (other pages, a workspace this person can't edit, a folder already as deep
    /// as folders go). The Folders page has its own New folder in its title row (the owner, 6 November 2026: not twice).
    var newFolderParent: String?? {
        if let s = model.session.value, s.spaces.first(where: { $0.id == s.space })?.canEdit == false { return nil }
        switch model.route {
        case .folder(let id):
            let links = FolderRules.links(model.folders.value?.folders ?? [])
            return FolderRules.canNest(links, in: id) ? .some(id) : nil
        default:
            return nil
        }
    }

    func newFolder(in parent: String?) {
        FrameDialogs.newFolder(model, parent: parent.flatMap { id in model.folders.value?.folders.first { $0.id == id } }, open: parent == nil)
    }

    /// New note sits as far from the bar's right edge as from its top and bottom edges (the owner's ask, 1.1.04): the
    /// room the bar leaves round the button's height.
    var newNoteInset: CGFloat {
        (style("frame.topbar").height - style("frame.tab").height) / 2
    }

    /// Home, pinned; the arrows while the tabs overflow; then the tabs, the only part that scrolls.
    var strip: some View {
        let list = style("frame.tabs")
        return HStack(spacing: 0) {
            if let home = model.tabs.tabs.first(where: \.isHome) {
                tab(home)
                    .fixedSize()
                    .padding(.leading, list.padding.left)
                    .padding(.trailing, list.gap)
            }
            // The arrows only while the tabs overflow, each dimmed with nothing more on its side (TabStrip.tsx). With
            // one tab besides Home there's nothing to scroll to: the tab takes their room instead (an iPad in
            // portrait, its bar shared with the sidebar's width).
            // (None on the iPad: its tabs scroll under a finger, and a second ‹ › beside Back and Forward read as the
            // same buttons twice while taking the open tab's room; the owner, 2026-12-03.)
            if overflow.start || overflow.end, model.tabs.tabs.filter({ !$0.isHome }).count > 1, !WebStyles.isPad {
                HStack(spacing: style("frame.topbar").gap) {
                    scrollArrow(.chevronLeft, "Scroll tabs left", enabled: overflow.start) { scrollTabs(-1) }
                    scrollArrow(.chevronRight, "Scroll tabs right", enabled: overflow.end) { scrollTabs(1) }
                }
                .padding(.trailing, list.gap)
            }
            // They take the room the rest leaves them, no more than they need.
            tabs.layoutPriority(1)
        }
        .coordinateSpace(name: Self.strip)
        .animation(FoleviSpring.slide, value: model.tabs.activeID)
        .onPreferenceChange(TabFrames.self) { tabFrames = $0 }
        #if DEBUG
        .background(GeometryReader { g in
            Color.clear.onChange(of: tabFrames, initial: true) { _, frames in
                let origin = g.frame(in: .global).origin
                model.debugTabFrames = frames.mapValues { $0.offsetBy(dx: origin.x, dy: origin.y) }
            }
        })
        #endif
    }

    /// The Tab Overview's button (the web's `h-9 w-8` LayoutGrid by Back and Forward).
    var overviewButton: some View {
        let s = style("frame.topbar.back")
        return Button { model.overviewShown.toggle() } label: {
            // (On the iPad as wide as Back and Forward, a finger's size: IPAD-06.)
            WebIconView(.layoutGrid, size: 15)
                .frame(width: WebStyles.isPad ? s.width : 32, height: s.height)
                .foregroundStyle(s.color.color)
                .contentShape(Rectangle())
        }
        .buttonStyle(WebHoverRowStyle(radius: s.radius, hover: WebStyles.vars["color-accent-soft"], press: WebStyles.vars["mac-press"], selected: model.overviewShown))
        .accessibilityLabel("Show all tabs")
        .foleviTooltip("Show all tabs (⌘⇧\\)")
    }

    var divider: some View {
        let d = style("frame.topbar.divider")
        return Rectangle().fill(d.background.color).frame(width: d.width, height: d.height)
    }

    func historyButton(_ icon: WebIcon, _ label: String, enabled: Bool, style id: String, action: @escaping () -> Void) -> some View {
        let s = style("frame.topbar.back")
        return Button(action: action) {
            WebIconView(icon, size: 15)
                .frame(width: s.width, height: s.height)
                .foregroundStyle(s.color.color)
                .padding(WebStyles.isPad ? 6 : 0)
                .contentShape(Rectangle())
                .padding(WebStyles.isPad ? -6 : 0)
        }
        .buttonStyle(WebHoverRowStyle(radius: s.radius, hover: WebStyles.vars["glass-hover"], press: WebStyles.vars["mac-press"], selected: false))
        .opacity(enabled ? 1 : style("frame.topbar.forward").opacity)
        .disabled(!enabled)
        .foleviTooltip("\(label) (⌘\(label == "Back" ? "[" : "]"))")
    }

    // MARK: tabs

    /// The room between two tabs in the list (the Mac's capsule track keeps them close).
    var tabGap: CGFloat {
        #if os(macOS)
        // (Room for the hairline between two tabs, with air on both sides of it.)
        5
        #else
        style("frame.tabs").gap
        #endif
    }

    var overflow: (start: Bool, end: Bool) {
        TabStripMath.overflow(scroll: scroller.scroll, visible: scroller.metrics.visible, content: scroller.metrics.content)
    }

    /// The web's ARROW: 24 by 36, the muted chevron, the accent's soft fill under the pointer.
    func scrollArrow(_ icon: WebIcon, _ label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            WebIconView(icon, size: 15)
                .frame(width: 24, height: 36)
                .foregroundStyle(style("frame.topbar.back").color.color)
                .contentShape(Rectangle())
                .fingerTarget(width: 24, height: 36)
        }
        .buttonStyle(WebHoverRowStyle(radius: style("frame.topbar.back").radius, hover: WebStyles.vars["color-accent-soft"], press: WebStyles.vars["mac-press"], selected: false))
        .opacity(enabled ? 1 : 0.3)
        .disabled(!enabled)
        .accessibilityLabel(label)
    }

    var tabs: some View {
        let list = style("frame.tabs")
        let edge = TabStripMath.fade / max(1, scroller.metrics.visible)
        // Home, pinned before the list, has the list's left padding itself.
        var inset = list.padding.edgeInsets
        inset.leading = 0
        return TabRow(gap: list.gap, padding: inset, offset: scroller.scroll, report: { measured($0) }) {
            ForEach(model.tabs.tabs.filter { !$0.isHome }) { t in
                tab(t)
                    // Every tab the same width, open or not (the owner, 2026-10-29); Home and pinned tabs their own,
                    // joined notes as wide as two.
                    .layoutValue(key: TabRoleKey.self, value: t.isHome || t.pinned ? .own : t.isJoined ? .joined : .other)
                    .layoutValue(key: TabActiveKey.self, value: t.id == model.tabs.activeID)
                    .transition(.opacity)
            }
        }
        // A tab opening, closing or moving: the others ease into their new places and widths (macOS's tab bars).
        .animation(WebMotion.change(0.18), value: model.tabs.tabs.map(\.id))
        .clipped()
        // Clipping only hides the tabs scrolled out of the list: they'd still take the pointer over Home, the arrows and
        // the Tab Overview's button (hovering it showed a hidden tab's picture, clicking it opened that tab). The list
        // takes the pointer only where it shows.
        .contentShape(Rectangle())
        // The soft edges, on a side with more tabs only (the web's mask).
        .mask(LinearGradient(stops: [
            .init(color: overflow.start ? .clear : .black, location: 0),
            .init(color: .black, location: min(0.5, edge)),
            .init(color: .black, location: max(0.5, 1 - edge)),
            .init(color: overflow.end ? .clear : .black, location: 1),
        ], startPoint: .leading, endPoint: .trailing))
        .overlay(SidewaysScroll { dx in scrollTo(scroller.scroll + dx, animated: false) })
        // The tab picture goes once the pointer leaves the strip (it stays while it moves between tabs).
        .onHover { if !$0 { model.preview.hide() } }
        .onAppear { scroller.pendingReveal = false }
        .onChange(of: dragging?.id) { _, id in scroller.dragging = id != nil }
        .onChange(of: model.tabs.activeID) { revealSoon() }
        .onChange(of: model.tabs.tabs.map(\.id)) { revealSoon() }
    }

    /// What the list measured: the scroll kept in range (tabs closing shorten it), and the open tab brought back into
    /// view, at once, when the list's width or the open tab's width changed (the window, the sidebar, the arrows
    /// coming or going, a title typed or loaded), or as asked after a change of tab.
    func measured(_ m: TabRowMetrics) {
        defer { debugStrip() }
        guard m != scroller.metrics else { return }
        let change = m.change(from: scroller.metrics)
        scroller.metrics = m
        let kept = TabStripMath.clamp(scroller.scroll, visible: m.visible, content: m.content)
        if kept != scroller.scroll { scrollTo(kept, animated: false) }
        if let animated = scroller.pendingReveal {
            scroller.pendingReveal = nil
            reveal(animated: animated)
        } else if change == .resized {
            reveal(animated: false)
        } else if change == .relaid {
            // (The arrows came or went: see TabMeasureChange.relaid.)
            reveal(animated: scroller.shownOnce)
        }
    }

    /// After a change of tab (a click, the keyboard, Back or Forward, a link, a new note, tabs opening or closing):
    /// without motion the first time, smoothly after, once the list has measured the change.
    func revealSoon() {
        scroller.pendingReveal = scroller.shownOnce
        scroller.shownOnce = true
        // The list's next measure brings it (with the new tab's place); this only for a change that moves nothing.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
            guard let animated = scroller.pendingReveal else { return }
            scroller.pendingReveal = nil
            reveal(animated: animated)
        }
    }

    /// The room at the list's trailing end the open tab keeps clear of (the Mac's arrows, drawn over the list).
    private var revealInset: CGFloat {
        #if os(macOS)
        overflow.start || overflow.end ? Self.arrowsRoom : 0
        #else
        0
        #endif
    }

    func reveal(animated: Bool) {
        // On Home (pinned, always in view) the list stays where it is.
        guard !scroller.dragging, scroller.metrics.visible > 0, scroller.metrics.openWidth > 0,
              let to = TabStripMath.reveal(left: scroller.metrics.openLeft, width: scroller.metrics.openWidth, scroll: scroller.scroll, visible: scroller.metrics.visible, content: scroller.metrics.content, trailingInset: revealInset) else { return }
        scrollTo(to, animated: animated)
    }

    /// What scripts read of the strip (Debug only).
    func debugStrip() {
        #if DEBUG
        model.debugStrip = ["scroll": scroller.scroll, "visible": scroller.metrics.visible, "content": scroller.metrics.content, "openLeft": scroller.metrics.openLeft, "openWidth": scroller.metrics.openWidth]
        #endif
    }

    func scrollTabs(_ dir: CGFloat) {
        scrollTo(scroller.scroll + dir * TabStripMath.step(visible: scroller.metrics.visible), animated: true)
    }

    func scrollTo(_ x: CGFloat, animated: Bool) {
        defer { debugStrip() }
        let to = TabStripMath.clamp(x, visible: scroller.metrics.visible, content: scroller.metrics.content)
        guard to != scroller.scroll else { return }
        if animated && !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            withAnimation(.easeInOut(duration: 0.3)) { scroller.scroll = to }
        } else {
            var t = Transaction()
            t.disablesAnimations = true
            withTransaction(t) { scroller.scroll = to }
        }
    }

    func tab(_ t: FrameTab) -> some View {
        let active = t.id == model.tabs.activeID
        let on = WebStyles.named("frame.tab.home")
        let off = WebStyles.named("frame.tab.off")
        let s = (active ? on : off).resolve(scheme)
        var inset = style("frame.tab").padding
        // Pinned tabs: `!gap-1 !px-2 pr-1`; Home just its house, 36 wide (`w-9 justify-center !px-0`).
        if t.pinned { inset = WebInsets(inset.top, 4, inset.bottom, 8) }
        let label = model.tabs.label(t)
        let hovered = hoveredTab == t.id
        return HStack(spacing: t.pinned ? 4 : s.gap) {
            if t.isHome {
                // Pinned first as its house alone, as on the Mac (on an iPad 44 wide, a finger's size).
                WebIconView(.house, size: WebStyles.isPad ? 17 : 15)
                    .frame(width: WebStyles.isPad ? 44 : 36)
            } else if t.isJoined, let panes = t.panes {
                joinedSections(t, panes, active: active)
            } else {
                HStack(spacing: s.gap) {
                    // (Foli AI's tabs wear its flower, as the web's: its page and Catch me up.)
                    if Self.wearsFlower(t.route) {
                        AiMarkGlyph(size: 14)
                    } else {
                        WebIconView(Self.icon(for: t.route), size: 14).opacity(style("frame.tab.icon").opacity)
                    }
                    TruncatingLabel(text: label, style: tabText(active))
                }
                .contentShape(Rectangle())
                // The title takes the tab's room up to its pin and × (no spacer: it would get the gap on both sides).
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if !t.isJoined, let id = t.route.noteId, model.floatingNotes.contains(id) { floatingBadge(id, label: label) }
            if !t.isHome {
                // A narrow tab (the strip shrunk it toward its least, MAC-35) keeps the pin's and the ×'s room only
                // while they show, so its title has the room: the pin under the pointer, the × on the open tab or under
                // the pointer.
                let narrow = (tabFrames[t.id]?.width ?? .infinity) < 150
                // (An iPad has no hover to show the pin on: it's there only on a pinned tab, and the tab's long-press
                // menu pins one, so the title runs on up to the ×.)
                if (!WebStyles.isPad || t.pinned) && (!narrow || hovered || t.pinned) { pinButton(t, label: label, hovered: hovered) }
                if !t.pinned && (!narrow || active || hovered) { closeButton(t, label: label, visible: active || hovered) }
            }
        }
        .foregroundStyle(s.color.color)
        .padding(t.isHome ? EdgeInsets() : inset.edgeInsets)
        .frame(width: t.isHome ? (WebStyles.isPad ? 44 : 36) : t.pinned ? (t.isJoined ? 112 : 86) : nil, height: s.height)
        .webBox(off)
        // The open tab's pill slides here from the tab that had it (one shape, matched across the strip).
        .background {
            if active { Color.clear.webBox(on).matchedGeometryEffect(id: "open-tab", in: tabPill) }
        }
        // The whole tab opens it, as the web's link that fills the tab up to its buttons (they keep their own clicks);
        // the bar's window drag is only for the space outside the tabs.
        .contentShape(RoundedRectangle(cornerRadius: s.radius, style: .continuous))
        .onTapGesture { model.selectTab(t.id) }
        .overlay { TabMiddleClick { if !t.isHome && !t.pinned { model.closeTab(t.id) } } }
        .background(GeometryReader { g in Color.clear.preference(key: TabFrames.self, value: [t.id: g.frame(in: .named(Self.strip))]) })
        .modifier(TabDrag(id: t.id, enabled: !t.isHome, dragging: $dragging, drag: drag))
        .onHover { hoveredTab = $0 ? t.id : (hoveredTab == t.id ? nil : hoveredTab) }
        .modifier(TabPreviewHover(id: t.id, active: active, model: model))
        .foleviTooltip(t.isHome ? "Home" : nil)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(t.isHome ? "Home" : label)
        .accessibilityAddTraits(active ? .isSelected : [])
        .webContextMenu { tabMenu(t) }
    }

    func tabText(_ active: Bool) -> WebTextStyle {
        let label = style("frame.tab.label")
        return WebTextStyle(size: label.fontSize, leading: label.lineHeight ?? 18, weight: active ? 600 : 400, letterSpacing: label.letterSpacing)
    }

    /// Joined notes: one tab, a section per note (each opens the group with that note in focus), divided by a hairline.
    /// Pinned, just their icons.
    func joinedSections(_ t: FrameTab, _ panes: [String], active: Bool) -> some View {
        let focus = active ? t.route.noteId : nil
        let line = WebStyles.vars["color-heading"]?.resolve(scheme).opacity(0.18).color ?? .gray
        return HStack(spacing: 0) {
            ForEach(Array(panes.enumerated()), id: \.element) { i, id in
                if i > 0 { Rectangle().fill(line).frame(width: 1, height: 16).padding(.horizontal, 4) }
                let here = id == focus
                HStack(spacing: 6) {
                    WebIconView(.fileText, size: 13).opacity(style("frame.tab.icon").opacity)
                    if !t.pinned {
                        TruncatingLabel(text: model.tabs.paneTitles[id] ?? "Untitled", style: tabText(here))
                            .opacity(active && !here ? 0.85 : 1)
                    }
                }
                .padding(.horizontal, 2)
                .frame(maxWidth: t.pinned ? nil : .infinity, alignment: .leading)
                .contentShape(Rectangle())
                .onTapGesture { model.open(.note(id)) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// The web's pin: 20 square, shown on hover (filled while pinned, the crossed pin under the pointer to unpin).
    func pinButton(_ t: FrameTab, label: String, hovered: Bool) -> some View {
        Button { model.setTabPinned(t.id, !t.pinned) } label: {
            // A pinned tab's pin is filled (lucide's fill-current), the crossed pin under the pointer to unpin.
            ZStack {
                if t.pinned && !hovered { WebIconShape(icon: .pin).fill().frame(width: 11, height: 11) }
                WebIconView(t.pinned && hovered ? .pinOff : .pin, size: 11)
            }
                .frame(width: 20, height: 20)
                .foregroundStyle((t.pinned ? WebStyles.vars["color-ink-muted"] : WebStyles.vars["color-ink-faint"])?.resolve(scheme).color ?? .gray)
                .contentShape(Rectangle())
        }
        .buttonStyle(WebHoverRowStyle(radius: 4, hover: WebStyles.vars["glass-hover"], press: WebStyles.vars["mac-press"], selected: false))
        .opacity(t.pinned || hovered ? 1 : 0)
        .accessibilityLabel(t.pinned ? "Unpin \(label)" : "Pin \(label)")
        .foleviTooltip(t.pinned ? "Unpin tab" : "Pin tab")
    }

    /// A note floating in its own window (Float note) says so on its tab; clicking brings that window forward.
    func floatingBadge(_ id: String, label: String) -> some View {
        Button { model.floatNote(id) } label: {
            WebIconView(.appWindowMac, size: 11)
                .frame(width: 20, height: 20)
                .foregroundStyle(WebStyles.vars["color-ink-muted"]?.resolve(scheme).color ?? .gray)
                .contentShape(Rectangle())
        }
        .buttonStyle(WebHoverRowStyle(radius: 4, hover: WebStyles.vars["glass-hover"], press: WebStyles.vars["mac-press"], selected: false))
        .accessibilityLabel("Show \(label)'s floating window")
        .foleviTooltip("Floating in its own window")
    }

    func closeButton(_ t: FrameTab, label: String, visible: Bool) -> some View {
        let close = style("frame.tab.close")
        return Button { model.closeTab(t.id) } label: {
            WebIconView(.x, size: 12)
                .frame(width: close.width, height: close.height)
                .foregroundStyle(close.color.color)
                // (The × is drawn 16 points square; it takes clicks 4 points round it on the Mac (24 points: a near
                // miss no longer selects the tab instead, MAC-34) and taps 10 points round it on an iPad, the tab
                // keeping its size.)
                .padding(WebStyles.isPad ? 10 : 4)
                .contentShape(Rectangle())
                .padding(WebStyles.isPad ? -10 : -4)
        }
        .buttonStyle(WebHoverRowStyle(radius: close.radius, hover: WebStyles.vars["glass-hover"], press: WebStyles.vars["mac-press"], selected: false))
        .opacity(visible ? 1 : 0)
        // The × is plain (the web gives it a label, no tooltip).
        .accessibilityLabel("Close \(label)")
    }

    // MARK: dragging a tab (TabStrip.tsx's pointer drag)

    static let strip = "frame.tabs"

    /// Moves the dragged tab with the pointer, kept inside the strip, and swaps it with a neighbour once it passes
    /// that tab's middle, as the web does. Home stays first and doesn't move.
    func drag(_ id: String, _ value: DragGesture.Value) {
        // The tabs after Home (pinned, first in the model's order: a tab's place there is one more than here).
        let tabs = model.tabs.tabs.filter { !$0.isHome }
        guard let i = tabs.firstIndex(where: { $0.id == id }), let first = tabFrames[tabs[0].id] else { return }
        // Where each tab sits in the order as it is now, from the widths (the frames lag a layout behind a swap).
        let gap = tabGap
        let widths = tabs.map { tabFrames[$0.id]?.width ?? 0 }
        var lefts: [CGFloat] = []
        var x = first.minX
        for w in widths {
            lefts.append(x)
            x += w + gap
        }
        let width = widths[i]
        if dragging == nil { model.preview.hide() }
        var d = dragging?.id == id ? dragging! : (id: id, dx: 0, grab: value.startLocation.x - lefts[i])
        let left = min(max(value.location.x - d.grab, lefts[0]), x - gap - width)
        d.dx = left - lefts[i]
        if i + 1 < tabs.count, left + width > lefts[i + 1] + widths[i + 1] / 2 {
            model.moveTab(id, to: i + 2)
            d.dx -= widths[i + 1] + gap
        } else if i - 1 >= 0, left < lefts[i - 1] + widths[i - 1] / 2 {
            model.moveTab(id, to: i)
            d.dx += widths[i - 1] + gap
        }
        dragging = d
    }

    /// A tab's right-click menu (the web's tab ContextMenu): pin or unpin, unjoin, then the closes; pinned tabs stay
    /// through "close others" (unpin one to close it).
    func tabMenu(_ t: FrameTab) -> [WebMenuEntry] {
        if t.isHome { return [] }
        let all = model.tabs.tabs.filter { !$0.isHome }
        let i = all.firstIndex { $0.id == t.id } ?? 0
        let left = all[..<i].filter { !$0.pinned }, right = all[min(all.count, i + 1)...].filter { !$0.pinned }
        var out: [WebMenuEntry] = [
            t.pinned
                ? WebMenuEntry(.item("Unpin tab", icon: .pinOff)) { model.setTabPinned(t.id, false) }
                : WebMenuEntry(.item("Pin tab", icon: .pin)) { model.setTabPinned(t.id, true) },
        ]
        if let n = t.panes?.count, n > 1 {
            out.append(WebMenuEntry(.item(n > 2 ? "Unjoin all notes" : "Unjoin notes", icon: .squareSplitHorizontal)) { model.unjoinTab(t.id) })
        }
        // A note's tab floats it in its own small window (the Mac), or brings that window forward.
        if model.host?.frameCanFloatNotes == true, !t.isJoined, let id = t.route.noteId {
            out.append(model.floatingNotes.contains(id)
                ? WebMenuEntry(.item("Show floating note", icon: .appWindowMac)) { model.floatNote(id) }
                : WebMenuEntry(.item("Float note", icon: .appWindowMac)) { model.floatNote(id) })
        }
        out += [
            .separator(1),
            WebMenuEntry(.item("Close tab", icon: .x), disabled: t.pinned) { model.closeTab(t.id) },
            WebMenuEntry(.item("Close tabs to the right", icon: .arrowRightToLine), disabled: right.isEmpty) { model.closeTabsToTheRight(of: t.id) },
            WebMenuEntry(.item("Close tabs to the left", icon: .arrowLeftToLine), disabled: left.isEmpty) { model.closeTabsToTheLeft(of: t.id) },
            .separator(2),
            WebMenuEntry(.item("Close all tabs", icon: .circleX, danger: true)) { model.closeAllTabs() },
        ]
        return out
    }

    /// The web's ViewIcon for a tab's page.
    /// Foli AI's page and Catch me up: their tabs wear Foli AI's flower in place of `icon(for:)`.
    static func wearsFlower(_ route: FrameRoute) -> Bool { route.tabKey == "view:ai" || route == .catchUp }

    static func icon(for route: FrameRoute) -> WebIcon {
        switch route {
        case .home: return .house
        case .notes(let v):
            switch v {
            case .starred: return .bookmark
            case .unsorted: return .inbox
            case .templates: return .layoutTemplate
            case .archive: return .archive
            case .trash: return .trash
            default: return .files
            }
        case .folder: return .folder
        case .tag: return .hash
        case .shared: return .share2
        case .changes: return .fileDiff
        case .tasks: return .squareCheckBig
        case .calendar: return .calendarDays
        case .note: return .fileText
        case .search: return .search
        case .catchUp: return .newspaper
        case .web(let path):
            if path.hasPrefix("/graph") { return .waypoints }
            if path.hasPrefix("/review") { return .layers }
            if path.hasPrefix("/settings") { return .settings }
            if path.hasPrefix("/vault") { return .lock }
            if path == "/folders" { return .folder }
            if path == "/tags" { return .hash }
            if path.hasPrefix("/help") { return .circleQuestionMark }
            return .layoutList
        }
    }
}
/// Each tab's frame in the strip.
struct TabFrames: PreferenceKey {
    static let defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) {
        value.merge(nextValue()) { $1 }
    }
}

/// A tab's drag: after 5 points it follows the pointer (lifted, with the web's shadow) and, let go, settles in its
/// new place. A press that doesn't move is a click.
struct TabDrag: ViewModifier {
    let id: String
    let enabled: Bool
    @Binding var dragging: (id: String, dx: CGFloat, grab: CGFloat)?
    let drag: (String, DragGesture.Value) -> Void

    func body(content: Content) -> some View {
        let lifted = dragging?.id == id
        content
            .offset(x: lifted ? dragging!.dx : 0)
            .nativeShadow(lifted ? .lifted : nil)
            .zIndex(lifted ? 1 : 0)
            .gesture(
                DragGesture(minimumDistance: 5, coordinateSpace: .named("frame.tabs"))
                    .onChanged { if enabled { drag(id, $0) } }
                    .onEnded { _ in
                        guard dragging?.id == id else { return }
                        withAnimation(.easeOut(duration: 0.15)) { dragging = nil }
                    },
                // (Home, which doesn't move, still holds its drag: a drag on a tab never moves the window, as dragging
                // any other tab doesn't, MAC-63.)
                including: .all
            )
    }
}

#if os(macOS)
/// Takes only middle clicks (a tab's close, as on the web and in browsers); every other click goes through.
struct TabMiddleClick: NSViewRepresentable {
    let action: () -> Void

    final class View: NSView {
        var action: () -> Void = {}
        override func hitTest(_ point: NSPoint) -> NSView? {
            guard let event = NSApp.currentEvent, [.otherMouseDown, .otherMouseUp].contains(event.type), event.buttonNumber == 2 else { return nil }
            return super.hitTest(point)
        }
        override func otherMouseDown(with event: NSEvent) {}
        override func otherMouseUp(with event: NSEvent) {
            if event.buttonNumber == 2, bounds.contains(convert(event.locationInWindow, from: nil)) { action() }
        }
    }

    func makeNSView(context: Context) -> View {
        let v = View()
        v.action = action
        return v
    }

    func updateNSView(_ v: View, context: Context) { v.action = action }
}
#else
/// (No middle button on the iPad.)
struct TabMiddleClick: View {
    let action: () -> Void
    var body: some View { Color.clear.allowsHitTesting(false) }
}
#endif
#endif


#if os(macOS) || os(iOS)
/// A label that's cut off at its end when it doesn't fit, with Folevi's tooltip giving the whole of it then (and
/// none when it fits: tooltips never repeat what shows).
struct TruncatingLabel: View {
    let text: String
    let style: WebTextStyle
    @State var full: CGFloat = 0
    @State var shown: CGFloat = 0

    var body: some View {
        Text(text).webText(style).lineLimit(1).truncationMode(.tail)
            .onGeometryChange(for: CGFloat.self, of: { $0.size.width }) { shown = $0 }
            .background(alignment: .leading) {
                Text(text).webText(style).lineLimit(1).fixedSize().hidden()
                    .onGeometryChange(for: CGFloat.self, of: { $0.size.width }) { full = $0 }
            }
            .foleviTooltip(full > shown + 0.5 ? text : nil)
    }
}
#endif
