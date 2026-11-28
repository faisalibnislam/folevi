// The launch snapshot (plan 4.6): the view-model values that were on screen, saved at most every 2 s, so the
// next launch draws the last screen at once while the engine boots. A render cache, never written back: the
// engine's values replace it. Encrypted places pass `seal`/`open` (the device's local storage key, plan 3.7), and
// the app lock calls `clear()`.
//
// Performance (2026-11-28): nothing here runs on the caller's thread any more but a hand-off. The file is read on
// the store's own queue as soon as the store is made (mapped, not copied), a value is encoded only when the 2 s
// write fires (once, however many updates came in between), and a value equal to the last one set is skipped
// without encoding at all.
import Foundation

public final class LaunchSnapshotStore: @unchecked Sendable {
    public typealias Seal = @Sendable (Data) throws -> Data
    private let url: URL
    private let seal: Seal?
    private let open: Seal?
    private let queue = DispatchQueue(label: "com.folevi.engine.snapshot")
    /// What the file holds, and every value encoded since. On `queue`.
    private var values: [String: Data] = [:]
    /// Values set since the last write, not encoded yet. On `queue`.
    private var pending: [String: Pending] = [:]
    /// The last value set for each key (to skip an equal one). On `queue`.
    private var last: [String: any Sendable] = [:]
    private var dirty = false
    private var writeScheduled = false
    private var locked = false
    public var throttle: TimeInterval = 2
    /// How many values were encoded (tests: an equal value or a burst encodes nothing extra).
    public var encodeCount: Int { queue.sync { encodes } }
    private var encodes = 0

    private struct Pending {
        let value: any Sendable
        let encode: @Sendable () -> Data?
    }

    /// `url`: e.g. Application Support/Places/<place>/launch.json. What's there is read on the store's queue.
    public init(url: URL, seal: Seal? = nil, open: Seal? = nil) {
        self.url = url
        self.seal = seal
        self.open = open
        queue.async { self.load() }
    }

    private func load() {
        guard var data = try? Data(contentsOf: url, options: .mappedIfSafe) else { return }
        if let open { data = (try? open(data)) ?? Data() }
        values = (try? JSONDecoder().decode([String: Data].self, from: data)) ?? [:]
    }

    public func value<T: Decodable>(_ type: T.Type, key: String) -> T? {
        let (fresh, data): (Any?, Data?) = queue.sync { (pending[key]?.value, values[key]) }
        if let fresh = fresh as? T { return fresh }
        return data.flatMap { try? JSONDecoder().decode(T.self, from: $0) }
    }

    public func set<T: Encodable & Sendable>(_ value: T, key: String) {
        queue.async { self.keep(value, key: key) }
    }

    /// The same, skipping a value equal to the last one set for the key (a list whose top 40 rows didn't change).
    public func set<T: Encodable & Equatable & Sendable>(_ value: T, key: String) {
        queue.async {
            if let previous = self.last[key] as? T, previous == value { return }
            self.keep(value, key: key)
        }
    }

    private func keep<T: Encodable & Sendable>(_ value: T, key: String) {
        guard !locked else { return }
        last[key] = value
        pending[key] = Pending(value: value) { try? JSONEncoder().encode(value) }
        dirty = true
        scheduleWrite()
    }

    /// Drops everything, on disk too (the app lock engaged, signing out). `lock` stops saving until `unlock()`.
    public func clear(lock: Bool = false) {
        queue.sync {
            values.removeAll()
            pending.removeAll()
            last.removeAll()
            dirty = false
            locked = lock
            try? FileManager.default.removeItem(at: url)
        }
    }

    public func unlock() { queue.sync { locked = false } }

    /// Writes now (the app going to the background).
    public func flush() { queue.sync { writeNow() } }

    private func scheduleWrite() {
        guard !writeScheduled else { return }
        writeScheduled = true
        queue.asyncAfter(deadline: .now() + throttle) {
            self.writeScheduled = false
            self.writeNow()
        }
    }

    private func writeNow() {
        guard dirty, !locked else { return }
        dirty = false
        var changed = false
        for (key, p) in pending {
            encodes += 1
            guard let data = p.encode() else { continue }
            if values[key] != data {
                values[key] = data
                changed = true
            }
        }
        pending.removeAll()
        guard changed, var data = try? JSONEncoder().encode(values) else { return }
        if let seal { guard let sealed = try? seal(data) else { return }; data = sealed }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        #if os(iOS)
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try? data.write(to: url, options: .atomic)
        #endif
    }
}
