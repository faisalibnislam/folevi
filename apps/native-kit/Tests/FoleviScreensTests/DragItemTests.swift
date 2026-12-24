// What a card's drop target reads from a drag (FolderDrop.performDrop): a note or folder dragged with `.draggable`
// comes as an item provider with Folevi's own type, its data the JSON CodableRepresentation writes.
#if os(macOS)
import AppKit
#endif
import Foundation
import SwiftUI
import Testing
import UniformTypeIdentifiers
@testable import FoleviScreens

@Suite("Drag items")
struct DragItemTests {
    @Test func aDraggedNoteReadsBackAsJSONData() async throws {
        let provider = NSItemProvider()
        provider.register(NoteDragItem(id: "01ABC", title: "Trip", folderId: nil))
        #expect(provider.hasItemConformingToTypeIdentifier(UTType.foleviNoteRef.identifier))
        let data: Data? = await withCheckedContinuation { done in
            _ = provider.loadDataRepresentation(forTypeIdentifier: UTType.foleviNoteRef.identifier) { data, _ in done.resume(returning: data) }
        }
        let item = try JSONDecoder().decode(NoteDragItem.self, from: try #require(data))
        #expect(item.ids == ["01ABC"])
    }

    @Test func aDraggedFolderReadsBackAsJSONData() async throws {
        let provider = NSItemProvider()
        provider.register(FolderDragItem(id: "F1", name: "Shelf", parentId: nil))
        let data: Data? = await withCheckedContinuation { done in
            _ = provider.loadDataRepresentation(forTypeIdentifier: UTType.foleviFolderRef.identifier) { data, _ in done.resume(returning: data) }
        }
        #expect(try JSONDecoder().decode(FolderDragItem.self, from: try #require(data)).id == "F1")
    }

    /// A dragged note is never taken for a folder, whatever list the system hands over (macOS 27 hands every item).
    @Test func aNoteIsNotReadAsAFolder() {
        let note = NSItemProvider()
        note.registerDataRepresentation(forTypeIdentifier: UTType.foleviNoteRef.identifier, visibility: .all) { _ in nil }
        let folder = NSItemProvider()
        folder.registerDataRepresentation(forTypeIdentifier: UTType.foleviFolderRef.identifier, visibility: .all) { _ in nil }
        #expect(DropInfo.only(.foleviFolderRef, in: [note]).isEmpty)
        #expect(DropInfo.only(.foleviNoteRef, in: [note, folder]) == [note])
        #expect(DropInfo.only(.foleviFolderRef, in: [note, folder]) == [folder])
    }

    #if os(macOS)
    /// The Mac reads a drop off the drag's pasteboard: every note of it, and no note as a folder.
    @Test func aDropReadsItsPasteboard() throws {
        let board = NSPasteboard(name: .init("com.folevi.test.drop-\(UUID().uuidString)"))
        defer { board.releaseGlobally() }
        board.clearContents()
        let items = try ["01A", "01B"].map { id in
            let item = NSPasteboardItem()
            item.setData(try JSONEncoder().encode(NoteDragItem(id: id, title: "Trip", folderId: nil)), forType: .init(UTType.foleviNoteRef.identifier))
            return item
        }
        board.writeObjects(items)
        #expect(DropData.decoded(.foleviNoteRef, as: NoteDragItem.self, on: board).flatMap(\.ids) == ["01A", "01B"])
        #expect(DropData.decoded(.foleviFolderRef, as: FolderDragItem.self, on: board).isEmpty)
    }
    #endif
}
