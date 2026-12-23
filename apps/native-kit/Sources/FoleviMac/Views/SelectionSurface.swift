// The empty space around a list's cards: a click clears the selection, a drag draws a rectangle that picks every card it
// touches (web views/useCardSelection.ts, SelectionBar.tsx SelectionMarquee).
import SwiftUI
import FoleviDesign
import FoleviScreens
#if os(macOS)
import AppKit
#endif

/// Where each card is in the scrolling content. Not observed: only the drag reads it.
@MainActor
final class SelectionFrames {
    var frames: [String: CGRect] = [:]
}

private let selectionSpace = "folevi.selection"

extension View {
    /// A card the selection rectangle can take.
    func selectionCard(_ id: String, in cards: SelectionFrames) -> some View {
        #if os(macOS)
        onGeometryChange(for: CGRect.self) { $0.frame(in: .named(selectionSpace)) } action: { cards.frames[id] = $0 }
        #else
        self
        #endif
    }

    /// The surface around the cards. `shown`: the ids on show; `picked`: the selection now; `pick` sets it.
    func selectionSurface(_ cards: SelectionFrames, enabled: Bool = true, shown: @escaping @MainActor () -> [String], picked: @escaping @MainActor () -> Set<String>, pick: @escaping @MainActor (Set<String>) -> Void) -> some View {
        #if os(macOS)
        modifier(SelectionSurface(cards: cards, enabled: enabled, shown: shown, picked: picked, pick: pick))
        #else
        contentShape(Rectangle())
            .onTapGesture { if !picked().isEmpty { pick([]) } } // (no hover: a click on the empty list clears the selection)
        #endif
    }
}

#if os(macOS)
private struct SelectionSurface: ViewModifier {
    let cards: SelectionFrames
    let enabled: Bool
    let shown: @MainActor () -> [String]
    let picked: @MainActor () -> Set<String>
    let pick: @MainActor (Set<String>) -> Void
    @State private var marquee = Marquee()

    func body(content: Content) -> some View {
        content
            .background(SelectionSurfaceView(cards: cards, marquee: marquee, enabled: enabled, shown: shown, picked: picked, pick: pick))
            .overlay(alignment: .topLeading) { MarqueeRect(marquee: marquee) }
            .coordinateSpace(.named(selectionSpace))
    }
}

@MainActor
@Observable
final class Marquee {
    var rect: CGRect?
}

/// Its own view, so drawing the rectangle draws nothing else again.
private struct MarqueeRect: View {
    let marquee: Marquee
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if let r = marquee.rect {
            let c = moreVar("color-heading", scheme)
            RoundedRectangle(cornerRadius: FoleviTokens.Radius.tiny, style: .circular)
                .fill(c.opacity(0.07))
                .strokeBorder(c.opacity(0.45), lineWidth: 1)
                .frame(width: r.width, height: r.height)
                .offset(x: r.minX, y: r.minY)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }
}

private struct SelectionSurfaceView: NSViewRepresentable {
    let cards: SelectionFrames
    let marquee: Marquee
    let enabled: Bool
    let shown: @MainActor () -> [String]
    let picked: @MainActor () -> Set<String>
    let pick: @MainActor (Set<String>) -> Void

    func makeNSView(context: Context) -> SelectionSurfaceNSView { SelectionSurfaceNSView() }

    func updateNSView(_ v: SelectionSurfaceNSView, context: Context) {
        v.cards = cards
        v.marquee = marquee
        v.enabled = enabled
        v.shown = shown
        v.picked = picked
        v.pick = pick
    }

    static func dismantleNSView(_ v: SelectionSurfaceNSView, coordinator: ()) { v.stop() }
}

final class SelectionSurfaceNSView: NSView {
    var cards: SelectionFrames?
    var marquee: Marquee?
    var enabled = true
    var shown: @MainActor () -> [String] = { [] }
    var picked: @MainActor () -> Set<String> = { [] }
    var pick: @MainActor (Set<String>) -> Void = { _ in }

    private var start: CGPoint?
    private var base: Set<String> = []
    private var additive = false
    private var moved = false
    private var last: NSEvent?
    private var timer: Timer?

    override var isFlipped: Bool { true }

    override func mouseDown(with event: NSEvent) {
        super.mouseDown(with: event)
        stop()
        additive = !event.modifierFlags.isDisjoint(with: [.command, .shift])
        base = additive ? picked() : []
        start = convert(event.locationInWindow, from: nil)
    }

    override func mouseDragged(with event: NSEvent) {
        guard enabled, let start else { return }
        last = event
        if !moved {
            let p = convert(event.locationInWindow, from: nil)
            guard hypot(p.x - start.x, p.y - start.y) >= ListSelection.dragThreshold else { return }
            moved = true
            // Held near an edge, the list keeps scrolling though the pointer is still.
            let t = Timer(timeInterval: 1 / 30, repeats: true) { [weak self] _ in MainActor.assumeIsolated { self?.follow() } }
            RunLoop.main.add(t, forMode: .common)
            timer = t
        }
        update()
    }

    override func mouseUp(with event: NSEvent) {
        guard start != nil else { return }
        // A plain click on empty space clears the selection.
        if !moved, !additive, !picked().isEmpty { pick([]) }
        stop()
    }

    private func follow() {
        guard let last, moved else { return }
        if autoscroll(with: last) { update() }
    }

    private func update() {
        guard let start, let last else { return }
        let r = ListSelection.rect(from: start, to: convert(last.locationInWindow, from: nil))
        marquee?.rect = r.intersection(bounds)
        let now = ListSelection.touched(by: r, frames: cards?.frames ?? [:], shown: shown(), base: base)
        // Most moves don't reach another card: the selection stays as it is.
        if now != picked() { pick(now) }
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        start = nil
        last = nil
        moved = false
        marquee?.rect = nil
    }
}
#endif
