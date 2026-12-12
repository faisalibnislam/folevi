#if os(macOS)
import Foundation
import Testing
import FoleviEngine
@testable import FoleviMac
@testable import FoleviScreens

@Suite("Tasks grouping and invite routes")
struct TasksGroupingAndInviteTests {
    @Test func groupByWhenBucketsOverdueTodayUpcomingAndNoDate() {
        let tasks = [
            TaskRow(id: "1", noteId: "n1", noteTitle: "N1", title: "Late", status: "open", dueDate: "2026-12-10", updatedAt: 1, overdue: true),
            TaskRow(id: "2", noteId: "n1", noteTitle: "N1", title: "Now", status: "open", dueDate: "2026-12-12", updatedAt: 2, overdue: false),
            TaskRow(id: "3", noteId: "n1", noteTitle: "N1", title: "Soon", status: "open", dueDate: "2026-12-15", updatedAt: 3, overdue: false),
            TaskRow(id: "4", noteId: "n1", noteTitle: "N1", title: "Someday", status: "open", dueDate: nil, updatedAt: 4, overdue: false),
        ]

        let grouped = WebTasksGrouping.groupByWhen(tasks, todayYMD: "2026-12-12")
        #expect(grouped.map(\.key) == ["overdue", "today", "upcoming", "nodate"])
        #expect(grouped.map(\.label) == ["Overdue", "Today", "Upcoming", "No date"])
        #expect(grouped[0].items.map(\.id) == ["1"])
        #expect(grouped[1].items.map(\.id) == ["2"])
        #expect(grouped[2].items.map(\.id) == ["3"])
        #expect(grouped[3].items.map(\.id) == ["4"])
    }

    @Test @MainActor func moreScreenRecognizesInviteRoutes() {
        #expect(MoreScreen.clear(.web("/invite/tok-1")))
        #expect(MoreScreen.clear(.web("/share-invite/tok-2")))
        #expect(MoreScreen.clear(.web("/folder-invite/tok-3")))
    }
}
#endif
