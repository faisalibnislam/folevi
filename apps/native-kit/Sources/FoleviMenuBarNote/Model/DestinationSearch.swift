// What the "Saves to" picker lists (the owner, 28 November 2026: "much smaller ... user might have 100 of folders"):
// with nothing typed, the places used last and then one space's Drafts and folders (its tree, indented); with words
// typed, every folder of every space whose name has them, best first, each with where it is. Kept apart from the view
// so it can be tested without drawing.
import Foundation

struct DestinationRow: Equatable, Identifiable {
    enum Kind: Equatable { case drafts, folder }
    var destination: NoteDestination
    var kind: Kind
    /// The name shown: "Drafts" or the folder's.
    var title: String
    /// Where it is, under the name: "Studio › Clients" (searching and Recent only).
    var path: String?
    /// The folder's depth in its space's tree (indented when browsing).
    var depth: Int
    var enabled: Bool
    var section: String?

    var id: String { "\(section ?? "")|\(destination.space)|\(destination.folderId ?? "drafts")" }
}

enum DestinationSearch {
    /// The most rows Search returns (a few hundred folders still answer at once).
    static let searchLimit = 60
    /// Recent places shown above the space's list.
    static let recentLimit = 3

    /// The rows to show: `query` empty lists `recents` (gone ones dropped) and then `space`'s Drafts and folders.
    static func rows(spaces: [NoteSpace], space: String?, query: String, recents: [NoteDestination]) -> [DestinationRow] {
        let words = query.lowercased().split(whereSeparator: \.isWhitespace).map(String.init)
        if !words.isEmpty { return search(spaces: spaces, words: words) }
        var out: [DestinationRow] = []
        let recent = recents.compactMap { $0.resolved(in: spaces) }.prefix(recentLimit)
        for d in recent {
            let s = spaces.first { $0.id == d.space }
            out.append(DestinationRow(destination: d, kind: d.folderId == nil ? .drafts : .folder, title: d.folderName ?? "Drafts", path: s.map { parentPath(of: d.folderId, in: $0) }, depth: 0, enabled: true, section: "Recent"))
        }
        guard let s = spaces.first(where: { $0.id == space }) ?? spaces.first else { return out }
        out.append(DestinationRow(destination: NoteDestination(space: s.id, spaceName: s.name), kind: .drafts, title: "Drafts", path: nil, depth: 0, enabled: s.canEdit, section: s.name))
        for f in s.folders {
            out.append(DestinationRow(destination: NoteDestination(space: s.id, spaceName: s.name, folderId: f.id, folderName: f.name), kind: .folder, title: f.name, path: nil, depth: f.depth, enabled: s.canEdit, section: s.name))
        }
        return out
    }

    /// Folders (and a space's Drafts, by its space's name) with every word at the start of a word of the name, or
    /// anywhere in it, best first: a name that starts with the words, then a word that does, then anywhere; shallower
    /// before deeper; spaces you can write to first.
    static func search(spaces: [NoteSpace], words: [String]) -> [DestinationRow] {
        var scored: [(row: DestinationRow, score: Int, order: Int)] = []
        var order = 0
        for s in spaces {
            let draftsName = "\(s.name) drafts"
            // A space's Drafts only by the start of a word ("studio dr"), never by letters inside its name.
            if let score = match(draftsName, words), score >= 20 * words.count {
                scored.append((DestinationRow(destination: NoteDestination(space: s.id, spaceName: s.name), kind: .drafts, title: "Drafts", path: s.name, depth: 0, enabled: s.canEdit, section: nil), score, order))
                order += 1
            }
            for f in s.folders {
                guard let score = match(f.name, words) else { continue }
                let d = NoteDestination(space: s.id, spaceName: s.name, folderId: f.id, folderName: f.name)
                scored.append((DestinationRow(destination: d, kind: .folder, title: f.name, path: parentPath(of: f.id, in: s), depth: f.depth, enabled: s.canEdit, section: nil), score - f.depth, order))
                order += 1
            }
        }
        return scored
            .sorted { a, b in
                if a.row.enabled != b.row.enabled { return a.row.enabled }
                if a.score != b.score { return a.score > b.score }
                return a.order < b.order
            }
            .prefix(searchLimit)
            .map(\.row)
    }

    /// How well `name` matches every word (nil: it doesn't).
    static func match(_ name: String, _ words: [String]) -> Int? {
        let lower = name.lowercased()
        let parts = lower.split(whereSeparator: { !$0.isLetter && !$0.isNumber }).map(String.init)
        var score = 0
        for (i, w) in words.enumerated() {
            if i == 0, lower.hasPrefix(w) { score += 30 } else if parts.contains(where: { $0.hasPrefix(w) }) { score += 20 } else if lower.contains(w) { score += 5 } else { return nil }
        }
        return score
    }

    /// "Studio › Clients › Acme" for a folder: its space, then the folders above it (the tree is in order, depth first).
    static func parentPath(of folderId: String?, in space: NoteSpace) -> String {
        guard let folderId, let at = space.folders.firstIndex(where: { $0.id == folderId }) else { return space.name }
        var names: [String] = []
        var depth = space.folders[at].depth
        var i = at - 1
        while i >= 0, depth > 0 {
            if space.folders[i].depth < depth {
                names.insert(space.folders[i].name, at: 0)
                depth = space.folders[i].depth
            }
            i -= 1
        }
        return ([space.name] + names).joined(separator: " › ")
    }
}
