// Files for the next Foli AI message (the web's components/ai/chat/Attachments.tsx): picked from this device, or
// from the notes the chat is about. The engine says whether Foli AI can read one, before it's read or sent.
import Foundation
import Observation
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine

public struct FoliAttachment: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let size: Int
    public var kind: String
    /// Once it's uploaded.
    public var fileId: String?

    public static func icon(_ kind: String) -> WebIcon {
        switch kind {
        case "image": .image
        case "csv": .fileSpreadsheet
        case "html", "json": .fileCode
        default: .fileText
        }
    }
}

/// A file in a note the chat is about.
public struct FoliNoteFile: Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let mimeType: String
    public let size: Int
    public let kind: String
    /// Why Foli AI can't read it, if it can't.
    public let reason: String?
}

@MainActor
@Observable
public final class FoliAttachments {
    public private(set) var files: [FoliAttachment] = []
    public private(set) var problems: [String] = []
    public private(set) var noteFiles: [FoliNoteFile] = []
    @ObservationIgnored private let client: EngineClient
    @ObservationIgnored private var seq = 0
    /// Files belong to the chat they were picked in: one that arrives after another chat opened is left out.
    @ObservationIgnored private var generation = 0

    init(client: EngineClient) { self.client = client }

    public var uploading: Bool { files.contains { $0.fileId == nil } }
    var fileIds: [String] { files.compactMap(\.fileId) }

    /// Picked files, one after another, so each is checked with the ones before it.
    public func add(_ urls: [URL], space: String?) async {
        problems = []
        let mine = generation
        for url in urls {
            guard mine == generation else { return }
            await add(url, space: space)
        }
    }

    private func add(_ url: URL, space: String?) async {
        let mine = generation
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let name = url.lastPathComponent
        let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? ""
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        let attached = files.map { AiAttachedFile(kind: $0.kind, size: $0.size) }
        var key: String?
        do {
            // Asked first: a film isn't read just to be refused.
            let check = try await client.command(.aiAttach(name: name, mimeType: mime, size: size, attached: attached))
            guard mine == generation else { return }
            if let p = check.problem { return problems.append(p) }
            seq += 1
            let id = "upload-\(seq)"
            key = id
            files.append(FoliAttachment(id: id, name: name, size: size, kind: check.kind ?? "file"))
            let data = try await Task.detached { try Data(contentsOf: url).base64EncodedString() }.value
            let done = try await client.command(.aiAttach(name: name, mimeType: mime, size: size, attached: attached, data: data, space: space))
            guard mine == generation else { return }
            if let fileId = done.fileId, let i = files.firstIndex(where: { $0.id == id }) {
                files[i].fileId = fileId
            } else {
                remove(id)
                if let p = done.problem { problems.append(p) }
            }
        } catch {
            guard mine == generation else { return }
            if let key { remove(key) }
            problems.append(FoliChatModel.message(error))
        }
    }

    /// One of a note's own files: it's on the server already.
    public func pick(_ f: FoliNoteFile) async {
        guard !files.contains(where: { $0.fileId == f.id }) else { return }
        problems = []
        if let reason = f.reason { return problems = [reason] }
        let mine = generation
        do {
            let check = try await client.command(.aiAttach(name: f.name, mimeType: f.mimeType, size: f.size, attached: files.map { AiAttachedFile(kind: $0.kind, size: $0.size) }))
            guard mine == generation else { return }
            if let p = check.problem { return problems = [p] }
            files.append(FoliAttachment(id: "note-\(f.id)", name: f.name, size: f.size, kind: f.kind, fileId: f.id))
        } catch {
            guard mine == generation else { return }
            problems = [FoliChatModel.message(error)]
        }
    }

    public func remove(_ id: String) { files.removeAll { $0.id == id } }
    public func dismissProblems() { problems = [] }

    func clear() {
        generation += 1
        files = []
        problems = []
    }

    /// The files in the notes the chat is about (aiAttachments.noteFiles).
    public func loadNoteFiles(_ noteIds: [String]) async {
        guard !noteIds.isEmpty else { return noteFiles = [] }
        let args: [String: JSONValue] = ["fn": .string("aiAttachments.noteFiles"), "args": .object(["documentIds": .array(noteIds.map { .string($0) })])]
        guard let v = try? await client.query(.settingsQuery(key: .convex, args: args)), case .array(let rows) = v.data else { return noteFiles = [] }
        noteFiles = rows.compactMap { r in
            guard let id = r["id"]?.string, let name = r["name"]?.string else { return nil }
            return FoliNoteFile(id: id, name: name, mimeType: r["mimeType"]?.string ?? "", size: Int(r["size"]?.number ?? 0), kind: r["kind"]?.string ?? "file", reason: r["reason"]?.string)
        }
    }
}
