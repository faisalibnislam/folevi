// Change detection for the library (docs/LOCAL_MODE_PLAN.md §3.7) on iPhone and iPad: for iCloud an
// NSMetadataQuery over the app's container (iCloud says when files arrive, change or finish downloading), and
// for every kind a full listing every 30 seconds while the app is in front and each time it comes back (third
// party File Providers notify unreliably, so polling is the real mechanism). Each listing is compared with
// the last one reported, so the page gets one batch per burst, each path once, and never its own writes back.
//
// A library on this device (kind "device", energy 2026-11-28): only this app writes there, so a vnode source on
// each of its folders nudges a scan when an entry comes, goes or is renamed (an atomic write is a rename), and the
// periodic scan backs off from 30 s to 2 and then 5 minutes while scans find nothing new.
//
// Kinds: "changed" (new or a different etag), "removed", "downloaded" (a placeholder's contents arrived).
import Foundation
#if os(iOS)
import UIKit
#else
import AppKit
#endif

final class LibraryWatcher: NSObject {
    private struct Known {
        var etag: String
        var downloaded: Bool
    }

    private let list: () throws -> [LibraryEntry]
    private let onChanges: ([[String: String]]) -> Void
    private let queue: DispatchQueue
    private var state: [String: Known] = [:]
    private var timer: DispatchSourceTimer?
    private var query: NSMetadataQuery?
    private var observers: [NSObjectProtocol] = []
    private var pending: DispatchWorkItem?
    private var stopped = false
    /// The periodic scan paused while Folevi isn't in front (no wake every 30 s in the background); it picks up
    /// again, with a scan, when Folevi comes back. Read and written on the main thread.
    private var paused = false
    /// The library's folder when it's on this device (vnode sources and the backoff), nil for iCloud and other
    /// providers (their changes arrive without touching our folders, so the 30 s scan stays).
    private let localRoot: URL?
    /// The scan's period now. On `queue`.
    private(set) var interval: TimeInterval = LibraryWatcher.basePeriod
    /// The folders watched (path: source). On `queue`.
    private var dirSources: [String: DispatchSourceFileSystemObject] = [:]

    static let basePeriod: TimeInterval = 30
    static let maxPeriod: TimeInterval = 300
    /// Folders watched at most (beyond that the periodic scan still finds the changes).
    static let maxWatchedDirs = 256

    /// The next period after a scan: back to 30 s on a change; otherwise 2 minutes, then 5.
    static func nextPeriod(after current: TimeInterval, changed: Bool) -> TimeInterval {
        if changed { return basePeriod }
        return min(maxPeriod, max(120, current * 2))
    }

    /// `list` and `onChanges` run on `queue` (the library's own).
    init(queue: DispatchQueue, iCloudScope: Bool, localRoot: URL? = nil, list: @escaping () throws -> [LibraryEntry], onChanges: @escaping ([[String: String]]) -> Void) {
        self.queue = queue
        self.list = list
        self.onChanges = onChanges
        self.localRoot = localRoot
        super.init()
        queue.async {
            self.baseline()
            self.watchDirs()
        }
        let t = DispatchSource.makeTimerSource(queue: queue)
        t.schedule(deadline: .now() + 30, repeating: 30, leeway: .seconds(5))
        t.setEventHandler { [weak self] in
            guard let self else { return }
            // Only while Folevi is in front (the page isn't running in the background anyway).
            DispatchQueue.main.async {
                guard Platform.isActive else {
                    if !self.paused, !self.stopped { self.paused = true; self.timer?.suspend() }
                    return
                }
                self.queue.async { self.scan() }
            }
        }
        t.resume()
        timer = t
        observers.append(NotificationCenter.default.addObserver(forName: Platform.didBecomeActive, object: nil, queue: nil) { [weak self] _ in
            guard let self else { return }
            DispatchQueue.main.async {
                if self.paused, !self.stopped { self.paused = false; self.timer?.resume() }
            }
            self.soon()
        })
        if iCloudScope {
            DispatchQueue.main.async { self.startQuery() }
        }
    }

    private func baseline() {
        guard let entries = try? list() else { return }
        for e in entries { state[e.path] = Known(etag: e.etag, downloaded: e.downloaded) }
    }

    /// NSMetadataQuery needs a run loop: it lives on the main thread and only nudges a scan.
    private func startQuery() {
        guard !stopped else { return }
        let q = NSMetadataQuery()
        q.searchScopes = [NSMetadataQueryUbiquitousDocumentsScope]
        q.predicate = NSPredicate(format: "%K LIKE %@", NSMetadataItemFSNameKey, "*")
        q.notificationBatchingInterval = 0.5
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: .NSMetadataQueryDidFinishGathering, object: q, queue: .main) { [weak self] _ in self?.gathered(q) })
        observers.append(center.addObserver(forName: .NSMetadataQueryDidUpdate, object: q, queue: .main) { [weak self] _ in self?.soon() })
        q.start()
        query = q
    }

    /// The first gathering: whatever isn't on this device yet starts downloading (notes always; attachments are
    /// asked for when they're shown).
    private func gathered(_ q: NSMetadataQuery) {
        q.disableUpdates()
        defer { q.enableUpdates() }
        for case let item as NSMetadataItem in q.results {
            guard let url = item.value(forAttribute: NSMetadataItemURLKey) as? URL else { continue }
            let status = item.value(forAttribute: NSMetadataUbiquitousItemDownloadingStatusKey) as? String
            let name = url.lastPathComponent
            let wanted = name.hasSuffix(".fnote") || name.hasSuffix(".fcat") || name.hasSuffix(".findex") || name == LibraryPaths.libraryFile || url.deletingLastPathComponent().lastPathComponent == "devices"
            if wanted, status == NSMetadataUbiquitousItemDownloadingStatusNotDownloaded {
                try? FileManager.default.startDownloadingUbiquitousItem(at: url)
            }
        }
        soon()
    }

    /// A scan a moment from now (bursts of changes become one).
    func soon() {
        queue.async {
            self.pending?.cancel()
            let work = DispatchWorkItem { [weak self] in self?.scan() }
            self.pending = work
            self.queue.asyncAfter(deadline: .now() + 0.3, execute: work)
        }
    }

    /// The page wrote or removed this file itself: remember it so it isn't reported back. On `queue`.
    func noteOwnChange(_ path: String, etag: String?) {
        if let etag { state[path] = Known(etag: etag, downloaded: true) } else { state.removeValue(forKey: path) }
    }

    /// A full listing now (the timer, coming to the front, "Sync now"). On `queue`.
    func scan() {
        guard !stopped, let entries = try? list() else { return }
        defer { watchDirs() }
        var changes: [String: String] = [:]
        var seen = Set<String>()
        for e in entries {
            seen.insert(e.path)
            if let k = state[e.path] {
                if !k.downloaded && e.downloaded { changes[e.path] = "downloaded" } else if k.etag != e.etag { changes[e.path] = "changed" }
            } else {
                changes[e.path] = "changed"
            }
            state[e.path] = Known(etag: e.etag, downloaded: e.downloaded)
        }
        for path in state.keys where !seen.contains(path) {
            state.removeValue(forKey: path)
            changes[path] = "removed"
        }
        reschedule(changed: !changes.isEmpty)
        guard !changes.isEmpty else { return }
        onChanges(changes.keys.sorted().map { ["path": $0, "kind": changes[$0]!] })
    }

    /// A local library's period after a scan. On `queue`.
    private func reschedule(changed: Bool) {
        guard localRoot != nil, !stopped else { return }
        let next = Self.nextPeriod(after: interval, changed: changed)
        guard next != interval else { return }
        interval = next
        timer?.schedule(deadline: .now() + next, repeating: next, leeway: .seconds(max(5, Int(next / 10))))
    }

    /// A vnode source on each of a local library's folders (new ones picked up after each scan). On `queue`.
    private func watchDirs() {
        guard let root = localRoot, !stopped else { return }
        var dirs: [String] = []
        let rootPath = (root.path as NSString).resolvingSymlinksInPath
        var stack = [rootPath]
        let fm = FileManager.default
        while let dir = stack.popLast(), dirs.count < Self.maxWatchedDirs {
            dirs.append(dir)
            guard let names = try? fm.contentsOfDirectory(atPath: dir) else { continue }
            for name in names where !FolderFS.ignored.contains(name) && !name.hasPrefix(".") {
                let child = (dir as NSString).appendingPathComponent(name)
                var st = stat()
                if lstat(child, &st) == 0, (st.st_mode & S_IFMT) == S_IFDIR { stack.append(child) }
            }
        }
        let wanted = Set(dirs)
        for (path, source) in dirSources where !wanted.contains(path) {
            source.cancel()
            dirSources.removeValue(forKey: path)
        }
        for path in dirs where dirSources[path] == nil {
            let fd = open(path, O_EVTONLY)
            guard fd >= 0 else { continue }
            let source = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: [.write, .delete, .rename, .link, .extend], queue: queue)
            source.setEventHandler { [weak self] in self?.soon() }
            source.setCancelHandler { close(fd) }
            source.resume()
            dirSources[path] = source
        }
    }

    func stop() {
        stopped = true
        queue.async {
            self.dirSources.values.forEach { $0.cancel() }
            self.dirSources = [:]
        }
        // (A suspended dispatch source must be resumed before it's cancelled and released, or libdispatch traps.)
        if paused { paused = false; timer?.resume() }
        timer?.cancel()
        timer = nil
        pending?.cancel()
        let q = query
        let obs = observers
        observers = []
        DispatchQueue.main.async {
            q?.stop()
            obs.forEach(NotificationCenter.default.removeObserver)
        }
    }
}
