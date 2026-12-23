// What the web's note sidebar shows under Info and Related (components/doc/Inspector.tsx, RelatedPanel.tsx): who made
// and last changed the note and when, its counts, activity and tags; related notes with the reasons, and notes that
// don't agree with it.
import Foundation
import Observation
import FoleviEngine

@MainActor
@Observable
public final class NoteDetailsModel {
    public struct Info: Equatable, Sendable {
        public let created: Date, updated: Date
        public let author: String, editor: String
        public let words: Int, characters: Int
        public let blocks: Int?
        public let activity: [Activity]
    }
    public struct Activity: Equatable, Sendable {
        public let by: String, what: String
        public let at: Date
    }
    public struct Tag: Identifiable, Hashable, Sendable {
        public let id: String, name: String
        public init(id: String, name: String) {
            self.id = id
            self.name = name
        }
    }
    public struct Related: Identifiable, Equatable, Sendable {
        public let id: String, title: String
        public let reasons: [String]
    }
    public struct Side: Equatable, Sendable {
        public let noteId: String, title: String, blockId: String, quote: String
    }
    public struct Clash: Identifiable, Equatable, Sendable {
        /// The newer one replaces the other, or they just say different things.
        public let replaces: Bool
        public let reason: String?
        public let sides: [Side]
        public var id: String { sides.map(\.blockId).joined(separator: ":") }
    }

    public let noteId: String
    @ObservationIgnored private let client: EngineClient
    private let infoStore: ValueStore<SettingsQueryValue>
    private let noteStore: ValueStore<SettingsQueryValue>
    private let relatedStore: ValueStore<SettingsQueryValue>
    private let clashStore: ValueStore<SettingsQueryValue>?

    /// `server`: false in a library on this device, which has no contradictions to look up.
    public init(client: EngineClient, noteId: String, server: Bool) {
        self.client = client
        self.noteId = noteId
        func convex(_ fn: String, _ args: [String: JSONValue]) -> ValueStore<SettingsQueryValue> {
            client.watch(.settingsQuery(key: .convex, args: ["fn": .string(fn), "args": .object(args)]))
        }
        infoStore = convex("documents.info", ["documentId": .string(noteId)])
        noteStore = convex("documents.get", ["documentId": .string(noteId)])
        relatedStore = convex("aiGraph.related", ["documentId": .string(noteId)])
        clashStore = server ? convex("aiGraph.contradictions", ["documentId": .string(noteId)]) : nil
    }

    public func cancel() {
        for s in [infoStore, noteStore, relatedStore, clashStore] { s?.cancel() }
    }

    public var info: Info? {
        guard let d = infoStore.value?.data, let created = Self.date(d["createdAt"]), let updated = Self.date(d["updatedAt"]) else { return nil }
        return Info(
            created: created, updated: updated,
            author: d["createdBy"]?.string ?? "Someone", editor: d["lastEditedBy"]?.string ?? "Someone",
            words: Int(d["wordCount"]?.number ?? 0), characters: Int(d["charCount"]?.number ?? 0), blocks: d["blockCount"]?.number.map { Int($0) },
            activity: Self.rows(d["activity"]).compactMap { a in Self.date(a["at"]).map { Activity(by: a["by"]?.string ?? "Someone", what: Self.did(a["reason"]?.string), at: $0) } }
        )
    }

    /// Nil until they're known; guests don't see a workspace's tags.
    public var tags: [Tag]? {
        guard let d = noteStore.value?.data, d["isMember"]?.bool == true else { return nil }
        return Self.rows(d["document"]?["tags"]).compactMap { t in t["id"]?.string.map { Tag(id: $0, name: t["name"]?.string ?? "") } }
    }

    public var related: [Related]? {
        guard let d = relatedStore.value?.data, case .array = d["items"] else { return nil }
        return Self.rows(d["items"]).compactMap { r in
            r["id"]?.string.map { Related(id: $0, title: Self.title(r), reasons: Self.rows(r["reasons"]).compactMap(\.string)) }
        }
    }

    public var clashes: [Clash] {
        Self.rows(clashStore?.value?.data["items"]).compactMap { c in
            let sides = [c["from"], c["to"]].compactMap { s -> Side? in
                guard let s, let id = s["id"]?.string, let block = s["blockId"]?.string else { return nil }
                return Side(noteId: id, title: Self.title(s), blockId: block, quote: s["quote"]?.string ?? "")
            }
            return sides.count == 2 ? Clash(replaces: c["kind"]?.string == "supersedes", reason: c["reason"]?.string, sides: sides) : nil
        }
    }

    // MARK: Tags

    public func removeTag(_ id: String) async throws {
        guard let tags else { return }
        try await setTags(tags.map(\.id).filter { $0 != id })
    }

    /// Adds a tag by name: one of `existing` when it's there, else a new one.
    public func addTag(_ typed: String, existing: [Tag]) async throws {
        var name = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.hasPrefix("#") { name.removeFirst() }
        guard !name.isEmpty, let tags else { return }
        var id = existing.first { $0.name.lowercased() == name.lowercased() }?.id
        if id == nil {
            let workspace = noteStore.value?.data["document"]?["workspaceId"]?.string
            let scope: [String: JSONValue] = workspace.map { ["kind": .string("workspace"), "workspaceId": .string($0)] } ?? ["kind": .string("personal")]
            id = try await mutate("organization.createTag", ["scope": .object(scope), "name": .string(name)])["id"]?.string
        }
        guard let id, !tags.contains(where: { $0.id == id }) else { return }
        try await setTags(tags.map(\.id) + [id])
    }

    private func setTags(_ ids: [String]) async throws {
        try await mutate("organization.setDocumentTags", ["documentId": .string(noteId), "tagIds": .array(ids.map { .string($0) })])
    }

    @discardableResult
    private func mutate(_ fn: String, _ args: [String: JSONValue]) async throws -> JSONValue {
        try await client.command(.settingsRun(key: .convexMutation, args: ["fn": .string(fn), "args": .object(args)])).data
    }

    // MARK: Reading

    private static func rows(_ v: JSONValue?) -> [JSONValue] { if case .array(let a)? = v { a } else { [] } }
    private static func date(_ v: JSONValue?) -> Date? { v?.number.map { Date(timeIntervalSince1970: $0 / 1000) } }
    private static func title(_ v: JSONValue) -> String { v["title"]?.string.flatMap { $0.isEmpty ? nil : $0 } ?? "Untitled" }
    static func did(_ reason: String?) -> String {
        switch reason {
        case "before_restore": "restored an earlier version"
        case "ai_run": "saved a version before Foli AI changes"
        case "close": "saved on close"
        default: "saved a version"
        }
    }
}
