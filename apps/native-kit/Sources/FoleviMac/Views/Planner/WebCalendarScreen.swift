// The Calendar on the Mac, drawn as the web's (views/CalendarView.tsx, CalendarWeek.tsx, CalendarSubscriptions.tsx):
// the period as a title with its paging and Today, Calendars (subscriptions by link) and the layout switch (Month,
// Week, Agenda, kept on this Mac); the month grid with the selected day's tasks, events and the unscheduled tasks
// beside it; the week with its all-day row and the hour grid (tasks with a time as half-hour blocks, side by side
// when they overlap, the line at the current time); the agenda of the next 30 days. Tasks drag onto a day (or a
// time) to be rescheduled, with Undo. Arrow keys move between days.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine
import FoleviScreens

enum WebCalendarLayout: String, CaseIterable {
    case month, week, agenda
}

/// What the web Calendar keeps beyond CalendarModel: tasks with completed ones (`tasks.range` includeCompleted),
/// the unscheduled tasks, the subscriptions, and its own month, week and selected day.
@MainActor
@Observable
final class WebCalendarState {
    let base: CalendarModel
    let client: EngineClient
    var layout: WebCalendarLayout { didSet { UserDefaults.standard.set(layout.rawValue, forKey: Self.layoutKey) } }
    var month: String
    var anchor: String
    var selected: String
    private(set) var tasks: ValueStore<TasksRangeValue>
    let unscheduled: ValueStore<TasksRangeValue>
    let calendars: ValueStore<CalendarsValue>
    /// The tasks of the days shown before these: a page of the month or the week draws them until its own arrive, so
    /// paging never empties the days both pages share.
    @ObservationIgnored private var kept: [TaskRow] = []
    @ObservationIgnored private var linked: String?
    private var range: (String, String) = ("", "")
    static let layoutKey = "folevi.mac.calendar.layout"

    init(base: CalendarModel) {
        self.base = base
        client = base.client
        let today = base.today
        layout = UserDefaults.standard.string(forKey: Self.layoutKey).flatMap(WebCalendarLayout.init(rawValue:)) ?? .month
        month = String(today.prefix(7))
        anchor = today
        selected = today
        tasks = base.client.watch(.tasksRange(from: today, to: today, includeCompleted: true))
        unscheduled = base.client.watch(.tasksUnscheduled())
        calendars = base.client.watch(.calendarsList)
        fetch()
    }

    var today: String { base.today }

    /// The Calendar opened at a day (a link to one: `/calendar?date=2027-02-11`).
    func show(_ day: String) {
        // (Once for a link: coming back to its tab keeps where the person went from there.)
        guard TaskDates.isDay(day), day != linked else { return }
        linked = day
        selected = day
        month = String(day.prefix(7))
        anchor = day
        if layout == .agenda { layout = .month }
        fetch()
    }

    /// Whether the tasks of the days shown are still on their way (nothing is said to be empty until they're here).
    var loading: Bool { tasks.value == nil }

    /// A task on any of the calendar's lists, as it is now (a drop carries its id alone).
    func task(_ id: String) -> TaskRow? {
        ((tasks.value?.tasks ?? kept) + (unscheduled.value?.tasks ?? []) + base.overdue).first { $0.id == id }.map(base.edits.shown)
    }

    /// Changes made here that the engine now agrees with (or has newer) go: from every list the calendar draws.
    func reconcile() {
        base.edits.reconcile((base.todayList.value?.groups.flatMap(\.tasks) ?? []) + (unscheduled.value?.tasks ?? []) + (tasks.value?.tasks ?? []))
    }

    /// The Calendar is open: subscribed calendars not read for a while are read again.
    func viewed() {
        Task { [client] in _ = try? await client.command(.settingsRun(key: .convexMutation, args: ["fn": .string("externalCalendars.viewed"), "args": .object([:])])) }
    }

    /// The days the layout shows.
    var weekDays: [String] { (0..<7).map { TaskDates.add(TaskDates.startOfWeek(anchor), days: $0) } }
    var monthDays: [String] { PlannerDates.monthGrid(month) }
    var agendaDays: [String] { (0..<31).map { TaskDates.add(today, days: $0) } }

    /// Watches the tasks of the days shown (and keeps CalendarModel's events on the same days).
    func fetch() {
        let days: [String]
        switch layout {
        case .month: days = monthDays
        case .week: days = weekDays
        case .agenda: days = agendaDays
        }
        let r = (days.first!, days.last!)
        if r != range {
            range = r
            kept = tasks.value?.tasks ?? kept
            tasks.cancel()
            tasks = client.watch(.tasksRange(from: r.0, to: r.1, includeCompleted: true))
        }
        base.select(layout == .month ? "\(month)-01" : layout == .week ? TaskDates.startOfWeek(anchor) : today)
    }

    func setLayout(_ next: WebCalendarLayout) {
        guard next != layout else { return }
        if next == .week { anchor = selected }
        // (The month of the day picked: a week over two months opened the one its first day is in.)
        if next == .month, layout == .week { month = String((weekDays.contains(selected) ? selected : anchor).prefix(7)) }
        layout = next
        fetch()
    }

    /// Tasks by due day, with changes made here: on the Mac the day in order, those without a time first, then by the
    /// clock (the range's own order had 8:00 under 18:00); on the iPad in the range's order.
    var byDate: [String: [TaskRow]] {
        var out: [String: [TaskRow]] = [:]
        for raw in tasks.value?.tasks ?? kept where !base.edits.isGone(raw.id) {
            let t = base.edits.shown(raw)
            guard let d = t.dueDate else { continue }
            out[d, default: []].append(t)
        }
        #if os(macOS)
        return out.mapValues(Self.ordered)
        #else
        return out
        #endif
    }

    /// A day's tasks: all day, then by time; the same time, as they came.
    static func ordered(_ tasks: [TaskRow]) -> [TaskRow] {
        tasks.enumerated().sorted { a, b in
            let x = TaskDates.minutes(a.element.dueTime) ?? -1, y = TaskDates.minutes(b.element.dueTime) ?? -1
            return x == y ? a.offset < b.offset : x < y
        }.map(\.element)
    }

    var unscheduledTasks: [TaskRow] {
        (unscheduled.value?.tasks ?? []).filter { !base.edits.isGone($0.id) }.map { base.edits.shown($0) }.filter { $0.dueDate == nil && $0.status == "open" }
    }

    var failing: Bool { calendars.value?.calendars.contains { $0.lastError != nil } ?? false }
    var feeds: Bool { base.session.value?.mode == .account }

    func move(_ delta: Int) {
        switch layout {
        case .month:
            month = PlannerDates.shiftMonth(month, delta)
            // (The day picked goes along, to the same date of the month shown: left behind, the list beside the month went
            // on about a day that was nowhere in it, and said it had no tasks once its own month was let go.)
            selected = Self.sameDay(as: selected, in: month)
        case .week:
            anchor = TaskDates.add(anchor, days: 7 * delta)
            selected = TaskDates.add(selected, days: 7 * delta)
        case .agenda: return
        }
        fetch()
    }

    /// The day of `day`'s number in a month ("2027-01-31" in February: the 28th).
    static func sameDay(as day: String, in month: String) -> String {
        let last = TaskDates.add(TaskDates.addMonths("\(month)-01", 1), days: -1)
        return min("\(month)-\(day.suffix(2))", last)
    }

    func goToday() {
        month = String(today.prefix(7))
        anchor = today
        selected = today
        fetch()
    }

    /// Arrow keys on a day: the selection moves, the month or week follows.
    func step(_ delta: Int) {
        let next = TaskDates.add(selected, days: delta)
        selected = next
        if layout == .month, !next.hasPrefix(month) { month = String(next.prefix(7)) }
        if layout == .week, !weekDays.contains(next) { anchor = next }
        fetch()
    }
}

/// The calendar's short headings (MAC-20).
enum CalendarHeading {
    /// "Nov 2 to 8" in one month, "Nov 30 to Dec 6" across two, "Dec 28 to Jan 3, 2027" across years.
    static func week(first: String, last: String) -> String {
        let a = PlannerDates.format(first, "MMMd")
        if first.prefix(7) == last.prefix(7) { return "\(a) to \(Int(last.suffix(2)) ?? 0)" }
        if first.prefix(4) == last.prefix(4) { return "\(a) to \(PlannerDates.format(last, "MMMd"))" }
        return "\(a) to \(PlannerDates.format(last, "MMMdyyyy"))"
    }
}

func calendarColor(_ key: String) -> ColorPair { PV(key == "muted" ? "color-ink-muted" : "color-\(key)") }

struct WebCalendarScreen: View {
    @State private var state: WebCalendarState
    @State private var tasks: PlannerTasks
    let frame: FrameModel
    @State private var bodyHeight: CGFloat = 748
    /// The height the calendar has on screen, clear of the card's bar (the native look's month fits it).
    @State private var visibleHeight: CGFloat = 0
    /// The calendar's width (an iPad's narrow content beside today's sidebar puts the day's list under the month).
    @State private var bodyWidth: CGFloat = 0
    /// The all-day row's height (the Mac's week gives the hours what it leaves).
    @State private var allDayHeight: CGFloat = 50
    @FocusState private var gridFocused: Bool
    @Environment(\.colorScheme) private var scheme
    /// The Mac's native look (NativeChrome).
    @Environment(\.nativeChrome) private var chrome
    /// The card's glass controls take the views and actions (the Mac's native look).
    @Environment(\.cardSlot) private var slot

    init(model: CalendarModel, frame: FrameModel) {
        self.frame = frame
        let state = WebCalendarState(base: model)
        if case .calendar(let day?) = frame.route { state.show(day) }
        _state = State(initialValue: state)
        _tasks = State(initialValue: PlannerTasks(frame: frame, host: model))
    }

    var body: some View {
        let content = PS("cal.content").resolve(scheme)
        let byDate = state.byDate
        let events = state.base.eventsByDay
        QuietScrollView {
            VStack(alignment: .leading, spacing: 0) {
                // (The Mac's native look: the range, ‹ Today ›, the views, Calendars and Subscribe are all in the card's
                // glass controls, as the owner's reference has them; the calendar starts at the top.)
                if slot == nil {
                    toolbar
                }
                // Month, Week and Agenda trade places with a short crossfade.
                Group {
                    switch state.layout {
                    case .month: month(byDate: byDate, events: events)
                    case .week: week(byDate: byDate, events: events)
                    case .agenda: agenda(byDate: byDate, events: events)
                    }
                }
                .id(state.layout)
                .transition(.opacity)
                .animation(WebMotion.change(WebMotion.viewSwitch), value: state.layout)
            }
            .padding(contentInsets(content))
            .frame(maxWidth: MacLook.pick(MacLook.contentMaxWidth, 1180))
            .frame(maxWidth: .infinity)
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { bodyHeight = $0 }
        .onGeometryChange(for: CGFloat.self) { $0.size.width.rounded() } action: { bodyWidth = $0 }
        // What shows of the calendar: the scroller's own height (it is laid out under the card's bar, in the safe area).
        .onGeometryChange(for: CGFloat.self) { $0.size.height.rounded() } action: { visibleHeight = $0 }
        .plannerAnchor(tasks.anchor)
        .onReceive(NotificationCenter.default.publisher(for: .init("folevi.calendar.layout"))) { n in
            if let s = n.object as? String, let l = WebCalendarLayout(rawValue: s) { state.setLayout(l) }
        }
        .onAppear {
            state.base.setVisible(true)
            state.fetch()
            state.viewed()
        }
        .onDisappear { state.base.setVisible(false) }
        .onChange(of: state.tasks.value) { _, _ in state.reconcile() }
        .onChange(of: state.unscheduled.value) { _, _ in state.reconcile() }
        .onChange(of: state.base.todayList.value) { _, _ in state.reconcile() }
        .onChange(of: frame.route) { _, route in if case .calendar(let day?) = route { state.show(day) } }
        .accessibilityIdentifier("calendar-screen")
        .cardItems(key: "\(state.layout.rawValue)|\(heading)|\(state.failing)|\(state.feeds)") { cardItems }
    }

    /// The page's padding. The native look's month ends `MonthFit.below` above the card's edge: with the web's 100 pt
    /// under it, a month that fitted the window still scrolled.
    private func contentInsets(_ content: WebComputedStyle) -> EdgeInsets {
        var insets = content.padding.edgeInsets
        #if os(macOS)
        insets.top = MacLook.contentTop
        // (Fits: the month and the week with their list beside them. Under a narrow window's, the list runs on.)
        if state.layout != .agenda, !stacked { insets.bottom = MonthFit.below }
        #else
        if slot != nil { insets.top += 12 }
        if chrome != nil, state.layout == .month { insets.bottom = MonthFit.below }
        #endif
        return insets
    }

    /// Whether the day's list goes under the month (and the Mac's week) instead of beside it: a window too narrow for
    /// both. Beside it at the smallest window, a day of the month was 37 pt wide and every task in it "...".
    private var stacked: Bool {
        bodyWidth > 0 && bodyWidth < MacLook.pick(CalendarFit.besideFrom, 760)
    }

    /// The side list's width.
    private var asideWidth: CGFloat { MacLook.pick(CalendarFit.aside(bodyWidth), 300) }

    /// The height the month and the week have between the bar and the card's edge.
    private var fitHeight: CGFloat {
        let content = PS("cal.content").resolve(scheme)
        return visibleHeight - MacLook.pick(MacLook.contentTop, 12 + content.padding.top) - MonthFit.below
    }

    // MARK: The card's glass controls (CardItems.swift)

    /// The range after the title, then ‹ Today ›; Month, Week and Agenda, Calendars, and Subscribe in "…" at the end.
    /// (Tried both ways, 2026-11-18: the range and ‹ Today › at the top of the calendar too, and after the title; the
    /// title's side read better and gave the grid the room.)
    private var cardItems: CardItems {
        var items = CardItems()
        let state = self.state
        do {
            items.subtitle = shortHeading
            if state.layout != .agenda {
                let unit = state.layout == .month ? "month" : "week"
                items.leading.append(.actions("step", "Go to", [CardOption(id: "prev", title: "Previous \(unit)", symbol: "chevron.left"), CardOption(id: "today", title: "Today"), CardOption(id: "next", title: "Next \(unit)", symbol: "chevron.right")]) { id in
                    switch id {
                    case "prev": state.move(-1)
                    case "next": state.move(1)
                    default: state.goToday()
                    }
                })
            }
        }
        items.trailing.append(.segmented("layout", "Calendar view", WebCalendarLayout.allCases.map { CardOption(id: $0.rawValue, title: $0.rawValue.capitalized) }, selected: state.layout.rawValue) { id in
            if let l = WebCalendarLayout(rawValue: id) { state.setLayout(l) }
        })
        let frame = self.frame
        items.trailing.append(.button("calendars", "Calendars", symbol: "calendar", help: state.failing ? "Calendars (one isn't loading)" : "Calendars", badge: state.failing) { anchor in
            guard let anchor else { return }
            PlannerPanel.popover(below: anchor, alignEnd: true) { _ in CalendarsPopover(state: state, frame: frame) }
        })
        if state.feeds {
            items.trailing.append(.more { [WebMenuEntry(.item("Subscribe in Another Calendar…", icon: .rss, id: "subscribe")) { openFeed() }] })
        }
        return items
    }

    // MARK: The toolbar

    private var heading: String {
        switch state.layout {
        case .month: return PlannerDates.format("\(state.month)-01", "MMMMyyyy")
        case .week:
            let d = state.weekDays
            return "\(PlannerDates.format(d[0], "MMMd")) to \(PlannerDates.format(d[6], "MMMdyyyy"))"
        case .agenda: return "Next 30 days"
        }
    }

    /// A narrow window's heading: "Nov 2 to 8" (MAC-20), "Nov 30 to Dec 6" across months.
    private var shortHeading: String {
        guard state.layout == .week else { return state.layout == .month ? PlannerDates.format("\(state.month)-01", "MMMyyyy") : heading }
        let d = state.weekDays
        return CalendarHeading.week(first: d[0], last: d[6])
    }

    /// The toolbar in one row as the web lays it out; when that doesn't fit (a narrow window with the sidebar
    /// open, MAC-20), the shorter heading and Calendars and Subscribe as icons; narrower still, two rows. The
    /// content's side margins always stay.
    private var toolbar: some View {
        let bar = PS("cal.toolbar").resolve(scheme)
        return ViewThatFits(in: .horizontal) {
            toolbarRow(heading: heading, compact: false).frame(height: bar.height)
            toolbarRow(heading: shortHeading, compact: true).frame(height: bar.height)
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: bar.gap) { headingText(shortHeading); Spacer(minLength: 0) }
                HStack(spacing: bar.gap) { stepper; Spacer(minLength: 0); actions(compact: true) }
            }
        }
        .padding(.bottom, bar.margin.bottom)
    }

    private func toolbarRow(heading: String, compact: Bool) -> some View {
        HStack(spacing: PS("cal.toolbar").resolve(scheme).gap) {
            headingText(heading)
            stepper
            Spacer(minLength: 0)
            actions(compact: compact)
        }
    }

    /// The page's title: the month, the week or "Next 30 days" (the native look: 22 pt semibold, as every page's).
    @ViewBuilder private func headingText(_ text: String) -> some View {
        if chrome != nil {
            Text(text).font(NativeLook.pageTitle).foregroundStyle(NativeLook.label).lineLimit(1).fixedSize().accessibilityAddTraits(.isHeader)
        } else {
            StyledText(text, "cal.heading").fixedSize()
        }
    }

    @ViewBuilder private var stepper: some View {
        let unit = state.layout == .month ? "month" : "week"
        if state.layout != .agenda {
            HStack(spacing: 4) {
                PlannerIconButton(icon: .chevronLeft, label: "Previous \(unit)") { state.move(-1) }
                PlannerButton("Today", style: "cal.today") { state.goToday() }.fixedSize()
                PlannerIconButton(icon: .chevronRight, label: "Next \(unit)") { state.move(1) }
            }
            .fixedSize()
        }
    }

    private func actions(compact: Bool) -> some View {
        HStack(spacing: 6) {
            CalendarsButton(state: state, frame: frame, compact: compact)
            if state.feeds {
                if compact {
                    PlannerIconButton(icon: .rss, label: "Subscribe") { openFeed() }.foleviTooltip("Subscribe")
                } else {
                    PlannerButton("Subscribe", icon: .rss, style: "cal.calendars") { openFeed() }
                }
            }
            WebSeg(items: WebCalendarLayout.allCases.map { SegItem(id: $0.rawValue, title: $0.rawValue.capitalized) }, selected: state.layout.rawValue, base: "cal.layout", fill: false) { id in
                if let l = WebCalendarLayout(rawValue: id) { state.setLayout(l) }
            }
            .fixedSize()
        }
        .fixedSize()
    }

    private func openFeed() {
        PlannerSheet.present(frame, in: tasks.window) { close in CalendarFeedDialog(client: frame.client, frame: frame, close: close) }
    }

    // MARK: Month

    private func month(byDate: [String: [TaskRow]], events: [String: [PlacedEvent]]) -> some View {
        let split = PS("cal.split").resolve(scheme)
        let grid = PS("cal.grid")
        let r = grid.resolve(scheme).radius
        let days = state.monthDays
        let line = PV("color-line").c(scheme)
        // The Mac's native look: the six weeks share the height the window gives them (never less than the web's
        // rows), and the day's tasks and the unscheduled ones scroll beside the month in a list of their own. As
        // one long page, the month's card ran on empty under its last week to the end of that list, and a task far
        // down it could not be dragged to a day: the month had scrolled away.
        // (An iPad's content under 760 pt wide, beside today's sidebar in portrait: the day's tasks and the unscheduled
        // ones go under the month, as today's tablet layout has them; the month's rows keep the web's height. The Mac
        // keeps them beside.)
        let native = chrome != nil && !stacked
        let wd = PS("cal.weekdays").resolve(scheme)
        let base = PS("cal.cell").resolve(scheme).height
        // (Under each other on the Mac, a week a little lower, so the list's heading shows under the month.)
        let rowHeight = native ? MonthFit.rowHeight(visible: fitHeight, header: wd.height, base: base) : stacked ? MacLook.pick(MonthFit.stackedRow, base) : base
        let fits = native || MacLook.pick(chrome != nil, false)
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: split.gap)) : AnyLayout(HStackLayout(alignment: .top, spacing: split.gap))
        return layout {
            VStack(spacing: 0) {
                HStack(spacing: 0) {
                    ForEach(0..<7, id: \.self) { i in
                        let day = TaskDates.add("2024-01-01", days: i)
                        StyledText(PlannerDates.format(day, "EEE"), "cal.weekday").frame(maxWidth: .infinity).padding(.vertical, 8)
                            .accessibilityElement(children: .ignore)
                            .accessibilityLabel(PlannerDates.format(day, "EEEE"))
                            .accessibilityAddTraits(.isHeader)
                    }
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Weekdays")
                .frame(height: wd.height - 1)
                .background(wd.background.color)
                Rectangle().fill(line).frame(height: 1)
                ForEach(0..<6, id: \.self) { w in
                    HStack(spacing: 0) {
                        ForEach(0..<7, id: \.self) { i in
                            let d = days[w * 7 + i]
                            MonthCell(day: d, inMonth: d.hasPrefix(state.month), today: state.today, selected: state.selected == d, last: i == 6, bottom: w == 5, items: byDate[d] ?? [], events: events[d] ?? [], state: state, tasks: tasks,
                                      height: fits ? rowHeight : nil, capacity: MonthFit.capacity(rowHeight: rowHeight, base: base),
                                      focused: gridFocused, pick: { state.selected = $0; gridFocused = true })
                        }
                    }
                }
                if !fits { Spacer(minLength: 0) }
            }
            .frame(maxWidth: .infinity, maxHeight: fits ? nil : .infinity, alignment: .top)
            .clipShape(RoundedRectangle(cornerRadius: r, style: .circular))
            .webBox(grid)
            .focusable()
            .focused($gridFocused)
            .focusEffectDisabled()
            .onKeyPress(phases: .down) { press in arrows(press, week: 7) }
            // The grid is one element holding the days: its name is the month's, theirs their own (a label on a
            // plain stack would name every day in it after the month, F07).
            .accessibilityElement(children: .contain)
            .accessibilityLabel(PlannerDates.format("\(state.month)-01", "MMMMyyyy"))
            .topAligned()
            if native {
                sideList(byDate: byDate, events: events, height: wd.height + rowHeight * 6)
            } else if stacked {
                aside(byDate: byDate, events: events).frame(maxWidth: .infinity, alignment: .leading)
            } else {
                aside(byDate: byDate, events: events).frame(width: 300).topAligned()
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    /// The day's list beside the month and the Mac's week: it scrolls by itself, as tall as they are.
    private func sideList(byDate: [String: [TaskRow]], events: [String: [PlacedEvent]], height: CGFloat) -> some View {
        ScrollView {
            // (Room under the last task for the Ask Foli AI button, which floats over this corner; and at the sides for the
            // rows' hover, which reaches past their words.)
            aside(byDate: byDate, events: events).padding(.bottom, 64).padding(.horizontal, TaskRowLook.outdent)
        }
        .scrollIndicators(.automatic)
        .frame(width: asideWidth + TaskRowLook.outdent * 2, height: height)
        .padding(.horizontal, -TaskRowLook.outdent)
        .environment(\.taskListIsNarrow, MacLook.pick(true, false))
        .topAligned()
    }

    private func arrows(_ press: KeyPress, week: Int) -> KeyPress.Result {
        switch press.key {
        case .leftArrow: state.step(-1)
        case .rightArrow: state.step(1)
        case .upArrow: state.step(-week)
        case .downArrow: state.step(week)
        default: return .ignored
        }
        return .handled
    }

    private func aside(byDate: [String: [TaskRow]], events: [String: [PlacedEvent]]) -> some View {
        let items = byDate[state.selected] ?? []
        let evs = events[state.selected] ?? []
        let card = PS("cal.aside.card").resolve(scheme)
        return VStack(alignment: .leading, spacing: 0) {
            StyledText(PlannerDates.long(state.selected), "cal.aside.title")
            TaskCard {
                if items.isEmpty {
                    #if os(macOS)
                    if state.loading {
                        RoundedRectangle(cornerRadius: 6, style: .circular).fill(PV("color-surface-sunken").c(scheme)).frame(height: 40)
                            .accessibilityLabel("Loading tasks")
                    } else if evs.isEmpty {
                        PlannerEmpty(icon: .calendarCheck, title: "Nothing planned", message: "Drag a task onto this day to schedule it.", inline: true)
                    }
                    #else
                    PlannerEmpty(icon: .calendarCheck, title: "No tasks due", message: "Drag a task onto this day to schedule it.", inline: true)
                    #endif
                }
                ForEach(items, id: \.id) { t in PlannerTaskRow(raw: t, tasks: tasks) }
            }
            .padding(.top, card.margin.top)
            if !evs.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Events").webText(.role(.subheadline, weight: 600)).foregroundStyle(PV("color-ink").c(scheme))
                    TaskCard { ForEach(evs) { p in EventRow(placed: p, timeZone: state.base.timeZone) } }
                }
                .padding(.top, 16)
            }
            PrettyText(state.layout == .week ? "Drag a task to a time to set it, or to the all-day row to keep just the date. Arrow keys move between days." : "Drag tasks between days to reschedule, or use a task’s edit button to pick a date. Arrow keys move between days.", PS("cal.aside.hint").resolve(scheme).text)
                .foregroundStyle(PS("cal.aside.hint").resolve(scheme).color.color)
                .padding(.top, PS("cal.aside.hint").resolve(scheme).margin.top)
            unscheduled(target: state.selected)
        }
    }

    // MARK: Unscheduled

    @ViewBuilder private func unscheduled(target: String, agenda: Bool = false) -> some View {
        // (The Mac says nothing of them until they're here: "Every open task has a date" flashed on every visit.)
        if MacLook.pick(state.unscheduled.value != nil, true) { unscheduledList(target: target, agenda: agenda) }
    }

    private func unscheduledList(target: String, agenda: Bool) -> some View {
        let list = state.unscheduledTasks
        let label = target == state.today ? "today" : PlannerDates.format(target, "MMMd")
        let s = PS("cal.unscheduled").resolve(scheme)
        return VStack(alignment: .leading, spacing: 0) {
            let t = PS("cal.unscheduled.title").resolve(scheme)
            #if os(macOS)
            if agenda {
                TaskGroupHeading(title: "Unscheduled", count: list.isEmpty ? nil : list.count).padding(.bottom, 4)
            } else {
                StyledText("Unscheduled", "cal.unscheduled.title").padding(.bottom, t.margin.bottom).accessibilityAddTraits(.isHeader)
            }
            #else
            StyledText("Unscheduled", "cal.unscheduled.title").padding(.bottom, t.margin.bottom)
            #endif
            if list.isEmpty {
                TaskCard { PlannerEmpty(title: "Nothing unscheduled", message: "Every open task has a date.", inline: true) }
            } else {
                TaskCard {
                    ForEach(list.prefix(8), id: \.id) { task in
                        PlannerTaskRow(raw: task, tasks: tasks) {
                            ScheduleButton(label: label) { tasks.reschedule(task, to: target) }
                                .accessibilityLabel("Schedule “\(task.title.isEmpty ? "Untitled task" : task.title)” for \(label)")
                        }
                    }
                }
            }
            if list.count > 8 {
                let n = list.count - 8
                Button { frame.open(.tasks(MacLook.pick(.inbox, .all))) } label: {
                    Text("\(n) more undated task\(n == 1 ? "" : "s") in Tasks").webText(.role(.subheadline)).underline().foregroundStyle(PV("color-accent").c(scheme))
                }
                .buttonStyle(.webLink)
                .padding(.top, 8)
            }
        }
        .padding(.top, s.margin.top)
    }

    // MARK: Week

    private func week(byDate: [String: [TaskRow]], events: [String: [PlacedEvent]]) -> some View {
        let card = PS("week.card")
        let r = card.resolve(scheme).radius
        let days = state.weekDays
        let line = PV("color-line").c(scheme)
        let head = PS("week.head").resolve(scheme)
        let label = PS("week.allday.label").resolve(scheme)
        #if os(macOS)
        // The week fills the window as the month does, its hours ending with it, and the day's list is beside it: under it,
        // the undated tasks were cut by the window's edge, and gone from sight at the hour one was to be dragged to.
        // (In a narrow window the list goes under, its heading in sight.)
        let room = max(0, fitHeight - (stacked ? 48 : 0) - head.height - allDayHeight - 1)
        let fit = CalendarFit.hours(visible: max(room, HourGrid.lead + HourGrid.hour * 3), least: HourGrid.hour)
        let hour = visibleHeight > 0 ? fit.hour : HourGrid.hour, count = visibleHeight > 0 ? fit.count : 8
        let scrollHeight = count == 24 ? hour * 24 : hour * CGFloat(count) + HourGrid.lead
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 24)) : AnyLayout(HStackLayout(alignment: .top, spacing: 24))
        #else
        let hour = HourGrid.hour, count = 0
        let scrollHeight = min((bodyHeight + 72) * 0.68, 748)
        let layout = AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
        #endif
        return layout {
            VStack(spacing: 0) {
                HStack(spacing: 0) {
                    Color.clear.frame(width: HourGrid.gutter)
                    ForEach(days, id: \.self) { d in
                        let today = d == state.today
                        let n = PS(today ? "week.head.number.today" : "week.head.number")
                        let ns = n.resolve(scheme)
                        HStack(spacing: 6) {
                            StyledText(PlannerDates.format(d, "EEE"), "week.head.day")
                            Text("\(Int(d.suffix(2)) ?? 0)").webText(ns.text).monospacedDigit().foregroundStyle(ns.color.color)
                                .padding(ns.padding.edgeInsets).frame(minWidth: 24, minHeight: 24).webBox(n)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                .frame(height: head.height - 1)
                .background(head.background.color)
                Rectangle().fill(line).frame(height: 1)
                HStack(alignment: .top, spacing: 0) {
                    Text("All day").webText(label.text).foregroundStyle(label.color.color).lineLimit(1)
                        .padding(label.padding.edgeInsets).frame(width: HourGrid.gutter, alignment: .trailing)
                        .topAligned()
                    ForEach(days, id: \.self) { d in
                        AllDayCell(day: d, selected: state.selected == d, items: (byDate[d] ?? []).filter { TaskDates.minutes($0.dueTime) == nil }, events: (events[d] ?? []).filter(\.allDay), state: state, tasks: tasks, focused: gridFocused) {
                            state.selected = $0
                            gridFocused = true
                        }
                            .topAligned()
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { allDayHeight = $0 }
                Rectangle().fill(line).frame(height: 1)
                #if os(iOS)
                .focusable()
                .focused($gridFocused)
                .focusEffectDisabled()
                .onKeyPress(phases: .down) { press in arrows(press, week: 7) }
                #endif
                HourGrid(days: days, today: state.today, byDate: byDate, events: events, state: state, tasks: tasks, hour: hour, visibleHours: count)
                    .frame(height: scrollHeight)
            }
            .frame(maxWidth: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: r, style: .circular))
            .webBox(card)
            #if os(macOS)
            // (The whole week takes the arrow keys, from the day clicked: they were a 1 pt line's under the all-day row.)
            .focusable()
            .focused($gridFocused)
            .focusEffectDisabled()
            .onKeyPress(phases: .down) { press in arrows(press, week: 7) }
            .accessibilityElement(children: .contain)
            .accessibilityLabel("Week, \(CalendarHeading.week(first: days[0], last: days[6]))")
            .topAligned()
            #endif
            #if os(macOS)
            if stacked {
                aside(byDate: byDate, events: events).frame(maxWidth: .infinity, alignment: .leading)
            } else {
                sideList(byDate: byDate, events: events, height: head.height + allDayHeight + 1 + scrollHeight)
            }
            #else
            let hint = PS("week.hint").resolve(scheme)
            PrettyText("Drag a task to a time to set it, or to the all-day row to keep just the date. Select a task to edit it.", hint.text)
                .foregroundStyle(hint.color.color)
                .padding(.top, hint.margin.top)
            unscheduled(target: days.contains(state.selected) ? state.selected : state.today)
            #endif
        }
    }

    // MARK: Agenda

    private func agenda(byDate: [String: [TaskRow]], events: [String: [PlacedEvent]]) -> some View {
        let overdue = state.base.overdue
        let days = state.agendaDays.filter { byDate[$0] != nil || events[$0] != nil || $0 == state.today }
        let title = PS("agenda.section.title").resolve(scheme)
        // The Mac's native look: a day's heading as Tasks' Upcoming has it (NativeHeading, on the rows' own edge),
        // Overdue alone in the warning colour. Every day's heading was in the web's accent, which on the Mac read
        // as six warnings down the page.
        let native = chrome != nil
        return VStack(alignment: .leading, spacing: 24) {
            #if os(macOS)
            if !overdue.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    TaskGroupHeading(title: "Overdue", count: overdue.count, late: true)
                    TaskCard { ForEach(overdue, id: \.id) { t in PlannerTaskRow(raw: t, tasks: tasks) } }
                }
            }
            #else
            if !overdue.isEmpty {
                VStack(alignment: .leading, spacing: native ? 8 : title.margin.bottom) {
                    if native {
                        Text("Overdue").font(NativeLook.heading).foregroundStyle(PV("color-danger").c(scheme)).lineLimit(1)
                            .accessibilityAddTraits(.isHeader)
                            .padding(.leading, PS("tasks.row").resolve(scheme).padding.left)
                    } else {
                        Text("Overdue").webText(title.text).foregroundStyle(PV("color-danger").c(scheme))
                    }
                    TaskCard { ForEach(overdue, id: \.id) { t in PlannerTaskRow(raw: t, tasks: tasks) } }
                }
            }
            #endif
            ForEach(days, id: \.self) { d in
                VStack(alignment: .leading, spacing: MacLook.pick(4, native ? 8 : title.margin.bottom)) {
                    #if os(macOS)
                    let n = byDate[d]?.count ?? 0
                    TaskGroupHeading(title: d == state.today ? "Today" : PlannerDates.long(d), count: n == 0 ? nil : n)
                    #else
                    if native {
                        NativeHeading(d == state.today ? "Today" : PlannerDates.long(d)).padding(.leading, PS("tasks.row").resolve(scheme).padding.left)
                    } else {
                        StyledText(d == state.today ? "Today" : PlannerDates.long(d), "agenda.section.title")
                    }
                    #endif
                    TaskCard {
                        if (byDate[d] ?? []).isEmpty && events[d] == nil, MacLook.pick(!state.loading, true) {
                            Text(MacLook.pick("Nothing planned", "Nothing due.")).webText(.role(.subheadline)).foregroundStyle(PV("color-ink-muted").c(scheme))
                                .padding(.horizontal, TaskRowLook.headingInset).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading)
                        }
                        ForEach(byDate[d] ?? [], id: \.id) { t in PlannerTaskRow(raw: t, tasks: tasks) }
                        ForEach(events[d] ?? []) { p in EventRow(placed: p, timeZone: state.base.timeZone) }
                    }
                }
            }
            unscheduled(target: state.today, agenda: true).padding(.top, -24)
        }
    }
}

// MARK: Month cells

/// The month's rows when it fits the window (the Mac's native look).
enum MonthFit {
    /// A chip's height and the room between two.
    static let chip: CGFloat = 22
    /// The tallest a week gets: past it a tall window leaves room under the month instead of stretching it.
    static let tallest: CGFloat = 172
    /// The room kept under the month, to the card's edge.
    static let below: CGFloat = 16

    /// A week's height: a sixth of what is left under the weekday header, never less than the web's row (`base`:
    /// a shorter window scrolls) and never more than `tallest`. `visible` 0: not measured yet.
    static func rowHeight(visible: CGFloat, header: CGFloat, base: CGFloat) -> CGFloat {
        guard visible > 0 else { return base }
        return min(tallest, max(base, ((visible - header) / 6).rounded(.down)))
    }

    /// A week's height where the day's list is under the month (the Mac's narrow window).
    static let stackedRow: CGFloat = 88

    /// The tasks and events a day has room for: the web's three, one more for each chip of extra height, one less for
    /// each a lower week is short of.
    static func capacity(rowHeight: CGFloat, base: CGFloat) -> Int {
        max(1, 3 + Int(((rowHeight - base) / chip).rounded(.down)))
    }

    /// How many of a day's tasks and events are drawn, and how many "+N more" stands for, which takes a place itself:
    /// drawn under a full day it was over the next week's date.
    static func split(total: Int, capacity: Int) -> (shown: Int, more: Int) {
        guard total > capacity else { return (total, 0) }
        let shown = max(0, capacity - 1)
        return (shown, total - shown)
    }
}

/// Where the Mac's calendar puts the picked day's list: beside the month and the week, or under them.
enum CalendarFit {
    /// The page's width from which the list fits beside the days (a day keeps about 74 pt).
    static let besideFrom: CGFloat = 860

    /// The list's width beside them.
    static func aside(_ width: CGFloat) -> CGFloat { width < 1080 ? 264 : 300 }

    /// The week's hours: `count` whole ones in the height there is, stretched a little so they end with it. The grid then
    /// opens, and stops at midnight, with an hour's own name under the all-day row and not half of it.
    static func hours(visible: CGFloat, least: CGFloat) -> (hour: CGFloat, count: Int) {
        let count = max(1, Int(((visible - HourGrid.lead) / least).rounded(.down)))
        guard count < 24 else { return (max(least, (visible / 24)), 24) }
        return ((visible - HourGrid.lead) / CGFloat(count), count)
    }
}

struct MonthCell: View {
    let day: String
    let inMonth: Bool
    let today: String
    let selected: Bool
    let last: Bool
    /// The last week's row (the native look: its line is the grid's own edge, not drawn twice).
    var bottom = false
    let items: [TaskRow]
    let events: [PlacedEvent]
    let state: WebCalendarState
    let tasks: PlannerTasks
    /// The row's height when the month fits the window (the native look); nil: the web's.
    var height: CGFloat?
    /// How many tasks and events the day shows before "+N more".
    var capacity = 3
    /// The days have the keyboard (the arrow keys): the picked one shows it.
    var focused = false
    var pick: (String) -> Void
    @State private var targeted = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let cell = PS(selected ? "cal.cell.selected" : inMonth ? "cal.cell" : "cal.cell.outside").resolve(scheme)
        let isToday = day == today
        let num = PS(isToday ? "cal.cell.number.today" : inMonth ? "cal.cell.number" : "cal.cell.number.outside")
        let ns = num.resolve(scheme)
        #if os(macOS)
        let split = MonthFit.split(total: items.count + events.count, capacity: capacity)
        let taken = min(items.count, split.shown), room = split.shown - taken, hidden = split.more
        #else
        let taken = min(items.count, capacity), room = max(0, capacity - items.count)
        let hidden = max(0, items.count - capacity) + max(0, events.count - room)
        #endif
        let line = PV("color-line").c(scheme)
        VStack(alignment: .leading, spacing: 0) {
            Text("\(Int(day.suffix(2)) ?? 0)").webText(ns.text).monospacedDigit().foregroundStyle(ns.color.color)
                .padding(ns.padding.edgeInsets).frame(minWidth: 24, minHeight: 24).webBox(num)
            VStack(alignment: .leading, spacing: 2) {
                ForEach(items.prefix(taken), id: \.id) { t in
                    MonthChip(task: t, tasks: tasks)
                }
                ForEach(events.prefix(room)) { p in EventChip(placed: p, timeZone: state.base.timeZone) }
                if hidden > 0 {
                    Text("+\(hidden) more").webText(.role(.footnote)).foregroundStyle(PV("color-ink-muted").c(scheme)).padding(.horizontal, 4)
                }
            }
            .padding(.top, 4)
        }
        .padding(cell.padding.edgeInsets)
        .frame(maxWidth: .infinity, minHeight: height ?? cell.height, maxHeight: height, alignment: .topLeading)
        .background(cell.background.color)
        // (The web's 2% alone was no more than a smudge: the day the list beside the month is about has to be seen.)
        .background(MacLook.pick(selected, false) ? PV("color-heading").c(scheme).opacity(0.035) : .clear)
        .background(targeted ? PV("color-accent-soft").c(scheme) : .clear)
        .overlay(alignment: .bottom) { if !(bottom && height != nil) { Rectangle().fill(line).frame(height: 1) } }
        .overlay(alignment: .trailing) { if !last { Rectangle().fill(line).frame(width: 1) } }
        // (Which day the arrow keys move from, and which one a dragged task would land on.)
        .overlay { if MacLook.pick(focused && selected || targeted, false) { Rectangle().strokeBorder(PV("color-heading").c(scheme).opacity(0.75), lineWidth: 1.5) } }
        .contentShape(Rectangle())
        .webHover(radius: 0)
        .onTapGesture { pick(day) }
        .onDrop(of: [.text], isTargeted: $targeted) { providers in
            dropTask(providers) { id in reschedule(id) }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Self.accessibilityName(day: day, today: today, tasks: items.count, events: events.count))
        #if os(macOS)
        .accessibilityValue(selected ? "Selected" : "")
        #endif
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
        .accessibilityAction { pick(day) }
        .accessibilityIdentifier("calendar-cell-\(day)")
    }

    /// A day as VoiceOver names it (F07): its full date, its own month and year even when it's from the month
    /// before or after, whether it's today, and what's on it.
    static func accessibilityName(day: String, today: String, tasks: Int, events: Int) -> String {
        var out = "\(day == today ? "Today, " : "")\(PlannerDates.format(day, "EEEEMMMMdyyyy")), \(tasks == 0 ? "no tasks" : tasks == 1 ? "1 task" : "\(tasks) tasks")"
        if events > 0 { out += events == 1 ? ", 1 event" : ", \(events) events" }
        return out
    }

    private func reschedule(_ id: String) {
        if let t = state.task(id) { tasks.reschedule(t, to: day) }
    }
}

/// Reads a dragged task's id, for a drop on a day or an hour. On the Mac it comes straight off the drag's pasteboard:
/// macOS 27 cancels a provider's load as the drop ends, so a task let go on another day stayed where it was (DropData).
@MainActor
func dropTask(_ providers: [NSItemProvider], text: String? = draggedTaskText(), _ done: @escaping @MainActor (String) -> Void) -> Bool {
    if let text, !text.isEmpty {
        // (After the drop has answered, so the move doesn't land in the middle of it.)
        Task { @MainActor in done(text) }
        return true
    }
    guard let p = providers.first else { return false }
    // (The load is held until it's in: one let go of is cancelled.)
    let load = TaskDropLoad()
    load.progress = p.loadObject(ofClass: NSString.self) { obj, _ in
        let s = obj as? String
        Task { @MainActor in
            load.progress = nil
            if let s { done(s) }
        }
    }
    return true
}

private final class TaskDropLoad: @unchecked Sendable { var progress: Progress? }

@MainActor
func draggedTaskText() -> String? {
    #if os(macOS)
    DropData.draggedText
    #else
    nil
    #endif
}

/// A task on a month day: accent-soft while open, struck through when done; a click edits it.
struct MonthChip: View {
    let task: TaskRow
    let tasks: PlannerTasks
    var style = "cal.chip"
    var showsTime = true
    @Environment(\.colorScheme) private var scheme
    @State private var width: CGFloat = 0

    /// The task's time before its title: as the Mac writes it, and only where the title keeps room of its own.
    private var time: String {
        guard showsTime, let due = task.dueTime else { return "" }
        #if os(macOS)
        guard width == 0 || width >= 76, let m = TaskDates.minutes(due) else { return "" }
        return PlannerDates.clock(m, short: true) + " "
        #else
        return due + " "
        #endif
    }

    private var tip: String {
        #if os(macOS)
        return [task.dueTime.map { PlannerDates.timeLabel($0) }, task.title.isEmpty ? "Untitled task" : task.title].compactMap { $0 }.joined(separator: " ")
        #else
        return task.title
        #endif
    }

    var body: some View {
        let s = PS(style).resolve(scheme)
        let open = task.status == "open"
        Button { tasks.edit(task) } label: {
            Text("\(time)\(task.title.isEmpty && MacLook.pick(true, !showsTime) ? "Untitled task" : task.title)")
                .webText(s.text)
                .lineLimit(1)
                .truncationMode(.tail)
                .strikethrough(!open)
                .foregroundStyle(open ? s.color.color : PV("color-ink-faint").c(scheme))
                .padding(s.padding.edgeInsets)
                .frame(maxWidth: .infinity, minHeight: s.height, maxHeight: s.height, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: s.radius, style: .circular).fill(open ? s.background.color : PV("color-surface-sunken").c(scheme)))
                .contentShape(Rectangle())
        }
        .buttonStyle(.webHover(radius: s.radius))
        .onGeometryChange(for: CGFloat.self) { $0.size.width.rounded() } action: { width = $0 }
        .foleviTooltip(tip)
        #if os(macOS)
        .accessibilityLabel(tip + (open ? "" : ", done"))
        .webContextMenu { tasks.menu(task) }
        #endif
        .onDrag { NSItemProvider(object: task.id as NSString) }
    }
}

/// A subscribed calendar's event on a month day: muted, its calendar's colour as a dot.
struct EventChip: View {
    let placed: PlacedEvent
    var timeZone: TimeZone = .current
    @Environment(\.colorScheme) private var scheme
    @State private var anchor = PlannerAnchor()
    @State private var over = false

    var body: some View {
        let e = placed.event
        // (Its time on the day it starts, midnight too: only the days after say none.)
        let starts = !placed.allDay && (placed.startMinute > 0 || TaskDates.day(ms: e.start, timeZone: timeZone) == placed.day)
        let time = starts ? MacLook.pick(PlannerDates.clock(placed.startMinute, short: true), PlannerDates.time(placed.startMinute)) + " " : ""
        Button { showEvent(e, anchor: anchor, timeZone: timeZone) } label: {
            HStack(spacing: 4) {
                RoundedRectangle(cornerRadius: 3, style: .circular).fill(calendarColor(e.color).c(scheme)).frame(width: 6, height: 6)
                Text("\(time)\(e.title.isEmpty ? "Untitled event" : e.title)").webText(.role(.footnote)).lineLimit(1)
            }
            .padding(.horizontal, 4)
            .frame(maxWidth: .infinity, minHeight: 20, maxHeight: 20, alignment: .leading)
            .foregroundStyle(PV("color-ink-muted").c(scheme))
            .background(RoundedRectangle(cornerRadius: 4, style: .circular).fill(PV(over ? "color-surface-sunken" : "color-surface").c(scheme)))
            .contentShape(Rectangle())
            .plannerAnchor(anchor)
        }
        .buttonStyle(PlainPress())
        .onHover { over = $0 }
        .foleviTooltip(e.title)
    }
}

@MainActor
func showEvent(_ e: CalendarEvent, anchor: PlannerAnchor, timeZone: TimeZone = .current) {
    guard let v = anchor.view else { return }
    PlannerPanel.popover(below: v) { _ in EventPopover(event: e, timeZone: timeZone) }
}

/// "Tue, Oct 27, 9:00 AM to 10:30 AM" (in the Mac's own clock), "Tue, Oct 27, all day" or a date range
/// (CalendarSubscriptions.tsx eventWhen).
func eventWhen(_ e: CalendarEvent, timeZone: TimeZone, h24: Bool = MacLook.pick(DayClock.is24Hour, true)) -> String {
    let clock: (Int) -> String = { PlannerDates.clock($0, h24: h24) }
    let utc = TimeZone(identifier: "UTC")!
    let fmt: (String) -> String = { PlannerDates.format($0, "EEEMMMd") }
    if e.allDay {
        let first = TaskDates.day(ms: e.start, timeZone: utc)
        let last = TaskDates.day(ms: max(e.start, e.end - 86_400_000), timeZone: utc)
        return first == last ? "\(fmt(first)), all day" : "\(fmt(first)) to \(fmt(last))"
    }
    let sd = TaskDates.day(ms: e.start, timeZone: timeZone), sm = TaskDates.minuteOfDay(ms: e.start, timeZone: timeZone)
    let ed = TaskDates.day(ms: e.end, timeZone: timeZone), em = TaskDates.minuteOfDay(ms: e.end, timeZone: timeZone)
    if e.end <= e.start { return "\(fmt(sd)), \(clock(sm))" }
    if sd == ed { return "\(fmt(sd)), \(clock(sm)) to \(clock(em))" }
    return "\(fmt(sd)), \(clock(sm)) to \(fmt(ed)), \(clock(em))"
}

/// An event in a list (the selected day, the agenda): muted, read-only, opens its details.
struct EventRow: View {
    let placed: PlacedEvent
    let timeZone: TimeZone
    @Environment(\.colorScheme) private var scheme
    @State private var anchor = PlannerAnchor()
    @State private var over = false

    var body: some View {
        let e = placed.event
        Button { showEvent(e, anchor: anchor, timeZone: timeZone) } label: {
            HStack(alignment: .top, spacing: MacLook.pick(12, 10)) {
                RoundedRectangle(cornerRadius: 3, style: .circular).fill(calendarColor(e.color).c(scheme)).frame(width: 10, height: 10).padding(.top, 6)
                    .frame(width: MacLook.pick(TaskRowLook.check, 10)) // (In the checks' column.)
                VStack(alignment: .leading, spacing: 0) {
                    Text(e.title.isEmpty ? "Untitled event" : e.title).webText(WebTextStyle(size: 14, leading: 18.9)).foregroundStyle(PV("color-ink-muted").c(scheme))
                    Text("\(eventWhen(e, timeZone: timeZone)) · \(e.calendarName)").webText(.role(.footnote)).foregroundStyle(PV("color-ink-faint").c(scheme))
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, TaskRowLook.side).padding(.vertical, 10)
            // (The Mac: a task row's own hover. The card's color on the card showed nothing.)
            .background {
                #if os(macOS)
                NativeRowHighlight(selected: false, hovered: over).padding(.vertical, 2)
                #else
                over ? PV("color-surface").c(scheme) : .clear
                #endif
            }
            .contentShape(Rectangle())
            .plannerAnchor(anchor)
        }
        .buttonStyle(PlainPress())
        .onHover { over = $0 }
        .padding(.horizontal, -TaskRowLook.outdent)
    }
}

/// An event's details, read-only.
struct EventPopover: View {
    let event: CalendarEvent
    let timeZone: TimeZone
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let pop = PS("cals.pop")
        let p = pop.resolve(scheme)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                RoundedRectangle(cornerRadius: 3, style: .circular).fill(calendarColor(event.color).c(scheme)).frame(width: 10, height: 10)
                Text(event.calendarName).webText(.role(.footnote))
            }
            .foregroundStyle(PV("color-ink-muted").c(scheme))
            Text(event.title.isEmpty ? "Untitled event" : event.title).webText(.role(.headline, weight: 600)).foregroundStyle(PV("color-heading").c(scheme)).padding(.top, 6)
            Text(eventWhen(event, timeZone: timeZone)).webText(.role(.subheadline)).foregroundStyle(PV("color-ink-muted").c(scheme)).padding(.top, 4)
            if !event.location.isEmpty {
                HStack(alignment: .top, spacing: 6) {
                    WebIconView(.mapPin, size: 14).foregroundStyle(PV("color-ink-faint").c(scheme)).padding(.top, 2)
                    Text(event.location).webText(.role(.subheadline))
                }
                .padding(.top, 8)
            }
            if !event.description.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    Rectangle().fill(PV("color-line").c(scheme)).frame(height: 1)
                    ScrollView { Text(event.description).webText(.role(.subheadline)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 12) }
                        .frame(maxHeight: 240)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(.top, 12)
            }
            Text("From a calendar you subscribe to. Change it in the app it comes from.").webText(.role(.footnote)).foregroundStyle(PV("color-ink-faint").c(scheme)).padding(.top, 12)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(16)
        .frame(width: 320, alignment: .leading)
        .background(WebMaterial(radius: p.radius))
        .webBox(pop)
    }
}

// MARK: The week's rows

struct AllDayCell: View {
    let day: String
    let selected: Bool
    let items: [TaskRow]
    let events: [PlacedEvent]
    let state: WebCalendarState
    let tasks: PlannerTasks
    var focused = false
    var pick: (String) -> Void
    @State private var targeted = false
    @Environment(\.colorScheme) private var scheme
    /// The most rows a day takes here (the Mac): a day of a dozen tasks left the hours no room.
    static let most = 5

    var body: some View {
        let c = PS(selected ? "week.allday.cell.selected" : "week.allday.cell").resolve(scheme)
        VStack(alignment: .leading, spacing: 2) {
            #if os(macOS)
            let split = MonthFit.split(total: items.count + events.count, capacity: Self.most)
            let taken = min(items.count, split.shown)
            ForEach(items.prefix(taken), id: \.id) { t in AllDayTask(task: t, tasks: tasks) }
            ForEach(events.prefix(split.shown - taken)) { p in AllDayEvent(event: p.event, timeZone: state.base.timeZone) }
            if split.more > 0 {
                Text("+\(split.more) more").webText(.role(.footnote)).foregroundStyle(PV("color-ink-muted").c(scheme)).padding(.horizontal, 6)
            }
            #else
            ForEach(items, id: \.id) { t in MonthChip(task: t, tasks: tasks, style: "week.allday.chip", showsTime: false) }
            ForEach(events) { p in EventChip(placed: p) }
            #endif
        }
        .padding(c.padding.edgeInsets)
        .frame(maxWidth: .infinity, minHeight: 44, maxHeight: .infinity, alignment: .topLeading)
        .background(c.background.color)
        .background(MacLook.pick(selected, false) ? PV("color-heading").c(scheme).opacity(0.035) : .clear)
        .background(targeted ? PV("color-accent-soft").c(scheme) : .clear)
        .overlay(alignment: .leading) { Rectangle().fill(PV("color-line").c(scheme)).frame(width: 1) }
        .overlay { if MacLook.pick(focused && selected || targeted, false) { Rectangle().strokeBorder(PV("color-heading").c(scheme).opacity(0.75), lineWidth: 1.5) } }
        .contentShape(Rectangle())
        .webHover(radius: 0)
        .onTapGesture { pick(day) }
        .onDrop(of: [.text], isTargeted: $targeted) { providers in
            dropTask(providers) { id in
                if let t = state.task(id) { tasks.reschedule(t, to: day, time: .some(nil)) }
            }
        }
        #if os(macOS)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(MonthCell.accessibilityName(day: day, today: state.today, tasks: items.count, events: events.count) + ", all day")
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
        .accessibilityAction { pick(day) }
        #endif
    }
}

#if os(macOS)
/// A block of the week as the web draws one: a tint and a 3 pt bar down its edge, its words on one line.
private struct WeekBlock: ViewModifier {
    let tone: Color
    let fill: Color
    func body(content: Content) -> some View {
        content
            .background(fill)
            .overlay(alignment: .leading) { tone.frame(width: 3) }
            .clipShape(RoundedRectangle(cornerRadius: 4, style: .circular))
            .contentShape(Rectangle())
    }
}

/// A task in the all-day row.
struct AllDayTask: View {
    let task: TaskRow
    let tasks: PlannerTasks
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let open = task.status == "open"
        let title = task.title.isEmpty ? "Untitled task" : task.title
        Button { tasks.edit(task) } label: {
            Text(title).webText(WebTextStyle(size: 12, leading: 16, weight: 500)).lineLimit(1).strikethrough(!open)
                .foregroundStyle(PV(open ? "color-ink" : "color-ink-faint").c(scheme))
                .padding(.leading, 9).padding(.trailing, 6)
                .frame(maxWidth: .infinity, minHeight: 24, maxHeight: 24, alignment: .leading)
                .modifier(WeekBlock(tone: PV(open ? "color-heading" : "color-line-strong").c(scheme), fill: open ? PV("color-heading").c(scheme).opacity(0.09) : PV("color-surface-sunken").c(scheme)))
        }
        .buttonStyle(.webHover(radius: 4))
        .foleviTooltip(title)
        .accessibilityLabel(title + (open ? "" : ", done"))
        .webContextMenu { tasks.menu(task) }
        .onDrag { NSItemProvider(object: task.id as NSString) }
    }
}

/// A subscribed calendar's event in the all-day row, in its calendar's color.
struct AllDayEvent: View {
    let event: CalendarEvent
    let timeZone: TimeZone
    @State private var anchor = PlannerAnchor()
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let tone = calendarColor(event.color).c(scheme)
        let title = event.title.isEmpty ? "Untitled event" : event.title
        Button { showEvent(event, anchor: anchor, timeZone: timeZone) } label: {
            Text(title).webText(WebTextStyle(size: 12, leading: 16, weight: 500)).lineLimit(1)
                .foregroundStyle(PV("color-ink").c(scheme))
                .padding(.leading, 9).padding(.trailing, 6)
                .frame(maxWidth: .infinity, minHeight: 24, maxHeight: 24, alignment: .leading)
                .modifier(WeekBlock(tone: tone, fill: tone.opacity(0.16)))
                .plannerAnchor(anchor)
        }
        .buttonStyle(.webHover(radius: 4))
        .foleviTooltip(title)
        .accessibilityLabel("\(title), all day, from \(event.calendarName)")
    }
}
#endif

/// The hour grid (24 hours of 52 pt, as the web's): hours as "9 AM" (an hour near now gives way to now's time),
/// tasks with a time as 30-minute blocks and timed events, tinted with a coloured edge, today's column lighter with
/// now's line and dot; it opens an hour before now when today is shown, else at 6:00.
struct HourGrid: View {
    let days: [String]
    let today: String
    let byDate: [String: [TaskRow]]
    let events: [String: [PlacedEvent]]
    let state: WebCalendarState
    let tasks: PlannerTasks
    /// An hour's height here: the web's, or a little more where the Mac's week ends its hours with the window.
    var hour: CGFloat = Self.hour
    /// The whole hours in sight (0: not known).
    var visibleHours = 0
    nonisolated static let hour: CGFloat = 52
    /// The room over the first hour in sight, for its name.
    nonisolated static let lead: CGFloat = 10
    /// The hours' column: room for "11:24 PM", the time now.
    static let gutter: CGFloat = MacLook.pick(66, 56)
    @Environment(\.colorScheme) private var scheme
    @State private var now = 0
    @State private var hover: (day: String, minutes: Int)?
    /// Someone scrolled the hours: they stay where they were put.
    @State private var scrolled = false
    let timer = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    /// (In the calendar's own time zone, as its tasks, its events and its today are.)
    private var minutesNow: Int { TaskDates.minuteOfDay(ms: Int(Date().timeIntervalSince1970 * 1000), timeZone: state.base.timeZone) }

    /// The hour the grid opens at: one before now when today is shown, else 6:00; never past the last screenful, which
    /// would stop part of the way through an hour.
    nonisolated static func openHour(now: Int, showsToday: Bool, visible: Int) -> Int {
        let hour = showsToday ? max(0, min(16, now / 60 - 1)) : CalendarMath.firstVisibleHour
        guard visible > 0 else { return hour }
        return min(showsToday ? max(0, now / 60 - 1) : hour, max(0, 24 - visible))
    }

    /// "9 AM", or "21" where the clock is 24-hour (web hourLabel).
    static func hourLabel(_ h: Int) -> String {
        #if os(macOS)
        return PlannerDates.clock(h * 60, short: true)
        #else
        var parts = DateComponents()
        parts.hour = h
        return Calendar.current.date(from: parts).map { $0.formatted(.dateTime.hour(.defaultDigits(amPM: .abbreviated))) } ?? "\(h)"
        #endif
    }

    /// Minutes after midnight in this device's clock (web clock()).
    static func clock(_ minutes: Int) -> String {
        #if os(macOS)
        return PlannerDates.clock(minutes)
        #else
        var parts = DateComponents()
        parts.hour = minutes / 60
        parts.minute = minutes % 60
        return Calendar.current.date(from: parts).map { $0.formatted(date: .omitted, time: .shortened) } ?? PlannerDates.time(minutes)
        #endif
    }

    var body: some View {
        let label = PS("week.hour.label").resolve(scheme)
        let line = PV("color-line").c(scheme)
        let showsToday = days.contains(today)
        let ember = FoleviTokens.Chrome.ember.resolve(scheme).color
        let openHour = Self.openHour(now: now, showsToday: showsToday, visible: visibleHours)
        ScrollViewReader { reader in
            ScrollView {
                ZStack(alignment: .topLeading) {
                    // Where it opens: an hour before now on today, else 6:00, less 10 pt.
                    VStack(spacing: 0) {
                        Color.clear.frame(width: 1, height: max(0, CGFloat(openHour) * hour - Self.lead))
                        Color.clear.frame(width: 1, height: 1).id("start")
                    }
                    HStack(alignment: .top, spacing: 0) {
                        ZStack(alignment: .topTrailing) {
                            Color.clear
                            ForEach(Array(1..<24).filter { !showsToday || abs($0 * 60 - now) >= 20 }, id: \.self) { h in
                                Text(Self.hourLabel(h)).webText(label.text).monospacedDigit().lineLimit(1).fixedSize().foregroundStyle(label.color.color)
                                    .padding(.trailing, 8)
                                    #if os(macOS)
                                    // (Whole or not at all: at the grid's top or bottom edge half of an hour's name showed.)
                                    .visualEffect { words, geo in
                                        let seen = geo.bounds(of: .scrollView(axis: .vertical))
                                        return words.opacity(seen.map { $0.minY <= 1 && $0.maxY >= geo.size.height - 1 } ?? true ? 1 : 0)
                                    }
                                    #endif
                                    .offset(y: CGFloat(h) * hour - label.height / 2)
                            }
                            if showsToday {
                                Text(Self.clock(now)).webText(WebTextStyle(size: 11, leading: 14, weight: 600)).monospacedDigit().lineLimit(1).fixedSize()
                                    .foregroundStyle(ember)
                                    .padding(.horizontal, 2)
                                    .background(PV("color-canvas").c(scheme))
                                    .padding(.trailing, 6)
                                    .offset(y: CGFloat(now) / 60 * hour - 7)
                            }
                        }
                        .frame(width: Self.gutter, height: 24 * hour, alignment: .topTrailing)
                        ForEach(days, id: \.self) { d in column(d, line: line) }
                    }
                }
            }
            .scrollIndicators(.automatic)
            .onAppear {
                now = minutesNow
                DispatchQueue.main.async { reader.scrollTo("start", anchor: .top) }
            }
            #if os(macOS)
            // The height is known a moment after the week is drawn, and the all-day row's after its tasks come: the opening
            // hour follows until someone scrolls. Another week opens at its own hour (this one at now), as on the web.
            .onScrollPhaseChange { _, phase in if phase == .interacting || phase == .tracking { scrolled = true } }
            .onChange(of: [CGFloat(visibleHours), hour]) { _, _ in
                if !scrolled { DispatchQueue.main.async { reader.scrollTo("start", anchor: .top) } }
            }
            .onChange(of: showsToday) { _, _ in
                scrolled = false
                DispatchQueue.main.async { reader.scrollTo("start", anchor: .top) }
            }
            #endif
        }
        .onReceive(timer) { _ in now = minutesNow }
    }

    private func column(_ d: String, line: Color) -> some View {
        let timed = (byDate[d] ?? []).compactMap { t in TaskDates.minutes(t.dueTime).map { (t, $0) } }
        let evs = (events[d] ?? []).filter { !$0.allDay }
        let spans = timed.map { CalendarMath.Span(id: "t:\($0.0.id)", start: $0.1, end: $0.1 + CalendarMath.taskMinutes) }
            + evs.map { CalendarMath.Span(id: "e:\($0.event.id)", start: $0.startMinute, end: max($0.endMinute, $0.startMinute + CalendarMath.taskMinutes)) }
        let placed = Dictionary(CalendarMath.layoutOverlaps(spans).map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        return GeometryReader { geo in
            let w = geo.size.width
            ZStack(alignment: .topLeading) {
                // Today's column a touch lighter, so it stands out.
                if d == today { PV("color-ink").c(scheme).opacity(0.025) }
                VStack(spacing: 0) {
                    ForEach(0..<24, id: \.self) { _ in
                        Color.clear.frame(height: hour - 1)
                        Rectangle().fill(line.opacity(0.6)).frame(height: 1)
                    }
                }
                if let h = hover, h.day == d {
                    RoundedRectangle(cornerRadius: 4, style: .circular)
                        .strokeBorder(PV("color-accent").c(scheme), style: StrokeStyle(lineWidth: 1, dash: [3, 2]))
                        .background(RoundedRectangle(cornerRadius: 4).fill(PV("color-accent-soft").c(scheme).opacity(0.5)))
                        // (The time a task dropped here gets.)
                        .overlay(alignment: .leading) {
                            if MacLook.pick(true, false) {
                                Text(Self.clock(h.minutes)).webText(WebTextStyle(size: 11, leading: 14, weight: 600)).monospacedDigit().lineLimit(1)
                                    .foregroundStyle(PV("color-heading").c(scheme)).padding(.horizontal, 6)
                            }
                        }
                        .frame(width: max(0, w - 8), height: hour / 2)
                        .offset(x: 4, y: CGFloat(h.minutes) / 60 * hour)
                }
                ForEach(evs) { p in
                    if let pl = placed["e:\(p.event.id)"] { eventBlock(p, pl, width: w) }
                }
                ForEach(timed, id: \.0.id) { t, start in
                    if let pl = placed["t:\(t.id)"] { taskBlock(t, pl, width: w) }
                }
                if d == today {
                    let ember = FoleviTokens.Chrome.ember.resolve(scheme).color
                    let y = CGFloat(now) / 60 * hour
                    ZStack(alignment: .topLeading) {
                        ember.frame(width: w, height: 2).offset(y: y - 1)
                        RoundedRectangle(cornerRadius: 4, style: .circular).fill(ember).frame(width: 8, height: 8).offset(x: -4, y: y - 4)
                    }
                    .allowsHitTesting(false)
                }
            }
            .frame(width: w, height: 24 * hour, alignment: .topLeading)
            .contentShape(Rectangle())
            .onDrop(of: [.text], delegate: SlotDrop(day: d, hour: hour, hover: $hover) { id, minutes in
                if let t = state.task(id) { tasks.reschedule(t, to: d, time: .some(PlannerDates.time(minutes))) }
            })
        }
        .frame(height: 24 * hour)
        .overlay(alignment: .leading) { Rectangle().fill(line).frame(width: 1) }
    }

    private func frameFor(_ p: CalendarMath.Placed, width: CGFloat) -> CGRect {
        let colW = (width - 1) / CGFloat(p.cols)
        let h = CGFloat(p.end - p.start) / 60 * hour - 2
        // (A task at 11:45 PM is a half hour long too: its block ends at midnight instead of being cut by it.)
        let top = MacLook.pick(min(CGFloat(p.start) / 60 * hour + 1, 24 * hour - h - 1), CGFloat(p.start) / 60 * hour + 1)
        return CGRect(x: 1 + colW * CGFloat(p.col) + 2, y: top, width: colW - 4, height: h)
    }

    private func taskBlock(_ t: TaskRow, _ p: CalendarMath.Placed, width: CGFloat) -> some View {
        let r = frameFor(p, width: width)
        let open = t.status == "open"
        let bar = PV(open ? "color-heading" : "color-line-strong").c(scheme)
        return Button { tasks.edit(t) } label: {
            // web taskChipClass: the heading's ink as a tint and a 3 pt bar down its edge; done ones quiet.
            Text(t.title.isEmpty ? "Untitled task" : t.title)
                .webText(WebTextStyle(size: 12, leading: 16, weight: 500))
                .lineLimit(1)
                .strikethrough(!open)
                // (Three tasks at one hour: a few letters say more than "..." does.)
                .fixedSize(horizontal: MacLook.pick(r.width < 52, false), vertical: false)
                .foregroundStyle(PV(open ? "color-ink" : "color-ink-faint").c(scheme))
                .padding(.leading, 6 + 3)
                .padding(.trailing, 6)
                .padding(.top, MacLook.pick(0, 2))
                .frame(width: max(0, r.width), height: max(0, r.height), alignment: MacLook.pick(.leading, .topLeading))
                .background(open ? PV("color-heading").c(scheme).opacity(0.09) : PV("color-surface-sunken").c(scheme))
                .overlay(alignment: .leading) { bar.frame(width: 3) }
                .clipShape(RoundedRectangle(cornerRadius: 4, style: .circular))
                .background(RoundedRectangle(cornerRadius: 5, style: .circular).fill(PV("color-canvas").c(scheme)).padding(-1))
                .contentShape(Rectangle())
        }
        .buttonStyle(.webHover(radius: 4))
        .foleviTooltip("\(t.dueTime.map { MacLook.pick(PlannerDates.timeLabel($0), $0) } ?? "") \(t.title)")
        #if os(macOS)
        .accessibilityLabel("\(t.title.isEmpty ? "Untitled task" : t.title), \(Self.clock(p.start))\(open ? "" : ", done")")
        .webContextMenu { tasks.menu(t) }
        #endif
        .onDrag { NSItemProvider(object: t.id as NSString) }
        // (One line of web text sets its own top: every hour line of a day with a task sat 4 pt under the other days'.)
        .topAligned()
        .offset(x: r.minX, y: r.minY)
    }

    private func eventBlock(_ pe: PlacedEvent, _ p: CalendarMath.Placed, width: CGFloat) -> some View {
        let r = frameFor(p, width: width)
        let e = pe.event
        return EventBlock(event: e, start: pe.startMinute, first: pe.startMinute > 0 || TaskDates.day(ms: e.start, timeZone: state.base.timeZone) == pe.day, size: r.size, timeZone: state.base.timeZone)
            .topAligned()
            .offset(x: r.minX, y: r.minY)
    }
}

struct EventBlock: View {
    let event: CalendarEvent
    let start: Int
    let first: Bool
    let size: CGSize
    var timeZone: TimeZone = .current
    @State private var anchor = PlannerAnchor()
    @State private var over = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let tone = calendarColor(event.color).c(scheme)
        Button { showEvent(event, anchor: anchor, timeZone: timeZone) } label: {
            // web eventStyle: the calendar's colour as a tint and a 3 pt bar; the title up to three lines, the time
            // under it when there's room.
            HStack(spacing: 0) {
                tone.frame(width: 3)
                VStack(alignment: .leading, spacing: 0) {
                    Text(event.title.isEmpty ? "Untitled event" : event.title)
                        .webText(WebTextStyle(size: 12, leading: 16, weight: 500)).lineLimit(3)
                        .foregroundStyle(PV("color-ink").c(scheme))
                    if first, size.height >= 38 {
                        Text(HourGrid.clock(start)).webText(WebTextStyle(size: 11, leading: 14)).monospacedDigit().lineLimit(1)
                            .foregroundStyle(PV("color-ink-muted").c(scheme))
                    }
                }
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
            .frame(width: max(0, size.width), height: max(0, size.height))
            .background(tone.opacity(over ? 0.24 : 0.16))
            .clipShape(RoundedRectangle(cornerRadius: 4, style: .circular))
            .contentShape(Rectangle())
            .plannerAnchor(anchor)
        }
        .buttonStyle(PlainPress())
        .onHover { over = $0 }
    }
}

/// A drop on the hour grid: the half hour under the pointer (calendarLayout.ts slotAt).
struct SlotDrop: DropDelegate {
    let day: String
    var hour: CGFloat = HourGrid.hour
    @Binding var hover: (day: String, minutes: Int)?
    let drop: @MainActor (String, Int) -> Void

    /// The half hour under the pointer, on this grid's hours.
    func slot(_ info: DropInfo) -> Int { CalendarMath.slot(atY: info.location.y, hourHeight: hour) }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        let m = slot(info)
        if hover?.day != day || hover?.minutes != m { hover = (day, m) }
        return DropProposal(operation: .move)
    }

    func dropExited(info: DropInfo) { hover = nil }

    func performDrop(info: DropInfo) -> Bool {
        let m = slot(info)
        hover = nil
        return dropTask(info.itemProviders(for: [.text])) { id in drop(id, m) }
    }
}

/// "Schedule for today" under an unscheduled task.
struct ScheduleButton: View {
    let label: String
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome
    @State private var over = false

    var body: some View {
        let s = PS("cal.schedule").resolve(scheme)
        Button(action: action) {
            HStack(spacing: s.gap) {
                WebIconView(.calendarPlus, size: 13)
                // (The Mac's native look: a quiet 12 pt link under each task. In the web's bold it was the heaviest
                // thing in a list of eight tasks, said eight times.)
                Text("Schedule for \(label)").webText(chrome != nil ? WebTextStyle(size: 12, leading: 16, weight: 500) : s.text).lineLimit(1).fixedSize()
            }
            .padding(s.padding.edgeInsets)
            .frame(height: s.height)
            .foregroundStyle(over ? PV("color-heading").c(scheme) : chrome != nil ? PV("color-ink-muted").c(scheme) : s.color.color)
            .background { if over { RoundedRectangle(cornerRadius: s.radius, style: .circular).fill(PV("glass-hover").c(scheme)) } }
            .contentShape(Rectangle())
        }
        .buttonStyle(PlainPress())
        .onHover { over = $0 }
        .padding(.leading, s.margin.left)
    }
}
#endif
