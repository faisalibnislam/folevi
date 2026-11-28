// The caches and limits of the performance pass of 28 November 2026: each gives exactly what the work it replaced
// gave, and does that work only when its inputs change.
import Foundation
import Testing
@testable import FoleviEngine
@testable import FoleviScreens

@Suite("Performance caches") @MainActor
struct PerformanceCacheTests {
    @Test func lazySlotsSkipHiddenPositionsAsTheFullBuildDid() async {
        let engine = FakeEngine(rows: 600)
        let model = NotesListModel(client: engine.client(), kind: NotesListKind(.all), defaults: UserDefaults(suiteName: "folevi.tests.\(UUID().uuidString)")!)
        await eventually { model.total == 600 }
        let state = model.store.state
        let hiddenIds: Set<String> = [state.order[0], state.order[3], state.order[4], state.order[150]]
        let hiddenAt = state.order.indices.filter { hiddenIds.contains(state.order[$0]) }.map { state.start + $0 }
        let lazy = NoteSlots(state: state, hidden: hiddenAt)
        // The old build: every position, the hidden ones left out.
        var full: [NoteSlot] = []
        for i in 0..<state.total {
            let row = state.row(at: i)
            if let row, hiddenIds.contains(row.id) { continue }
            full.append(NoteSlot(index: i, row: row))
        }
        #expect(lazy.count == full.count)
        #expect(Array(lazy) == full)
        #expect(lazy.positioned.map(\.at) == Array(0..<full.count))
        #expect(lazy.positioned.map(\.id) == full.map(\.id))
    }

    @Test func slotsAndLoadedRowsAreKeptUntilTheListChanges() async {
        let engine = FakeEngine(rows: 300)
        let model = NotesListModel(client: engine.client(), kind: NotesListKind(.all), defaults: UserDefaults(suiteName: "folevi.tests.\(UUID().uuidString)")!)
        await eventually { model.total == 300 }
        let identity = model.slotIdentity
        #expect(model.slotIdentity == identity, "the same list, the same identity")
        #expect(model.slots.count == 300)
        #expect(model.loadedRows.map(\.id) == model.store.rows.map(\.id))
        // The window moves: the identity follows (rows came in where placeholders were).
        for i in 250..<270 { model.slotAppeared(i) }
        await eventually("window moved") { model.slots[260].row != nil }
        #expect(model.slotIdentity != identity)
        // Drawn slots keep every position, hidden or not, with each note's id as its identity.
        #expect(model.drawnSlots.count == 300)
        #expect(model.drawnSlots[260].id == model.store.row(at: 260)?.id)
    }

    @Test func taskRowsSortOncePerChangeAndFilterTheSortedList() {
        func task(_ id: String, _ title: String, due: String?, updated: Double) -> TaskRow {
            TaskRow(id: id, noteId: "n", noteTitle: "Trip notes", title: title, status: "open", dueDate: due, updatedAt: updated, overdue: false)
        }
        let value = TasksValue(view: .all, groups: [
            TaskGroup(id: "n", kind: .note, title: "Trip notes", tasks: [
                task("a", "Book Kyoto hotel", due: "2026-12-03", updated: 1),
                task("b", "Pack", due: nil, updated: 2),
                task("c", "Call Mum", due: "2026-12-01", updated: 3),
                task("d", "Kyoto rail pass", due: "2026-12-01", updated: 4),
            ]),
        ], total: 4)
        let memo = TaskRowsMemo()
        #expect(memo.rows(value, view: .all, gone: [], filter: "").map(\.id) == ["d", "c", "a", "b"])
        #expect(memo.rows(value, view: .all, gone: [], filter: "KYOTO").map(\.id) == ["d", "a"])
        #expect(memo.rows(value, view: .all, gone: [], filter: "trip").count == 4, "the note's title matches too")
        #expect(memo.sorts == 1, "the filter only narrows what was sorted")
        #expect(memo.rows(value, view: .all, gone: ["d"], filter: "kyoto").map(\.id) == ["a"])
        #expect(memo.sorts == 2)
        #expect(memo.rows(value, view: .inbox, gone: [], filter: "").isEmpty, "another view's list shows nothing")
    }

    @Test func dateFormattersAreMadeOncePerTemplateAndLocale() {
        let locale = Locale(identifier: "en_US")
        let first = TaskDates.formatter("MMMd", locale: locale)
        #expect(TaskDates.formatter("MMMd", locale: locale) === first)
        #expect(TaskDates.formatter("MMMd", locale: Locale(identifier: "de_DE")) !== first)
        #expect(TaskDates.format("2026-10-23", "MMMd", locale: locale) == "Oct 23")
        #expect(TaskDates.cachedFormatterCount <= 65)
    }
}
