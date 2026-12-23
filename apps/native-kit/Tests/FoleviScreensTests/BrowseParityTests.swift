// Browsing, matched to the web: the tag and Empty Trash dialogs, a list that couldn't load, the selection rectangle,
// Home's review line, a notification's file and links to a block.
import Foundation
import Testing
@testable import FoleviScreens
import FoleviEngine

@Suite("Browsing parity") @MainActor
struct BrowseParityTests {
    private func defaults() -> UserDefaults {
        let name = "folevi.browse.\(UUID().uuidString)"
        return UserDefaults(suiteName: name)!
    }

    @Test func aPathNamesABlockOrAComment() {
        #expect(FrameNoteSpot(path: "/d/n1#block-b2") == FrameNoteSpot(noteId: "n1", blockId: "b2"))
        #expect(FrameNoteSpot(path: "/d/n1#comment-t3") == FrameNoteSpot(noteId: "n1", threadId: "t3"))
        #expect(FrameNoteSpot(path: "/d/n1#block-a%20b")?.blockId == "a b")
        #expect(FrameNoteSpot(path: "/d/n1") == nil)
        #expect(FrameNoteSpot(path: "/d/n1#block-") == nil)
        #expect(FrameNoteSpot(path: "/tasks#block-b2") == nil)
    }

    @Test func theSelectionRectangleTakesWhatItTouches() {
        let r = ListSelection.rect(from: CGPoint(x: 90, y: 120), to: CGPoint(x: 10, y: 20))
        #expect(r == CGRect(x: 10, y: 20, width: 80, height: 100))
        let frames = ["a": CGRect(x: 0, y: 0, width: 50, height: 50), "b": CGRect(x: 60, y: 60, width: 50, height: 50), "c": CGRect(x: 200, y: 0, width: 50, height: 50)]
        #expect(ListSelection.touched(by: r, frames: frames, shown: ["a", "b", "c"]) == ["a", "b"])
        #expect(ListSelection.touched(by: r, frames: frames, shown: ["a"]) == ["a"], "a card that's gone is never picked")
        #expect(ListSelection.touched(by: r, frames: frames, shown: ["a", "b", "c"], base: ["c"]) == ["a", "b", "c"], "added to what was picked")
    }

    @Test func homeSaysWhatComesLaterToday() {
        #expect(HomeModel.reviewsText(waiting: 1, later: 0) == "1 card to review.")
        #expect(HomeModel.reviewsText(waiting: 3, later: 2) == "3 cards to review, 2 more later today.")
        #expect(HomeModel.reviewsText(waiting: 0, later: 1) == "All caught up. 1 card later today.")
        #expect(HomeModel.reviewsText(waiting: 0, later: 0) == "All caught up for today.")
    }

    @Test func emptyTrashSaysTheServersCount() async {
        let engine = FakeEngine()
        engine.values["trash.summary"] = Fixtures.value("view.trash.summary.json")
        let model = NotesListModel(client: engine.client(), kind: NotesListKind(.trash), defaults: defaults())
        await eventually { model.total == 25 }
        #expect(NotesListModel.emptyTrashText(nil) == "Counting the notes in Trash…")
        model.confirmation = .emptyTrash(25)
        await eventually { model.trashSummary?.value != nil }
        #expect(model.canConfirm(.emptyTrash(25)))
        #expect(model.confirmationText(.emptyTrash(25)).message == "12 notes will be permanently deleted, including attachments and version history. This can’t be undone. 2 you don’t have permission to delete will stay in Trash.")
        model.confirmation = nil
        #expect(model.trashSummary == nil, "the count is watched only while it's asked")
        #expect(!model.canConfirm(.emptyTrash(25)))
        #expect(NotesListModel.emptyTrashText(.init(total: 1, deletable: 1, more: false)).hasPrefix("1 note will be"))
        #expect(NotesListModel.emptyTrashText(.init(total: 500, deletable: 500, more: true)).hasPrefix("500+ notes will be"))
    }

    @Test func addTagWorksOnTheWholeSelection() async {
        let engine = FakeEngine()
        let model = NotesListModel(client: engine.client(), kind: NotesListKind(.all), defaults: defaults())
        await eventually { model.total == 25 }
        model.selection = [model.loadedRows[0].id, model.loadedRows[1].id]
        #expect(model.bulkActions(tabs: false, tags: true).contains(.tags))
        #expect(!model.bulkActions(tabs: false).contains(.tags))
        await model.runBulk(.tags)
        #expect(model.tagging?.count == 2)
    }

    @Test func aListThatCouldntLoadSaysSoAndTriesAgain() async {
        let engine = FakeEngine(rows: 0)
        let model = NotesListModel(client: engine.client(), kind: NotesListKind(.starred), defaults: defaults())
        #expect(!model.loadFailed)
        #expect(model.loadFailedTitle == "Couldn’t load your bookmarks")
        await eventually { !engine.windows.isEmpty }
        let asked = engine.windows.count
        model.retry()
        await eventually { engine.windows.count > asked }
        #expect(engine.windows.count > asked)
    }

    @Test func aDeliveredFileHasADownload() {
        let model = NotificationsModel(client: FakeEngine().client())
        guard case .array(let rows)? = Fixtures.value("view.notifications.list.json")["rows"], case .object(var row)? = rows.first else { Issue.record("no rows"); return }
        let plain = try! JSONValue.object(row).decode(NotificationRow.self)
        #expect(model.download(plain) == nil)
        row["fileId"] = .string("file_9")
        row["route"] = .string("/settings/data")
        let file = try! JSONValue.object(row).decode(NotificationRow.self)
        guard case .downloadFile(let id)? = model.download(file) else { Issue.record("no download"); return }
        #expect(id == "file_9")
        guard case .openRoute? = model.intent(for: file) else { Issue.record("the row itself still opens its page"); return }
    }
}
