// The Mac's Tasks list in the web's order (convex/tasks.ts list: by due date, then time, newest change first;
// Completed as it comes), without the tasks that left, narrowed by the filter. Worked out once per change of the list,
// the view or the tasks gone, with each task's words lowercased once; the filter then only compares (performance,
// 2026-11-28: the list was sorted and every title lowercased again in every body, and on each key typed).
import Foundation
import FoleviEngine

@MainActor
public final class TaskRowsMemo {
    private struct Key: Equatable {
        let value: TasksValue
        let gone: Set<String>
    }
    private var key: Key?
    private var sorted: [(row: TaskRow, title: String, note: String)] = []
    private var filtered: (needle: String, rows: [TaskRow])?
    /// How many times the list was sorted (tests).
    public private(set) var sorts = 0

    /// The view's tasks before the filter, as last worked out.
    public var total: Int { sorted.count }

    /// Letters match whatever their case or accents ("cafe" finds "Café"), as on the phone.
    private static let loose: String.CompareOptions = [.caseInsensitive, .diacriticInsensitive]

    public init() {}

    /// The rows of `value` (none while it's another view's), less `gone`, matching `filter`.
    public func rows(_ value: TasksValue?, view: TaskViewName, gone: Set<String>, filter: String) -> [TaskRow] {
        guard let value, value.view == view else { return [] }
        let k = Key(value: value, gone: gone)
        if k != key {
            key = k
            filtered = nil
            sorts += 1
            let all = value.groups.flatMap(\.tasks).filter { !gone.contains($0.id) }
            let ordered = view == .completed ? all : all.sorted { a, b in
                let ad = a.dueDate ?? "9999", bd = b.dueDate ?? "9999"
                if ad != bd { return ad < bd }
                let at = a.dueTime ?? "99", bt = b.dueTime ?? "99"
                if at != bt { return at < bt }
                return a.updatedAt > b.updatedAt
            }
            sorted = ordered.map { ($0, $0.title.folding(options: Self.loose, locale: nil), $0.noteTitle.folding(options: Self.loose, locale: nil)) }
        }
        // (Spaces round the words don't count: "invoice " found nothing.)
        let needle = filter.trimmingCharacters(in: .whitespaces).folding(options: Self.loose, locale: nil)
        if let f = filtered, f.needle == needle { return f.rows }
        let rows = needle.isEmpty ? sorted.map(\.row) : sorted.filter { $0.title.contains(needle) || $0.note.contains(needle) }.map(\.row)
        filtered = (needle, rows)
        return rows
    }
}
