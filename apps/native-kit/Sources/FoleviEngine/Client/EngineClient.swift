// The native side of the bridge (docs/NATIVE_APP_PLAN.md section 3): one client per Page View (per window, per
// open place). It speaks the protocol over an `EngineTransport`:
//
// - request/response with ids and timeouts (hello, query, command, editor), replies decoded off the main thread
//   straight into each call's generated type;
// - live views: `watch` returns an observable `ValueStore`, `watchList` a windowed `ListStore` whose diffs are
//   applied as they arrive; `rev` gaps refetch; stores pause off screen and resume with a fresh value;
// - events as an AsyncStream of typed `EngineEvent`s;
// - reconnection: when the page reloads or its content process ends, stores keep their last values (marked
//   disconnected), the client says hello again once the engine is back (`engine.ready`, or polling while it
//   boots) and resubscribes everything;
// - performance: batches are decoded off the main thread in arrival order and applied in one main-actor pass per
//   group of batches that arrived together (the engine already flushes at most once a frame); signposts
//   `engine.call` and `engine.update` measure the plan's latency budgets (section 3.4).
import Foundation
import Observation
import os
#if canImport(UIKit)
import UIKit
#endif

@MainActor
@Observable
public final class EngineClient {
    public enum State: Equatable, Sendable {
        /// Not started.
        case idle
        /// Saying hello (the page is loading or the engine is booting).
        case connecting
        /// The engine answered hello and its data layer is up.
        case ready
        /// The engine is up but not ready (signed out, a gate, the store opening): waiting for `engine.ready`.
        case waiting
        /// The page reloads or its content process ended; the host brings it back.
        case disconnected
        /// The app and the web export disagree on the protocol (development builds with a stale export).
        case mismatch(String)
    }

    public private(set) var state: State = .idle
    /// The engine's hello reply (build, features, names), once connected.
    public private(set) var hello: HelloValue?
    /// Set when the engine's contract hash differs from this build's generated Swift (a stale export in a
    /// development build): calls still work for the names both know.
    public private(set) var contractWarning: String?

    /// The place this client's Page View is bound to (`acct:<user id>` or `library`); every message names it.
    public let place: String
    @ObservationIgnored public var timeout: Duration = .seconds(10)
    /// How long a command waits for the engine to become ready before failing (plan 4.6: at most 5 s).
    @ObservationIgnored public var readyWait: Duration = .seconds(5)
    /// Optional render cache of what was on screen (plan 4.6); values persist through it when watched with a key.
    @ObservationIgnored public var snapshot: LaunchSnapshotStore?

    @ObservationIgnored let transport: any EngineTransport
    @ObservationIgnored let app: AppInfo
    @ObservationIgnored private var nextId = 0
    @ObservationIgnored private var entries: [String: Entry] = [:]
    @ObservationIgnored private var decoders = SubscriptionDecoders()
    @ObservationIgnored private var listeners: [UUID: AsyncStream<EngineEvent>.Continuation] = [:]
    /// In the order they asked: a burst of calls made while the engine was down (tabs switched quickly while the
    /// page reloaded) goes out in that order, so the last note asked for is the one the page shows.
    @ObservationIgnored private var readyWaiters: [(id: UUID, c: CheckedContinuation<Void, any Error>)] = []
    @ObservationIgnored private var connectTask: Task<Void, Never>?
    /// Window moves sent within the last 50 ms hold later ones here; the latest per list goes when the time is up.
    @ObservationIgnored private var pendingWindows: [String: ListWindow] = [:]
    @ObservationIgnored private var windowFlush: Task<Void, Never>?
    /// How long window moves are gathered into one message.
    @ObservationIgnored public var windowCoalescing: Duration = .milliseconds(50)
    @ObservationIgnored private let pipeline = InboundPipeline()
    @ObservationIgnored private static let signposter = OSSignposter(subsystem: "com.folevi.engine", category: "bridge")
    @ObservationIgnored private static let log = Logger(subsystem: "com.folevi.engine", category: "bridge")

    public init(transport: any EngineTransport, place: String, app: AppInfo) {
        self.transport = transport
        self.place = place
        self.app = app
    }

    /// Hooks the transport up and connects. Call once, after the Page View started loading.
    public func start() {
        guard state == .idle else { return }
        pipeline.client = self
        transport.onBatch = { [weak self] data in
            guard let self else { return }
            self.pipeline.enqueue(data, decoders: self.decoders)
        }
        transport.onLifecycle = { [weak self] event in self?.pageChanged(event) }
        connect()
    }

    /// Ends the client's own work (its window closed): the connect loop stops retrying a page that's gone, and
    /// calls still waiting for the engine fail now instead of at their timeout. Live views end with their stores.
    public func stop() {
        connectTask?.cancel()
        connectTask = nil
        failWaiters(EngineFailure.pageGone)
    }

    // MARK: Live views

    /// Starts a live value view. The store fills with the first update; `snapshotKey` keeps its last value in the
    /// launch snapshot so the next launch can draw it at once.
    public func watch<V: EngineViewSpec>(_ view: V, snapshotKey: String? = nil) -> ValueStore<V.Value> {
        let sub = newId("v")
        let spec = SubscriptionSpec(name: V.name, args: AnyArgs(view.args), isList: false, decoder: .value(V.Value.self))
        let initial: V.Value? = snapshotKey.flatMap { snapshot?.value(V.Value.self, key: $0) }
        let store = ValueStore<V.Value>(sub: sub, spec: spec, client: self, initial: initial)
        let snapshot = snapshotKey.flatMap { key in self.snapshot.map { (key, $0) } }
        register(sub, spec: spec, window: nil, store: store) { [weak store] rev, payload, stale, error in
            guard let store else { return true }
            let ok = store.apply(rev: rev, payload: payload, stale: stale, error: error)
            if ok, let (key, snap) = snapshot, let value = store.value { snap.set(value, key: key) }
            return ok
        } disconnected: { [weak store] in
            store?.status = .disconnected
            store?.lastRev = 0
        } paused: { [weak store] in
            store?.status = .paused
            store?.lastRev = 0
        }
        return store
    }

    /// Starts a live windowed list. Without a window it asks for the first `2 * overscan` rows. `snapshotKey`
    /// keeps the top of the list (its first 40 rows) in the launch snapshot, so the next launch draws it at once.
    public func watchList<L: EngineListSpec>(_ list: L, window: ListWindow? = nil, windowing: ListWindowing = ListWindowing(), snapshotKey: String? = nil) -> ListStore<L.Row> {
        let sub = newId("l")
        let spec = SubscriptionSpec(name: L.name, args: AnyArgs(list.args), isList: true, decoder: .list(L.Row.self))
        let win = window ?? ListWindow(start: 0, count: windowing.overscan * 2)
        let initial: ListSnapshot<L.Row>? = snapshotKey.flatMap { snapshot?.value(ListSnapshot<L.Row>.self, key: $0) }
        let store = ListStore<L.Row>(sub: sub, spec: spec, client: self, window: win, windowing: windowing, initial: initial)
        let snapshot = snapshotKey.flatMap { key in self.snapshot.map { (key, $0) } }
        register(sub, spec: spec, window: win, store: store) { [weak store] rev, payload, stale, error in
            guard let store else { return true }
            let ok = store.apply(rev: rev, payload: payload, stale: stale, error: error)
            if ok, let (key, snap) = snapshot, let top = store.state.snapshot() { snap.set(top, key: key) }
            return ok
        } disconnected: { [weak store] in
            store?.status = .disconnected
            store?.lastRev = 0
        } paused: { [weak store] in
            store?.status = .paused
            store?.lastRev = 0
        }
        return store
    }

    /// Reads a value view once (search, a sheet).
    public func query<V: EngineViewSpec>(_ view: V) async throws -> V.Value {
        try await whenReady()
        var m = OutgoingMessage(id: newId("q"), kind: .query)
        m.place = place
        m.name = V.name
        m.args = AnyArgs(view.args)
        return try await send(m, as: V.Value.self)
    }

    /// Reads a list view's first window once.
    public func queryList<L: EngineListSpec>(_ list: L, window: ListWindow? = nil) async throws -> RowDiff<L.Row> {
        try await whenReady()
        var m = OutgoingMessage(id: newId("q"), kind: .query)
        m.place = place
        m.name = L.name
        m.args = AnyArgs(list.args)
        m.window = window
        return try await send(m, as: RowDiff<L.Row>.self)
    }

    /// Runs a command (a write). Replies once the change is applied on this device (queued if offline). Waits up
    /// to `readyWait` for the engine to become ready.
    @discardableResult
    public func command<C: EngineCommandSpec>(_ command: C) async throws -> C.Result {
        // A gate's buttons (the first-launch choice, unlocking, onboarding) run while the engine is up but not
        // ready: that's what the gate is waiting for.
        if !(state == .waiting && Self.gateCommands.contains(C.name)) { try await whenReady() }
        var m = OutgoingMessage(id: newId("c"), kind: .command)
        m.place = place
        m.name = C.name
        m.args = AnyArgs(command.args)
        let slow = (command.args as? SettingsRunArgs).map { Self.longSettings.contains($0.key) } ?? false
        return try await send(m, as: C.Result.self, long: slow)
    }

    /// Commands with no time limit: they go note by note (a whole place can take many minutes). Giving up would show
    /// an error while they still run, and trying again would copy everything twice. A page that goes away still
    /// ends them.
    static let longCommands: Set<String> = ["places.move", "note.moveTo", "note.copyTo", "folder.moveTo", "folder.copyTo",
        // Encryption: making keys and stretching a passphrase take seconds, and a recovery key must reach its screen.
        "e2ee.keys.create", "e2ee.level.set", "e2ee.recoveryKey.create", "e2ee.recoveryKey.confirm", "e2ee.passphrase.set", "e2ee.device.remove",
        // Foli AI writing or translating a whole note, files going up, and a Vault read or written item by item.
        "ai.write", "ai.translate", "ai.attach", "ai.exportAll", "note.theme.image", "workspace.setLogo",
        "vault.import", "vault.export", "vault.log.export", "vault.log.check", "vault.note.moveOut"]

    /// What `settings.run` does that takes as long as the notes and files are many (or a person takes to answer).
    static let longSettings: Set<SettingsRunKey> = [.takeoutImport, .takeoutMake, .libraryKeepHere, .libraryRemoveOldCopy, .dataImport, .dataImportAppleNotes, .libraryMove, .libraryCloudConnect, .librarySetPassphrase, .libraryChangePassphrase, .libraryRemovePassphrase, .libraryForget, .convexAction]

    /// Commands a gate screen sends before the engine is ready.
    static let gateCommands: Set<String> = ["gate.act", "toast.action"]

    /// Drives the note page (keyboard toolbar, bars, menus, opening notes).
    @discardableResult
    public func editor<E: EngineEditorSpec>(_ command: E) async throws -> E.Result {
        try await whenReady()
        var m = OutgoingMessage(id: newId("e"), kind: .editor)
        m.name = E.name
        m.args = AnyArgs(command.args)
        return try await send(m, as: E.Result.self)
    }

    /// Every event from the engine, typed, from now on. Ends when the caller stops iterating.
    public func events() -> AsyncStream<EngineEvent> {
        let id = UUID()
        return AsyncStream { continuation in
            listeners[id] = continuation
            continuation.onTermination = { [weak self] _ in
                Task { @MainActor in self?.listeners[id] = nil }
            }
        }
    }

    // MARK: Subscriptions (stores call these)

    func unwatch(_ sub: String) {
        guard entries.removeValue(forKey: sub) != nil else { return }
        decoders.bySub[sub] = nil
        guard state == .ready else { return }
        var m = OutgoingMessage(id: newId("u"), kind: .unwatch)
        m.sub = sub
        fireAndForget(m)
    }

    func pause(_ sub: String) {
        guard var entry = entries[sub], !entry.paused else { return }
        entry.paused = true
        entries[sub] = entry
        entry.markPaused()
        guard state == .ready else { return }
        var m = OutgoingMessage(id: newId("u"), kind: .unwatch)
        m.sub = sub
        fireAndForget(m)
    }

    func resume(_ sub: String) {
        guard var entry = entries[sub], entry.paused else { return }
        entry.paused = false
        entries[sub] = entry
        if state == .ready { sendWatch(sub, entry) }
    }

    /// The first move goes at once; moves in the next 50 ms are gathered and only each list's latest is sent
    /// (performance, 2026-11-28: a fast scroll sent a message for every step of the window).
    func moveWindow(_ sub: String, to window: ListWindow) {
        guard var entry = entries[sub] else { return }
        entry.window = window
        entries[sub] = entry
        guard state == .ready, !entry.paused else { return }
        if windowFlush != nil {
            pendingWindows[sub] = window
            return
        }
        sendWindow(sub, window)
        startWindowFlush()
    }

    private func sendWindow(_ sub: String, _ window: ListWindow) {
        var m = OutgoingMessage(id: newId("w"), kind: .window)
        m.sub = sub
        m.window = window
        fireAndForget(m)
    }

    private func startWindowFlush() {
        let wait = windowCoalescing
        windowFlush = Task { [weak self] in
            try? await Task.sleep(for: wait)
            self?.flushWindows()
        }
    }

    private func flushWindows() {
        windowFlush = nil
        let waiting = pendingWindows
        pendingWindows = [:]
        var sent = false
        for (sub, window) in waiting.sorted(by: { $0.key < $1.key }) {
            guard state == .ready, let entry = entries[sub], !entry.paused, entry.window == window else { continue }
            sendWindow(sub, window)
            sent = true
        }
        if sent { startWindowFlush() }
    }

    /// How many subscriptions are registered (tests, the debug overlay).
    public var subscriptionCount: Int { entries.count }

    // MARK: Inbound

    func apply(_ items: [InboundItem]) {
        let interval = Self.signposter.beginInterval("engine.update", "\(items.count) items")
        defer { Self.signposter.endInterval("engine.update", interval) }
        for item in items {
            switch item {
            case .update(let sub, let rev, let payload, let stale, let error):
                guard let entry = entries[sub], !entry.paused else { continue }
                if !entry.apply(rev, payload, stale, error) {
                    // A gap in `rev` (or a list update native can't place): ask for the whole value again.
                    Self.log.info("rev gap on \(sub, privacy: .public); refetching")
                    entry.markDisconnected()
                    sendWatch(sub, entry)
                }
            case .event(let event):
                handle(event)
                for continuation in listeners.values { continuation.yield(event) }
            case .ignored:
                continue
            }
        }
    }

    private func handle(_ event: EngineEvent) {
        if case .engineReady = event, state != .ready {
            connect()
        }
    }

    private func pageChanged(_ event: PageLifecycle) {
        state = .disconnected
        hello = nil
        for entry in entries.values where !entry.paused { entry.markDisconnected() }
        connect(after: event == .terminated ? .milliseconds(300) : .milliseconds(100))
    }

    // MARK: Connecting

    private func connect(after delay: Duration = .zero) {
        connectTask?.cancel()
        if state != .disconnected { state = .connecting }
        connectTask = Task { [weak self] in
            if delay > .zero { try? await Task.sleep(for: delay) }
            var backoff = Self.firstBackoff
            // The client is held only while it tries (not over the wait between tries), so a client nobody keeps
            // goes, and its loop with it.
            while !Task.isCancelled {
                guard let finished = await self?.connectOnce(), !finished else { return }
                // In the background the page can't answer anyway: wait for the app to come back, then try at once.
                if await Self.waitForForeground() { backoff = Self.firstBackoff; continue }
                try? await Task.sleep(for: backoff)
                backoff = Self.nextBackoff(after: backoff)
            }
        }
    }

    nonisolated static let firstBackoff: Duration = .milliseconds(150)
    nonisolated static let maxBackoff: Duration = .seconds(10)

    /// The wait before the next hello: doubling, at most 10 s (energy, 2026-11-28: it was 2 s for as long as the
    /// engine stayed down).
    nonisolated static func nextBackoff(after current: Duration) -> Duration {
        min(current * 2, maxBackoff)
    }

    /// Waits while the app is in the background (iPhone and iPad); true when it waited.
    private static func waitForForeground() async -> Bool {
        #if canImport(UIKit) && !os(watchOS)
        guard UIApplication.shared.applicationState == .background else { return false }
        for await _ in NotificationCenter.default.notifications(named: UIApplication.willEnterForegroundNotification) {
            break
        }
        return true
        #else
        return false
        #endif
    }

    /// One hello. True when connecting is over (connected, a protocol mismatch, or cancelled); false to try again.
    private func connectOnce() async -> Bool {
        do {
            let value = try await sayHello()
            if Task.isCancelled { return true }
            hello = value
            guard value.protocol == EngineContract.protocolVersion else {
                state = .mismatch("The app speaks protocol \(EngineContract.protocolVersion), the engine \(value.protocol).")
                Self.log.fault("protocol mismatch: app \(EngineContract.protocolVersion), engine \(value.protocol)")
                failWaiters(EngineFailure.protocolMismatch(app: EngineContract.protocolVersion, engine: value.protocol))
                return true
            }
            contractWarning = value.schemaHash == EngineContract.schemaHash ? nil : "The engine's contract (\(value.schemaHash), revision \(value.revision)) differs from this build's (\(EngineContract.schemaHash), revision \(EngineContract.revision)). Run pnpm engine:gen and rebuild."
            if let warning = contractWarning { Self.log.error("\(warning, privacy: .public)") }
            if value.ready {
                becameReady()
            } else {
                // Up but not ready: `engine.ready` brings it on.
                state = .waiting
            }
            return true
        } catch {
            if Task.isCancelled { return true }
            if state != .disconnected { state = .connecting }
            return false
        }
    }

    private func sayHello() async throws -> HelloValue {
        var m = OutgoingMessage(id: newId("h"), kind: .hello)
        m.app = AppInfo(platform: app.platform, version: app.version, build: app.build, protocol: EngineContract.protocolVersion, schemaHash: EngineContract.schemaHash)
        return try await send(m, as: HelloValue.self)
    }

    private func becameReady() {
        state = .ready
        for (sub, entry) in entries where !entry.paused { sendWatch(sub, entry) }
        let waiters = readyWaiters
        readyWaiters.removeAll()
        for w in waiters { w.c.resume() }
    }

    private func whenReady() async throws {
        switch state {
        case .ready: return
        case .mismatch(let message): throw EngineFailure.transport(message)
        case .idle: start()
        default: break
        }
        let id = UUID()
        let wait = readyWait
        let timer = Task { @MainActor [weak self] in
            try? await Task.sleep(for: wait)
            guard !Task.isCancelled, let self, let i = self.readyWaiters.firstIndex(where: { $0.id == id }) else { return }
            self.readyWaiters.remove(at: i).c.resume(throwing: EngineFailure.notReady)
        }
        defer { timer.cancel() }
        try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, any Error>) in
            readyWaiters.append((id, c))
        }
    }

    private func failWaiters(_ error: any Error) {
        let waiters = readyWaiters
        readyWaiters.removeAll()
        for w in waiters { w.c.resume(throwing: error) }
    }

    // MARK: Sending

    private func register(_ sub: String, spec: SubscriptionSpec, window: ListWindow?, store: AnyObject, apply: @escaping @MainActor (Int, UpdatePayload?, Bool, EngineError?) -> Bool, disconnected: @escaping @MainActor () -> Void, paused: @escaping @MainActor () -> Void) {
        let entry = Entry(spec: spec, window: window, apply: apply, markDisconnected: disconnected, markPaused: paused)
        entries[sub] = entry
        decoders.bySub[sub] = spec.decoder
        if state == .idle { start() }
        // Registered before sending: an update may arrive before the reply.
        if state == .ready { sendWatch(sub, entry) }
    }

    private func sendWatch(_ sub: String, _ entry: Entry) {
        var m = OutgoingMessage(id: newId("w"), kind: .watch)
        m.sub = sub
        m.place = place
        m.name = entry.spec.name
        m.args = entry.spec.args
        m.window = entry.window
        Task { [weak self] in
            do {
                _ = try await self?.send(m, as: WatchValue.self)
            } catch let failure as EngineFailure {
                guard let self, let entry = self.entries[sub] else { return }
                if case .engine(let error) = failure {
                    _ = entry.apply(1, nil, false, error)
                }
            } catch {}
        }
    }

    private func fireAndForget(_ m: OutgoingMessage) {
        Task { [weak self] in _ = try? await self?.send(m, as: Ignored.self) }
    }

    func send<T: Decodable & Sendable>(_ message: OutgoingMessage, as: T.Type, long slow: Bool = false) async throws -> T {
        let json: String
        do { json = try message.json(Self.encoder) } catch { throw EngineFailure.decoding("Couldn't encode \(message.kind.rawValue): \(error)") }
        let interval = Self.signposter.beginInterval("engine.call", id: Self.signposter.makeSignpostID(), "\(message.kind.rawValue) \(message.name ?? "")")
        defer { Self.signposter.endInterval("engine.call", interval) }
        let transport = self.transport
        let timeout = self.timeout
        let long = slow || message.kind == .command && Self.longCommands.contains(message.name ?? "")
        let label = "\(message.kind.rawValue) \(message.name ?? "")"
        // The call races a timer; whichever finishes first answers (a JavaScript call can't be cancelled).
        // One timer per call on the main queue (no task of its own), cancelled when the answer comes.
        let data: Data = try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Data, any Error>) in
            let once = ResumeOnce(continuation)
            let timer = DispatchWorkItem { once.resume(throwing: EngineFailure.timeout(label)) }
            let c = timeout.components
            let nanos = Int(c.seconds) * 1_000_000_000 + Int(c.attoseconds / 1_000_000_000)
            if !long { DispatchQueue.main.asyncAfter(deadline: .now() + .nanoseconds(nanos), execute: timer) }
            Task { @MainActor in
                do { once.resume(returning: try await transport.call(json)) } catch { once.resume(throwing: error) }
                timer.cancel()
            }
        }
        // A reply nobody reads (unwatch, window moves): nothing to decode.
        if T.self == Ignored.self, let none = Ignored() as? T { return none }
        // Decode off the main thread: replies can be big (a list's first window).
        let decoder = Self.decoder
        let reply = try await Task.detached(priority: .userInitiated) { () throws -> ReplyEnvelope<T> in
            do { return try decoder.decode(ReplyEnvelope<T>.self, from: data) } catch { throw EngineFailure.decoding("\(label): \(error)") }
        }.value
        if reply.ok, let value = reply.value { return value }
        // An ok reply without a value: fine for types that read from nothing (Ignored, empty results).
        if reply.ok, let empty = try? decoder.decode(T.self, from: Data("{}".utf8)) { return empty }
        throw EngineFailure.from(reply.error ?? EngineError(code: "failed", message: "Something went wrong."))
    }

    /// One encoder and decoder for every call (both are safe to share between threads).
    nonisolated static let encoder = JSONEncoder()
    nonisolated static let decoder = JSONDecoder()

    private func newId(_ prefix: String) -> String {
        nextId += 1
        return "\(prefix)\(nextId)"
    }

    struct Entry {
        let spec: SubscriptionSpec
        var window: ListWindow?
        var paused = false
        let apply: @MainActor (Int, UpdatePayload?, Bool, EngineError?) -> Bool
        let markDisconnected: @MainActor () -> Void
        let markPaused: @MainActor () -> Void

        init(spec: SubscriptionSpec, window: ListWindow?, apply: @escaping @MainActor (Int, UpdatePayload?, Bool, EngineError?) -> Bool, markDisconnected: @escaping @MainActor () -> Void, markPaused: @escaping @MainActor () -> Void) {
            self.spec = spec
            self.window = window
            self.apply = apply
            self.markDisconnected = markDisconnected
            self.markPaused = markPaused
        }
    }
}

/// Resumes a continuation once; later calls are ignored.
final class ResumeOnce<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<T, any Error>?
    init(_ continuation: CheckedContinuation<T, any Error>) { self.continuation = continuation }
    func resume(returning value: T) { take()?.resume(returning: value) }
    func resume(throwing error: any Error) { take()?.resume(throwing: error) }
    private func take() -> CheckedContinuation<T, any Error>? {
        lock.withLock {
            defer { continuation = nil }
            return continuation
        }
    }
}

/// What a subscription asks for, kept to resubscribe after a reload or a `rev` gap.
struct SubscriptionSpec: Sendable {
    let name: String
    let args: AnyArgs
    let isList: Bool
    let decoder: PayloadDecoder
}

/// Decodes batches off the main thread, one at a time in arrival order, and hands the results to the main actor
/// in groups: batches decoded while the main actor was busy are applied together in one pass.
final class InboundPipeline: @unchecked Sendable {
    private let lock = NSLock()
    private var pending: [InboundItem] = []
    private var flushScheduled = false
    private let continuation: AsyncStream<(Data, SubscriptionDecoders)>.Continuation
    @MainActor weak var client: EngineClient?

    init() {
        let (stream, continuation) = AsyncStream<(Data, SubscriptionDecoders)>.makeStream(bufferingPolicy: .unbounded)
        self.continuation = continuation
        Task.detached(priority: .userInitiated) { [weak self] in
            for await (data, decoders) in stream {
                guard let self else { return }
                let items: [InboundItem]
                do {
                    items = try InboundItem.decodeBatch(data, decoders: decoders)
                } catch {
                    Logger(subsystem: "com.folevi.engine", category: "bridge").error("couldn't decode a batch: \(String(describing: error), privacy: .public)")
                    continue
                }
                self.append(items)
            }
        }
    }

    deinit { continuation.finish() }

    func enqueue(_ data: Data, decoders: SubscriptionDecoders) {
        continuation.yield((data, decoders))
    }

    private func append(_ items: [InboundItem]) {
        let schedule: Bool = lock.withLock {
            pending.append(contentsOf: items)
            if flushScheduled { return false }
            flushScheduled = true
            return true
        }
        guard schedule else { return }
        Task { @MainActor [weak self] in self?.flush() }
    }

    @MainActor private func flush() {
        let items: [InboundItem] = lock.withLock {
            flushScheduled = false
            defer { pending.removeAll(keepingCapacity: true) }
            return pending
        }
        client?.apply(items)
    }
}
