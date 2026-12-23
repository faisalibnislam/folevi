// The selection rectangle drawn on the empty space around cards (web views/useCardSelection.ts): which cards it takes.
import CoreGraphics

public extension ListSelection {
    /// The pointer moves this far before a press on empty space draws a rectangle.
    static let dragThreshold: CGFloat = 4

    /// The rectangle between where the drag started and where it is.
    static func rect(from a: CGPoint, to b: CGPoint) -> CGRect {
        CGRect(x: min(a.x, b.x), y: min(a.y, b.y), width: abs(b.x - a.x), height: abs(b.y - a.y))
    }

    /// `base` (what was picked before, with ⌘ or ⇧ held) and every shown card the rectangle touches.
    static func touched(by rect: CGRect, frames: [String: CGRect], shown: [String], base: Set<String> = []) -> Set<String> {
        var out = base
        for id in shown {
            guard let f = frames[id] else { continue }
            if f.maxX >= rect.minX, f.minX <= rect.maxX, f.maxY >= rect.minY, f.minY <= rect.maxY { out.insert(id) }
        }
        return out
    }
}
