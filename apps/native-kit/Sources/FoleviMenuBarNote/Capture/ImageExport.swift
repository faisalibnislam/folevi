import AppKit
import UniformTypeIdentifiers

/// A note's screenshots as files to hand out (owner, 2026-11-29): dragged to Finder, Slack, Claude or anywhere, copied,
/// saved or shown in Quick Look, each is a full-size PNG named "Folevi Screenshot 2026-11-29 at 14.03.12.png". The
/// files live in Folevi's own temporary folder, one subfolder per file so the name stays clean, and go when the
/// screenshot leaves the note or the app starts again.
enum ImageExport {
    /// Folevi's folder of handed-out screenshots.
    static let folder: URL = FileManager.default.temporaryDirectory.appending(path: "Folevi Menu Note Screenshots", directoryHint: .isDirectory)

    nonisolated(unsafe) private static let nameFormat: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd 'at' HH.mm.ss"
        return f
    }()
    private static let lock = NSLock()

    /// "Folevi Screenshot 2026-11-29 at 14.03.12.png".
    static func fileName(captured: Date) -> String {
        let stamp = lock.withLock { nameFormat.string(from: captured) }
        return "Folevi Screenshot \(stamp).png"
    }

    /// Writes `png` as `name` in a folder of its own; nil if it couldn't.
    static func write(_ png: Data, name: String) -> URL? {
        let dir = folder.appending(path: UUID().uuidString, directoryHint: .isDirectory)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let file = dir.appending(path: name)
            try png.write(to: file, options: .atomic)
            return file
        } catch {
            return nil
        }
    }

    /// Removes a handed-out file and its folder.
    static func discard(_ file: URL) {
        try? FileManager.default.removeItem(at: file.deletingLastPathComponent())
    }

    /// Every handed-out file, from earlier runs too.
    static func discardAll() {
        try? FileManager.default.removeItem(at: folder)
    }

    /// The pasteboard: the picture (to paste into a chat or document) and the file (to paste into Finder).
    @MainActor
    static func copy(png: Data, file: URL) {
        let item = NSPasteboardItem()
        item.setData(png, forType: .png)
        item.setString(file.absoluteString, forType: .fileURL)
        let board = NSPasteboard.general
        board.clearContents()
        board.writeObjects([item])
    }
}
