// The tab strip's sizing and scrolling, as the web's (apps/web/src/components/app/TabStrip.tsx): the list of tabs is
// `flex min-w-0 flex-initial overflow-x-auto px-1 py-1 gap-1.5`, Home keeps its own width, every other tab, open or
// not, is `flex-[0_1_284px] min-w-[172px]` and they shrink evenly before the list scrolls. Only the list scrolls;
// Back, Forward, Home (pinned before the list on the Mac), the arrows and New note stay put.
#if os(macOS) || os(iOS)
import SwiftUI

/// The strip's numbers, apart from any view (tests drive them directly).
public enum TabStripMath {
    /// The soft edge on a side with more tabs (FADE).
    public static let fade: CGFloat = 28
    /// The least a tab shrinks to before the list scrolls. The web's is 172; the Mac's window is often narrower than a
    /// browser's, and at 172 a 920 pt window showed one tab and faded fragments of its neighbours ("1…", "gs"): at 96
    /// every tab keeps its icon and the start of its title (MAC-35). The iPad: 128, since its tabs share the glass
    /// bar with Back, Forward, Foli AI and New note beside the sidebar (2026-11-25): at 172 an 11-inch iPad in portrait
    /// scrolled its one tab behind the arrows.
    #if os(macOS)
    public static let minTab: CGFloat = 96
    #else
    public static let minTab: CGFloat = 128
    #endif
    public static let maxTab: CGFloat = 284
    /// The iPad: the least a tab other than the open one shrinks to (its icon and the start of its title), so the open
    /// tab can keep its whole title.
    public static let minOtherTab: CGFloat = 96

    public struct Sizes: Equatable {
        /// Each tab's width, in order.
        public var widths: [CGFloat]
        /// The list's own width on screen: its content, or what the bar has left when that's less.
        public var visible: CGFloat
        /// The whole content, padding included (the scroll range is content - visible).
        public var content: CGFloat
    }

    /// A tab that shares the room: it starts at `basis` and gives way, in proportion to its basis (CSS's flex-shrink
    /// 1), down to `min`.
    public struct Flex: Equatable, Sendable {
        public var basis: CGFloat
        public var min: CGFloat
        public init(basis: CGFloat, min: CGFloat) {
            self.basis = basis
            self.min = min
        }
        /// A note's or a view's tab: `min-w-[172px] flex-[0_1_284px]`.
        public static let tab = Flex(basis: maxTab, min: minTab)
        /// Joined notes' tab, as wide as two: `min-w-[240px] flex-[0_1_460px]`.
        public static let joined = Flex(basis: 460, min: joinedMin)
        #if os(macOS)
        static let joinedMin: CGFloat = 160
        #else
        static let joinedMin: CGFloat = 240
        #endif
    }

    /// `fixed[i]` is a tab's own width (Home, a pinned tab) or nil for one that shrinks; `available` is the room
    /// the bar leaves the list (nil: as much as it wants).
    public static func sizes(fixed: [CGFloat?], gap: CGFloat, padding: CGFloat, available: CGFloat?) -> Sizes {
        sizes(items: fixed.map { $0.map { .fixed($0) } ?? .flex(.tab) }, gap: gap, padding: padding, available: available)
    }

    public enum Item: Equatable, Sendable {
        case fixed(CGFloat)
        case flex(Flex)
    }

    public static func sizes(items: [Item], gap: CGFloat, padding: CGFloat, available: CGFloat?) -> Sizes {
        let gaps = gap * CGFloat(max(0, items.count - 1))
        var widths: [CGFloat] = items.map {
            switch $0 {
            case .fixed(let w): return w
            case .flex(let f): return f.basis
            }
        }
        let natural = padding + widths.reduce(0, +) + gaps
        let visible = min(natural, max(0, available ?? natural))
        // Shrink as CSS does: the shortfall shared by basis among the tabs not yet at their minimum, again until
        // none is left or every tab is at its minimum.
        var frozen = Set(items.indices.filter { if case .fixed = items[$0] { return true } else { return false } })
        var short = natural - visible
        while short > 0.01 {
            let open = items.indices.filter { !frozen.contains($0) }
            let basis = open.reduce(CGFloat(0)) { sum, i in if case .flex(let f) = items[i] { return sum + f.basis }; return sum }
            guard basis > 0 else { break }
            var taken: CGFloat = 0
            var hit = false
            for i in open {
                guard case .flex(let f) = items[i] else { continue }
                let want = widths[i] - short * f.basis / basis
                if want <= f.min {
                    taken += widths[i] - f.min
                    widths[i] = f.min
                    frozen.insert(i)
                    hit = true
                }
            }
            if !hit {
                for i in open { if case .flex(let f) = items[i] { widths[i] -= short * f.basis / basis } }
                taken = short
            }
            short -= taken
        }
        return Sizes(widths: widths, visible: visible, content: padding + widths.reduce(0, +) + gaps)
    }

    /// The Mac's title bar (Safari's rule, the owner, 2026-11-18): every tab the same width whatever its title, open
    /// or not, together filling the room the bar gives the list; a joined tab (notes side by side) counts as two.
    /// `items`: a tab of its own width (Home, a pinned tab) keeps it (`.fixed`); the others give their weight
    /// (`.flex` with `basis` 1 or 2). Below `minimum` per weight the tabs stop shrinking and the list scrolls. With
    /// no room given (an ideal-size pass) each takes `ideal` per weight.
    public static func filling(items: [Item], gap: CGFloat, padding: CGFloat, available: CGFloat?, minimum: CGFloat = 90, ideal: CGFloat = 180) -> Sizes {
        let gaps = gap * CGFloat(max(0, items.count - 1))
        var fixed: CGFloat = 0, units: CGFloat = 0
        for item in items {
            switch item {
            case .fixed(let w): fixed += w
            case .flex(let f): units += f.basis
            }
        }
        let unit: CGFloat
        if let available, units > 0 {
            // (Whole points: the tabs' edges stay crisp; the last few points go to the room after them.)
            unit = max(minimum, ((available - padding - gaps - fixed) / units).rounded(.down))
        } else {
            unit = ideal
        }
        let widths = items.map { item -> CGFloat in
            switch item {
            case .fixed(let w): return w
            case .flex(let f): return unit * f.basis + gap * (f.basis - 1)
            }
        }
        let content = padding + widths.reduce(0, +) + gaps
        return Sizes(widths: widths, visible: min(content, max(0, available ?? content)), content: content)
    }

    /// The furthest the list scrolls.
    public static func clamp(_ scroll: CGFloat, visible: CGFloat, content: CGFloat) -> CGFloat {
        min(max(0, content - visible), max(0, scroll))
    }

    /// Where to scroll so the open tab (`left`, `width`, in the content) is wholly in view and clear of the soft
    /// edges, moving as little as possible (reveal); nil when it already is. `trailingInset`: room at the list's
    /// trailing end that controls drawn over it take (the Mac's arrows): the open tab stays clear of it too.
    public static func reveal(left: CGFloat, width: CGFloat, scroll: CGFloat, visible: CGFloat, content: CGFloat, trailingInset: CGFloat = 0) -> CGFloat? {
        let right = left + width
        let room = max(0, visible - trailingInset)
        let pad = max(0, min(fade + 4, (room - width) / 2))
        var to = scroll
        if left - pad < to { to = left - pad } else if right + pad > to + room { to = right + pad - room }
        to = clamp(to.rounded(), visible: visible, content: content)
        return abs(to - scroll) < 1 ? nil : to
    }

    /// How far an arrow scrolls (scrollTabs).
    public static func step(visible: CGFloat) -> CGFloat { max(160, visible * 0.7) }

    /// Whether there are more tabs before and after what's shown.
    public static func overflow(scroll: CGFloat, visible: CGFloat, content: CGFloat) -> (start: Bool, end: Bool) {
        (scroll > 2, scroll + visible < content - 2)
    }
}

/// A tab's part in the layout.
/// `own`: the tab's own width (Home, a pinned tab); `other`: the tabs that share the room, 172 to 284 each;
/// `joined`: joined notes' tab, 240 to 460.
enum TabRole { case own, other, joined }
struct TabRoleKey: LayoutValueKey { static let defaultValue = TabRole.other }
/// The tab on screen, which the strip keeps in view (none while a pinned Home, outside the list, is open).
struct TabActiveKey: LayoutValueKey { static let defaultValue = false }

/// What the list measured, for the strip to scroll by.
struct TabRowMetrics: Equatable {
    var visible: CGFloat = 0
    var content: CGFloat = 0
    /// The open tab, in the content.
    var openLeft: CGFloat = 0
    var openWidth: CGFloat = 0
}

/// What changed between two measures of the list, for the strip to decide whether to bring the open tab back in view.
enum TabMeasureChange: Equatable {
    case none
    /// The list's width or the open tab's width changed (the window, the sidebar, a title typed or loaded): at once.
    case resized
    /// The list got longer or shorter at the same width: the Mac's arrows came or went (their room is kept after the
    /// last tab, so the list's own width never changes). The reveal made before the arrows showed stopped at the old
    /// end, which left the open tab under them the first time the tabs overflowed (2026-11-18).
    case relaid
}

extension TabRowMetrics {
    func change(from old: TabRowMetrics) -> TabMeasureChange {
        if visible != old.visible || openWidth != old.openWidth { return .resized }
        return content != old.content ? .relaid : .none
    }
}

/// The list's scroll and what it last measured. A class, so the layout's reports and the delayed reveal change the
/// one the strip draws from, never a copy of the view.
@MainActor @Observable
final class TabScroller {
    var scroll: CGFloat = 0
    var metrics = TabRowMetrics()
    /// The open tab is to be brought into view after the next measure: smoothly or at once.
    var pendingReveal: Bool?
    var shownOnce = false
    /// A tab is being dragged (the strip stays put under the pointer).
    var dragging = false
    /// The list's width on screen, as laid out for real (the Mac's tab bar takes only the measures made at it: a
    /// measure at another width, an ideal-size pass, would have the strip go back and forth between the two).
    var shownWidth: CGFloat = 0
}

/// Lays the tabs out in a row as the web's list does, scrolled by `offset` (animatable, for the smooth scrolls).
struct TabRow: Layout {
    var gap: CGFloat
    var padding: EdgeInsets
    var offset: CGFloat
    /// The Mac's title bar tabs (TabStripMath.filling: equal widths filling the bar) instead of the web's.
    var titleBar = false
    var report: (TabRowMetrics) -> Void

    var animatableData: CGFloat {
        get { offset }
        set { offset = newValue }
    }

    private func sizes(_ subviews: Subviews, _ available: CGFloat?) -> TabStripMath.Sizes {
        #if os(macOS)
        if titleBar {
            let items: [TabStripMath.Item] = subviews.map { s in
                switch s[TabRoleKey.self] {
                case .own: return .fixed(s.sizeThatFits(.unspecified).width)
                case .other: return .flex(TabStripMath.Flex(basis: 1, min: 1))
                case .joined: return .flex(TabStripMath.Flex(basis: 2, min: 2))
                }
            }
            return TabStripMath.filling(items: items, gap: gap, padding: padding.leading + padding.trailing, available: available)
        }
        #endif
        let items: [TabStripMath.Item] = subviews.map { s in
            switch s[TabRoleKey.self] {
            case .own: return .fixed(s.sizeThatFits(.unspecified).width)
            case .other:
                #if os(iOS)
                // The iPad: the open tab keeps room for its whole title (up to a tab's widest) and the others give way
                // first, down to an icon and the start of their title. With every tab at the same least width the
                // open one read "clim…" with room to spare (the owner, 2026-12-03).
                if s[TabActiveKey.self] {
                    let whole = min(TabStripMath.maxTab, s.sizeThatFits(.unspecified).width.rounded(.up))
                    return .flex(TabStripMath.Flex(basis: TabStripMath.maxTab, min: max(TabStripMath.minTab, whole)))
                }
                return .flex(TabStripMath.Flex(basis: TabStripMath.maxTab, min: TabStripMath.minOtherTab))
                #else
                return .flex(flex(joined: false, s))
                #endif
            case .joined: return .flex(flex(joined: true, s))
            }
        }
        return TabStripMath.sizes(items: items, gap: gap, padding: padding.leading + padding.trailing, available: available)
    }

    private func flex(joined: Bool, _ tab: LayoutSubview) -> TabStripMath.Flex {
        joined ? .joined : .tab
    }

    private func height(_ subviews: Subviews) -> CGFloat {
        (subviews.map { $0.sizeThatFits(.unspecified).height }.max() ?? 0) + padding.top + padding.bottom
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        CGSize(width: sizes(subviews, proposal.width).visible, height: height(subviews))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let s = sizes(subviews, bounds.width)
        var x = padding.leading
        var metrics = TabRowMetrics(visible: bounds.width, content: s.content)
        for (i, sub) in subviews.enumerated() {
            let w = s.widths[i]
            let h = sub.sizeThatFits(ProposedViewSize(width: w, height: nil)).height
            sub.place(at: CGPoint(x: bounds.minX + x - offset, y: bounds.midY - h / 2), proposal: ProposedViewSize(width: w, height: h))
            if sub[TabActiveKey.self] {
                metrics.openLeft = x
                metrics.openWidth = w
            }
            x += w + gap
        }
        let report = report
        DispatchQueue.main.async { report(metrics) }
    }
}

#if os(macOS)
/// Takes the trackpad's and the scroll wheel's sideways scrolls over the list (shift turns a wheel sideways, as
/// AppKit does for every scroller); every other event goes through to the tabs.
struct SidewaysScroll: NSViewRepresentable {
    let by: (CGFloat) -> Void

    final class View: NSView {
        var by: (CGFloat) -> Void = { _ in }
        override func hitTest(_ point: NSPoint) -> NSView? {
            guard NSApp.currentEvent?.type == .scrollWheel else { return nil }
            return super.hitTest(point)
        }
        override func scrollWheel(with event: NSEvent) {
            let dx = event.hasPreciseScrollingDeltas ? event.scrollingDeltaX : event.scrollingDeltaX * 10
            if abs(dx) > abs(event.scrollingDeltaY) || event.scrollingDeltaY == 0 {
                if dx != 0 { by(-dx) }
            } else {
                super.scrollWheel(with: event)
            }
        }
    }

    func makeNSView(context: Context) -> View {
        let v = View()
        v.by = by
        return v
    }

    func updateNSView(_ v: View, context: Context) { v.by = by }
}
#else
/// (The iPad scrolls the strip by touch: nothing to catch.)
struct SidewaysScroll: View {
    let by: (CGFloat) -> Void
    var body: some View { Color.clear.allowsHitTesting(false) }
}
#endif
#endif
