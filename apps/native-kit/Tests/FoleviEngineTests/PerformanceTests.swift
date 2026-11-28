// The engine side of the performance pass of 28 November 2026: the list's rows kept with each change, the launch
// snapshot encoding once per write, the connect loop's backoff, window moves gathered, JSON values decoded the same.
import Foundation
import Testing
@testable import FoleviEngine

@Suite("Engine performance")
struct EnginePerformanceTests {
    @Test func rowsAreKeptWithEachChangeAndRowsThatLeaveGo() {
        var s = ListState<Row>()
        s.apply(RowDiff(reset: true, total: 4, complete: true, start: 0, order: ["a", "b", "c", "d"], upsert: ["a": Row(id: "a", h: "1"), "b": Row(id: "b", h: "1"), "c": Row(id: "c", h: "1"), "d": Row(id: "d", h: "1")]))
        #expect(s.rows.map(\.id) == ["a", "b", "c", "d"])
        // An upsert without an order: the kept rows follow.
        s.apply(RowDiff(total: 4, complete: true, start: 0, upsert: ["c": Row(id: "c", h: "2")]))
        #expect(s.rows.map(\.h) == ["1", "1", "2", "1"])
        // The window moves on: the rows that left it go from the dictionary too.
        s.apply(RowDiff(total: 6, complete: true, start: 2, order: ["c", "d", "e"], upsert: ["e": Row(id: "e", h: "1")]))
        #expect(s.rows.map(\.id) == ["c", "d", "e"])
        #expect(Set(s.rowsById.keys) == ["c", "d", "e"])
        // A row upserted outside the order doesn't stay.
        s.apply(RowDiff(total: 6, complete: true, start: 2, upsert: ["z": Row(id: "z", h: "1")]))
        #expect(s.rowsById["z"] == nil)
        #expect(s.rows.count == 3)
    }

    @Test func snapshotEncodesOncePerWriteAndSkipsEqualValues() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("folevi-snap-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let url = dir.appendingPathComponent("launch.json")
        let store = LaunchSnapshotStore(url: url)
        store.throttle = 60
        let top = ListSnapshot(total: 2, complete: true, rows: [Row(id: "a", h: "1"), Row(id: "b", h: "1")])
        for _ in 0..<50 { store.set(top, key: "list") }
        for i in 0..<50 { store.set(ListSnapshot(total: i, complete: true, rows: [Row]()), key: "burst") }
        // Read back before any write: the value set last, without encoding.
        #expect(store.value(ListSnapshot<Row>.self, key: "burst")?.total == 49)
        #expect(store.encodeCount == 0)
        store.flush()
        #expect(store.encodeCount == 2, "one encode per key, however many sets")
        store.set(top, key: "list")
        store.flush()
        #expect(store.encodeCount == 2, "an equal value isn't encoded again")
        let again = LaunchSnapshotStore(url: url)
        #expect(again.value(ListSnapshot<Row>.self, key: "list") == top)
        #expect(again.value(ListSnapshot<Row>.self, key: "burst")?.total == 49)
        again.clear()
        #expect(!FileManager.default.fileExists(atPath: url.path))
    }

    @Test func backoffDoublesUpToTenSeconds() {
        var b = EngineClient.firstBackoff
        var seen: [Duration] = []
        for _ in 0..<10 {
            b = EngineClient.nextBackoff(after: b)
            seen.append(b)
        }
        #expect(seen.first == .milliseconds(300))
        #expect(seen.max() == .seconds(10))
        #expect(seen.last == .seconds(10))
    }

    @Test func jsonValuesDecodeAsBefore() throws {
        let text = #"{"s":"x","n":1,"f":1.5,"t":true,"z":false,"null":null,"a":[1,"two",[3],{"k":true}],"o":{"deep":{"deeper":["x"]}},"e":{},"ea":[]}"#
        let v = try JSONDecoder().decode(JSONValue.self, from: Data(text.utf8))
        #expect(v["s"] == .string("x"))
        #expect(v["n"] == .number(1))
        #expect(v["f"] == .number(1.5))
        #expect(v["t"] == .bool(true))
        #expect(v["z"] == .bool(false))
        #expect(v["null"] == .null)
        #expect(v["a"] == .array([.number(1), .string("two"), .array([.number(3)]), .object(["k": .bool(true)])]))
        #expect(v["o"]?["deep"]?["deeper"] == .array([.string("x")]))
        #expect(v["e"] == .object([:]))
        #expect(v["ea"] == .array([]))
        // Round trip.
        let back = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(v))
        #expect(back == v)
    }
}

@Suite("Engine window moves") @MainActor
struct EngineWindowMoveTests {
    @Test func movesWithinFiftyMillisecondsGoAsTheLatestOne() async throws {
        let engine = FakeEngine()
        let client = EngineClient(transport: engine.transport, place: "acct:u1", app: app)
        client.windowCoalescing = .milliseconds(200)
        let list = client.watchList(.notesList(view: .all), windowing: ListWindowing(overscan: 10))
        await eventually("watch sent") { client.state == .ready && !engine.watches.isEmpty }
        let sub = try #require(engine.watches.keys.first)
        let before = engine.log.filter { $0 == "window" }.count
        client.moveWindow(sub, to: ListWindow(start: 10, count: 20))
        client.moveWindow(sub, to: ListWindow(start: 20, count: 20))
        client.moveWindow(sub, to: ListWindow(start: 30, count: 20))
        await eventually("the first move goes at once") { engine.log.filter { $0 == "window" }.count == before + 1 }
        await eventually("then the latest") { engine.log.filter { $0 == "window" }.count == before + 2 }
        try await Task.sleep(for: .milliseconds(450))
        #expect(engine.log.filter { $0 == "window" }.count == before + 2, "the middle move never went")
        _ = list
    }
}
