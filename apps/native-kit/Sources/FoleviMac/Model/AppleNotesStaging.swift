// Big Apple Notes attachments on their way into Folevi (Model/AppleNotesReader.swift): a file too big to send
// to the importer as base64 inside a bridge message waits in a temporary folder of its own, and the importer
// fetches it from app://folevi/_import/<token> (apps/mac AppScheme streams it from here). Nothing has a size
// limit. The files go as soon as the next batch is read, when an import starts, and when the app quits.
#if os(macOS)
import Foundation

public final class AppleNotesStaging: @unchecked Sendable {
    public static let shared = AppleNotesStaging()
    /// The page's address for a staged file.
    public static let pathPrefix = "/_import/"
    public static let origin = "app://folevi"

    private let root: URL
    private let lock = NSLock()
    private var files: [String: URL] = [:]

    public init(root: URL = FileManager.default.temporaryDirectory.appendingPathComponent("folevi-apple-notes-import", isDirectory: true)) {
        self.root = root
    }

    /// Keeps `file` (moved, not copied) until the next `discardAll`; its address for the importer.
    public func adopt(_ file: URL) throws -> String {
        let token = UUID().uuidString.lowercased()
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let target = root.appendingPathComponent(token)
        try FileManager.default.moveItem(at: file, to: target)
        lock.lock(); files[token] = target; lock.unlock()
        return Self.origin + Self.pathPrefix + token
    }

    /// Keeps `data` as a file until the next `discardAll`; its address for the importer.
    public func store(_ data: Data) throws -> String {
        let token = UUID().uuidString.lowercased()
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let target = root.appendingPathComponent(token)
        try data.write(to: target)
        lock.lock(); files[token] = target; lock.unlock()
        return Self.origin + Self.pathPrefix + token
    }

    /// The staged file a request path names ("/_import/<token>"), or nil.
    public func file(forPath path: String) -> URL? {
        guard path.hasPrefix(Self.pathPrefix) else { return nil }
        let token = String(path.dropFirst(Self.pathPrefix.count))
        guard token.count >= 8, token.count <= 80, token.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" }) else { return nil }
        lock.lock(); defer { lock.unlock() }
        return files[token]
    }

    /// Removes every staged file (and whatever an earlier run of the app left there).
    public func discardAll() {
        lock.lock()
        files.removeAll()
        lock.unlock()
        try? FileManager.default.removeItem(at: root)
    }

    public var count: Int {
        lock.lock(); defer { lock.unlock() }
        return files.count
    }
}
#endif
