// Foli DNA, route /graph (apps/web/src/components/views/GraphView.tsx as Folevi for Mac and iPad shows it): the
// space's notes and the links between them, and where the plan has them, people, projects, organizations, topics
// and decisions. Positions come from the bridge's `graph` view, laid out by the web's own force layout
// (lib/graph/layout.ts), and clusters, bridges, suggested links and saved views come with it (revision 28), so the
// picture is the web's. Filters, the view around one note (`/graph?note=<id>&depth=2`), time and export follow
// lib/graph/analysis.ts (DnaMath here, the same rules). Pan by dragging, zoom with the wheel or a pinch, drag a
// node to pin it (double-click unpins), Shift-click or Select mode picks notes, arrow keys move between nodes,
// Return opens a note or shows an entity's notes, + and - zoom, 0 fits. The List view shows the same map as text.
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

// MARK: - Settings (the web's DnaSettings, the same JSON so saved views read the same everywhere)

struct DnaFilter: Codable, Equatable {
    var folders: [String]?
    var tags: [String]?
    var editedSince: Double?
    var linksOnly: Bool?
    var hideOrphans: Bool?
    /// Leaves out Foli AI's weaker lines between notes (similar, related, refers to); contradicts and replaces stay.
    var hideAiLines: Bool?
}

struct DnaSettings: Codable, Equatable {
    /// A fresh map is calmer: unlinked notes and Foli AI's weaker lines start hidden (the Show menu brings them back).
    var filter = DnaFilter(hideOrphans: true, hideAiLines: true)
    var kinds: [String]?
    var colorBy = "kind"
    var arrows = false
    var clusters = true
    var spacing = 1.0
    var pull = 1.0
    var center: String?
    var depth = 1.0

    init() {}

    init(from decoder: any Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        filter = (try? c.decodeIfPresent(DnaFilter.self, forKey: .filter)) ?? DnaFilter()
        kinds = try? c.decodeIfPresent([String].self, forKey: .kinds)
        let by = (try? c.decodeIfPresent(String.self, forKey: .colorBy)) ?? "kind"
        colorBy = ["kind", "folder", "tag"].contains(by) ? by : "kind"
        arrows = (try? c.decodeIfPresent(Bool.self, forKey: .arrows)) ?? false
        clusters = (try? c.decodeIfPresent(Bool.self, forKey: .clusters)) ?? true
        spacing = min(2, max(0.5, (try? c.decodeIfPresent(Double.self, forKey: .spacing)) ?? 1))
        pull = min(3, max(0.25, (try? c.decodeIfPresent(Double.self, forKey: .pull)) ?? 1))
        center = try? c.decodeIfPresent(String.self, forKey: .center)
        depth = min(3, max(1, (try? c.decodeIfPresent(Double.self, forKey: .depth)) ?? 1))
    }

    static func read(_ json: String) -> DnaSettings? { json.data(using: .utf8).flatMap { try? JSONDecoder().decode(DnaSettings.self, from: $0) } }
    var json: String { (try? JSONEncoder().encode(self)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}" }
}

// MARK: - Model

@MainActor
@Observable
final class GraphModel {
    let client: EngineClient
    let feedback: ScreenFeedback
    let session: ValueStore<SessionValue>
    let folderTree: ValueStore<FoldersTreeValue>
    private(set) var store: ValueStore<GraphValue>
    var settings: DnaSettings { didSet { settingsChanged(from: oldValue) } }
    var query = ""
    var list = UserDefaults.standard.string(forKey: "folevi.graph.view") == "list" { didSet { UserDefaults.standard.set(list ? "list" : "graph", forKey: "folevi.graph.view") } }
    var insights = UserDefaults.standard.bool(forKey: "folevi.dna.insights") { didSet { UserDefaults.standard.set(insights, forKey: "folevi.dna.insights") } }
    var focusMode = UserDefaults.standard.bool(forKey: "folevi.dna.focus") { didSet { UserDefaults.standard.set(focusMode, forKey: "folevi.dna.focus") } }
    var sinceWeek = false
    /// The time-lapse: its bar shows while `playAt` is set; `playing` runs it (paused, it holds the date).
    var playAt: Double?
    var playing = false
    var layoutOpen = false
    var selecting = false
    var picked: Set<String> = []
    var pins: [String: CGPoint] { didSet { savePins() } }
    /// A node the canvas glides to (search's Return, a hub in Insights).
    var glideTo: String?
    /// The node whose panel is open (why it's connected, in words).
    var panel: String?
    /// On the map around a note: the neighbours whose own connections show too.
    var expanded: Set<String> = []
    /// The Key, open until it's folded; the first-time tips, until they're seen (both remembered on this device).
    var legendOpen = UserDefaults.standard.object(forKey: "folevi.dna.key") as? Bool ?? true { didSet { UserDefaults.standard.set(legendOpen, forKey: "folevi.dna.key") } }
    var tourDone = UserDefaults.standard.bool(forKey: "folevi.dna.tourDone") { didSet { UserDefaults.standard.set(tourDone, forKey: "folevi.dna.tourDone") } }
    var tourStep = 0
    /// Opened from a route (`?note=`, `?depth=`, `?view=`).
    private var routeCenter: String?
    private var routeDepth: Int?
    private var appliedView: String?
    let weekAgo = Date().timeIntervalSince1970 * 1000 - 7 * 86_400_000

    init(client: EngineClient, feedback: ScreenFeedback) {
        self.client = client
        self.feedback = feedback
        session = client.watch(.session, snapshotKey: "session.\(client.place)")
        folderTree = client.watch(.foldersTree())
        let saved = UserDefaults.standard.string(forKey: "folevi.dna.settings.\(client.place)").flatMap(DnaSettings.read) ?? DnaSettings()
        settings = saved
        pins = Self.readPins("folevi.dna.pins.\(client.place)")
        store = client.watch(Self.args(saved, center: saved.center))
        watched = saved.center
    }

    /// The center goes along, so the note (and what it links to) is in the map however long ago it was edited:
    /// it was left out, and the map around it showed nothing.
    private static func args(_ s: DnaSettings, center: String?) -> Views.Graph {
        let kinds = s.kinds.flatMap { $0.isEmpty || $0.count == GraphMath.entityKinds.count ? nil : $0 }
        return .graph(kinds: kinds, spacing: s.spacing == 1 ? nil : s.spacing, pull: s.pull == 1 ? nil : s.pull, center: center)
    }

    @ObservationIgnored private var watched: String?
    private func rewatch() {
        guard watched != center else { return }
        watched = center
        store = client.watch(Self.args(settings, center: center))
    }

    private func settingsChanged(from old: DnaSettings) {
        UserDefaults.standard.set(settings.json, forKey: "folevi.dna.settings.\(client.place)")
        if old.kinds != settings.kinds || old.spacing != settings.spacing || old.pull != settings.pull {
            watched = center
            store = client.watch(Self.args(settings, center: center))
        } else { rewatch() }
    }

    private static func readPins(_ key: String) -> [String: CGPoint] {
        guard let raw = UserDefaults.standard.dictionary(forKey: key) as? [String: [Double]] else { return [:] }
        return raw.compactMapValues { $0.count == 2 ? CGPoint(x: $0[0], y: $0[1]) : nil }
    }

    private func savePins() {
        UserDefaults.standard.set(pins.mapValues { [Double($0.x), Double($0.y)] }, forKey: "folevi.dna.pins.\(client.place)")
    }

    /// The graph is part of what this place offers.
    var available: Bool { session.value?.capabilities.graph ?? true }
    var value: GraphValue? { store.value }
    var kinds: [String] { settings.kinds.flatMap { $0.isEmpty ? nil : $0 } ?? GraphMath.entityKinds }
    var center: String? { routeCenter ?? settings.center }
    var depth: Int { routeDepth ?? Int(settings.depth) }

    /// The route's query: the note to center on, how far out, a saved view to apply.
    func apply(path: String) {
        let q = URLComponents(string: "https://x\(path)")?.queryItems ?? []
        let next = q.first { $0.name == "note" }?.value
        if next != routeCenter {
            expanded = []
            panel = nil
        }
        routeCenter = next
        routeDepth = q.first { $0.name == "depth" }?.value.flatMap(Int.init).map { min(3, max(1, $0)) }
        if let view = q.first(where: { $0.name == "view" })?.value, view != appliedView, let v = value?.views.first(where: { $0.id == view }), let s = DnaSettings.read(v.settings) {
            appliedView = view
            settings = s
        }
        rewatch()
    }

    func showEverything() {
        routeCenter = nil
        routeDepth = nil
        settings.center = nil
        expanded = []
        panel = nil
        rewatch()
    }

    func toggleExpanded(_ id: String) {
        var next = effectiveExpanded
        if next.contains(id) { next.remove(id) } else { next.insert(id) }
        expanded = next
        routeDepth = 1
    }

    /// Foli AI's finds are on (not links only).
    var ai: Bool { settings.filter.linksOnly != true }

    @ObservationIgnored private var indexCache: (key: Int, ix: DnaAround.Index)?
    /// Who is joined to whom in the whole map, and why (for the map around a note and the panel).
    var index: DnaAround.Index {
        guard let v = value else { return DnaAround.index([], []) }
        var h = Hasher()
        h.combine(v)
        h.combine(ai)
        let key = h.finalize()
        if let c = indexCache, c.key == key { return c.ix }
        let ix = DnaAround.index(v.nodes, ai ? v.edges : v.edges.filter { $0.kind == "link" }, suggested: ai ? v.suggested : [])
        indexCache = (key, ix)
        return ix
    }

    var names: DnaNames {
        let tags = Dictionary(value?.tags.map { ($0.id, $0.name) } ?? [], uniquingKeysWith: { a, _ in a })
        let folders = Dictionary(value?.folders.map { ($0.id, $0.name) } ?? [], uniquingKeysWith: { a, _ in a })
        return DnaNames(tag: { tags[$0] }, folder: { folders[$0] })
    }

    /// `?depth=2` or more (older links, saved views): the neighbours' own connections show too, until changed.
    private var effectiveExpanded: Set<String> {
        guard expanded.isEmpty, depth >= 2, let c = center else { return expanded }
        return Set(DnaAround.connections(index, c, ai: ai).filter { index.byId[$0.id]?.kind == "note" }.prefix(12).map(\.id))
    }
    var expandedNow: Set<String> { effectiveExpanded }

    @ObservationIgnored private var aroundCache: (key: Int, map: DnaAround.Map?)?
    /// The map around the center note: it, its connections one hop out, the expanded ones' too, each line saying why.
    var around: DnaAround.Map? {
        guard let c = center, value != nil else { return nil }
        let ex = effectiveExpanded
        var h = Hasher()
        h.combine(c)
        h.combine(ex)
        h.combine(value)
        h.combine(ai)
        let key = h.finalize()
        if let a = aroundCache, a.key == key { return a.map }
        let m = DnaAround.map(index, center: c, expanded: ex, ai: ai, names: names)
        aroundCache = (key, m)
        return m
    }

    func setDepth(_ d: Int) {
        routeDepth = d
        settings.depth = Double(d)
    }

    func center(on id: String) {
        if routeCenter != id {
            expanded = []
            panel = nil
        }
        routeCenter = id
        rewatch()
    }

    // The map as it's shown: around the center note when there is one (the whole map, not the filters: a filter
    // hid the note itself and the map was empty), else filtered.
    var shown: (nodes: [GraphNode], edges: [GraphEdge]) {
        guard let v = value else { return ([], []) }
        if center != nil { return around.map { ($0.nodes, $0.edges) } ?? ([], []) }
        return DnaMath.filter(v.nodes, v.edges, settings.filter)
    }

    var matches: Set<String> { GraphMath.match(shown.nodes, query) }

    /// What the floating card over the map shows: a picked node's panel, Insights (around a note too), or the
    /// centre note's connections.
    var side: DnaSide? { DnaSide.of(centred: center != nil && around != nil, insights: insights, panel: panel.flatMap { index.byId[$0] != nil ? $0 : nil }) }

    func link(_ s: GraphSuggestion) {
        Task {
            do {
                _ = try await client.command(.graphLink(noteId: s.source, targetId: s.target))
                feedback.toast(ScreenToast("Linked", tone: .success))
            } catch { feedback.toast(ScreenToast(error.localizedDescription, tone: .error)) }
        }
    }

    func saveView(_ name: String) {
        var s = settings
        s.center = center
        s.depth = Double(depth)
        let json = s.json
        Task {
            do {
                _ = try await client.command(.graphSaveView(name: name, settings: json))
                feedback.toast(ScreenToast("Saved “\(name)”", tone: .success))
            } catch { feedback.toast(ScreenToast(error.localizedDescription, tone: .error)) }
        }
    }

    func removeView(_ v: GraphSavedView) {
        Task {
            _ = try? await client.command(.graphRemoveView(id: v.id))
            feedback.toast(ScreenToast("Removed “\(v.name)”"))
        }
    }

    func star(_ ids: [String]) {
        Task { _ = try? await client.command(.noteStar(ids: ids, starred: true)) }
    }

    func move(_ ids: [String], to folder: String?) {
        Task { _ = try? await client.command(.noteMove(ids: ids, folderId: folder)) }
    }

    func tag(_ ids: [String], tagId: String, name: String) {
        let notes = ids.compactMap { id in value?.nodes.first { $0.id == id } }.map { GraphTagNote(id: $0.id, tagIds: $0.tagIds) }
        Task {
            do {
                let r = try await client.command(.graphTag(notes: notes, tagId: tagId))
                feedback.toast(ScreenToast(r.tagged == 1 ? "Tagged 1 note #\(name)" : "Tagged \(r.tagged) notes #\(name)"))
            } catch { feedback.toast(ScreenToast(error.localizedDescription, tone: .error)) }
        }
    }
}

// MARK: - Maths

/// The web's graph maths (lib/graph/layout.ts), the same numbers.
enum GraphMath {
    static let entityKinds = ["person", "project", "organization", "topic", "decision"]
    static let filterLabel = ["person": "People", "project": "Projects", "organization": "Organizations", "topic": "Topics", "decision": "Decisions"]
    static let kindLabel = ["note": "Note", "person": "Person", "project": "Project", "organization": "Organization", "topic": "Topic", "decision": "Decision"]
    static let edgeLabel = ["link": "Linked", "mention": "Mentions", "similar": "Similar", "related": "Related", "references": "Refers to", "contradicts": "Contradicts", "supersedes": "Replaces"]
    static let minZoom: CGFloat = 0.15, maxZoom: CGFloat = 4
    static let alwaysLabelled = 12
    /// Past this many nodes the map draws less (labels for hubs only): it stays smooth (GraphView.tsx LARGE_GRAPH).
    static let large = 400

    struct Transform: Equatable { var x: CGFloat, y: CGFloat, k: CGFloat }

    static func clamp(_ k: CGFloat) -> CGFloat { min(maxZoom, max(minZoom, k)) }

    static func fit(_ points: [CGPoint], _ size: CGSize, padding: CGFloat = 36) -> Transform {
        guard let minX = points.map(\.x).min(), let maxX = points.map(\.x).max(), let minY = points.map(\.y).min(), let maxY = points.map(\.y).max(), size.width > 0, size.height > 0 else {
            return Transform(x: size.width / 2, y: size.height / 2, k: 1)
        }
        let b = (minX: minX - 20, minY: minY - 20, maxX: maxX + 20, maxY: maxY + 20)
        let w = max(1, b.maxX - b.minX), h = max(1, b.maxY - b.minY)
        let k = clamp(min((size.width - padding * 2) / w, (size.height - padding * 2) / h, 1.6))
        return Transform(x: size.width / 2 - (b.minX + b.maxX) / 2 * k, y: size.height / 2 - (b.minY + b.maxY) / 2 * k, k: k)
    }

    static func fit(_ nodes: [GraphNode], _ size: CGSize, padding: CGFloat = 36) -> Transform {
        fit(nodes.map { CGPoint(x: $0.x, y: $0.y) }, size, padding: padding)
    }

    /// A node's label on the map: at most 40 characters, cut with an ellipsis.
    static func shortLabel(_ label: String) -> String { DnaStyle.shortLabel(label) }

    /// A cluster's wash in map units: its notes' middle and the farthest of them plus a margin (drawn the same way).
    static func clusterCircle(_ pts: [CGPoint]) -> (center: CGPoint, r: CGFloat)? { DnaStyle.clusterCircle(pts) }

    /// What the map fits to: every node, plus each cluster's wash and the room for its name above it (before, the
    /// washes and names ran under the filter bar).
    static func extent(_ points: [CGPoint], clusters: [[CGPoint]]) -> [CGPoint] {
        var out = points
        for pts in clusters {
            guard let (c, r) = clusterCircle(pts) else { continue }
            out += [CGPoint(x: c.x - r, y: c.y - r - 22), CGPoint(x: c.x + r, y: c.y + r)]
        }
        return out
    }

    /// Which nodes get a label: the ones that must (`always`: the one in the middle, what's searched for, what's
    /// near the pointer) and then, best-connected first, every other one whose label has room: it doesn't cover a
    /// placed label or another node. Before, only the 12 best-connected were labelled and most notes were bare dots.
    /// `preferred` (the hubs) may sit beside another dot, `bounds` keeps the rest inside the map, and `blocked` is
    /// room already taken (the clusters' names).
    static func labelPlan(_ order: [String], always: Set<String>, preferred: Set<String> = [], bounds: CGRect? = nil, blocked: [CGRect] = [], center: (String) -> CGPoint?, radius: (String) -> CGFloat, width: (String) -> CGFloat, limit: Int = .max) -> Set<String> {
        let height: CGFloat = 14
        func rect(_ id: String) -> CGRect? {
            guard let c = center(id) else { return nil }
            let w = width(id), r = radius(id)
            return CGRect(x: c.x - w / 2, y: c.y + r + 12 - height + 2, width: w, height: height)
        }
        var discs: [(CGPoint, CGFloat, String)] = []
        for id in order { if let c = center(id) { discs.append((c, radius(id), id)) } }
        var placed: [CGRect] = blocked
        var out = Set<String>()
        let first = order.filter { always.contains($0) }, rest = order.filter { !always.contains($0) }
        for id in first { if let r = rect(id) { placed.append(r); out.insert(id) } }
        for id in rest where out.count < limit {
            guard let r = rect(id) else { continue }
            let room = r.insetBy(dx: -3, dy: -1)
            if let bounds, !bounds.contains(r) { continue }
            if placed.contains(where: { $0.intersects(room) }) { continue }
            if !preferred.contains(id), discs.contains(where: { $0.2 != id && room.insetBy(dx: -$0.1, dy: -$0.1).contains($0.0) }) { continue }
            placed.append(r)
            out.insert(id)
        }
        return out
    }

    /// The bridges worth marking on this map: a node the engine called a bridge, still joined by lines on screen to
    /// at least two notes, one of them in another cluster. (Its links to hidden people and topics don't count: they
    /// made rings on notes that looked unlinked.)
    static func shownBridges(_ nodes: [GraphNode], _ edges: [GraphEdge]) -> Set<String> {
        let cluster = Dictionary(nodes.map { ($0.id, $0.cluster) }, uniquingKeysWith: { a, _ in a })
        var out = Set<String>()
        for n in nodes where n.bridge {
            let near = neighbours(edges, n.id).filter { cluster[$0] != nil }
            guard near.count >= 2 else { continue }
            if near.contains(where: { cluster[$0] != n.cluster }) { out.insert(n.id) }
        }
        return out
    }

    static func zoom(_ t: Transform, _ factor: CGFloat, around p: CGPoint) -> Transform {
        let k = clamp(t.k * factor), f = k / t.k
        return Transform(x: p.x - (p.x - t.x) * f, y: p.y - (p.y - t.y) * f, k: k)
    }

    static func screen(_ t: Transform, _ p: CGPoint) -> CGPoint { CGPoint(x: p.x * t.k + t.x, y: p.y * t.k + t.y) }
    static func world(_ t: Transform, _ p: CGPoint) -> CGPoint { CGPoint(x: (p.x - t.x) / t.k, y: (p.y - t.y) / t.k) }
    static func radius(_ degree: Int, entity: Bool) -> CGFloat { DnaStyle.radius(degree, entity: entity) }
    static func drawn(_ r: CGFloat, _ k: CGFloat) -> CGFloat { DnaStyle.drawn(r, k) }

    static func degrees(_ edges: [GraphEdge]) -> [String: Int] {
        var out: [String: Int] = [:]
        for e in edges { out[e.source, default: 0] += 1; out[e.target, default: 0] += 1 }
        return out
    }

    static func top(_ nodes: [GraphNode], _ deg: [String: Int], count: Int = alwaysLabelled) -> Set<String> {
        Set(nodes.filter { (deg[$0.id] ?? 0) > 0 }.sorted { (deg[$0.id] ?? 0) != (deg[$1.id] ?? 0) ? (deg[$0.id] ?? 0) > (deg[$1.id] ?? 0) : $0.id < $1.id }.prefix(count).map(\.id))
    }

    static func neighbours(_ edges: [GraphEdge], _ id: String) -> Set<String> {
        var out = Set<String>()
        for e in edges { if e.source == id { out.insert(e.target) } else if e.target == id { out.insert(e.source) } }
        return out
    }

    static func fold(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil).split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }

    static func match(_ nodes: [GraphNode], _ query: String) -> Set<String> {
        let words = fold(query).split(separator: " ").map(String.init)
        guard !words.isEmpty else { return [] }
        return Set(nodes.filter { n in let l = fold(n.label); return words.allSatisfy { l.contains($0) } }.map(\.id))
    }

    /// A kind's shape around (0, 0) with radius r (lib/graph/layout.ts shapePath), or nil for a circle.
    static func shape(_ kind: String, _ r: CGFloat, at c: CGPoint) -> Path? { DnaStyle.shape(kind, r, at: c) }

    static func colorVar(_ kind: String) -> String { DnaStyle.colorVar(kind) }

    static let clusterTints = DnaStyle.clusterTints

    /// A tag's colour name as a colour (WebSidebar's).
    @MainActor
    static func tagColor(_ id: String?, _ scheme: ColorScheme) -> Color {
        guard let id, id != "muted" else { return moreVar("color-ink-muted", scheme) }
        return moreVar("color-\(id)", scheme)
    }
}

/// Foli DNA's analysis (lib/graph/analysis.ts), the same rules.
enum DnaMath {
    static func filter(_ nodes: [GraphNode], _ edges: [GraphEdge], _ f: DnaFilter) -> (nodes: [GraphNode], edges: [GraphEdge]) {
        let folders: Set<String>? = (f.folders ?? []).isEmpty ? nil : Set(f.folders!)
        let tags: Set<String>? = (f.tags ?? []).isEmpty ? nil : Set(f.tags!)
        let byId = Dictionary(nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let notes = Set(nodes.filter { n in
            guard n.kind == "note" else { return false }
            if let folders, !(n.folderId.map(folders.contains) ?? false) { return false }
            if let tags, !n.tagIds.contains(where: tags.contains) { return false }
            if let since = f.editedSince, (n.updatedAt ?? 0) < since { return false }
            return true
        }.map(\.id))
        var kept = edges.filter { e in (f.linksOnly != true || e.kind == "link") && !(f.hideAiLines == true && isWeakAiLine(e)) && (notes.contains(e.source) || notes.contains(e.target)) }
        var ids = notes
        if f.linksOnly != true {
            for e in kept {
                for (a, b) in [(e.source, e.target), (e.target, e.source)] where notes.contains(a) && !notes.contains(b) {
                    if let o = byId[b], o.kind != "note" { ids.insert(b) }
                }
            }
        }
        kept = kept.filter { ids.contains($0.source) && ids.contains($0.target) }
        if f.hideOrphans == true {
            let deg = GraphMath.degrees(kept)
            ids = ids.filter { (deg[$0] ?? 0) > 0 }
            kept = kept.filter { ids.contains($0.source) && ids.contains($0.target) }
        }
        return (nodes.filter { ids.contains($0.id) }, kept)
    }

    /// How many notes these filters would show if unlinked notes weren't hidden (0: they aren't, or nothing matches).
    static func hiddenUnlinked(_ nodes: [GraphNode], _ edges: [GraphEdge], _ f: DnaFilter) -> Int {
        guard f.hideOrphans == true else { return 0 }
        var open = f
        open.hideOrphans = false
        return filter(nodes, edges, open).nodes.filter { $0.kind == "note" }.count - filter(nodes, edges, f).nodes.filter { $0.kind == "note" }.count
    }

    /// Where a search goes: a title that starts with what was typed, then the most connected, then by name.
    static func best(_ nodes: [GraphNode], _ edges: [GraphEdge], matches: Set<String>, query: String) -> String? {
        let deg = GraphMath.degrees(edges), q = GraphMath.fold(query)
        func rank(_ n: GraphNode) -> (Int, Int) { (GraphMath.fold(n.label).hasPrefix(q) ? 0 : 1, -(deg[n.id] ?? 0)) }
        return nodes.filter { matches.contains($0.id) }.min { a, b in
            let x = rank(a), y = rank(b)
            return x == y ? a.label.localizedCompare(b.label) == .orderedAscending : x < y
        }?.id
    }

    /// Foli AI's lines between notes that `hideAiLines` leaves out.
    static func isWeakAiLine(_ e: GraphEdge) -> Bool { e.inferred && ["similar", "related", "references"].contains(e.kind) }

    /// How many labels the map may show at a zoom (beyond those that must): fewer zoomed out.
    static func labelBudget(_ k: CGFloat, _ count: Int) -> Int {
        if k < 0.45 { return min(count, 12) }
        if k < 0.8 { return min(count, 30) }
        return count
    }

    static func steps(_ edges: [GraphEdge], from: String, depth: Int) -> [String: Int] {
        var adj: [String: Set<String>] = [:]
        for e in edges where e.source != e.target { adj[e.source, default: []].insert(e.target); adj[e.target, default: []].insert(e.source) }
        var out = [from: 0]
        var ring = [from]
        var d = 1
        while d <= depth, !ring.isEmpty {
            var next: [String] = []
            for id in ring { for n in adj[id] ?? [] where out[n] == nil { out[n] = d; next.append(n) } }
            ring = next
            d += 1
        }
        return out
    }

    static func local(_ nodes: [GraphNode], _ edges: [GraphEdge], center: String, depth: Int) -> (nodes: [GraphNode], edges: [GraphEdge]) {
        guard nodes.contains(where: { $0.id == center }) else { return ([], []) }
        let near = steps(edges, from: center, depth: min(3, max(1, depth)))
        return (nodes.filter { near[$0.id] != nil }, edges.filter { near[$0.source] != nil && near[$0.target] != nil })
    }

    static func within(_ edges: [GraphEdge], _ id: String, _ n: Int = 2) -> Set<String> { Set(steps(edges, from: id, depth: n).keys) }

    static func orphans(_ nodes: [GraphNode], _ edges: [GraphEdge]) -> [GraphNode] {
        let deg = GraphMath.degrees(edges)
        return nodes.filter { $0.kind == "note" && (deg[$0.id] ?? 0) == 0 }.sorted { $0.label.localizedCompare($1.label) == .orderedAscending }
    }

    static func hubs(_ nodes: [GraphNode], _ edges: [GraphEdge], count: Int = 10) -> [(GraphNode, Int)] {
        let deg = GraphMath.degrees(edges)
        var ranked: [(GraphNode, Int)] = []
        for n in nodes {
            let d = deg[n.id] ?? 0
            if d > 0 { ranked.append((n, d)) }
        }
        ranked.sort { (a: (GraphNode, Int), b: (GraphNode, Int)) -> Bool in
            if a.1 != b.1 { return a.1 > b.1 }
            return a.0.label.localizedCompare(b.0.label) == .orderedAscending
        }
        return Array(ranked.prefix(count))
    }

    /// Notes made by `at` and the links made by then (other nodes follow their notes).
    static func asOf(_ nodes: [GraphNode], _ edges: [GraphEdge], _ at: Double) -> Set<String> {
        let notes = Set(nodes.filter { $0.kind == "note" && ($0.createdAt ?? 0) <= at }.map(\.id))
        var ids = notes
        let byId = Dictionary(nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        for e in edges where (e.kind != "link" || (e.createdAt ?? 0) <= at) && (notes.contains(e.source) || notes.contains(e.target)) {
            for id in [e.source, e.target] where byId[id]?.kind != "note" { ids.insert(id) }
        }
        return ids
    }

    static func span(_ nodes: [GraphNode]) -> (start: Double, end: Double)? {
        let t = nodes.filter { $0.kind == "note" }.compactMap(\.createdAt)
        guard let a = t.min(), let b = t.max() else { return nil }
        return (a, b)
    }

    static func newSince(_ nodes: [GraphNode], _ edges: [GraphEdge], _ since: Double) -> Set<String> {
        var out = Set(nodes.filter { $0.kind == "note" && ($0.createdAt ?? 0) >= since }.map(\.id))
        for e in edges where e.kind == "link" && (e.createdAt ?? 0) >= since { out.insert(e.source); out.insert(e.target) }
        return out
    }

    static func markdown(_ nodes: [GraphNode], _ edges: [GraphEdge], title: String) -> String {
        let words = ["link": "links to", "mention": "mentions", "similar": "is similar to", "related": "is related to", "references": "refers to", "contradicts": "contradicts", "supersedes": "replaces"]
        let byId = Dictionary(nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        func name(_ n: GraphNode) -> String { n.kind == "note" ? "[[\(n.label.isEmpty ? "Untitled" : n.label)]]" : "\(n.label) (\(n.kind))" }
        var lines = ["# \(title)", ""]
        for n in nodes.sorted(by: { ($0.kind != "note") != ($1.kind != "note") ? $0.kind == "note" : $0.label.localizedCompare($1.label) == .orderedAscending }) {
            lines.append("- \(name(n))")
            for e in edges {
                let other = e.source == n.id ? byId[e.target] : (e.target == n.id && e.kind != "link" && e.kind != "mention" ? byId[e.source] : nil)
                if let other { lines.append("  - \(words[e.kind] ?? "is joined to") \(name(other))") }
            }
        }
        return lines.joined(separator: "\n") + "\n"
    }

    static func svg(_ nodes: [GraphNode], _ edges: [GraphEdge], at: (String) -> CGPoint?, labelled: Set<String>, deg: [String: Int]) -> String {
        let pts = nodes.compactMap { at($0.id) }
        let minX = (pts.map(\.x).min() ?? 0) - 60, minY = (pts.map(\.y).min() ?? 0) - 60
        let maxX = (pts.map(\.x).max() ?? 0) + 60, maxY = (pts.map(\.y).max() ?? 0) + 60
        let colors = ["note": "#8a8a8a", "person": "#e5735b", "project": "#3b82f6", "organization": "#5d8a5e", "topic": "#d9a43a", "decision": "#8c5fa8"]
        func esc(_ s: String) -> String { s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;") }
        func f(_ v: CGFloat) -> String { String(format: "%.1f", Double(v)) }
        var out = ["<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"\(f(minX)) \(f(minY)) \(f(maxX - minX)) \(f(maxY - minY))\" width=\"\(Int(maxX - minX))\" height=\"\(Int(maxY - minY))\">", "<rect x=\"\(f(minX))\" y=\"\(f(minY))\" width=\"\(f(maxX - minX))\" height=\"\(f(maxY - minY))\" fill=\"#ffffff\"/>"]
        for e in edges {
            guard let a = at(e.source), let b = at(e.target) else { continue }
            out.append("<line x1=\"\(f(a.x))\" y1=\"\(f(a.y))\" x2=\"\(f(b.x))\" y2=\"\(f(b.y))\" stroke=\"\(e.kind == "contradicts" ? "#e5735b" : "#c9c9c9")\" stroke-width=\"1\"/>")
        }
        for n in nodes {
            guard let p = at(n.id) else { continue }
            let r = GraphMath.radius(deg[n.id] ?? 0, entity: n.kind != "note")
            out.append("<circle cx=\"\(f(p.x))\" cy=\"\(f(p.y))\" r=\"\(f(r))\" fill=\"\(colors[n.kind] ?? "#8a8a8a")\" stroke=\"#ffffff\" stroke-width=\"1.5\"/>")
            if labelled.contains(n.id) { out.append("<text x=\"\(f(p.x))\" y=\"\(f(p.y + r + 12))\" font-family=\"-apple-system, system-ui, sans-serif\" font-size=\"11.5\" text-anchor=\"middle\" fill=\"#333333\">\(esc(GraphMath.shortLabel(n.label)))</text>") }
        }
        out.append("</svg>")
        return out.joined(separator: "\n")
    }
}

// MARK: - Export (a file saved where the person chooses, or text on the pasteboard)

@MainActor
enum DnaExport {
    static func copy(_ text: String) {
        #if os(macOS)
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        #else
        UIPasteboard.general.string = text
        #endif
    }

    static func save(_ data: Data, name: String) {
        #if os(macOS)
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.canCreateDirectories = true
        guard panel.runModal() == .OK, let url = panel.url else { return }
        try? data.write(to: url)
        #else
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        guard (try? data.write(to: url)) != nil else { return }
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        let root = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first?.rootViewController
        var top = root
        while let next = top?.presentedViewController { top = next }
        share.popoverPresentationController?.sourceView = top?.view
        share.popoverPresentationController?.sourceRect = CGRect(x: top?.view.bounds.midX ?? 0, y: 80, width: 1, height: 1)
        top?.present(share, animated: true)
        #endif
    }
}

// MARK: - Screen

struct GraphScreen: View {
    /// The Mac's native look (nil in the web-matched look and on the iPad): its segmented control is a pill.
    @Environment(\.nativeChrome) private var segmentedChrome
    /// The Mac's page bar takes the title's count, the search, Map or List and the menu (CardItems.swift).
    @Environment(\.cardSlot) private var slot
    let model: GraphModel
    let frame: FrameModel
    var path: String = "/graph"
    @Environment(\.colorScheme) private var scheme
    @State private var saveName: String?
    @State private var exporter = DnaExporter()
    /// A phone-wide screen (the iPhone, a narrow iPad window): the header stacks.
    @State private var compact = false
    /// The Mac's page too narrow for every filter beside the map's switches: Show comes first and the row fades where
    /// it goes on.
    @State private var snug = false
    private var inset: CGFloat { MacLook.pick(slot != nil ? MacLook.contentInset : compact ? 16 : 24, compact ? 16 : 24) }

    var body: some View {
        Group {
            if !model.available {
                VStack(spacing: 0) {
                    MoreEmptyState(icon: .waypoints, title: "Foli DNA isn’t available here yet", message: "It isn’t part of a library on your devices yet. Links between notes still work everywhere.")
                    Spacer(minLength: 0)
                }
            } else {
                full
            }
        }
        .accessibilityIdentifier("screen.graph")
        // The width offered, not the content's: the wide header could hold the screen wider than a phone, so it
        // never switched to the phone layout.
        .frame(minWidth: 0, maxWidth: .infinity, minHeight: 0, maxHeight: .infinity, alignment: .topLeading)
        .onGeometryChange(for: Bool.self) { $0.size.width < 600 } action: { compact = $0 }
        .onGeometryChange(for: Bool.self) { $0.size.width < 680 } action: { snug = MacLook.pick($0 && slot != nil, false) }
        .onAppear { model.apply(path: path) }
        .onChange(of: path) { _, p in model.apply(path: p) }
        .onChange(of: model.value?.views.map(\.id) ?? []) { _, _ in model.apply(path: path) }
        .overlay { if saveName != nil { savePrompt } }
    }

    private var full: some View {
        VStack(alignment: .leading, spacing: 0) {
            #if os(macOS)
            if slot != nil {
                Color.clear.frame(height: 4)
                    .cardItems(key: barKey) { barItems }
                    // Return is the field's own there: a pause after typing goes to the best match.
                    .task(id: model.query) {
                        guard !model.query.trimmingCharacters(in: .whitespaces).isEmpty else { return }
                        try? await Task.sleep(for: .milliseconds(600))
                        guard !Task.isCancelled, !model.list, let first = DnaMath.best(model.shown.nodes, model.shown.edges, matches: model.matches, query: model.query) else { return }
                        model.glideTo = first
                    }
            } else {
                header
            }
            #else
            header
            #endif
            bars
            content
        }
    }

    #if os(macOS)
    /// Everything the page bar shows, so it is made again when one of them changes.
    private var barKey: String {
        let v = model.value
        return "\(countLine)|\(model.list)|\(model.query)|\(v?.views.map { $0.id + $0.name }.joined() ?? "-")|\(model.tourDone)"
    }

    /// The Mac's one page bar: the count after the title, then the search, Map or List, and the rest in "…".
    private var barItems: CardItems {
        guard let v = model.value else { return CardItems() }
        let model = self.model
        return CardItems(subtitle: model.shown.nodes.isEmpty ? nil : countLine, trailing: [
            .filter("Find in Foli DNA", text: Bindable(model).query),
            .segmented("dnaView", "View", [CardOption(id: "map", title: "Map"), CardOption(id: "list", title: "List")], selected: model.list ? "list" : "map") { model.list = $0 == "list" },
            .more("Export, saved views and tips") { [self] in
                [WebMenuEntry.heading("Export")] + exportEntries + [.separator(20), .heading("Saved views")] + viewEntries(v)
                    + [.separator(21), WebMenuEntry(.item("Show the tips again", icon: .circleQuestionMark, id: "tips")) { model.tourStep = 0; model.tourDone = false }]
            },
        ])
    }
    #endif

    /// "12 notes, 3 more · 2 found".
    private var countLine: String {
        let shown = model.shown
        let notes = shown.nodes.filter { $0.kind == "note" }.count
        let found = model.query.trimmingCharacters(in: .whitespaces).isEmpty ? "" : " · \(model.matches.count) found"
        let more = shown.nodes.count > notes ? ", \(shown.nodes.count - notes) more" : ""
        return "\(notes) \(notes == 1 ? "note" : "notes")\(more)\(found)"
    }

    private var header: some View {
        let v = model.value
        let faint = moreVar("color-ink-faint", scheme)
        let count = countLine
        // One row: Map or List, the search, how many, and the map's actions as icons. The filters sit in a second,
        // short row below (filterBar); the on/off choices live in its Show menu. (It was two crowded rows of chips.)
        return Group {
            if compact {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 8) {
                        segmented
                        Spacer(minLength: 0)
                        if v != nil { Text(verbatim: count).webText(.role(.footnote)).lineLimit(1).monospacedDigit().foregroundStyle(faint) }
                    }
                    HStack(spacing: 4) {
                        searchField
                        if let v { actions(v) }
                    }
                }
            } else {
                HStack(spacing: 8) {
                    segmented
                    searchField
                    Spacer(minLength: 8)
                    if let v {
                        Text(verbatim: count).webText(.role(.footnote)).lineLimit(1).monospacedDigit().foregroundStyle(faint)
                        actions(v)
                    }
                }
            }
        }
        .padding(.horizontal, inset).padding(.top, 4).padding(.bottom, 8)
    }

    private var searchField: some View {
        HStack(spacing: 6) {
            WebIconView(.search, size: 14).foregroundStyle(moreVar("color-ink-faint", scheme))
            TextField("Find in Foli DNA", text: Bindable(model).query).textFieldStyle(.plain).webText(.role(.subheadline))
                .onSubmit { if let first = DnaMath.best(model.shown.nodes, model.shown.edges, matches: model.matches, query: model.query) { model.glideTo = first } }
        }
        .padding(.horizontal, 10)
        .frame(minWidth: 160, maxWidth: compact ? .infinity : 320)
        .frame(height: compact ? 36 : 32)
        .webBox(WebStyles.named("input"))
    }

    @ViewBuilder private var bars: some View {
        let v = model.value
        let muted = moreVar("color-ink-muted", scheme)
        if let v {
            HStack(spacing: 8) {
                filterBar(v)
                if slot != nil { mapActions(v) }
            }
            .padding(.horizontal, inset).padding(.bottom, 8)
        }
        if model.layoutOpen { layoutPanel.padding(.horizontal, inset).padding(.bottom, 8) }
        if model.center != nil, v != nil { aroundBar(model.center.flatMap { c in v?.nodes.first { $0.id == c } }).padding(.horizontal, inset).padding(.bottom, 8) }
        if let v, v.note != nil || v.truncated {
            VStack(alignment: .leading, spacing: 0) {
                if let note = v.note { Text(verbatim: note).webText(.role(.subheadline)).foregroundStyle(muted) }
                if v.truncated { Text(verbatim: "Showing the most recently edited notes.").webText(.role(.subheadline)).foregroundStyle(muted) }
            }
            .padding(.horizontal, inset).padding(.bottom, 8)
        }
    }

    @ViewBuilder private var content: some View {
        if let v = model.value {
            let shown = model.shown
            if model.center != nil && model.around == nil {
                #if os(macOS)
                MoreEmptyState(icon: .waypoints, title: "This note isn’t on this map", message: "It may be in another place (pick it in the sidebar’s account menu), in the Trash, or a template.",
                               action: ("Show the whole map", { whole() }))
                    .frame(maxHeight: .infinity)
                #else
                VStack(spacing: 16) {
                    MoreEmptyState(icon: .waypoints, title: "This note isn’t on this map", message: "It may be in another place (pick it in the sidebar’s account menu), in the Trash, or a template.")
                    WebButton("Show the whole map") { whole() }
                }
                .frame(maxHeight: .infinity)
                #endif
            } else if v.nodes.isEmpty {
                MoreEmptyState(icon: .waypoints, title: "No notes here yet", message: "Notes and the links between them show up here.").frame(maxHeight: .infinity)
            } else if shown.nodes.isEmpty {
                nothingShown(v).frame(maxHeight: .infinity)
            } else if model.list {
                GraphListView(nodes: shown.nodes, edges: shown.edges, query: model.query, open: { frame.open(.note($0)) })
            } else {
                // The connections, Insights and a picked note's panel float over the map in one card (the owner's
                // design A, 6 November 2026), so Insights shows around a note too (it lost the spot and did nothing).
                GraphCanvasView(model: model, value: v, nodes: shown.nodes, edges: shown.edges, frame: frame, exporter: exporter, onWhole: { whole() })
            }
        } else {
            Text(verbatim: "Loading Foli DNA…").webText(.role(.subheadline)).foregroundStyle(moreVar("color-ink-muted", scheme)).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    /// Why the map is empty though there are notes, and the way out: nothing is linked yet (unlinked notes are hidden to
    /// begin with), or the filters leave nothing.
    @ViewBuilder private func nothingShown(_ v: GraphValue) -> some View {
        #if os(macOS)
        let f = model.settings.filter
        if DnaMath.hiddenUnlinked(v.nodes, v.edges, f) > 0 {
            let all = (f.folders ?? []).isEmpty && (f.tags ?? []).isEmpty && f.editedSince == nil
            MoreEmptyState(icon: .waypoints, title: all ? "None of your notes link to each other yet" : "None of these notes link to each other yet",
                           message: "Type [[ in a note to link another one, and both show up here, joined by a line.",
                           action: ("Show unlinked notes", { model.settings.filter.hideOrphans = false }))
        } else {
            MoreEmptyState(icon: .waypoints, title: "Nothing matches these filters",
                           action: ("Clear filters", { model.settings.filter = DnaFilter(hideOrphans: f.hideOrphans, hideAiLines: f.hideAiLines) }))
        }
        #else
        MoreEmptyState(icon: nil, title: "Nothing matches these filters")
        #endif
    }

    /// The map's own switches beside its filters (the Mac): play how it grew, layout, Insights.
    private func mapActions(_ v: GraphValue) -> some View {
        HStack(spacing: 2) {
            playButton
            WebIconButton(.slidersHorizontal, label: "Layout", pressed: model.layoutOpen) { model.layoutOpen.toggle() }
            WebIconButton(.chartNetwork, label: "Insights", pressed: model.insights) { model.insights.toggle() }
        }
        .disabled(model.shown.nodes.isEmpty || model.list)
        // (The last icon's drawing ends on the page's edge, not its hover's room.)
        .padding(.trailing, -8)
    }

    private var playButton: some View {
        let span = DnaMath.span(model.shown.nodes)
        return WebIconButton(model.playAt == nil ? .play : .pause, label: model.playAt == nil ? "Play how it grew" : "Stop the time-lapse", pressed: model.playAt != nil) {
            WebMotion.animate(WebMotion.viewSwitch) {
                if model.playAt == nil, let s = span { model.playAt = s.start; model.playing = true } else { model.playing = false; model.playAt = nil }
            }
        }
        .disabled(span == nil || span?.start == span?.end)
    }

    private var segmented: some View {
        HStack(spacing: 0) {
            segment("Map", on: !model.list) { model.list = false }
            segment("List", on: model.list) { model.list = true }
        }
        .modifier(SegmentedTrack(pill: pill))
    }

    /// The Mac's native look draws its one segmented design, the pill (MacLook.segmentHeight); the web-matched look
    /// and the iPad keep the web's rounded segments.
    private var pill: Bool { segmentedChrome != nil }
    private var segmentRadius: CGFloat { pill ? 14 : 6 }

    private struct SegmentedTrack: ViewModifier {
        let pill: Bool
        func body(content: Content) -> some View {
            if pill {
                content.padding(3).background(Color.primary.opacity(0.07), in: Capsule())
            } else {
                content.padding(2).webBox(WebStyles.named("input"))
            }
        }
    }

    private func segment(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(verbatim: title).webText(.role(.subheadline, weight: on ? 550 : 400)).lineLimit(1)
                .foregroundStyle(on ? moreVar("color-heading", scheme) : moreVar("color-ink-muted", scheme))
                .padding(.horizontal, 12).frame(height: 28)
                .background(RoundedRectangle(cornerRadius: segmentRadius, style: .circular).fill(on ? moreVar("color-surface", scheme) : .clear).nativeShadow(on ? .raised : nil))
                .contentShape(Rectangle())
                .dnaHover(radius: segmentRadius, selected: false)
        }
        .buttonStyle(.webPlain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// The map's actions, as icons: play how it grew, layout, Insights, export, saved views.
    private func actions(_ v: GraphValue) -> some View {
        HStack(spacing: 0) {
            playButton
            WebIconButton(.slidersHorizontal, label: "Layout", pressed: model.layoutOpen) { model.layoutOpen.toggle() }
            WebIconButton(.circleQuestionMark, label: "Show the tips again") { model.tourStep = 0; model.tourDone = false }
            WebIconButton(.chartNetwork, label: "Insights", pressed: model.insights) { model.insights.toggle() }
            WebMenuButton(entries: { exportEntries }) { WebIconView(.download, size: 16).foregroundStyle(moreVar("color-ink-muted", scheme)).frame(width: 32, height: 32).contentShape(Rectangle()).dnaHover(radius: 6) }
                .foleviTooltip("Export")
                .accessibilityLabel("Export")
            WebMenuButton(entries: { viewEntries(v) }) { WebIconView(.bookmark, size: 16).foregroundStyle(moreVar("color-ink-muted", scheme)).frame(width: 32, height: 32).contentShape(Rectangle()).dnaHover(radius: 6) }
                .foleviTooltip("Saved views")
                .accessibilityLabel("Saved views")
        }
    }

    /// The Show menu: which kinds Foli AI found are drawn, and the map's on/off choices, each checked when on.
    private func showEntries(_ v: GraphValue, orphanCount: Int) -> [WebMenuEntry] {
        let f = model.settings.filter
        var out: [WebMenuEntry] = []
        if v.full {
            out.append(.heading("Foli AI’s finds"))
            out.append(WebMenuEntry(.item("Show Foli AI’s finds", checked: f.linksOnly != true, id: "finds")) { model.settings.filter.linksOnly = f.linksOnly == true ? false : true })
            out.append(WebMenuEntry(.item("Similar and related lines", checked: f.hideAiLines != true, description: "Foli AI’s weaker lines between notes", id: "ailines"), disabled: f.linksOnly == true) { model.settings.filter.hideAiLines = f.hideAiLines == true ? false : true })
            for k in GraphMath.entityKinds {
                let on = model.kinds.contains(k)
                out.append(WebMenuEntry(.item(GraphMath.filterLabel[k] ?? k, checked: on, swatch: moreVar(GraphMath.colorVar(k), scheme), id: "kind:\(k)"), disabled: f.linksOnly == true) {
                    model.settings.kinds = on ? model.kinds.filter { $0 != k } : GraphMath.entityKinds.filter { $0 == k || model.kinds.contains($0) }
                })
            }
            out.append(.separator())
        }
        out.append(.heading("On the map"))
        out.append(WebMenuEntry(.item(orphanCount > 0 ? "Unlinked notes (\(orphanCount))" : "Unlinked notes", checked: f.hideOrphans != true, id: "orphans")) { model.settings.filter.hideOrphans = f.hideOrphans == true ? false : true })
        out.append(WebMenuEntry(.item("Clusters", checked: model.settings.clusters, id: "clusters")) { model.settings.clusters.toggle() })
        out.append(WebMenuEntry(.item("Arrows", checked: model.settings.arrows, id: "arrows")) { model.settings.arrows.toggle() })
        out.append(WebMenuEntry(.item("Focus", checked: model.focusMode, description: "Dim notes more than two steps away", id: "focus")) { model.focusMode.toggle() })
        out.append(WebMenuEntry(.item("New this week", checked: model.sinceWeek, id: "week")) { model.sinceWeek.toggle() })
        return out
    }

    /// How many Show choices differ from a fresh map (shown beside "Show").
    private var changedShows: Int {
        let f = model.settings.filter
        var n = 0
        if f.linksOnly == true { n += 1 }
        if model.kinds.count != GraphMath.entityKinds.count, f.linksOnly != true { n += 1 }
        if f.hideOrphans != true { n += 1 }
        if f.hideAiLines != true { n += 1 }
        if !model.settings.clusters { n += 1 }
        if model.settings.arrows { n += 1 }
        if model.focusMode { n += 1 }
        if model.sinceWeek { n += 1 }
        return n
    }

    private static let edited: [(id: String, title: String, days: Double?)] = [("any", "Edited any time", nil), ("7", "Edited this week", 7), ("30", "Edited this month", 30), ("90", "Edited in 3 months", 90), ("365", "Edited this year", 365)]

    private func filterBar(_ v: GraphValue) -> some View {
        let f = model.settings.filter
        let now = Date().timeIntervalSince1970 * 1000
        let editedId = Self.edited.first { e in e.days != nil && f.editedSince != nil && abs(now - e.days! * 86_400_000 - f.editedSince!) < 86_400_000 }?.id ?? "any"
        let folderId = f.folders?.first ?? ""
        let tagId = f.tags?.first ?? ""
        let base = DnaMath.filter(v.nodes, v.edges, DnaFilter(folders: f.folders, tags: f.tags, editedSince: f.editedSince, linksOnly: f.linksOnly))
        let orphanCount = DnaMath.orphans(base.nodes, base.edges).count
        let colorTitles = ["kind": "Color by kind", "folder": "Color by folder", "tag": "Color by tag"]
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 18) {
                // On a phone the row scrolls: Show comes first so it's never off the end.
                if compact || snug { showMenu(v, orphanCount: orphanCount) }
                // Around one note the filters don't apply (the map reads the whole of it).
                if model.center == nil {
                WebBareSelect(label: v.folders.first { $0.id == folderId }?.name ?? "All folders", options: [("", "All folders")] + v.folders.map { ($0.id, $0.name) }, selected: folderId) { id in model.settings.filter.folders = id.isEmpty ? [] : [id] }.dnaHover(radius: 6, outset: 6)
                WebBareSelect(label: v.tags.first { $0.id == tagId }.map { "#\($0.name)" } ?? "Any tag", options: [("", "Any tag")] + v.tags.map { ($0.id, "#\($0.name)") }, selected: tagId) { id in model.settings.filter.tags = id.isEmpty ? [] : [id] }.dnaHover(radius: 6, outset: 6)
                WebBareSelect(label: Self.edited.first { $0.id == editedId }?.title ?? "Edited any time", options: Self.edited.map { ($0.id, $0.title) }, selected: editedId) { id in
                    let days = Self.edited.first { $0.id == id }?.days ?? nil
                    model.settings.filter.editedSince = days.map { Date().timeIntervalSince1970 * 1000 - $0 * 86_400_000 }
                }
                .dnaHover(radius: 6, outset: 6)
                }
                WebBareSelect(label: colorTitles[model.settings.colorBy] ?? "Color by kind", options: [("kind", "Color by kind"), ("folder", "Color by folder"), ("tag", "Color by tag")], selected: model.settings.colorBy) { model.settings.colorBy = $0 }.dnaHover(radius: 6, outset: 6)
                if !compact && !snug { showMenu(v, orphanCount: orphanCount) }
            }
            .padding(.horizontal, 6)
        }
        .modifier(EdgeFade(leading: false, trailing: snug))
        .padding(.horizontal, -6)
    }

    private func showMenu(_ v: GraphValue, orphanCount: Int) -> some View {
        let l = moreStyle("more.review.select.label", scheme)
        let c = moreStyle("more.review.select.chevron", scheme)
        let n = changedShows
        return WebMenuButton(entries: { showEntries(v, orphanCount: orphanCount) }) {
            HStack(spacing: 4) {
                Text(verbatim: n > 0 ? "Show · \(n) changed" : "Show").webText(l.text).lineLimit(1).foregroundStyle(l.color.color)
                WebIconView(.chevronDown, size: 14).foregroundStyle(c.color.color).opacity(c.opacity)
            }
            .frame(height: 32)
            .contentShape(Rectangle())
            .dnaHover(radius: 6, outset: 6)
        }
        .accessibilityLabel("Show")
    }

    private var exportEntries: [WebMenuEntry] {
        [
            WebMenuEntry(.item("Save as PNG")) { if let png = exporter.png?() { DnaExport.save(png, name: "Foli DNA.png") } },
            WebMenuEntry(.item("Save as SVG")) { if let d = exporter.svg?().data(using: .utf8) { DnaExport.save(d, name: "Foli DNA.svg") } },
            WebMenuEntry(.item("Copy as Markdown")) {
                let s = model.shown
                let title = model.center.flatMap { c in model.value?.nodes.first { $0.id == c } }.map { "Foli DNA of \($0.label)" } ?? "Foli DNA"
                DnaExport.copy(DnaMath.markdown(s.nodes, s.edges, title: title))
                model.feedback.toast(ScreenToast("Copied as Markdown"))
            },
        ]
    }

    private func viewEntries(_ v: GraphValue) -> [WebMenuEntry] {
        var out = [WebMenuEntry(.item("Save this view…")) { saveName = model.center.flatMap { c in v.nodes.first { $0.id == c } }.map { "Around \($0.label)" } ?? "" }]
        if !v.views.isEmpty { out.append(.separator()) }
        for view in v.views {
            out.append(WebMenuEntry(.item(view.name)) { if let s = DnaSettings.read(view.settings) { model.settings = s } })
        }
        if !v.views.isEmpty {
            out.append(.separator(1))
            for view in v.views { out.append(WebMenuEntry(.item("Remove “\(view.name)”", danger: true)) { model.removeView(view) }) }
        }
        return out
    }

    private var layoutPanel: some View {
        HStack(spacing: 16) {
            stepper("Spacing", value: model.settings.spacing, step: 0.1, range: 0.5...2) { model.settings.spacing = $0 }
            stepper("Pull to the middle", value: model.settings.pull, step: 0.25, range: 0.25...3) { model.settings.pull = $0 }
            WebButton("Reset layout", variant: .quiet, size: .sm) {
                model.settings.spacing = 1
                model.settings.pull = 1
                model.pins = [:]
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 12).padding(.vertical, 8)
        .webBox(WebStyles.named("menu.panel"))
    }

    /// A Folevi-drawn − value + control (no OS slider).
    private func stepper(_ title: String, value: Double, step: Double, range: ClosedRange<Double>, set: @escaping (Double) -> Void) -> some View {
        let less = { set(max(range.lowerBound, ((value - step) * 100).rounded() / 100)) }
        let more = { set(min(range.upperBound, ((value + step) * 100).rounded() / 100)) }
        return HStack(spacing: 6) {
            Text(verbatim: title).webText(.role(.subheadline)).foregroundStyle(moreVar("color-ink", scheme))
            WebIconButton(.minus, label: "Less") { less() }
            Text(verbatim: String(format: "%.2g", value)).webText(.role(.subheadline)).monospacedDigit().frame(minWidth: 28)
            WebIconButton(.plus, label: "More") { more() }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(String(format: "%.2g", value))
        .accessibilityAdjustableAction { d in if d == .increment { more() } else { less() } }
    }

    /// Back to the whole map: the route goes too, so the tab and Back follow.
    private func whole() {
        model.showEverything()
        frame.open(.web("/graph"))
    }

    private func aroundBar(_ c: GraphNode?) -> some View {
        let count = model.around?.connections.count
        return HStack(spacing: 8) {
            WebButton("Whole map", icon: .arrowLeft, size: .sm) { whole() }.dnaHover(radius: 8)
            Text(verbatim: "Around").webText(.role(.subheadline)).foregroundStyle(moreVar("color-ink-muted", scheme))
            if let c {
                Button { frame.open(.note(c.id)) } label: {
                    Text(verbatim: c.label.isEmpty ? "Untitled" : c.label).webText(.role(.subheadline, weight: 500)).foregroundStyle(moreVar("color-heading", scheme)).lineLimit(1)
                        .dnaHover(radius: 6, outset: 4)
                }
                .buttonStyle(.webPlain)
                .foleviTooltip("Open it")
            } else {
                Text(verbatim: "a note that isn’t here").webText(.role(.subheadline)).foregroundStyle(moreVar("color-heading", scheme))
            }
            if let count, !compact {
                Text(verbatim: "\(count == 1 ? "1 connection" : "\(count) connections"), one step out. Click a note to see why.").webText(.role(.footnote)).foregroundStyle(moreVar("color-ink-faint", scheme)).lineLimit(1)
            }
        }
    }

    private var savePrompt: some View {
        ZStack {
            Color.black.opacity(0.18).ignoresSafeArea().onTapGesture { saveName = nil }
            VStack(alignment: .leading, spacing: 12) {
                Text(verbatim: "Save this view").webText(.role(.headline)).foregroundStyle(moreVar("color-heading", scheme))
                TextField("Name", text: Binding(get: { saveName ?? "" }, set: { saveName = $0 }))
                    .textFieldStyle(.plain).webText(.role(.body))
                    .padding(.horizontal, 10).frame(height: 34)
                    .webBox(WebStyles.named("input"))
                    .onSubmit(save)
                HStack {
                    Spacer()
                    WebButton("Cancel", variant: .quiet) { saveName = nil }
                    WebButton("Save", variant: .primary) { save() }
                }
            }
            .padding(16)
            .frame(width: 320)
            .webBox(WebStyles.named("menu.panel"))
        }
    }

    private func save() {
        let name = (saveName ?? "").trimmingCharacters(in: .whitespaces)
        saveName = nil
        guard !name.isEmpty else { return }
        model.saveView(name)
    }
}

/// An opaque fill under a control that floats over the map (the Mac): the map's lines and names showed through the
/// panel's glass and its icons were hard to tell from them.
struct DnaOverMap: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome
    func body(content: Content) -> some View {
        content.background(moreVar("color-surface", scheme).opacity(MacLook.pick(chrome != nil, false) ? 1 : 0), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}

/// What the export menu reads from the map on screen (set by the canvas).
@MainActor
final class DnaExporter {
    var svg: (() -> String)?
    var png: (() -> Data?)?
}

/// A kind's small shape (the filters, the list).
struct KindGlyph: View {
    let kind: String
    var size: CGFloat = 10
    var muted = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let fill = muted ? moreVar("color-line-strong", scheme) : moreVar(GraphMath.colorVar(kind), scheme)
        Canvas { ctx, s in
            let r = size / 2 - 1, c = CGPoint(x: s.width / 2, y: s.height / 2)
            if let p = GraphMath.shape(kind, r * 0.85, at: c) { ctx.fill(p, with: .color(fill)) } else { ctx.fill(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)), with: .color(fill)) }
        }
        .frame(width: size, height: size)
    }
}

// MARK: - Canvas

/// The map itself: quiet edges, nodes sized by their connections, the best-connected labelled, entities shaped by
/// kind, clusters shaded behind, suggested links dashed; the hovered or focused node and its neighbours stand out.
struct GraphCanvasView: View {
    /// The Mac's native look: interface text in the system font (WebFont.interface).
    @Environment(\.nativeChrome) private var chrome
    let model: GraphModel
    let value: GraphValue
    let nodes: [GraphNode]
    let edges: [GraphEdge]
    let frame: FrameModel
    let exporter: DnaExporter
    var onWhole: () -> Void = {}
    @Environment(\.colorScheme) private var scheme
    @State private var t = GraphMath.Transform(x: 0, y: 0, k: 1)
    @State private var moved = false
    /// Whether the map has been fitted to its size yet (the first fit waits for a real size).
    @State private var fitted = false
    @State private var size: CGSize = .zero
    @State private var hover: String?
    @State private var focusedNode: String?
    @State private var dragStart: GraphMath.Transform?
    @State private var dragNode: DragNode?
    @State private var box: CGRect?
    @State private var pinchStart: GraphMath.Transform?
    @State private var offer: Offer?
    @FocusState private var focused: Bool
    @State private var narrowKey = false

    struct DragNode: Equatable { var id: String; var at: CGPoint }
    struct Offer: Equatable { var s: GraphSuggestion; var at: CGPoint }

    /// Made once per view value: as a computed property it was built again on every lookup, and the drawing,
    /// the hover's hit test and the fit look up every node (at the cap of 700 nodes and 2,500 lines, millions of
    /// inserts a frame while panning or pointing).
    private let byId: [String: GraphNode]

    init(model: GraphModel, value: GraphValue, nodes: [GraphNode], edges: [GraphEdge], frame: FrameModel, exporter: DnaExporter, onWhole: @escaping () -> Void = {}) {
        self.model = model
        self.value = value
        self.nodes = nodes
        self.edges = edges
        self.frame = frame
        self.exporter = exporter
        self.onWhole = onWhole
        self.byId = Dictionary(nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    }

    /// Where a node is: dragged, pinned, or as laid out. (Around one note the rings hold: pins are the whole map's.)
    private func at(_ id: String) -> CGPoint? {
        if let d = dragNode, d.id == id { return d.at }
        if model.center == nil, let p = model.pins[id] { return p }
        return byId[id].map { CGPoint(x: $0.x, y: $0.y) }
    }

    private var points: [CGPoint] { nodes.compactMap { at($0.id) } }
    /// What the fit takes in: the nodes and, with clusters on, their washes and names.
    private var fitPoints: [CGPoint] {
        guard model.settings.clusters else { return points }
        return GraphMath.extent(points, clusters: value.clusters.prefix(12).map { c in nodes.filter { $0.cluster == c.id }.compactMap { at($0.id) } })
    }
    /// Changes when any node moves (a new layout, Reset, a pin from another window): the map fits again unless
    /// it was zoomed or panned by hand. (Ids alone missed new positions, so the map sat off to one side.)
    private var placeKey: Int {
        var h = Hasher()
        for n in nodes { h.combine(n.id); if let p = at(n.id), dragNode?.id != n.id { h.combine(Int(p.x)); h.combine(Int(p.y)) } }
        h.combine(model.settings.clusters)
        return h.finalize()
    }
    /// The room the floating card takes from the map when it is fitted (the Mac, in a map wide enough for both): the
    /// notes under the card couldn't be seen or clicked.
    static func besideCard(_ width: CGFloat, side: DnaSide?) -> CGFloat {
        MacLook.pick(side != nil && width >= 3 * DnaSide.width ? DnaSide.width + 12 : 0, 0)
    }

    private func refit(_ in: CGSize? = nil) {
        let s = `in` ?? size
        // Not before the map has a size: a fit to zero left it at zoom 1 in the top-left corner.
        guard s.width > 1, s.height > 1 else { return }
        t = GraphMath.fit(fitPoints, CGSize(width: s.width - Self.besideCard(s.width, side: model.side), height: s.height), padding: 28)
        fitted = true
    }
    private var searching: Bool { !model.query.trimmingCharacters(in: .whitespaces).isEmpty }
    private var matches: Set<String> { memo.matches(nodes, model.query) }
    /// What the drawing works out again only when its inputs change (the query's matches, the labels' widths).
    @State private var memo = GraphDrawMemo()

    var body: some View {
        // The Canvas draws from this body's copy of the state, and SwiftUI only runs the body again for what it read.
        // So everything draw() uses is read here: the zoom and pan, a node being dragged, the pins. (The body didn't
        // read them, so the first fit, zooming and dragging only showed once something else redrew the map.)
        let transform = t
        let live = [dragNode.map { "\($0.id)@\($0.at.x),\($0.at.y)" } ?? "", "\(model.pins.count)", box.map { "\($0)" } ?? ""]
        let deg = GraphMath.degrees(edges)
        let large = nodes.count > GraphMath.large
        let labelled = GraphMath.top(nodes, deg, count: large ? 8 : GraphMath.alwaysLabelled)
        let focus = hover ?? focusedNode ?? model.panel.flatMap { byId[$0] != nil ? $0 : nil } ?? model.center.flatMap { byId[$0] != nil ? $0 : nil }
        let lit = { (id: String) in model.focusMode ? DnaMath.within(edges, id, 2) : Set([id]).union(GraphMath.neighbours(edges, id)) }
        // Around a note, the note and its connections stay lit and named while another dot is pointed at (the owner,
        // 6 November 2026: pointing at one greyed out and unnamed every other dot round the note).
        let centred = model.center.flatMap { byId[$0] != nil ? $0 : nil }
        let near: Set<String>? = focus.map { f in centred.map { lit($0).union(lit(f)) } ?? lit(f) }
        let visible: Set<String>? = model.playAt.map { DnaMath.asOf(nodes, edges, $0) }
        let fresh: Set<String>? = model.sinceWeek ? DnaMath.newSince(nodes, edges, model.weekAgo) : nil
        let ids = Set(nodes.map(\.id))
        let suggested = model.settings.filter.linksOnly == true || model.center != nil ? [] : value.suggested.filter { ids.contains($0.source) && ids.contains($0.target) }
        let notes = nodes.filter { $0.kind == "note" }.count
        let sparse: String? = model.around.map { $0.connections.isEmpty ? "This note isn’t connected to anything yet. Type [[ in it to link another note, and a line joins them here." : nil } ?? (notes < 3 ? "Foli DNA grows as you write. Notes show up here, and lines join the ones that link to each other." : edges.isEmpty ? "None of these notes link to each other yet. Type [[ in a note to link another one, and a line joins them here." : nil)
        let hiddenOrphans = model.center == nil && model.settings.filter.hideOrphans == true ? DnaMath.orphans(value.nodes, value.edges).count : 0
        // The floating card (top right), the zoom pill to its left, both stopping above Ask Foli AI; the time-lapse
        // bar along the bottom between the Key and the pill or Ask Foli AI (on a narrow map, the width above them).
        let side = model.side
        let narrow = size.width > 0 && size.width < 600
        let sideShown = side != nil && !(side == .connections && narrow)
        let floor = max(12, AiAskOverlay.clearance)
        let pillRight: CGFloat = sideShown ? DnaSide.width + 20 : 12
        let keyShown = size.width >= 560 || model.panel == nil
        GeometryReader { geo in
            ZStack(alignment: .topLeading) {
                Canvas { ctx, _ in
                    _ = live
                    draw(&ctx, t: transform, deg: deg, labelled: labelled, near: near, visible: visible, fresh: fresh, suggested: suggested, large: large)
                }
                .clipped()
                .contentShape(Rectangle())
                .gesture(drag)
                .simultaneousGesture(MagnifyGesture().onChanged { g in
                    if pinchStart == nil { pinchStart = t }
                    moved = true
                    t = GraphMath.zoom(pinchStart!, g.magnification, around: g.startLocation)
                }.onEnded { _ in pinchStart = nil })
                .onTapGesture(count: 2, coordinateSpace: .local) { p in
                    // A double-click opens a note (a click says why it's connected); on a pinned one it unpins.
                    guard let id = hit(p) else { return }
                    if model.center == nil, model.pins[id] != nil { model.pins[id] = nil } else if byId[id]?.kind == "note" { frame.open(.note(id), commandHeld ? .newTab : .replace) }
                }
                .onTapGesture(coordinateSpace: .local) { p in tap(p, suggested: suggested) }
                .onContinuousHover { phase in
                    if case .active(let p) = phase { hover = hit(p) } else { hover = nil }
                }
                .scrollWheelZoom { delta, at in
                    moved = true
                    t = GraphMath.zoom(t, exp(delta * 0.0015), around: at)
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Foli DNA of \(notes) notes and \(nodes.count - notes) people, projects and topics")
                .accessibilityChildren {
                    // Every node for VoiceOver (its rotor moves through them), as the web's node buttons.
                    ForEach(nodes.filter { visible?.contains($0.id) ?? true }, id: \.id) { n in
                        Rectangle().fill(Color.clear)
                            .accessibilityElement()
                            .accessibilityLabel(nodeLabel(n, deg[n.id] ?? 0))
                            .accessibilityAddTraits(.isButton)
                            .accessibilityAction { activate(n.id) }
                    }
                }
                if let box {
                    Rectangle().fill(moreVar("color-accent", scheme).opacity(0.08)).overlay(Rectangle().stroke(moreVar("color-accent", scheme), lineWidth: 1))
                        .frame(width: box.width, height: box.height).offset(x: box.minX, y: box.minY).allowsHitTesting(false)
                }
                if let sparse, MacLook.pick(model.tourDone, true) {
                    Text(verbatim: sparse).webText(.role(.subheadline)).foregroundStyle(moreVar("color-ink-muted", scheme))
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .frame(maxWidth: min(340, geo.size.width - 80), alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 10, style: .circular).fill(moreVar("glass-hover", scheme)))
                        .padding(12)
                        .allowsHitTesting(false)
                }
                if let id = hover ?? focusedNode, let n = byId[id], let p = at(id) {
                    let r = GraphMath.drawn(GraphMath.radius(deg[id] ?? 0, entity: n.kind != "note"), t.k) * t.k
                    let spot = GraphMath.screen(t, p)
                    // Away from the note in the middle (above a dot above it), else above when there's room: never
                    // over the dot, its line in, or the label under it.
                    let mid = model.center.flatMap { c in c == id ? nil : at(c) }.map { GraphMath.screen(t, $0) }
                    let above = mid.map { spot.y < $0.y } ?? (spot.y > 90)
                    tooltip(n, spot, gap: r + 10, above: above)
                }
                if side == nil, hiddenOrphans > 0, !model.list {
                    HStack(spacing: 4) {
                        Text(verbatim: hiddenOrphans == 1 ? "1 unlinked note hidden." : "\(hiddenOrphans) unlinked notes hidden.").webText(.role(.footnote)).foregroundStyle(moreVar("color-ink-muted", scheme))
                        Button { model.settings.filter.hideOrphans = false } label: { Text(verbatim: "Show").webText(.role(.footnote)).underline().foregroundStyle(moreVar("color-heading", scheme)) }.buttonStyle(.webLink)
                    }
                    .padding(.horizontal, 12).padding(.vertical, 4)
                    .background(RoundedRectangle(cornerRadius: 10, style: .circular).fill(moreVar("glass-hover", scheme)))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing).padding(12)
                }
                if keyShown {
                    // On a phone-wide map the Key starts folded (open, it covered half the map).
                    DnaLegendCard(shows: legendShows(), open: size.width >= 560 ? model.legendOpen : narrowKey) { if size.width >= 560 { model.legendOpen.toggle() } else { narrowKey.toggle() } }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading).padding(12)
                }
                if let side, sideShown {
                    sideCard(side, listMax: max(120, geo.size.height - 12 - floor - (side == .panel ? 150 : 130)), notes: notes)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
                        .padding(.top, 12).padding(.trailing, 12).padding(.bottom, floor)
                        .transition(.opacity.combined(with: .offset(y: 6)))
                }
                if let at = model.playAt, let s = DnaMath.span(nodes) {
                    let room = keyShown && !narrow ? 12 + 250 + 12 : 12
                    DnaTimelineBar(
                        start: s.start, end: s.end, at: at, playing: model.playing, count: DnaTimelineMath.notesSoFar(nodes, at: at),
                        onPlay: { togglePlay(s) },
                        onSeek: { v in model.playing = false; model.playAt = min(s.end, max(s.start, v)) },
                        onClose: { WebMotion.animate(WebMotion.viewSwitch) { model.playing = false; model.playAt = nil } }
                    )
                    .frame(maxWidth: 560)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                    .padding(.leading, narrow ? 12 : CGFloat(room))
                    .padding(.trailing, narrow ? 12 : max(Self.fabSide, pillRight + 184 + 12))
                    .padding(.bottom, narrow ? floor + 52 : 12)
                    .transition(.opacity.combined(with: .offset(y: 8)))
                }
                if !model.tourDone {
                    DnaTourCard(step: model.tourStep, onStep: { model.tourStep = $0 }, onDone: { model.tourDone = true })
                        .padding(.horizontal, 12)
                        .frame(maxWidth: .infinity, alignment: .top).padding(.top, 12)
                }
                if let o = offer { offerCard(o.s, at: o.at) }
                if !model.picked.isEmpty { selectionBar.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom).padding(12).padding(.bottom, model.playAt != nil ? DnaSide.barRoom - 12 : 0) }
                if !(sideShown && narrow) {
                    zoomButtons.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                        .padding(.trailing, pillRight).padding(.bottom, floor)
                }
            }
            .animation(WebMotion.change(WebMotion.viewSwitch), value: side)
            .animation(WebMotion.change(WebMotion.viewSwitch), value: model.playAt != nil)
            .task(id: model.playing) { await play() }
            .onAppear {
                size = geo.size
                refit(geo.size)
                hookExport(deg: deg, labelled: labelled)
            }
            .onChange(of: geo.size) { _, s in size = s; if !moved || !fitted { refit(s) } }
            .onChange(of: nodes.map(\.id)) { _, _ in
                moved = false
                refit(geo.size)
                hookExport(deg: deg, labelled: labelled)
            }
            #if os(macOS)
            .onChange(of: side) { _, _ in if !moved { WebMotion.animate(WebMotion.viewSwitch) { refit(geo.size) } } }
            #endif
            .onChange(of: placeKey) { _, _ in if !moved && dragNode == nil { refit(geo.size) } }
            .onChange(of: model.glideTo) { _, id in
                guard let id else { return }
                glide(to: id)
                model.glideTo = nil
            }
            .clipped()
        }
        .focusable()
        .focusEffectDisabled()
        .focused($focused)
        .onKeyPress(phases: .down) { press in key(press) }
    }

    /// What the Key lists: only what this map draws.
    private func legendShows() -> DnaLegendShows {
        let kinds = Set(nodes.map(\.kind)), edgeKinds = Set(edges.map(\.kind))
        var out = DnaLegendShows()
        out.kinds = (["note"] + GraphMath.entityKinds).filter { kinds.contains($0) }.map { ($0, GraphMath.kindLabel[$0] ?? $0) }
        out.colorBy = model.settings.colorBy
        if model.settings.colorBy == "folder" { out.groups = value.folders.map { ($0.name, FolderColor.resolve($0.color).color.color) } }
        if model.settings.colorBy == "tag" { out.groups = value.tags.map { ("#\($0.name)", GraphMath.tagColor($0.color, scheme)) } }
        out.arrows = model.settings.arrows
        out.mentions = edgeKinds.contains("mention")
        out.aiLines = edges.contains(where: DnaMath.isWeakAiLine)
        out.contradicts = edgeKinds.contains("contradicts")
        out.duplicates = edgeKinds.contains("supersedes") || !value.duplicates.isEmpty
        out.suggested = edgeKinds.contains("suggested") || (model.center == nil && model.ai && !value.suggested.isEmpty)
        out.shared = edgeKinds.contains("tag") || edgeKinds.contains("folder")
        out.clusters = model.center == nil && model.settings.clusters && !value.clusters.isEmpty
        out.bridges = model.center == nil && model.settings.clusters && nodes.contains(where: \.bridge)
        out.fresh = model.sinceWeek
        return out
    }

    private func nodeLabel(_ n: GraphNode, _ d: Int) -> String {
        "\(n.label.isEmpty ? "Untitled" : n.label), \(n.kind == "note" ? "note" : (GraphMath.kindLabel[n.kind] ?? "Topic").lowercased()), \(d) \(d == 1 ? "connection" : "connections")"
    }

    private func hookExport(deg: [String: Int], labelled: Set<String>) {
        let nodes = nodes, edges = edges
        let place = { (id: String) in self.at(id) }
        // The saved picture labels what has room, as the map does (widths estimated: no drawing context here).
        let order = nodes.sorted { (deg[$0.id] ?? 0) != (deg[$1.id] ?? 0) ? (deg[$0.id] ?? 0) > (deg[$1.id] ?? 0) : $0.label < $1.label }
        let byId = Dictionary(order.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let plan = { (scale: CGFloat, map: (CGPoint) -> CGPoint) -> Set<String> in
            nodes.count > GraphMath.large ? labelled : GraphMath.labelPlan(
                order.map(\.id), always: [],
                center: { id in place(id).map(map) },
                radius: { id in GraphMath.radius(deg[id] ?? 0, entity: byId[id]?.kind != "note") * scale },
                width: { id in CGFloat(min(40, max(8, byId[id]?.label.count ?? 8))) * 6.2 }
            )
        }
        exporter.svg = { DnaMath.svg(nodes, edges, at: place, labelled: plan(1) { $0 }, deg: deg) }
        exporter.png = { self.png(deg: deg, labels: plan) }
    }

    // MARK: drawing

    private func colorOf(_ n: GraphNode) -> Color {
        if n.kind != "note" || model.settings.colorBy == "kind" { return moreVar(GraphMath.colorVar(n.kind), scheme) }
        if model.settings.colorBy == "folder" {
            guard let f = n.folderId, let g = value.folders.first(where: { $0.id == f }) else { return moreVar("color-line-strong", scheme) }
            return FolderColor.resolve(g.color).color.color
        }
        guard let tg = n.tagIds.first, let g = value.tags.first(where: { $0.id == tg }) else { return moreVar("color-line-strong", scheme) }
        return GraphMath.tagColor(g.color, scheme)
    }

    private func draw(_ ctx: inout GraphicsContext, t: GraphMath.Transform, deg: [String: Int], labelled: Set<String>, near: Set<String>?, visible: Set<String>?, fresh: Set<String>?, suggested: [GraphSuggestion], large: Bool) {
        let k = t.k
        // Worked out once a frame (performance, 2026-11-28: the property matched the query against every node again
        // for each line and each dot drawn).
        let searching = self.searching
        let matches = searching ? self.matches : []
        let shows = { (id: String) in visible?.contains(id) ?? true }
        // Clusters: a faint wash behind each; its name goes above it, drawn after the nodes (so no dot covers it) and
        // kept clear of the notes' labels.
        var names: [(text: GraphicsContext.ResolvedText, at: CGPoint, rect: CGRect, halo: GraphicsContext.ResolvedText)] = []
        if model.settings.clusters && model.center == nil {
            for c in value.clusters.prefix(12) {
                let pts = nodes.filter { $0.cluster == c.id && shows($0.id) }.compactMap { at($0.id) }
                guard let (mid, r) = GraphMath.clusterCircle(pts) else { continue }
                let center = GraphMath.screen(t, mid)
                let tint = moreVar(GraphMath.clusterTints[c.id % GraphMath.clusterTints.count], scheme)
                ctx.fill(Path(ellipseIn: CGRect(x: center.x - r * k, y: center.y - r * k, width: r * k * 2, height: r * k * 2)), with: .color(tint.opacity(0.06)))
                let font = WebFont.interface(chrome, size: 12, weight: 600)
                let text = ctx.resolve(Text(verbatim: c.name).font(font).foregroundColor(tint))
                let halo = ctx.resolve(Text(verbatim: c.name).font(font).foregroundColor(moreVar("color-canvas", scheme)))
                let size = text.measure(in: CGSize(width: 600, height: 40))
                let spot = CGPoint(x: center.x, y: center.y - r * k - 6)
                names.append((text, spot, CGRect(x: spot.x - size.width / 2, y: spot.y - size.height, width: size.width, height: size.height), halo))
            }
        }
        let dups = Set(value.duplicates.map { [$0.a, $0.b].sorted().joined(separator: ":") })
        var quiet = Path()
        for e in edges {
            guard shows(e.source), shows(e.target), let a0 = at(e.source), let b0 = at(e.target) else { continue }
            let a = GraphMath.screen(t, a0), b = GraphMath.screen(t, b0)
            let on = near.map { $0.contains(e.source) && $0.contains(e.target) } ?? (!searching || (matches.contains(e.source) && matches.contains(e.target)))
            let dup = dups.contains([e.source, e.target].sorted().joined(separator: ":"))
            let arrow = model.settings.arrows && e.kind == "link"
            let shared = e.kind == "tag" || e.kind == "folder"
            let special = e.kind == "contradicts" || e.kind == "supersedes" || dup || shared || (e.inferred && e.kind != "mention") || arrow
            if !special && on && near == nil {
                quiet.move(to: a)
                quiet.addLine(to: b)
                continue
            }
            var end = b
            if arrow {
                let d = max(1, hypot(b.x - a.x, b.y - a.y))
                let r = GraphMath.drawn(GraphMath.radius(deg[e.target] ?? 0, entity: byId[e.target]?.kind != "note"), k) * k + 2
                end = CGPoint(x: b.x - (b.x - a.x) / d * r, y: b.y - (b.y - a.y) / d * r)
            }
            var p = Path()
            p.move(to: a)
            p.addLine(to: end)
            let color = moreVar(e.kind == "contradicts" ? "color-coral" : e.kind == "supersedes" || dup ? "color-plum" : e.kind == "suggested" ? "color-accent" : "color-line-strong", scheme)
            let dash: [CGFloat] = dup || shared ? [1, 3] : e.kind == "suggested" ? [2, 4] : e.inferred && e.kind != "mention" ? [4, 3] : []
            ctx.stroke(p, with: .color(color.opacity(on ? (near != nil ? 0.9 : 0.45) : 0.07)), style: StrokeStyle(lineWidth: e.kind == "link" ? 1.2 : 1, dash: dash))
            if arrow {
                let ang = atan2(end.y - a.y, end.x - a.x)
                var head = Path()
                head.move(to: end)
                head.addLine(to: CGPoint(x: end.x - cos(ang - 0.45) * 7, y: end.y - sin(ang - 0.45) * 7))
                head.addLine(to: CGPoint(x: end.x - cos(ang + 0.45) * 7, y: end.y - sin(ang + 0.45) * 7))
                head.closeSubpath()
                ctx.fill(head, with: .color(color.opacity(on ? 0.9 : 0.2)))
            }
        }
        ctx.stroke(quiet, with: .color(moreVar("color-line-strong", scheme).opacity(0.45)), lineWidth: 1.2)
        // Around one note: each line says why, at its middle.
        if let around = model.around, !large {
            let small = WebFont.interface(chrome, size: 10.5)
            let halo = moreVar("color-canvas", scheme), muted = moreVar("color-ink-muted", scheme)
            for e in edges {
                guard let label = around.labels[DnaAround.pairKey(e.source, e.target)], !label.isEmpty, shows(e.source), shows(e.target), let a0 = at(e.source), let b0 = at(e.target) else { continue }
                if let near, !(near.contains(e.source) && near.contains(e.target)) { continue }
                let a = GraphMath.screen(t, a0), b = GraphMath.screen(t, b0)
                let mid = CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 4)
                for (dx, dy) in [(-1.5, 0.0), (1.5, 0.0), (0.0, -1.5), (0.0, 1.5)] { ctx.draw(Text(verbatim: label).font(small).foregroundColor(halo), at: CGPoint(x: mid.x + dx, y: mid.y + dy), anchor: .bottom) }
                ctx.draw(Text(verbatim: label).font(small).foregroundColor(muted), at: mid, anchor: .bottom)
            }
        }
        // Suggested links: dashed accent lines.
        for s in suggested where shows(s.source) && shows(s.target) {
            guard let a = at(s.source), let b = at(s.target) else { continue }
            var p = Path()
            p.move(to: GraphMath.screen(t, a))
            p.addLine(to: GraphMath.screen(t, b))
            let on = near.map { $0.contains(s.source) && $0.contains(s.target) } ?? true
            ctx.stroke(p, with: .color(moreVar("color-accent", scheme).opacity(on ? 0.8 : 0.1)), style: StrokeStyle(lineWidth: 1.2, dash: [2, 4]))
        }
        let canvas = moreVar("color-canvas", scheme), heading = moreVar("color-heading", scheme), ink = moreVar("color-ink", scheme)
        let dim: CGFloat = model.focusMode ? 0.06 : 0.16
        let drawnNodes = nodes.filter { shows($0.id) }
        let bridges = model.settings.clusters ? GraphMath.shownBridges(drawnNodes, edges.filter { shows($0.source) && shows($0.target) }) : []
        let font = WebFont.interface(chrome, size: 11.5)
        let text = { (n: GraphNode) in GraphMath.shortLabel(n.label) }
        var always = Set(near ?? [])
        if searching { always.formUnion(matches) }
        if let c = model.center { always.insert(c) }
        let shown = Set(drawnNodes.map(\.id))
        let labels: Set<String>
        if large {
            labels = labelled.union(always).intersection(shown)
        } else {
            let order = drawnNodes.sorted { (deg[$0.id] ?? 0) != (deg[$1.id] ?? 0) ? (deg[$0.id] ?? 0) > (deg[$1.id] ?? 0) : $0.label < $1.label }
            let byId = Dictionary(order.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
            labels = GraphMath.labelPlan(
                // Hubs may sit beside another dot only while the map is drawn near full size (a phone's whole-map
                // fit is too small for that: their labels covered each other).
                order.map(\.id), always: always, preferred: k >= 0.7 ? labelled : [],
                bounds: CGRect(origin: .zero, size: size).insetBy(dx: 4, dy: 4),
                blocked: names.map(\.rect),
                center: { id in at(id).map { GraphMath.screen(t, $0) } },
                radius: { id in GraphMath.drawn(GraphMath.radius(deg[id] ?? 0, entity: byId[id]?.kind != "note"), k) * k },
                // (Each label measured once: its width doesn't change with the zoom.)
                width: { id in byId[id].map { n in
                    let label = text(n)
                    return memo.labelWidth(label, chrome: chrome != nil) { ctx.resolve(Text(verbatim: label).font(font)).measure(in: CGSize(width: 600, height: 40)).width }
                } ?? 0 },
                // Fewer labels zoomed out (they only crowded each other), every one with room zoomed in.
                limit: always.count + DnaMath.labelBudget(k, order.count)
            )
        }
        for n in drawnNodes {
            guard let p = at(n.id) else { continue }
            let entity = n.kind != "note"
            let r = GraphMath.drawn(GraphMath.radius(deg[n.id] ?? 0, entity: entity), k) * k
            let c = GraphMath.screen(t, p)
            let on = near.map { $0.contains(n.id) } ?? (searching ? matches.contains(n.id) : true)
            var layer = ctx
            layer.opacity = on ? 1 : dim
            if fresh?.contains(n.id) == true { layer.fill(Path(ellipseIn: CGRect(x: c.x - r - 5, y: c.y - r - 5, width: (r + 5) * 2, height: (r + 5) * 2)), with: .color(moreVar("color-marigold", scheme).opacity(0.35))) }
            if bridges.contains(n.id) { layer.stroke(Path(ellipseIn: CGRect(x: c.x - r - 3, y: c.y - r - 3, width: (r + 3) * 2, height: (r + 3) * 2)), with: .color(moreVar("color-accent", scheme)), style: StrokeStyle(lineWidth: 1.5, dash: [2, 2])) }
            let picked = model.picked.contains(n.id)
            let path = GraphMath.shape(n.kind, r, at: c) ?? Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
            layer.fill(path, with: .color(colorOf(n)))
            layer.stroke(path, with: .color(n.id == model.panel || picked ? heading : canvas), lineWidth: picked ? 2.5 : 1.5)
            if model.center == nil, model.pins[n.id] != nil { layer.fill(Path(ellipseIn: CGRect(x: c.x - 2, y: c.y - r - 5, width: 4, height: 4)), with: .color(heading)) }
            if n.id == focusedNode {
                layer.stroke(Path(ellipseIn: CGRect(x: c.x - r - 4, y: c.y - r - 4, width: (r + 4) * 2, height: (r + 4) * 2)), with: .color(moreVar("color-focus", scheme)), lineWidth: 2.5)
            }
            if on, labels.contains(n.id), n.id != hover, n.id != focusedNode {
                let label = text(n)
                let spot = CGPoint(x: c.x, y: c.y + r + 12)
                // The label's halo (paint-order: stroke), then the label; big maps skip the halo.
                if !large {
                    for (dx, dy) in [(-1.5, 0.0), (1.5, 0.0), (0.0, -1.5), (0.0, 1.5)] {
                        layer.draw(Text(verbatim: label).font(font).foregroundColor(canvas), at: CGPoint(x: spot.x + dx, y: spot.y + dy), anchor: .bottom)
                    }
                }
                layer.draw(Text(verbatim: label).font(font).foregroundColor(ink), at: spot, anchor: .bottom)
            }
        }
        for n in names {
            for (dx, dy) in [(-1.5, 0.0), (1.5, 0.0), (0.0, -1.5), (0.0, 1.5)] { ctx.draw(n.halo, at: CGPoint(x: n.at.x + dx, y: n.at.y + dy), anchor: .bottom) }
            ctx.draw(n.text, at: n.at, anchor: .bottom)
        }
    }

    /// The map drawn at 2x for Save as PNG.
    private func png(deg: [String: Int], labels: (CGFloat, (CGPoint) -> CGPoint) -> Set<String>) -> Data? {
        let s = CGSize(width: max(size.width, 600), height: max(size.height, 400))
        let fitT = GraphMath.fit(points, s)
        let labelled = labels(fitT.k) { GraphMath.screen(fitT, $0) }
        let places = Dictionary(nodes.compactMap { n in at(n.id).map { (n.id, $0) } }, uniquingKeysWith: { a, _ in a })
        let colors = Dictionary(nodes.map { ($0.id, colorOf($0)) }, uniquingKeysWith: { a, _ in a })
        let nodes = nodes, edges = edges
        let snapshot = Canvas { ctx, _ in
            ctx.fill(Path(CGRect(origin: .zero, size: s)), with: .color(.white))
            for e in edges {
                guard let a = places[e.source], let b = places[e.target] else { continue }
                var p = Path()
                p.move(to: GraphMath.screen(fitT, a))
                p.addLine(to: GraphMath.screen(fitT, b))
                ctx.stroke(p, with: .color(.gray.opacity(0.5)), lineWidth: 1)
            }
            for n in nodes {
                guard let p = places[n.id] else { continue }
                let r = GraphMath.radius(deg[n.id] ?? 0, entity: n.kind != "note") * fitT.k
                let c = GraphMath.screen(fitT, p)
                ctx.fill(GraphMath.shape(n.kind, r, at: c) ?? Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)), with: .color(colors[n.id] ?? .gray))
                if labelled.contains(n.id) {
                    ctx.draw(Text(verbatim: GraphMath.shortLabel(n.label)).font(WebFont.ui(11.5)).foregroundColor(.black), at: CGPoint(x: c.x, y: c.y + r + 12), anchor: .bottom)
                }
            }
        }
        .frame(width: s.width, height: s.height)
        let renderer = ImageRenderer(content: snapshot)
        renderer.scale = 2
        #if os(macOS)
        guard let img = renderer.nsImage, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff) else { return nil }
        return rep.representation(using: .png, properties: [:])
        #else
        return renderer.uiImage?.pngData()
        #endif
    }

    // MARK: input

    /// (On the iPad, the hardware keyboard's keys held now: Platform.swift's NSEvent.modifierFlags.)
    private var shiftHeld: Bool { NSEvent.modifierFlags.contains(.shift) }

    private var commandHeld: Bool { NSEvent.modifierFlags.contains(.command) }

    /// Drag a node to pin it; with Shift or in Select mode draw a box that picks notes; else pan.
    private var drag: some Gesture {
        DragGesture(minimumDistance: 5).onChanged { g in
            if dragStart == nil && dragNode == nil && box == nil {
                // Around one note the rings stay as they are: a drag pans.
                if model.center == nil, let id = hit(g.startLocation) {
                    dragNode = DragNode(id: id, at: GraphMath.world(t, g.location))
                    return
                }
                if shiftHeld || model.selecting {
                    box = CGRect(origin: g.startLocation, size: .zero)
                    return
                }
                dragStart = t
            }
            if let d = dragNode {
                dragNode = DragNode(id: d.id, at: GraphMath.world(t, g.location))
            } else if box != nil {
                box = CGRect(x: min(g.startLocation.x, g.location.x), y: min(g.startLocation.y, g.location.y), width: abs(g.location.x - g.startLocation.x), height: abs(g.location.y - g.startLocation.y))
            } else if let s = dragStart {
                moved = true
                t = GraphMath.Transform(x: s.x + g.translation.width, y: s.y + g.translation.height, k: t.k)
            }
        }.onEnded { _ in
            if let d = dragNode { model.pins[d.id] = d.at }
            if let b = box {
                let inside = nodes.filter { n in n.kind == "note" && (at(n.id).map { b.contains(GraphMath.screen(t, $0)) } ?? false) }.map(\.id)
                model.picked.formUnion(inside)
            }
            dragNode = nil
            box = nil
            dragStart = nil
        }
    }

    private func tap(_ p: CGPoint, suggested: [GraphSuggestion]) {
        offer = nil
        guard let id = hit(p) else {
            // A suggested link's dashed line, near enough.
            for s in suggested {
                guard let a0 = at(s.source), let b0 = at(s.target) else { continue }
                let a = GraphMath.screen(t, a0), b = GraphMath.screen(t, b0)
                let l2 = max(1, pow(b.x - a.x, 2) + pow(b.y - a.y, 2))
                let u = max(0, min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2))
                if hypot(p.x - (a.x + u * (b.x - a.x)), p.y - (a.y + u * (b.y - a.y))) < 8 {
                    offer = Offer(s: s, at: p)
                    return
                }
            }
            model.panel = nil
            if !shiftHeld { model.picked = [] }
            return
        }
        if shiftHeld || model.selecting, byId[id]?.kind == "note" {
            if model.picked.contains(id) { model.picked.remove(id) } else { model.picked.insert(id) }
            return
        }
        activate(id, newTab: commandHeld, pick: true)
    }

    private func hit(_ p: CGPoint) -> String? {
        var best: (String, CGFloat)?
        let deg = GraphMath.degrees(edges)
        let visible: Set<String>? = model.playAt.map { DnaMath.asOf(nodes, edges, $0) }
        for n in nodes where visible?.contains(n.id) ?? true {
            guard let q = at(n.id) else { continue }
            let r = max(GraphMath.radius(deg[n.id] ?? 0, entity: n.kind != "note"), 12 / t.k) * t.k
            let c = GraphMath.screen(t, q)
            let d = hypot(c.x - p.x, c.y - p.y)
            if d <= r, d < (best?.1 ?? .infinity) { best = (n.id, d) }
        }
        return best?.0
    }

    /// A click (`pick`) says why a node is connected, in its panel; Return or a double-click opens a note.
    private func activate(_ id: String, newTab: Bool = false, pick: Bool = false) {
        guard let n = byId[id] else { return }
        if n.kind == "note" && (!pick || newTab) { frame.open(.note(n.id), newTab ? .newTab : .replace) } else { model.panel = n.id }
    }

    /// Moves the view to `id`, zoomed in enough to read.
    private func glide(to id: String) {
        guard let p = at(id), size.width > 0 else { return }
        moved = true
        let k = max(t.k, 1.4)
        // (A camera move: under Reduce Motion it cuts to the place instead of flying there.)
        withAnimation(WebMotion.reduced ? nil : .smooth(duration: 0.32)) { t = GraphMath.Transform(x: size.width / 2 - p.x * k, y: size.height / 2 - p.y * k, k: k) }
        focusedNode = id
    }

    private func key(_ press: KeyPress) -> KeyPress.Result {
        let dirs: [KeyEquivalent: (CGFloat, CGFloat)] = [.leftArrow: (-1, 0), .rightArrow: (1, 0), .upArrow: (0, -1), .downArrow: (0, 1)]
        let deg = GraphMath.degrees(edges)
        if let (ax, ay) = dirs[press.key] {
            if let from = focusedNode ?? GraphMath.top(nodes, deg).first ?? nodes.first?.id, !press.modifiers.contains(.shift), let p = at(from) {
                if focusedNode == nil { focusedNode = from; return .handled }
                var best: (String, CGFloat)?
                for q in nodes where q.id != from {
                    guard let qp = at(q.id) else { continue }
                    let dx = qp.x - p.x, dy = qp.y - p.y
                    let ahead = dx * ax + dy * ay, side = abs(dx * ay - dy * ax)
                    guard ahead > 0, side <= ahead * 1.732 else { continue }
                    let score = ahead + side * 2
                    if score < (best?.1 ?? .infinity) { best = (q.id, score) }
                }
                if let b = best?.0 { focusedNode = b }
            } else {
                moved = true
                t = GraphMath.Transform(x: t.x - ax * 40, y: t.y - ay * 40, k: t.k)
            }
            return .handled
        }
        switch press.characters {
        case "+", "=": zoomBy(1.25)
        case "-": zoomBy(0.8)
        case "0": moved = false; refit()
        default:
            // Space says why it's connected; Return opens.
            if press.key == .return || press.key == .space, let id = focusedNode { activate(id, newTab: press.modifiers.contains(.command), pick: press.key == .space); return .handled }
            if press.key == .escape, model.panel != nil || !model.picked.isEmpty { model.panel = nil; model.picked = []; return .handled }
            return .ignored
        }
        return .handled
    }

    private func zoomBy(_ f: CGFloat) {
        moved = true
        t = GraphMath.zoom(t, f, around: CGPoint(x: size.width / 2, y: size.height / 2))
    }

    // MARK: overlays

    /// Room beside Ask Foli AI's button (the web's --fab-side): its left edge from the map's right, and a gap.
    static var fabSide: CGFloat {
        guard AiAskOverlay.clearance > 0 else { return 0 }
        let fab = WebStyles.named("ai.fab").light
        return 1280 - fab.x - AiAskOverlay.cardInset + 14
    }

    private func togglePlay(_ s: (start: Double, end: Double)) {
        if model.playing { model.playing = false; return }
        // Played to the end: Play starts again from the first note.
        if (model.playAt ?? s.end) >= s.end { model.playAt = s.start }
        model.playing = true
    }

    /// The time-lapse: about eight seconds from the first note to the last, by the clock; at the end it pauses there.
    private func play() async {
        guard model.playing, let s = DnaMath.span(nodes) else { return }
        var last = Date()
        while !Task.isCancelled, model.playing, let at = model.playAt {
            try? await Task.sleep(for: .milliseconds(16))
            guard model.playing, model.playAt == at else { return }
            let now = Date()
            let next = min(s.end, at + (s.end - s.start) * now.timeIntervalSince(last) * 1000 / DnaTimelineMath.playMs)
            last = now
            model.playAt = next
            if next >= s.end { model.playing = false }
        }
    }

    /// The floating card: a picked node's panel, else Insights, else the centre note's connections.
    @ViewBuilder private func sideCard(_ side: DnaSide, listMax: CGFloat, notes: Int) -> some View {
        if side == .panel, let id = model.panel {
            DnaPanelCard(
                id: id, ix: model.index, names: model.names, ai: model.ai, isCenter: id == model.center,
                expanded: model.around.map { a in a.nodes.contains { $0.id == id } && id != model.center && model.index.byId[id]?.kind == "note" } == true ? model.expandedNow.contains(id) : nil,
                listMax: listMax,
                onToggleExpand: { model.toggleExpanded(id) },
                onOpen: { frame.open(.note($0), commandHeld ? .newTab : .replace) },
                onCenter: { frame.open(.web("/graph?note=\($0)")) },
                onPick: { model.panel = $0 },
                onClose: { model.panel = nil }
            )
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let c = model.center, let a = model.around {
                    let me = model.index.byId[c]
                    DnaCardHead(
                        title: (me?.label).flatMap { $0.isEmpty ? nil : $0 } ?? "Untitled",
                        sub: a.connections.count == 1 ? "1 connection" : "\(a.connections.count) connections",
                        closeLabel: "Back to the whole map", onClose: onWhole,
                        tab: side, onTab: { t in WebMotion.animate(WebMotion.viewSwitch) { model.insights = t == .insights } }
                    ) { centreGlyph(me) }
                } else {
                    DnaCardHead(title: "Insights", sub: "\(notes) \(notes == 1 ? "note" : "notes") on the map", closeLabel: "Close Insights", onClose: { model.insights = false }) { EmptyView() }
                }
                if side == .connections, let a = model.around {
                    DnaConnectionsList(connections: a.connections, ix: model.index, names: model.names, expanded: model.expandedNow, picked: model.panel, onToggle: { model.toggleExpanded($0) }, onOpen: { frame.open(.note($0), commandHeld ? .newTab : .replace) }, onPick: { model.panel = $0 })
                        .frame(maxHeight: listMax).fixedSize(horizontal: false, vertical: true)
                } else {
                    DnaInsightsView(model: model, value: value, nodes: nodes, edges: edges, frame: frame)
                        .frame(maxHeight: listMax).fixedSize(horizontal: false, vertical: true)
                }
            }
            .dnaCard()
            .accessibilityElement(children: .contain)
            .accessibilityLabel(side == .insights ? "Insights" : "Connections")
        }
    }

    /// The centre note's glyph: its folder in the folder's colour, else its dot.
    @ViewBuilder private func centreGlyph(_ n: GraphNode?) -> some View {
        if let f = n?.folderId, let folder = value.folders.first(where: { $0.id == f }) {
            WebIconView(.folder, size: 14).foregroundStyle(FolderColor.resolve(folder.color).color.color)
        } else {
            KindGlyph(kind: n?.kind ?? "note")
        }
    }

    private func tooltip(_ n: GraphNode, _ spot: CGPoint, gap: CGFloat, above: Bool) -> some View {
        let keyboard = n.id == focusedNode && hover == nil
        let what = n.kind == "note" ? (keyboard ? "Enter opens it · Space says why it’s connected" : model.center == nil && model.pins[n.id] != nil ? "Click to see why it’s connected · double-click to unpin" : "Click to see why it’s connected · double-click to open") : "\(GraphMath.kindLabel[n.kind] ?? "Topic") · \(keyboard ? "Enter shows its notes" : "Click for its notes")"
        return VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: n.label.isEmpty ? "Untitled" : n.label).webText(.role(.subheadline, weight: 500)).foregroundStyle(moreVar("color-heading", scheme))
            Text(verbatim: what).webText(.role(.footnote)).foregroundStyle(moreVar("color-ink-muted", scheme))
        }
        .padding(.horizontal, 10).padding(.vertical, 6)
        .frame(maxWidth: MacLook.pick(chrome != nil ? 360 : 240, 240), alignment: .leading)
        .modifier(DnaOverMap())
        .webBox(WebStyles.named("menu.panel"))
        .fixedSize()
        .alignmentGuide(.leading) { d in d.width / 2 - spot.x }
        .alignmentGuide(.top) { d in above ? -(spot.y - gap - d.height) : -(spot.y + gap) }
        .allowsHitTesting(false)
    }

    private func offerCard(_ s: GraphSuggestion, at p: CGPoint) -> some View {
        let a = byId[s.source].map { $0.label.isEmpty ? "Untitled" : $0.label } ?? "Untitled"
        let b = byId[s.target].map { $0.label.isEmpty ? "Untitled" : $0.label } ?? "Untitled"
        return VStack(alignment: .leading, spacing: 8) {
            Text(verbatim: "Link \(a) to \(b)?").webText(.role(.subheadline, weight: 500)).foregroundStyle(moreVar("color-heading", scheme))
            Text(verbatim: "Both mention \(s.entities.joined(separator: ", ")). A “Related:” line goes at the end of the first note.").webText(.role(.footnote)).foregroundStyle(moreVar("color-ink-muted", scheme))
            HStack(spacing: 8) {
                WebButton("Link them", variant: .primary, size: .sm) { offer = nil; model.link(s) }
                WebButton("Not now", variant: .quiet, size: .sm) { offer = nil }
            }
        }
        .padding(12)
        .frame(width: 280, alignment: .leading)
        .modifier(DnaOverMap())
        .webBox(WebStyles.named("menu.panel"))
        .offset(x: max(8, min(p.x - 140, size.width - 288)), y: min(p.y + 12, size.height - 150))
    }

    private var selectionBar: some View {
        ScrollView(.horizontal, showsIndicators: false) { selectionButtons }
            .fixedSize(horizontal: size.width > 560, vertical: true)
    }

    private var selectionButtons: some View {
        let ids = Array(model.picked)
        let tree = model.folderTree.value
        return HStack(spacing: 6) {
            Text(verbatim: ids.count == 1 ? "1 note" : "\(ids.count) notes").webText(.role(.subheadline)).monospacedDigit().foregroundStyle(moreVar("color-heading", scheme)).padding(.horizontal, 6)
            WebMenuButton(side: .top, entries: {
                [WebMenuEntry(.item("Drafts (no folder)")) { model.move(ids, to: nil) }] + (tree?.folders ?? []).map { f in WebMenuEntry(.item(f.name)) { model.move(ids, to: f.id) } }
            }) {
                HStack(spacing: 4) {
                    WebIconView(.folderInput, size: 14)
                    Text(verbatim: "Move").webText(.role(.subheadline))
                }
                .padding(.horizontal, 6).frame(height: 30).contentShape(Rectangle())
            }
            WebButton("Bookmark", icon: .bookmark, variant: .quiet, size: .sm) { model.star(ids) }
            if let tags = tree?.tags, !tags.isEmpty {
                WebMenuButton(side: .top, entries: { tags.map { tg in WebMenuEntry(.item("#\(tg.name)")) { model.tag(ids, tagId: tg.id, name: tg.name) } } }) {
                    HStack(spacing: 4) {
                        WebIconView(.tag, size: 14)
                        Text(verbatim: "Tag").webText(.role(.subheadline))
                    }
                    .padding(.horizontal, 6).frame(height: 30).contentShape(Rectangle())
                }
            }
            WebButton("Ask Foli AI", icon: .sparkles, variant: .quiet, size: .sm) {
                let names = ids.compactMap { byId[$0] }.map { $0.label.isEmpty ? "Untitled" : $0.label }
                frame.askAI(question: "What connects these notes, and what do they add up to? \(names.joined(separator: ", ")).")
            }
            WebIconButton(.x, label: "Clear selection") { model.picked = [] }
        }
        .padding(.horizontal, 8).padding(.vertical, 6)
        .modifier(DnaOverMap())
        .webBox(WebStyles.named("menu.panel"))
    }

    private var zoomButtons: some View {
        HStack(spacing: 2) {
            WebIconButton(.zoomIn, label: "Zoom in") { zoomBy(1.25) }
            WebIconButton(.zoomOut, label: "Zoom out") { zoomBy(0.8) }
            WebIconButton(.maximize, label: "Fit to screen") { moved = false; refit() }
            // Touch has no Shift: Select mode picks notes by tapping and draws a box by dragging.
            WebIconButton(.squareDashed, label: model.selecting ? "Stop selecting" : "Select notes", pressed: model.selecting) { model.selecting.toggle() }
        }
        .padding(4)
        .modifier(DnaOverMap())
        .webBox(WebStyles.named("menu.panel"))
    }
}

#if os(macOS)
/// The scroll wheel over the map zooms around the pointer (as the web's non-passive wheel listener).
private struct ScrollWheelCatcher: NSViewRepresentable {
    let onScroll: (CGFloat, CGPoint) -> Void

    func makeNSView(context: Context) -> CatcherView { CatcherView(onScroll: onScroll) }
    func updateNSView(_ v: CatcherView, context: Context) { v.onScroll = onScroll }

    final class CatcherView: NSView {
        var onScroll: (CGFloat, CGPoint) -> Void
        private var monitor: Any?
        init(onScroll: @escaping (CGFloat, CGPoint) -> Void) {
            self.onScroll = onScroll
            super.init(frame: .zero)
        }
        @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }
        override var isFlipped: Bool { true }
        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            if let monitor { NSEvent.removeMonitor(monitor) }
            monitor = nil
            guard window != nil else { return }
            monitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { [weak self] e in
                guard let self, e.window === self.window else { return e }
                let p = self.convert(e.locationInWindow, from: nil)
                guard self.bounds.contains(p) else { return e }
                self.onScroll(e.scrollingDeltaY * (e.hasPreciseScrollingDeltas ? 1 : 10), p)
                return nil
            }
        }
        override func removeFromSuperview() {
            if let monitor { NSEvent.removeMonitor(monitor) }
            monitor = nil
            super.removeFromSuperview()
        }
    }
}
#else
/// The iPad's scroll wheel or two-finger trackpad scroll over the map zooms around the pointer, as the Mac's wheel
/// (fingers on the glass pan and pinch instead): a pan that takes scroll events only.
private struct ScrollWheelPan: UIGestureRecognizerRepresentable {
    let onScroll: (CGFloat, CGPoint) -> Void

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        var last: CGFloat = 0
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    }

    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }

    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
        let pan = UIPanGestureRecognizer()
        pan.allowedScrollTypesMask = .all
        pan.allowedTouchTypes = []
        pan.cancelsTouchesInView = false
        pan.delegate = context.coordinator
        return pan
    }

    func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
        switch pan.state {
        case .began:
            context.coordinator.last = 0
        case .changed:
            let y = pan.translation(in: pan.view).y
            let delta = y - context.coordinator.last
            context.coordinator.last = y
            if delta != 0 { onScroll(delta, context.converter.localLocation) }
        default:
            context.coordinator.last = 0
        }
    }
}
#endif

private extension View {
    /// The scroll wheel over this view zooms the map: `onScroll` gets the wheel's vertical travel and the pointer.
    func scrollWheelZoom(_ onScroll: @escaping (CGFloat, CGPoint) -> Void) -> some View {
        #if os(macOS)
        background(ScrollWheelCatcher(onScroll: onScroll))
        #else
        gesture(ScrollWheelPan(onScroll: onScroll))
        #endif
    }
}

// MARK: - Insights

/// Insights in the floating card (GraphView.tsx DnaInsights): hubs (a click maps around one), clusters (a click goes
/// to one, the sparkle asks Foli AI to sum it up), bridges, suggested links, unlinked notes, likely duplicates and
/// contradictions. Every row does something.
struct DnaInsightsView: View {
    let model: GraphModel
    let value: GraphValue
    let nodes: [GraphNode]
    let edges: [GraphEdge]
    let frame: FrameModel
    @Environment(\.colorScheme) private var scheme

    private var byId: [String: GraphNode] { Dictionary(value.nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }) }
    private func name(_ id: String) -> String { byId[id].map { $0.label.isEmpty ? "Untitled" : $0.label } ?? "Untitled" }

    var body: some View {
        let ids = Set(nodes.map(\.id))
        let hubs = DnaMath.hubs(nodes, edges)
        let clusters = value.clusters.filter { c in nodes.contains { $0.cluster == c.id } }
        let shownBridges = GraphMath.shownBridges(nodes, edges)
        let bridges = nodes.filter { shownBridges.contains($0.id) }
        let suggested = value.full ? value.suggested.filter { ids.contains($0.source) && ids.contains($0.target) } : []
        let f = model.settings.filter
        let base = DnaMath.filter(value.nodes, value.edges, DnaFilter(folders: f.folders, tags: f.tags, editedSince: f.editedSince, linksOnly: f.linksOnly))
        let orphans = DnaMath.orphans(base.nodes, base.edges)
        let clashes = edges.filter { $0.kind == "contradicts" || $0.kind == "supersedes" }
        ScrollView {
            VStack(alignment: .leading, spacing: 4) {
                section("Hubs", count: hubs.count, empty: hubs.isEmpty ? "Nothing is connected yet." : nil) {
                    ForEach(hubs, id: \.0.id) { h in
                        row(h.0.label.isEmpty ? "Untitled" : h.0.label, tip: "Map around it", action: { model.center(on: h.0.id) }) { KindGlyph(kind: h.0.kind) } trailing: {
                            Text(verbatim: "\(h.1)").webText(.role(.footnote)).monospacedDigit().foregroundStyle(moreVar("color-ink-faint", scheme))
                        }
                    }
                }
                section("Clusters", count: clusters.count, empty: clusters.isEmpty ? "Clusters show once a few notes link together." : nil) {
                    ForEach(Array(clusters.prefix(12)), id: \.id) { c in
                        HStack(spacing: 2) {
                            // A click goes to the cluster on the map; the sparkle asks Foli AI to sum it up.
                            row(c.name, tip: "Show it on the map", action: {
                                if let first = nodes.first(where: { $0.cluster == c.id && $0.kind == "note" }) ?? nodes.first(where: { $0.cluster == c.id }) { model.glideTo = first.id }
                            }) {
                                RoundedRectangle(cornerRadius: 3, style: .circular).fill(moreVar(GraphMath.clusterTints[c.id % GraphMath.clusterTints.count], scheme)).frame(width: 10, height: 10)
                            } trailing: {
                                Text(verbatim: "\(c.size)").webText(.role(.footnote)).monospacedDigit().foregroundStyle(moreVar("color-ink-faint", scheme))
                            }
                            WebIconButton(.sparkles, label: "Ask Foli AI to sum up \(c.name)") {
                                let names = value.nodes.filter { $0.cluster == c.id && $0.kind == "note" }.prefix(20).map { $0.label.isEmpty ? "Untitled" : $0.label }
                                frame.askAI(question: "Sum up what these notes say together: \(names.joined(separator: ", ")).")
                            }
                        }
                    }
                }
                if !bridges.isEmpty {
                    section("Bridges", count: bridges.count) {
                        ForEach(Array(bridges.prefix(10)), id: \.id) { b in
                            // A note opens; a person, project or topic says why it's connected.
                            row(b.label.isEmpty ? "Untitled" : b.label, action: { if b.kind == "note" { frame.open(.note(b.id)) } else { model.panel = b.id } }) {
                                if b.kind == "note" { noteIcon } else { KindGlyph(kind: b.kind) }
                            }
                        }
                    }
                }
                if value.full {
                    section("Suggested links", count: suggested.count, empty: suggested.isEmpty ? "No suggestions right now." : nil) {
                        ForEach(Array(suggested.prefix(12).enumerated()), id: \.offset) { _, s in
                            VStack(alignment: .leading, spacing: 2) {
                                Text(verbatim: "\(name(s.source)) and \(name(s.target))").webText(.role(.subheadline)).foregroundStyle(moreVar("color-ink", scheme))
                                Text(verbatim: "Both mention \(s.entities.joined(separator: ", "))").webText(.role(.footnote)).foregroundStyle(moreVar("color-ink-faint", scheme))
                                WebButton("Link them", variant: .quiet, size: .sm) { model.link(s) }.dnaHover(radius: 8)
                            }
                            .padding(.horizontal, 6).padding(.vertical, 4)
                        }
                    }
                }
                section("Unlinked notes", count: orphans.count, empty: orphans.isEmpty ? "Every note links to another." : nil) {
                    ForEach(Array(orphans.prefix(15)), id: \.id) { o in row(o.label.isEmpty ? "Untitled" : o.label, action: { openRelated(o.id) }) { noteIcon } }
                    if orphans.count > 15 { Text(verbatim: "and \(orphans.count - 15) more").webText(.role(.footnote)).foregroundStyle(moreVar("color-ink-faint", scheme)).padding(.horizontal, 6) }
                }
                if value.full, !value.duplicates.isEmpty {
                    section("Likely duplicates", count: value.duplicates.count) {
                        ForEach(Array(value.duplicates.prefix(10).enumerated()), id: \.offset) { _, d in row("\(name(d.a)) and \(name(d.b))", action: { openRelated(d.a) }) { noteIcon } }
                    }
                }
                if !clashes.isEmpty {
                    section("Contradictions", count: clashes.count) {
                        ForEach(Array(clashes.prefix(10).enumerated()), id: \.offset) { _, e in
                            row("\(name(e.source)) \(e.kind == "supersedes" ? "replaces" : "and") \(name(e.target))", action: { openRelated(e.source) }) { noteIcon }
                        }
                    }
                }
            }
            .padding(.horizontal, 6).padding(.bottom, 8)
        }
        .scrollBounceBehavior(.basedOnSize)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Insights")
    }

    /// A note opened on its Related notes (the web's `?panel=related`).
    private func openRelated(_ id: String) {
        frame.open(.note(id))
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(700))
            frame.editor(.panelOpen(panel: .related))
        }
    }

    private func section<C: View>(_ title: String, count: Int? = nil, empty: String? = nil, @ViewBuilder content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            DnaSectionHead(title: title, count: count)
            if let empty { Text(verbatim: empty).webText(.role(.footnote)).foregroundStyle(moreVar("color-ink-faint", scheme)).padding(.horizontal, 6).padding(.bottom, 4) } else { content() }
        }
    }

    /// A tight row (32 tall) with the glass hover over all of it; `trailing` sits at its end.
    private func row<Lead: View, Trail: View>(_ title: String, tip: String? = nil, action: @escaping () -> Void, @ViewBuilder lead: () -> Lead, @ViewBuilder trailing: () -> Trail = { EmptyView() }) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                lead()
                Text(verbatim: title).webText(.role(.subheadline)).lineLimit(1).foregroundStyle(moreVar("color-ink", scheme)).frame(maxWidth: .infinity, alignment: .leading)
                trailing()
            }
            .padding(.horizontal, 6).frame(height: 32)
            .contentShape(Rectangle())
            .dnaHover()
        }
        .buttonStyle(.webPlain)
        .foleviTooltip(tip ?? "")
    }

    private var noteIcon: some View { WebIconView(.fileText, size: 13).foregroundStyle(moreVar("color-ink-muted", scheme)) }
}

// MARK: - List

/// A group's name in the list: small and semibold on the Mac, the web's small capitals elsewhere.
struct DnaListHeading: View {
    let title: String
    @Environment(\.colorScheme) private var scheme
    init(_ title: String) { self.title = title }

    var body: some View {
        #if os(macOS)
        Text(verbatim: title).font(MacLook.Text.smallStrong).foregroundStyle(MacLook.Colors.secondary).accessibilityAddTraits(.isHeader)
        #else
        Text(verbatim: title.uppercased()).webText(.caps).foregroundStyle(moreVar("color-ink-muted", scheme))
        #endif
    }
}

/// The map as text: every note and entity with what it's connected to.
struct GraphListView: View {
    let nodes: [GraphNode]
    let edges: [GraphEdge]
    let query: String
    let open: (String) -> Void
    @Environment(\.colorScheme) private var scheme

    struct Entry { var node: GraphNode; var connections: [(GraphNode, String)] }

    private var entries: [Entry] {
        let byId = Dictionary(nodes.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var conns: [String: [(String, String)]] = [:]
        func add(_ from: String, _ to: String, _ kind: String) {
            guard byId[from] != nil, byId[to] != nil, !(conns[from]?.contains { $0.0 == to } ?? false) else { return }
            conns[from, default: []].append((to, kind))
        }
        for e in edges { add(e.source, e.target, e.kind); add(e.target, e.source, e.kind) }
        let matches = query.trimmingCharacters(in: .whitespaces).isEmpty ? nil : GraphMath.match(nodes, query)
        let order: (GraphNode, GraphNode) -> Bool = { a, b in
            (a.kind != "note") != (b.kind != "note") ? a.kind == "note" : a.label.localizedCompare(b.label) == .orderedAscending
        }
        return nodes.filter { matches?.contains($0.id) ?? true }.sorted(by: order).map { n in
            let c = (conns[n.id] ?? []).compactMap { pair in byId[pair.0].map { ($0, pair.1) } }.sorted { order($0.0, $1.0) }
            return Entry(node: n, connections: c)
        }
    }

    var body: some View {
        let all = entries
        let notes = all.filter { $0.node.kind == "note" }, others = all.filter { $0.node.kind != "note" }
        if all.isEmpty {
            MoreEmptyState(icon: nil, title: "Nothing matches").frame(maxHeight: .infinity)
        } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    DnaListHeading("Notes").padding(.top, 8).padding(.bottom, 8)
                    VStack(alignment: .leading, spacing: 12) { ForEach(notes, id: \.node.id) { row($0) } }
                    if !others.isEmpty {
                        DnaListHeading("People, projects and topics").padding(.top, 24).padding(.bottom, 8)
                        VStack(alignment: .leading, spacing: 12) { ForEach(others, id: \.node.id) { row($0) } }
                    }
                }
                .padding(.horizontal, MacLook.pick(MacLook.contentInset, 24)).padding(.bottom, max(40, AiAskOverlay.clearance))
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    /// "Linked: Packing list   Mentions: Sam (person)", with the notes as links (handled by the row's openURL).
    private func connections(_ e: Entry, muted: Color, faint: Color, ink: Color) -> AttributedString {
        var out = AttributedString()
        for (i, (c, edge)) in e.connections.prefix(24).enumerated() {
            if i > 0 { out += AttributedString("   ") }
            var label = AttributedString("\(GraphMath.edgeLabel[edge] ?? "Related"): ")
            label.foregroundColor = faint
            out += label
            var name = AttributedString(c.label.isEmpty ? "Untitled" : c.label)
            if c.kind == "note" {
                name.foregroundColor = ink
                var parts = URLComponents()
                parts.scheme = "folevi-graph-note"
                parts.host = c.id
                name.link = parts.url
            } else {
                name.foregroundColor = muted
            }
            out += name
            if c.kind != "note" {
                var kind = AttributedString(" (\((GraphMath.kindLabel[c.kind] ?? "").lowercased()))")
                kind.foregroundColor = faint
                out += kind
            }
        }
        return out
    }

    private func row(_ e: Entry) -> some View {
        let heading = moreVar("color-heading", scheme), muted = moreVar("color-ink-muted", scheme), faint = moreVar("color-ink-faint", scheme)
        return VStack(alignment: .leading, spacing: 4) {
            if e.node.kind == "note" {
                Button { open(e.node.id) } label: {
                    HStack(spacing: 6) {
                        WebIconView(.fileText, size: 14).foregroundStyle(muted)
                        Text(verbatim: e.node.label.isEmpty ? "Untitled" : e.node.label).webText(.role(.body, weight: 500)).lineLimit(1).foregroundStyle(heading)
                    }
                }
                .buttonStyle(.webLink)
            } else {
                HStack(spacing: 6) {
                    KindGlyph(kind: e.node.kind)
                    Text(verbatim: e.node.label).webText(.role(.body, weight: 500)).lineLimit(1).foregroundStyle(heading)
                    Text(verbatim: GraphMath.kindLabel[e.node.kind] ?? "").webText(.role(.footnote)).lineLimit(1).foregroundStyle(faint)
                }
            }
            if e.connections.isEmpty {
                Text(verbatim: "Not connected yet").webText(.role(.subheadline)).foregroundStyle(faint)
            } else {
                // Each connected note is a link to it, as the web's list (AppLink); entities are plain text.
                Text(connections(e, muted: muted, faint: faint, ink: moreVar("color-ink", scheme))).webText(.role(.subheadline))
                    .tint(moreVar("color-ink", scheme))
                    .environment(\.openURL, OpenURLAction { url in
                        guard url.scheme == "folevi-graph-note" else { return .systemAction }
                        open(url.host() ?? url.lastPathComponent)
                        return .handled
                    })
            }
        }
    }
}
#endif

/// The Foli DNA map's drawing memory (performance, 2026-11-28): the query's matches, kept until the nodes or the query
/// change, and each label's width, measured once (the font is fixed; the zoom doesn't change it).
@MainActor
final class GraphDrawMemo {
    private var matchKey: (ids: [String], query: String)?
    private var matched: Set<String> = []
    private var widths: [String: CGFloat] = [:]
    private var widthsChrome: Bool?
    /// How many label widths were measured (tests).
    private(set) var measured = 0

    func matches(_ nodes: [GraphNode], _ query: String) -> Set<String> {
        if let k = matchKey, k.query == query, k.ids.count == nodes.count, k.ids.elementsEqual(nodes.lazy.map(\.id)) { return matched }
        matched = GraphMath.match(nodes, query)
        matchKey = (nodes.map(\.id), query)
        return matched
    }

    func labelWidth(_ label: String, chrome: Bool, measure: () -> CGFloat) -> CGFloat {
        if widthsChrome != chrome {
            widths.removeAll()
            widthsChrome = chrome
        }
        if let w = widths[label] { return w }
        let w = measure()
        measured += 1
        if widths.count > 4000 { widths.removeAll() }
        widths[label] = w
        return w
    }
}
