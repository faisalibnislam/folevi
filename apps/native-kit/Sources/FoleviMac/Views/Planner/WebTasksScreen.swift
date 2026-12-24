// Tasks on the Mac, drawn as the web's (views/TasksView.tsx in the Mac app's frame): the view's facts and its
// actions in a row (Calendar, Add task), the views as a segmented control with counts (Inbox, Today, Upcoming,
// All, Completed, My Tasks), the filter, then the tasks in a card (Upcoming by day). (On the Mac the count, the
// filter, the views and Add task are in the page's one bar, and the tasks start under its title.) The data is TasksModel's
// (the engine's `tasks.list` and `tasks.counts`), in the web's order. Command-N adds a task, Command-F filters,
// Command-1 to Command-6 pick a view.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

public struct TaskWhenGroup: Equatable, Sendable {
    public let key: String
    public let label: String
    public let items: [TaskRow]
}

public enum WebTasksGrouping {
    public static func groupByWhen(_ items: [TaskRow], todayYMD: String) -> [TaskWhenGroup] {
        var overdue: [TaskRow] = []
        var today: [TaskRow] = []
        var upcoming: [TaskRow] = []
        var nodate: [TaskRow] = []

        for t in items {
            guard let due = t.dueDate, !due.isEmpty else {
                nodate.append(t)
                continue
            }
            if due < todayYMD {
                // (A task ticked a moment ago isn't late any more: it stays with today's until it leaves, as the web's.)
                if t.status == "open" { overdue.append(t) } else { today.append(t) }
            } else if due == todayYMD {
                today.append(t)
            } else {
                upcoming.append(t)
            }
        }

        var out: [TaskWhenGroup] = []
        if !overdue.isEmpty { out.append(TaskWhenGroup(key: "overdue", label: "Overdue", items: overdue)) }
        if !today.isEmpty { out.append(TaskWhenGroup(key: "today", label: "Today", items: today)) }
        if !upcoming.isEmpty { out.append(TaskWhenGroup(key: "upcoming", label: "Upcoming", items: upcoming)) }
        if !nodate.isEmpty { out.append(TaskWhenGroup(key: "nodate", label: "No date", items: nodate)) }
        return out
    }
}

/// The web's views in its order, with their words.
enum WebTaskView {
    static let all: [(TaskViewName, String)] = [(.inbox, "Inbox"), (.today, "Today"), (.upcoming, "Upcoming"), (.all, "All"), (.completed, "Completed"), (.mine, "My Tasks")]

    /// The views a library offers. My Tasks only where a task can be someone else's: in a library with one person it was
    /// All again, under another name (it stays while it is the one open, from a link or a restored tab).
    static func offered(inWorkspace: Bool, showing: TaskViewName) -> [(TaskViewName, String)] {
        #if os(macOS)
        return all.filter { $0.0 != .mine || inWorkspace || showing == .mine }
        #else
        return all
        #endif
    }

    static func label(_ v: TaskViewName) -> String { all.first { $0.0 == v }?.1 ?? "Tasks" }

    static func empty(_ v: TaskViewName, personal: Bool) -> (String, String?) {
        switch v {
        case .inbox: return ("No undated tasks", "Tasks without a due date land here.")
        case .today: return ("Nothing due today", "Enjoy the quiet.")
        case .upcoming: return ("Nothing scheduled ahead", nil)
        case .all: return ("No open tasks", nil)
        case .completed: return ("Nothing completed yet", "Completed and canceled tasks appear here.")
        case .mine: return personal ? ("No open tasks", "In Personal every unassigned task is yours.") : ("Nothing is assigned to you", nil)
        }
    }
}

struct WebTasksScreen: View {
    @Bindable var model: TasksModel
    let frame: FrameModel
    @State private var tasks: PlannerTasks
    @State private var memo = TaskRowsMemo()
    /// The filter as the list applies it: the field's words 150 ms after the last key (at once when cleared).
    @State private var appliedFilter = ""
    @FocusState private var filterFocused: Bool
    @Environment(\.colorScheme) private var scheme
    /// The Mac's native look (NativeChrome): a page title, small headings.
    @Environment(\.nativeChrome) private var chrome
    /// The card's glass controls take the views and actions (the Mac's native look).
    @Environment(\.cardSlot) private var slot

    init(model: TasksModel, frame: FrameModel) {
        self.model = model
        self.frame = frame
        _tasks = State(initialValue: PlannerTasks(frame: frame, host: model))
        _appliedFilter = State(initialValue: model.filter)
    }

    /// The rows in the web's order (convex/tasks.ts list: by due date, then time, newest change first;
    /// Completed as it comes), with changes made here, without those that left.
    /// Worked out once per change (TaskRowsMemo), and narrowed by the filter a moment after typing stops.
    var rows: [TaskRow] {
        memo.rows(model.list.value, view: model.view, gone: model.edits.gone, filter: model.filter.isEmpty ? "" : appliedFilter)
    }

    var body: some View {
        let shown = rows
        let loading = model.list.value?.view != model.view
        let content = PS("tasks.content").resolve(scheme)
        // (A list the engine couldn't make: it says so, with Try again, rather than three gray rows for ever.)
        let failed = loading && model.list.error != nil
        QuietScrollView {
            VStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 0) {
                    // The count and the actions on the list's own column (QA F15), lined up with the views, the
                    // filter and the tasks at any window width.
                    if slot == nil {
                        header(count: loading ? nil : shown.count)
                        seg
                    }
                    // (The Mac's native look: the views, Calendar and Add task are in the card's glass controls.)
                    #if os(iOS)
                    Group {
                        if chrome != nil {
                            PlannerFilterField(placeholder: "Filter by task or page", text: $model.filter, focused: $filterFocused)
                        } else {
                            PlannerField(placeholder: "Filter by task or page", text: $model.filter, style: "tasks.filter", focused: $filterFocused)
                        }
                    }
                    .padding(.top, slot == nil ? 16 : 12)
                    .accessibilityLabel("Filter tasks")
                    #endif
                    if failed {
                        VStack(spacing: 0) {
                            PlannerEmpty(icon: .cloudOff, title: "Couldn’t load your tasks", message: "Folevi will keep trying. Check your connection, or try again now.")
                            PlannerButton("Try again", icon: .rotateCw, style: "edit.cancel") { Task { await model.refresh() } }.padding(.top, -40)
                        }
                        .frame(maxWidth: .infinity)
                    } else if loading {
                        VStack(spacing: 8) {
                            ForEach(0..<3, id: \.self) { _ in
                                RoundedRectangle(cornerRadius: 6, style: .circular).fill(PV("color-surface").c(scheme)).frame(height: 48)
                            }
                        }
                        .padding(.top, groupTop)
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("Loading tasks")
                    } else if shown.isEmpty {
                        let e = WebTaskView.empty(model.view, personal: !model.inWorkspace)
                        let filtered = !model.filter.isEmpty
                        PlannerEmpty(icon: .squareCheckBig, title: filtered ? "No tasks match that filter" : e.0, message: filtered ? nil : e.1)
                    } else if model.view == .upcoming {
                        ForEach(groups(shown), id: \.0) { key, label, items in
                            #if os(macOS)
                            group(label, items)
                            #else
                            VStack(alignment: .leading, spacing: 0) {
                                let g = PS("tasks.group.title").resolve(scheme)
                                if chrome != nil {
                                    // (On the boxes' own edge, the rows' leading padding.)
                                    NativeHeading(label).padding(.bottom, 8).padding(.leading, PS("tasks.row").resolve(scheme).padding.left)
                                } else {
                                    Text(label.uppercased()).webText(g.text).lineLimit(1).foregroundStyle(g.color.color).padding(.bottom, g.margin.bottom)
                                }
                                card(items)
                            }
                            .padding(.top, 24)
                            #endif
                        }
                    } else if [.today, .all, .mine, .inbox].contains(model.view) {
                        let todayYMD = frame.session.value?.today ?? Self.fallbackTodayYMD()
                        let buckets = WebTasksGrouping.groupByWhen(shown, todayYMD: todayYMD)
                        if buckets.count <= 1 && buckets.first?.key == "nodate" && model.view == .inbox {
                            card(shown).padding(.top, groupTop)
                        } else {
                            ForEach(buckets, id: \.key) { bucket in
                                #if os(macOS)
                                group(bucket.label, bucket.items, late: bucket.key == "overdue")
                                #else
                                VStack(alignment: .leading, spacing: 0) {
                                    let g = PS("tasks.group.title").resolve(scheme)
                                    if chrome != nil {
                                        NativeHeading(bucket.label).padding(.bottom, 8).padding(.leading, PS("tasks.row").resolve(scheme).padding.left)
                                    } else {
                                        Text(bucket.label.uppercased()).webText(g.text).lineLimit(1).foregroundStyle(g.color.color).padding(.bottom, g.margin.bottom)
                                    }
                                    card(bucket.items)
                                }
                                .padding(.top, 24)
                                #endif
                            }
                        }
                    } else {
                        card(shown).padding(.top, groupTop)
                    }
                }
                // (The Mac: the page's own margins and width, under its title and its controls.)
                .padding(MacLook.pick(EdgeInsets(top: MacLook.contentTop, leading: MacLook.contentInset, bottom: content.padding.bottom, trailing: MacLook.contentInset), content.padding.edgeInsets))
                .frame(maxWidth: MacLook.pick(MacLook.contentMaxWidth, content.width))
                .frame(maxWidth: .infinity)
            }
        }
        .scrollIndicators(.automatic)
        .background(TasksKeys(model: model, open: { frame.showQuickAdd(in: tasks.window) }, filter: {
            #if os(macOS)
            NotificationCenter.default.post(name: CardFilterField.focusRequest, object: nil)
            #else
            filterFocused = true
            #endif
        }))
        .plannerAnchor(tasks.anchor)
        .onChange(of: model.list.value) { _, _ in model.reconcile() }
        .task(id: model.filter) {
            if !model.filter.isEmpty, model.filter != appliedFilter {
                try? await Task.sleep(for: .milliseconds(150))
                guard !Task.isCancelled else { return }
            }
            appliedFilter = model.filter
        }
        // Scripts open the dialogs (the Debug app's `frame {"do":"post"}`): "quick", "edit" and "move" (the first task).
        .onReceive(NotificationCenter.default.publisher(for: .init("folevi.planner.show"))) { n in
            switch n.object as? String {
            case "quick": frame.showQuickAdd(in: tasks.window)
            case "edit": if let t = rows.first { tasks.edit(t) }
            case "move": if let t = rows.first { tasks.move(t) }
            case "menu": if let t = rows.first, let w = tasks.window { WebMenuWindow.show(tasks.menu(t), at: NSPoint(x: 600, y: 520), in: w) }
            default: break
            }
        }
        .onAppear { model.setVisible(true) }
        .onDisappear { model.setVisible(false) }
        .accessibilityIdentifier("tasks-screen")
        .cardItems(key: "\(model.view.rawValue)|\(loading ? -1 : shown.count)|\(WebTaskView.all.map { "\(model.count(for: $0.0) ?? -1)" }.joined(separator: ","))|\(model.inWorkspace)|\(model.filter)") {
            cardItems(count: loading ? nil : shown.count)
        }
    }

    /// The card's glass controls (CardItems.swift): the view's facts, the views with their counts, Calendar and
    /// Add task (⌘N, as before).
    private func cardItems(count: Int?) -> CardItems {
        // (The view's name is on its switch, a few points away: the title says how many. The count is the view's, not the
        // filter's, so the bar keeps its measure, and the field its cursor, while someone types in it.)
        let total = count.map { model.filter.isEmpty ? $0 : memo.total }
        var items = CardItems(subtitle: total.map { "\($0) \(model.view == .completed ? "done" : "open")" })
        let frame = self.frame, tasks = self.tasks
        if (total ?? 0) > 0 || !model.filter.isEmpty { items.trailing.append(.filter("Filter tasks", text: $model.filter)) }
        items.trailing.append(.segmented("views", "Tasks views", WebTaskView.offered(inWorkspace: model.inWorkspace, showing: model.view).map { v, title in CardOption(id: v.rawValue, title: title, count: model.count(for: v)) }, selected: model.view.rawValue,
                                         help: "Every task lives in a note. Open its page to see the context it was written in.") { id in
            if let v = TaskViewName(rawValue: id) { frame.open(.tasks(v), .replace) }
        })
        // (No shortcut to Calendar here: its row is right under Tasks in the sidebar. The owner, 2026-11-18: no
        // button that repeats one already on screen.)
        items.trailing.append(.button("addTask", "Add task", symbol: "plus", help: "Add task (⌘N)") { _ in frame.showQuickAdd(in: tasks.window) })
        return items
    }

    private func header(count: Int?) -> some View {
        let h = PS("header").resolve(scheme)
        let label = WebTaskView.label(model.view)
        return HStack(spacing: h.gap) {
            if chrome != nil {
                // The Mac's native look: the page's title is the toolbar's (HIG toolbars); the view's facts stay.
                Text(count.map { "\(label) · \($0) \(model.view == .completed ? "done" : "open")" } ?? label).font(NativeLook.body).foregroundStyle(NativeLook.secondary)
                    .accessibilityAddTraits(.updatesFrequently)
                    .lineLimit(1)
            } else {
                StyledText(count.map { "\(label) · \($0) \(model.view == .completed ? "done" : "open")" } ?? label, "header.subtitle")
                    .accessibilityAddTraits(.updatesFrequently)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            PlannerButton("Calendar", icon: .calendarDays, style: "header.calendar") { frame.open(.calendar(nil)) }
            PlannerButton("Add task", icon: .plus, style: "header.add", hover: nil) { frame.showQuickAdd(in: tasks.window) }
                .foleviTooltip("(⌘N)")
        }
        .padding(h.padding.edgeInsets)
        .frame(minHeight: h.height)
        .padding(h.margin.edgeInsets)
    }

    /// The views in one row; where they don't fit (an iPad's content beside today's sidebar in portrait), the row
    /// scrolls sideways rather than running off the page.
    private var seg: some View {
        ViewThatFits(in: .horizontal) {
            segRow
            ScrollView(.horizontal) { segRow }.scrollIndicators(.never)
        }
    }

    private var segRow: some View {
        WebSeg(
            items: WebTaskView.all.map { v, title in SegItem(id: v.rawValue, title: title, count: model.count(for: v)) },
            selected: model.view.rawValue,
            base: "tasks.seg",
            countStyle: "tasks.seg.count"
        ) { id in
            if let v = TaskViewName(rawValue: id) { frame.open(.tasks(v), .replace) }
        }
        .foleviTooltip("Every task lives in a note. Open its page to see the context it was written in.")
    }

    private func card(_ items: [TaskRow]) -> some View {
        TaskCard {
            ForEach(items, id: \.id) { t in PlannerTaskRow(raw: t, tasks: tasks) }
        }
    }

    /// The room over the page's first row or heading: the bar has its own under it on the Mac.
    private var groupTop: CGFloat { MacLook.pick(0, 24) }

    #if os(macOS)
    /// A heading and its tasks (Overdue, Today, a day).
    private func group(_ title: String, _ items: [TaskRow], late: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            TaskGroupHeading(title: title, count: items.count, late: late)
            card(items)
        }
        .padding(.bottom, 24)
    }
    #endif

    /// Upcoming by day, in the list's order ("No date" for tasks without one).
    private func groups(_ items: [TaskRow]) -> [(String, String, [TaskRow])] {
        var order: [String] = []
        var by: [String: [TaskRow]] = [:]
        for t in items {
            let k = t.dueDate ?? "none"
            if by[k] == nil { order.append(k) }
            by[k, default: []].append(t)
        }
        return order.map { k in (k, k == "none" ? "No date" : PlannerDates.long(k), by[k] ?? []) }
    }

    private static func fallbackTodayYMD() -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: Date())
    }
}

/// The screen's keys: Command-N adds a task, Command-F filters, Command-1 to 6 pick a view.
private struct TasksKeys: View {
    let model: TasksModel
    let open: () -> Void
    let filter: () -> Void

    var body: some View {
        ZStack {
            Button("Add task", action: open).keyboardShortcut("n", modifiers: .command)
            Button("Filter", action: filter).keyboardShortcut("f", modifiers: .command)
            ForEach(Array(WebTaskView.offered(inWorkspace: model.inWorkspace, showing: model.view).enumerated()), id: \.offset) { i, v in
                Button(v.1) { model.select(v.0) }.keyboardShortcut(KeyEquivalent(Character("\(i + 1)")), modifiers: .command)
            }
        }
        .opacity(0)
        .frame(width: 0, height: 0)
        .accessibilityHidden(true)
    }
}
#endif
