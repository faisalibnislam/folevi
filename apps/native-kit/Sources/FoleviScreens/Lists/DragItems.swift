// What a dragged note or folder carries (plan 5.5): a Folevi type for drops inside the app (folder cards, the
// sidebar, the editor turns a note into a page link) and the public link for drops into other apps. The hosts
// declare `com.folevi.note-ref` and `com.folevi.folder-ref` as exported types in their Info.plist.
import CoreTransferable
import Foundation
import SwiftUI
import UniformTypeIdentifiers
#if os(macOS)
import AppKit
#endif

public extension UTType {
    static let foleviNoteRef = UTType(exportedAs: "com.folevi.note-ref")
    static let foleviFolderRef = UTType(exportedAs: "com.folevi.folder-ref")
}

public extension DropInfo {
    /// The dropped items of `type`, and only those, for `performDrop`. macOS 27 answers `itemProviders(for:)` with
    /// every item of a drag that carries any type the view takes, so a dropped note was read as a folder, failed to
    /// decode, and nothing happened at all (found 2026-12-24). Never call it while the drag still hovers: SwiftUI
    /// gives the items out only at the drop, and asking sooner left the window taking no clicks.
    func providers(of type: UTType) -> [NSItemProvider] {
        Self.only(type, in: itemProviders(for: [type]))
    }

    /// Whether the drag over a view carries `type`.
    func carries(_ type: UTType) -> Bool { hasItemsConforming(to: [type]) }

    nonisolated static func only(_ type: UTType, in providers: [NSItemProvider]) -> [NSItemProvider] {
        providers.filter { $0.hasItemConformingToTypeIdentifier(type.identifier) }
    }
}

/// Reading what was dropped, for `performDrop`.
public enum DropData {
    /// The dropped items of `type`, decoded; false when the drop has none. On the Mac they're read straight off the
    /// drag's pasteboard: macOS 27 cancels a provider's load as the drop ends ("The operation was cancelled"), so a
    /// note dropped on a folder lit the folder up and went nowhere (found 2026-12-24).
    @MainActor
    public static func items<T: Decodable & Sendable>(_ type: UTType, as: T.Type, from info: DropInfo, done: @escaping @MainActor ([T]) -> Void) -> Bool {
        let providers = info.providers(of: type)
        guard !providers.isEmpty else { return false }
        #if os(macOS)
        let now = decoded(type, as: T.self, on: NSPasteboard(name: .drag))
        if !now.isEmpty {
            // (After the drop has answered, so what it changes on screen doesn't land in the middle of it.)
            Task { @MainActor in done(now) }
            return true
        }
        #endif
        let collector = Collector<T>(expected: providers.count, done: done)
        for provider in providers {
            collector.loads.append(provider.loadDataRepresentation(forTypeIdentifier: type.identifier) { data, _ in
                let item = data.flatMap { try? JSONDecoder().decode(T.self, from: $0) }
                Task { @MainActor in collector.add(item) }
            })
        }
        return true
    }

    #if os(macOS)
    /// Every item of `type` on a drag's pasteboard, decoded.
    static func decoded<T: Decodable>(_ type: UTType, as: T.Type, on board: NSPasteboard) -> [T] {
        (board.pasteboardItems ?? []).compactMap { item in
            item.data(forType: NSPasteboard.PasteboardType(type.identifier)).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
        }
    }

    /// The plain text a drag carries (a task's id on the calendar).
    @MainActor public static var draggedText: String? { NSPasteboard(name: .drag).string(forType: .string) }
    #endif

    /// Gathers the items as they load, and holds their loads until the last is in (a load let go is cancelled).
    @MainActor
    private final class Collector<T: Sendable> {
        var loads: [Progress] = []
        private var items: [T] = []
        private var left: Int
        private let done: @MainActor ([T]) -> Void
        init(expected: Int, done: @escaping @MainActor ([T]) -> Void) {
            left = expected
            self.done = done
        }
        func add(_ item: T?) {
            if let item { items.append(item) }
            left -= 1
            if left == 0, !items.isEmpty { done(items) }
        }
    }
}

/// One note a drag carries.
public struct NoteRef: Codable, Hashable, Sendable {
    public var id: String
    public var title: String
    /// Its folder now (nil: Drafts), for Undo after a move.
    public var folderId: String?
    public init(id: String, title: String, folderId: String?) {
        self.id = id
        self.title = title
        self.folderId = folderId
    }
}

/// One folder a selection's drag carries along with its notes.
public struct FolderRef: Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    /// Its parent now (nil: the top level).
    public var parentId: String?
    public init(id: String, name: String, parentId: String?) {
        self.id = id
        self.name = name
        self.parentId = parentId
    }
}

/// A dragged note, or a whole selection: dragging a selected note in Select mode (or with several selected on
/// the Mac) carries every selected note that's loaded, and (a folder's page, ListSelection) the selected folders.
public struct NoteDragItem: Codable, Hashable, Sendable, Transferable {
    public var notes: [NoteRef]
    /// Folders of the same selection (dropped on a folder, they go inside it too).
    public var folders: [FolderRef]
    public init(notes: [NoteRef], folders: [FolderRef] = []) {
        self.notes = notes
        self.folders = folders
    }
    public init(id: String, title: String, folderId: String?) {
        self.notes = [NoteRef(id: id, title: title, folderId: folderId)]
        self.folders = []
    }

    // (A drag from an older build carries no folders.)
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        notes = try c.decode([NoteRef].self, forKey: .notes)
        folders = try c.decodeIfPresent([FolderRef].self, forKey: .folders) ?? []
    }

    public var ids: [String] { notes.map(\.id) }
    /// Each note's folder now, for Undo.
    public var from: [String: String?] {
        var out: [String: String?] = [:]
        for n in notes { out[n.id] = n.folderId }
        return out
    }

    public static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .foleviNoteRef)
        ProxyRepresentation { (item: NoteDragItem) in URL(string: FoleviLinks.note(item.notes.first?.id ?? ""))! }
    }
}

public struct FolderDragItem: Codable, Hashable, Sendable, Transferable {
    public var id: String
    public var name: String
    public var parentId: String?
    public init(id: String, name: String, parentId: String?) {
        self.id = id
        self.name = name
        self.parentId = parentId
    }

    public static var transferRepresentation: some TransferRepresentation {
        CodableRepresentation(contentType: .foleviFolderRef)
        ProxyRepresentation { (item: FolderDragItem) in URL(string: FoleviLinks.folder(item.id))! }
    }
}
