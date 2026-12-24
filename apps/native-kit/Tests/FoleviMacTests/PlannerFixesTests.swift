// Tasks and the Calendar on the Mac, the 2026-12-24 audit's section B (docs/audit/MAC-UI-AUDIT-2026-12-24.md): one clock
// for every time, the month and the week that fit the window, the day picked going along with the page, and the rows' order.
#if os(macOS)
import AppKit
import SwiftUI
import Testing
import FoleviEngine
@testable import FoleviMac
@testable import FoleviScreens

@Suite("Tasks and Calendar fixes", .serialized) @MainActor
struct PlannerFixesTests {
    private func row(_ id: String, due: String? = nil, time: String? = nil, status: String = "open", title: String? = nil, note: String = "Inbox") -> TaskRow {
        TaskRow(id: id, noteId: "n", noteTitle: note, title: title ?? id, status: status, dueDate: due, dueTime: time, updatedAt: 1, overdue: false)
    }

    /// A calendar at a layout; the layout kept on this Mac is put back.
    private func state(_ layout: WebCalendarLayout = .month) -> WebCalendarState {
        let kept = UserDefaults.standard.string(forKey: WebCalendarState.layoutKey)
        defer { UserDefaults.standard.set(kept, forKey: WebCalendarState.layoutKey) }
        let s = WebCalendarState(base: CalendarModel(client: DemoEngine().client(), defaults: UserDefaults(suiteName: "planner.\(UUID().uuidString)")!))
        s.layout = layout
        return s
    }

    // MARK: One clock

    @Test func timesFollowTheClockSetting() {
        #expect(PlannerDates.timeLabel("15:00", h24: false) == "3:00 PM")
        #expect(PlannerDates.timeLabel("15:00", h24: true) == "15:00")
        #expect(PlannerDates.timeLabel("00:30", h24: false) == "12:30 AM")
        #expect(PlannerDates.timeLabel("12:05", h24: false) == "12:05 PM")
        #expect(PlannerDates.timeLabel("soon", h24: false) == "soon")
        // A chip and the week's hours: ":00" goes on a 12-hour clock only.
        #expect(PlannerDates.clock(15 * 60, short: true, h24: false) == "3 PM")
        #expect(PlannerDates.clock(15 * 60 + 15, short: true, h24: false) == "3:15 PM")
        #expect(PlannerDates.clock(9 * 60, short: true, h24: true) == "09:00")
        #expect(DayClock.is24Hour(Locale(identifier: "en_GB")))
        #expect(!DayClock.is24Hour(Locale(identifier: "en_US")))
    }

    @Test func anEventsHoursUseTheSameClock() {
        let utc = TimeZone(identifier: "UTC")!
        let e = CalendarEvent(id: "e", calendarId: "c", calendarName: "Work", color: "moss", title: "Review", location: "", description: "", start: 1_792_836_000_000, end: 1_792_839_600_000, allDay: false)
        let day = PlannerDates.format(TaskDates.day(ms: e.start, timeZone: utc), "EEEMMMd")
        let from = TaskDates.minuteOfDay(ms: e.start, timeZone: utc)
        #expect(eventWhen(e, timeZone: utc, h24: false) == "\(day), \(PlannerDates.clock(from, h24: false)) to \(PlannerDates.clock(from + 60, h24: false))")
        #expect(eventWhen(e, timeZone: utc, h24: true) == "\(day), \(PlannerDates.time(from)) to \(PlannerDates.time(from + 60))")
    }

    // MARK: What fits

    @Test func moreTakesAPlaceOfItsOwn() {
        #expect(MonthFit.split(total: 3, capacity: 3) == (3, 0))
        #expect(MonthFit.split(total: 7, capacity: 3) == (2, 5))
        #expect(MonthFit.split(total: 0, capacity: 3) == (0, 0))
        #expect(MonthFit.split(total: 4, capacity: 1) == (0, 4))
        // A lower week has room for fewer.
        #expect(MonthFit.capacity(rowHeight: MonthFit.stackedRow, base: 104) == 2)
        // What a day draws is never taller than the day: its number, the chips and "+N more".
        for height in stride(from: MonthFit.stackedRow, through: MonthFit.tallest, by: 1) {
            let n = MonthFit.capacity(rowHeight: height, base: 104)
            #expect(6 + 24 + 4 + CGFloat(n) * MonthFit.chip - 2 + 6 <= height)
        }
    }

    @Test func theWeeksHoursEndWithTheWindow() {
        for visible in stride(from: CGFloat(170), through: 1200, by: 7) {
            let fit = CalendarFit.hours(visible: visible, least: HourGrid.hour)
            #expect(fit.hour >= HourGrid.hour)
            #expect(fit.count < 24)
            // Whole hours and the first one's name: the height is used up.
            #expect(abs(CGFloat(fit.count) * fit.hour + HourGrid.lead - visible) < 0.01)
            // The last screenful starts at an hour's name, not part of the way through one.
            let end = 24 * fit.hour - visible
            #expect(abs(end - (CGFloat(24 - fit.count) * fit.hour - HourGrid.lead)) < 0.01)
        }
        #expect(CalendarFit.hours(visible: 1500, least: HourGrid.hour).count == 24)
    }

    @Test func theWeekOpensAtAWholeHour() {
        // An hour before now, never past the last screenful.
        #expect(HourGrid.openHour(now: 10 * 60 + 20, showsToday: true, visible: 10) == 9)
        #expect(HourGrid.openHour(now: 23 * 60 + 24, showsToday: true, visible: 10) == 14)
        #expect(HourGrid.openHour(now: 23 * 60 + 24, showsToday: true, visible: 4) == 20)
        #expect(HourGrid.openHour(now: 5, showsToday: true, visible: 10) == 0)
        // Another week: 6:00.
        #expect(HourGrid.openHour(now: 23 * 60, showsToday: false, visible: 10) == 6)
    }

    @Test func theListGoesUnderANarrowMonth() {
        // The smallest window's page (820 pt less the sidebar and the margin) is narrower than both need.
        #expect(820 - MacLook.sidebarWidth - MacLook.containerMargin < CalendarFit.besideFrom)
        // Where it is beside, a day keeps room for a few words.
        let width = CalendarFit.besideFrom
        #expect((width - MacLook.contentInset * 2 - CalendarFit.aside(width) - 24) / 7 > 70)
    }

    // MARK: The day picked

    @Test func aDaysTasksAreInOrder() {
        let day = [row("late", time: "18:00"), row("b"), row("early", time: "08:00"), row("a"), row("same", time: "08:00")]
        #expect(WebCalendarState.ordered(day).map(\.id) == ["b", "a", "early", "same", "late"])
    }

    @Test func pagingTakesTheDayAlong() {
        let s = state()
        s.show("2027-01-31")
        #expect(s.month == "2027-01" && s.selected == "2027-01-31")
        s.move(1)
        #expect(s.month == "2027-02" && s.selected == "2027-02-28")
        s.move(-1)
        #expect(s.selected == "2027-01-28")
        s.setLayout(.week)
        s.move(1)
        #expect(s.selected == "2027-02-04")
        #expect(s.weekDays.contains(s.selected))
        #expect(s.weekDays[0] == "2027-02-01")
        s.step(-4)
        #expect(s.selected == "2027-01-31" && s.weekDays.contains("2027-01-31"))
        s.setLayout(.month)
        #expect(s.month == "2027-01")
    }

    @Test func aWeekOverTwoMonthsOpensThePickedDaysMonth() {
        let s = state(.week)
        s.show("2026-12-31")
        s.step(1)
        #expect(s.selected == "2027-01-01" && s.weekDays.first == "2026-12-28")
        s.setLayout(.month)
        #expect(s.month == "2027-01")
    }

    @Test func aLinkToADayOpensItOnce() {
        let s = state(.agenda)
        s.show("2027-03-11")
        #expect(s.layout == .month && s.month == "2027-03" && s.selected == "2027-03-11")
        s.goToday()
        let today = s.selected
        s.show("2027-03-11") // Its tab again.
        #expect(s.selected == today)
        s.show("not a day")
        #expect(s.selected == today)
    }

    // MARK: Dropping a task

    /// The drag's own pasteboard answers first; a provider only when it has no words.
    @Test func aDroppedTaskIsReadAtOnce() async {
        var got: [String] = []
        #expect(dropTask([], text: "blk_1") { got.append($0) })
        await wait { got.count == 1 }
        #expect(dropTask([NSItemProvider(object: "blk_2" as NSString)], text: nil) { got.append($0) })
        await wait { got.count == 2 }
        #expect(got == ["blk_1", "blk_2"])
        #expect(!dropTask([], text: nil) { got.append($0) })
        #expect(!dropTask([], text: "") { got.append($0) })
    }

    private func wait(_ done: () -> Bool) async {
        for _ in 0..<200 where !done() { try? await Task.sleep(for: .milliseconds(10)) }
    }

    // MARK: Tasks

    @Test func myTasksOnlyWhereThereAreOthers() {
        #expect(!WebTaskView.offered(inWorkspace: false, showing: .all).contains { $0.0 == .mine })
        #expect(WebTaskView.offered(inWorkspace: true, showing: .all).contains { $0.0 == .mine })
        #expect(WebTaskView.offered(inWorkspace: false, showing: .mine).contains { $0.0 == .mine })
    }

    @Test func aDoneTaskIsNotOverdue() {
        let groups = WebTasksGrouping.groupByWhen([row("a", due: "2026-12-20"), row("b", due: "2026-12-20", status: "done")], todayYMD: "2026-12-24")
        #expect(groups.map(\.key) == ["overdue", "today"])
        #expect(groups[0].items.map(\.id) == ["a"])
    }

    @Test func theFilterForgivesSpacesAndAccents() {
        let memo = TaskRowsMemo()
        let tasks = [row("1", title: "Try the café"), row("2", title: "Invoice"), row("3", title: "Call", note: "Zürich trip")]
        let value = TasksValue(view: .all, groups: [TaskGroup(id: "n", kind: .note, title: "Inbox", tasks: tasks)], total: 3)
        #expect(memo.rows(value, view: .all, gone: [], filter: "cafe").map(\.id) == ["1"])
        #expect(memo.rows(value, view: .all, gone: [], filter: "invoice ").map(\.id) == ["2"])
        #expect(memo.rows(value, view: .all, gone: [], filter: "zurich").map(\.id) == ["3"])
        #expect(memo.total == 3)
        #expect(memo.sorts == 1)
    }

    @Test func thePrioritysFlagIsAPictureInTheText() {
        #expect(PriorityFlag.image.isTemplate)
        #expect(PriorityFlag.image.size == NSSize(width: 12, height: 12))
        #expect(PriorityFlag.name("high") == "High priority")
    }

    /// The Mac's filter is the page bar's, as every list's; no link in a task dialog is the system's blue.
    @Test func theFilterIsInThePagesBar() throws {
        let tasks = try ListLinesTests.source("Planner/WebTasksScreen.swift")
        #expect(tasks.contains(".filter(\"Filter tasks\", text: $model.filter)"))
        #expect(!(try ListLinesTests.source("Planner/PlannerDialogs.swift")).contains(".buttonStyle(.link)"))
    }
}
#endif
