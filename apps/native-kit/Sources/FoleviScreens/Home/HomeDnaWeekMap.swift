// Home's "Foli DNA · this week" on the Mac, iPhone and iPad (owner, 2026-11-29), as the web's (apps/web
// components/views/HomeBlocks.tsx DnaWeek, lib/graph/week.ts): a small Foli DNA map of the notes made, edited or
// linked in the last seven days and what they're connected to, at most 40 dots, the most linked notes on a quiet
// week. The same dots, shapes, lines and group washes as the Foli DNA page, laid out once by the web's force layout
// (lib/graph/layout.ts Simulation). It stays still, so Home scrolls over it: hovering a dot (a tap on a touch screen)
// lights it, its links and its name, and a click (a second tap) opens it.
import FoleviDesign
import FoleviEngine
import SwiftUI

// MARK: Style (the Foli DNA page's, shared with FoleviMac's GraphMath)

/// Foli DNA's dots: sizes, shapes, colours and group washes (lib/graph/layout.ts), the same numbers everywhere.
public enum DnaStyle {
    public static func radius(_ degree: Int, entity: Bool) -> CGFloat { min(entity ? 20 : 18, (entity ? 7 : 6) + sqrt(CGFloat(degree)) * 2.4) }
    public static func drawn(_ r: CGFloat, _ k: CGFloat) -> CGFloat { max(r, 4.5 / k) }

    /// A kind's shape around `c` with radius r (lib/graph/layout.ts shapePath), or nil for a circle.
    public static func shape(_ kind: String, _ r: CGFloat, at c: CGPoint) -> Path? {
        let spec: (Int, CGFloat, CGFloat)?
        switch kind {
        case "person": spec = (4, r * 1.2, -.pi / 2)
        case "project": spec = (4, r * 1.15, .pi / 4)
        case "organization": spec = (6, r * 1.1, 0)
        case "topic": spec = (3, r * 1.3, -.pi / 2)
        case "decision": spec = (5, r * 1.15, -.pi / 2)
        default: spec = nil
        }
        guard let (sides, rr, rot) = spec else { return nil }
        var p = Path()
        for i in 0..<sides {
            let a = rot + CGFloat(i) * 2 * .pi / CGFloat(sides)
            let pt = CGPoint(x: c.x + cos(a) * rr, y: c.y + sin(a) * rr)
            if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
        }
        p.closeSubpath()
        return p
    }

    /// A kind's colour (KIND_COLOR): notes stay neutral, each kind of entity takes an accent.
    public static func colorVar(_ kind: String) -> String {
        switch kind {
        case "person": "color-coral"
        case "project": "color-accent"
        case "organization": "color-moss"
        case "topic": "color-marigold"
        case "decision": "color-plum"
        default: "color-ink-muted"
        }
    }

    public static let clusterTints = ["color-accent", "color-moss", "color-marigold", "color-plum", "color-coral", "color-ink-muted"]

    /// A cluster's wash in map units: its notes' middle and the farthest of them plus a margin.
    public static func clusterCircle(_ pts: [CGPoint]) -> (center: CGPoint, r: CGFloat)? {
        guard pts.count >= 3 else { return nil }
        let cx = pts.map(\.x).reduce(0, +) / CGFloat(pts.count), cy = pts.map(\.y).reduce(0, +) / CGFloat(pts.count)
        return (CGPoint(x: cx, y: cy), (pts.map { hypot($0.x - cx, $0.y - cy) }.max() ?? 0) + 28)
    }

    /// A node's label on the map: at most 40 characters, cut with an ellipsis.
    public static func shortLabel(_ label: String) -> String {
        let l = label.isEmpty ? "Untitled" : label
        return l.count > 40 ? String(l.prefix(39)).trimmingCharacters(in: .whitespaces) + "…" : l
    }

    @MainActor
    static func color(_ name: String, _ scheme: ColorScheme) -> Color {
        (WebStyles.vars[name] ?? FoleviTokens.Chrome.surfaceSunken).resolve(scheme).color
    }
}

// MARK: Layout (lib/graph/layout.ts Simulation, the same steps)

public enum DnaLayout {
    /// FNV-1a over UTF-16 units, as the web's `hash`.
    static func hash(_ s: String) -> UInt32 {
        var h: UInt32 = 0x811c9dc5
        for u in s.utf16 {
            h ^= UInt32(u)
            h = h &* 0x01000193
        }
        return h
    }

    /// Where a node starts: a sunflower spiral by its place, nudged by its id (seedPosition).
    static func seed(_ id: String, _ i: Int) -> SIMD2<Double> {
        let angle = Double(i) * 2.399963 + Double(hash(id) % 360) * 0.0005
        let r = 18 * (Double(i) + 1).squareRoot()
        return SIMD2(cos(angle) * r, sin(angle) * r)
    }

    /// A settled layout of `ids` joined by `links` (at most 300 steps). Deterministic.
    public static func run(_ ids: [String], _ links: [(String, String)], linkDistance: Double = 70, repulsion: Double = 900) -> [String: SIMD2<Double>] {
        var index: [String: Int] = [:]
        for (i, id) in ids.enumerated() { index[id] = i }
        var p = ids.enumerated().map { seed($0.element, $0.offset) }
        var v = [SIMD2<Double>](repeating: .zero, count: ids.count)
        let springs = links.compactMap { l -> (Int, Int)? in
            guard let a = index[l.0], let b = index[l.1], a != b else { return nil }
            return (a, b)
        }
        var alpha = 1.0, ticks = 0
        while alpha >= 0.005, ticks < 300 {
            for i in 0..<p.count {
                for j in (i + 1)..<max(i + 1, p.count) {
                    var d = p[i] - p[j]
                    var d2 = d.x * d.x + d.y * d.y
                    if d2 < 0.01 {
                        let dx = Double((i * 7 + j * 13) % 11 - 5), dy = Double((i * 11 + j * 3) % 7 - 3)
                        d = SIMD2(dx == 0 ? 1 : dx, dy == 0 ? 1 : dy)
                        d2 = d.x * d.x + d.y * d.y
                    }
                    if d2 > 250_000 { continue }
                    let f = repulsion * alpha / d2
                    v[i] += d * f
                    v[j] -= d * f
                }
            }
            for (i, j) in springs {
                let d = p[j] - p[i]
                let len = (d.x * d.x + d.y * d.y).squareRoot()
                let f = ((len == 0 ? 0 : len) - linkDistance) / (len == 0 ? 1 : len) * 0.08 * alpha
                v[i] += d * f
                v[j] -= d * f
            }
            for i in 0..<p.count {
                v[i] -= p[i] * (0.01 * alpha)
                v[i] *= 0.6
                let speed = (v[i].x * v[i].x + v[i].y * v[i].y).squareRoot()
                if speed > 40 { v[i] = v[i] / speed * 40 }
                p[i] += v[i]
            }
            alpha *= 0.97
            ticks += 1
        }
        return Dictionary(uniqueKeysWithValues: zip(ids, p))
    }
}

// MARK: The week

public struct HomeDnaWeek: Hashable, Sendable {
    public static let cap = 40
    public var nodes: [GraphNode]
    public var edges: [GraphEdge]
    /// Links between notes made this week.
    public var count: Int
    /// Nothing happened this week: these are the most linked notes.
    public var quiet: Bool
    /// Where each dot sits (map units, laid out once).
    public var positions: [String: SIMD2<Double>]

    /// The notes made, edited or linked this week and what they link to, the best connected first, at most `cap`
    /// (lib/graph/week.ts dnaWeek, the same rule).
    public static func of(_ graph: GraphValue, now: Date, cap: Int = cap) -> HomeDnaWeek {
        let since = now.timeIntervalSince1970 * 1000 - 7 * 86_400_000
        let byId = Dictionary(graph.nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let isNote = { (id: String) in byId[id]?.kind == "note" }
        let known = graph.edges.filter { byId[$0.source] != nil && byId[$0.target] != nil && $0.source != $0.target }
        var degree: [String: Int] = [:]
        for e in known { degree[e.source, default: 0] += 1; degree[e.target, default: 0] += 1 }
        let byDegree = { (a: String, b: String) -> Bool in (degree[a] ?? 0) != (degree[b] ?? 0) ? (degree[a] ?? 0) > (degree[b] ?? 0) : a < b }

        let newLinks = known.filter { ($0.createdAt ?? 0) >= since }
        let count = newLinks.filter { isNote($0.source) && isNote($0.target) }.count
        var active = Set<String>()
        for n in graph.nodes where n.kind == "note" && max(n.createdAt ?? 0, n.updatedAt ?? 0) >= since { active.insert(n.id) }
        for e in newLinks { for id in [e.source, e.target] where isNote(id) { active.insert(id) } }

        let quiet = active.isEmpty
        let core = quiet
            ? Array(graph.nodes.filter { $0.kind == "note" && (degree[$0.id] ?? 0) > 0 }.map(\.id).sorted(by: byDegree).prefix(max(1, cap / 4)))
            : active.sorted(by: byDegree)
        var keep = Set<String>()
        for id in core where keep.count < cap { keep.insert(id) }
        var around = Set<String>()
        for e in known {
            if keep.contains(e.source), !keep.contains(e.target) { around.insert(e.target) } else if keep.contains(e.target), !keep.contains(e.source) { around.insert(e.source) }
        }
        for id in around.sorted(by: byDegree) where keep.count < cap { keep.insert(id) }

        let nodes = graph.nodes.filter { keep.contains($0.id) }
        let edges = known.filter { keep.contains($0.source) && keep.contains($0.target) }
        let positions = DnaLayout.run(nodes.map(\.id), edges.map { ($0.source, $0.target) })
        return HomeDnaWeek(nodes: nodes, edges: edges, count: count, quiet: quiet, positions: positions)
    }

    /// The line under the map.
    public var line: String {
        if count > 0 { return "\(count) new \(count == 1 ? "link" : "links") between your notes this week" }
        return quiet ? "No new links this week: your most linked notes" : "No new links this week: the notes you worked on and what they link to"
    }

    /// The node `id` and the nodes it's linked with.
    public func near(_ id: String) -> Set<String> {
        var out: Set<String> = [id]
        for e in edges { if e.source == id { out.insert(e.target) } else if e.target == id { out.insert(e.source) } }
        return out
    }

    /// The map's fit in a box of `size` (fitTransform, padding 24): scale, then offset.
    public func fit(_ size: CGSize, padding: CGFloat = 24) -> (k: CGFloat, x: CGFloat, y: CGFloat) {
        var pts = positions.values.map { CGPoint(x: $0.x, y: $0.y) }
        for c in washes() { pts += [CGPoint(x: c.center.x - c.r, y: c.center.y - c.r), CGPoint(x: c.center.x + c.r, y: c.center.y + c.r)] }
        guard let minX = pts.map(\.x).min(), let maxX = pts.map(\.x).max(), let minY = pts.map(\.y).min(), let maxY = pts.map(\.y).max(), size.width > 0, size.height > 0 else { return (1, size.width / 2, size.height / 2) }
        let w = max(1, maxX - minX + 40), h = max(1, maxY - minY + 40)
        let k = min(4, max(0.15, min((size.width - padding * 2) / w, (size.height - padding * 2) / h, 1.6)))
        return (k, size.width / 2 - (minX + maxX) / 2 * k, size.height / 2 - (minY + maxY) / 2 * k)
    }

    /// The groups' washes: each cluster (the engine's) with three or more dots here.
    public func washes() -> [(id: Int, center: CGPoint, r: CGFloat)] {
        var members: [Int: [CGPoint]] = [:]
        for n in nodes {
            guard let c = n.cluster, let p = positions[n.id] else { continue }
            members[c, default: []].append(CGPoint(x: p.x, y: p.y))
        }
        return members.keys.sorted().prefix(12).compactMap { id in DnaStyle.clusterCircle(members[id] ?? []).map { (id, $0.center, $0.r) } }
    }

    /// The dot at `point` (screen space, the map fitted to `size`), the front-most one.
    public func node(at point: CGPoint, in size: CGSize) -> String? {
        let t = fit(size)
        var degree: [String: Int] = [:]
        for e in edges { degree[e.source, default: 0] += 1; degree[e.target, default: 0] += 1 }
        for n in nodes.reversed() {
            guard let p = positions[n.id] else { continue }
            let c = CGPoint(x: p.x * t.k + t.x, y: p.y * t.k + t.y)
            let r = max(DnaStyle.drawn(DnaStyle.radius(degree[n.id] ?? 0, entity: n.kind != "note"), t.k) * t.k, 12)
            if hypot(point.x - c.x, point.y - c.y) <= r { return n.id }
        }
        return nil
    }
}
