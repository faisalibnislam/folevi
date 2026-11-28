// The import progress bar's numbers in the Mac's Settings > Import (Views/Settings/ImportProgressView.swift):
// how far it is and, once there's enough to go on, about how long is left. The same sums as the web's
// apps/web/src/lib/import/progress.ts; keep the two alike.
import Foundation

/// Where an import is: pages (or notes) done of all, and the folder of the one going in.
public struct ImportProgress: Equatable, Sendable {
    public var done: Int
    public var total: Int
    public var folder: String?

    public init(done: Int, total: Int, folder: String? = nil) {
        self.done = done
        self.total = total
        self.folder = folder
    }

    /// How far along, 0 to 1.
    public var fraction: Double { total > 0 ? min(1, max(0, Double(done) / Double(total))) : 0 }

    /// "Importing 120 of 340 notes".
    public func countText(one: String, many: String) -> String {
        let current = min(total, done + 1)
        return "Importing \(Self.number(current)) of \(Self.number(total)) \(total == 1 ? one : many)"
    }

    static func number(_ n: Int) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US")
        f.numberStyle = .decimal
        return f.string(from: NSNumber(value: n)) ?? String(n)
    }

    /// "About 2 minutes left" and the like, or nil with no estimate.
    public static func timeLeftText(_ seconds: Double?) -> String? {
        guard let seconds else { return nil }
        if seconds < 45 { return "Less than a minute left" }
        let minutes = Int((seconds / 60).rounded())
        if minutes < 60 { return minutes <= 1 ? "About 1 minute left" : "About \(minutes) minutes left" }
        let hours = Int((Double(minutes) / 60).rounded())
        return hours <= 1 ? "About 1 hour left" : "About \(hours) hours left"
    }
}

/// Counts pages as they're done and estimates what's left from the recent pace (the last 20), once a few are
/// done and a few seconds have gone by. Pages done when it starts (skipped ones) say nothing about the pace.
public struct ImportClock: Equatable, Sendable {
    public static let afterItems = 3
    public static let afterSeconds: Double = 5
    static let window = 20

    private var marks: [(at: Double, done: Int)]
    private let start: Double
    private let base: Int

    public init(done: Int = 0, at now: Double) {
        start = now
        base = done
        marks = [(now, done)]
    }

    public static func == (a: ImportClock, b: ImportClock) -> Bool {
        a.start == b.start && a.base == b.base && a.marks.map(\.done) == b.marks.map(\.done) && a.marks.map(\.at) == b.marks.map(\.at)
    }

    public mutating func step(_ done: Int, at now: Double) {
        guard let last = marks.last, done > last.done else { return }
        marks.append((now, done))
        if marks.count > Self.window + 1 { marks.removeFirst() }
    }

    /// About how many seconds the rest takes, or nil until there's enough to say.
    public func remaining(total: Int, at now: Double) -> Double? {
        guard let last = marks.last, let first = marks.first else { return nil }
        if last.done >= total { return 0 }
        if last.done - base < Self.afterItems || now - start < Self.afterSeconds { return nil }
        let pages = last.done - first.done
        let elapsed = now - first.at
        guard pages > 0, elapsed > 0 else { return nil }
        return (elapsed / Double(pages) * Double(total - last.done)).rounded()
    }
}

/// How an Apple Notes import went (the summary under the bar when it's done).
public struct ImportTally: Equatable, Sendable {
    public var created = 0, updated = 0, unchanged = 0, failed = 0

    public init(created: Int = 0, updated: Int = 0, unchanged: Int = 0, failed: Int = 0) {
        self.created = created
        self.updated = updated
        self.unchanged = unchanged
        self.failed = failed
    }

    /// One result: made, updated (or given what it was missing), left as it was, or failed.
    public mutating func add(outcome: String?, ok: Bool) {
        if !ok { failed += 1 } else if outcome == "updated" || outcome == "merged" { updated += 1 } else if outcome == "unchanged" { unchanged += 1 } else { created += 1 }
    }

    /// "Apple Notes: 12 new, 3 updated, 325 unchanged, 1 failed" (the web's appleNotesSummary says the same).
    public func summary(total: Int, cancelled: Bool, locked: Int) -> String {
        let n = ImportProgress.number
        let counts = "\(n(created)) new, \(n(updated)) updated, \(n(unchanged)) unchanged\(failed > 0 ? ", \(n(failed)) failed" : "")"
        let handled = created + updated + unchanged + failed
        var line = cancelled ? "Stopped after \(n(handled)) \(handled == 1 ? "note" : "notes") of \(n(total)): \(counts)" : "Apple Notes: \(counts)"
        if locked > 0 { line += "; \(n(locked)) locked \(locked == 1 ? "note" : "notes") skipped (remove \(locked == 1 ? "its lock" : "their locks") in Notes to import \(locked == 1 ? "it" : "them"))" }
        return line
    }
}
