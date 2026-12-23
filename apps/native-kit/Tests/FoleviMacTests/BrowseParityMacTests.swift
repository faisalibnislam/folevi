// Browsing in the Mac frame, matched to the web: notes opened at a block, Undo this change, the Reviews place, Move to
// another place with the folder picked, and the selection rectangle on its own view.
import AppKit
import Foundation
import SwiftUI
import Testing
@testable import FoleviMac
import FoleviEngine
import FoleviScreens

/// The demo engine with some answers of its own; every message is on `transport.sent`.
@MainActor
private final class ParityEngine {
    let demo = DemoEngine()
    var views: [String: JSONValue] = [:]
    var commands: [String: JSONValue] = [:]
    var editorFailures: [EngineFailure] = []
    private(set) lazy var transport = ScriptedTransport { m in try await self.respond(m) }

    func client() -> EngineClient {
        EngineClient(transport: transport, place: demo.place, app: AppInfo(platform: .macos, version: "1.0.0", build: "test", protocol: EngineContract.protocolVersion, schemaHash: EngineContract.schemaHash))
    }

    func sent(_ kind: String, _ name: String) -> [JSONValue] {
        transport.sent.filter { $0["kind"]?.string == kind && $0["name"]?.string == name }.map { $0["args"] ?? .null }
    }

    private func respond(_ m: JSONValue) async throws -> JSONValue {
        let name = m["name"]?.string ?? ""
        switch m["kind"]?.string {
        case "watch":
            let sub = m["sub"]?.string ?? ""
            let own = views[name]
            // (The demo's own updates go to its own transport, so its values are asked for as a query.)
            var q: [String: JSONValue] = ["kind": .string("query"), "name": .string(name), "args": m["args"] ?? .object([:])]
            q["window"] = m["window"]
            let value: JSONValue
            if let own { value = own } else { value = try await demo.respond(.object(q)) }
            Task { @MainActor in self.transport.push(.array([.object(["kind": .string("update"), "sub": .string(sub), "rev": .number(1), name == "notes.list" ? "diff" : "value": value])])) }
            return .object(["sub": .string(sub)])
        case "unwatch", "window": return .object(["ok": .bool(true)])
        case "command": return commands[name] ?? .object(["ok": .bool(true)])
        case "editor" where !editorFailures.isEmpty && name == "note.show": throw editorFailures.removeFirst()
        default: return try await demo.respond(m)
        }
    }
}

@MainActor
private final class MoveHost: FrameHost {
    var asked: [[String]] = []
    func frameOpenSettings(section: String?) {}
    func frameSwitchPlace(_ place: String, space: String?) {}
    func frameSignInAnotherAccount() {}
    func frameSignOut(place: String) {}
    func frameSignOutConfirmed(place: String) {}
    func frameDownloadFile(_ id: String) {}
    func frameMoveOrCopy() { asked.append([]) }
    func frameMoveOrCopy(folders: [String], notes: [String]) { asked.append(folders + notes) }
    func frameOpenHelp() {}
    func frameOpenExternal(_ url: URL) {}
    func frameOpenInNewWindow(_ route: FrameRoute) {}
    func frameStateChanged() {}
}

@Suite("Browsing parity on the Mac", .serialized) @MainActor
struct BrowseParityMacTests {
    private func frame(_ engine: ParityEngine) async -> FrameModel {
        let f = FrameModel(client: engine.client())
        await eventually("ready") { f.isEngineReady && f.home.value != nil }
        return f
    }

    @Test func aNoteOpensAtItsBlockOnce() async {
        let engine = ParityEngine()
        let model = await frame(engine)
        defer { model.stop() }
        model.openNote("doc_kyoto", blockId: "b7")
        #expect(model.route == .note("doc_kyoto"))
        await eventually("shown") { !engine.sent("editor", "note.show").isEmpty }
        #expect(engine.sent("editor", "note.show").last?["blockId"]?.string == "b7")
        // Already open: asked again, at the new block.
        model.openNote("doc_kyoto", blockId: "b9")
        await eventually("again") { engine.sent("editor", "note.show").last?["blockId"]?.string == "b9" }
        // Opened plainly after another page, it doesn't jump.
        model.open(.notes(.all))
        model.open(path: "/d/doc_kyoto#comment-t1")
        await eventually("comment") { engine.sent("editor", "note.show").last?["threadId"]?.string == "t1" }
        #expect(engine.sent("editor", "note.show").last?["blockId"]?.string == nil)
    }

    /// The page wasn't up yet: the block is kept for when it is.
    @Test func theBlockWaitsForThePage() async {
        let engine = ParityEngine()
        let model = await frame(engine)
        defer { model.stop() }
        engine.editorFailures = [.engine(EngineError(code: BridgeErrorCode.engineNotReady.rawValue, message: "Not ready."))]
        model.openNote("doc_kyoto", blockId: "b7")
        await eventually("refused") { engine.editorFailures.isEmpty }
        // The refusal reaches the model a moment later; the page then says it's ready.
        try? await Task.sleep(for: .milliseconds(100))
        model.handle(.engineReady(EngineReadyEvent(protocol: EngineContract.protocolVersion, revision: EngineContract.revision)))
        await eventually("shown again") { engine.sent("editor", "note.show").count >= 2 }
        #expect(engine.sent("editor", "note.show").last?["blockId"]?.string == "b7")
    }

    @Test func moveToAnotherPlaceStartsWithTheFolder() throws {
        let model = FrameModel(client: DemoEngine().client())
        defer { model.stop() }
        let host = MoveHost()
        model.host = host
        let context = FolderMenuContext(canEdit: true, inviteSpace: nil, aiOn: false, otherPlaces: true, links: [])
        let entries = WebFolderMenu.entries(MenuFolder(id: "fld_work", name: "Work", parentId: nil, color: nil), context: context, frame: model)
        try #require(entries.first { $0.item.title == "Move to another place…" }).action()
        #expect(host.asked == [["fld_work"]])
    }

    @Test func undoThisChangeAndPutItBack() async throws {
        let engine = ParityEngine()
        engine.commands["changes.undo"] = .object(["undoVersionId": .string("ver_9")])
        var toasts: [ScreenToast] = []
        let model = ChangesWebModel(client: engine.client(), feedback: ScreenFeedback(toast: { toasts.append($0) }))
        let row = ChangesFixture.row(counts: "2 removed")
        #expect(ChangesWebModel.emptyDiffText(row) == "Lines were removed.")
        #expect(ChangesWebModel.emptyDiffText(ChangesFixture.row(counts: "1 changed")) == "Only formatting or order changed.")
        await model.undo(row)
        #expect(engine.sent("command", "changes.undo").last?["id"]?.string == row.id)
        #expect(toasts.last?.message == "Undid the changes to “Plan”")
        #expect(toasts.last?.actionTitle == "Undo")
        let action = try #require(toasts.last?.action)
        action()
        await eventually("put back") { toasts.last?.message == "Changes put back" }
        #expect(engine.sent("command", "changes.putBack").last?["versionId"]?.string == "ver_9")
        // Nothing to put back: no Undo on the toast.
        engine.commands["changes.undo"] = .object(["undoVersionId": .null])
        await model.undo(row)
        #expect(toasts.last?.actionTitle == nil)
    }

    @Test func reviewsAskForOnePlace() async {
        let engine = ParityEngine()
        let model = ReviewModel(client: engine.client(), feedback: ScreenFeedback(toast: { _ in }))
        var spaces = engine.demo.session.spaces.filter { $0.kind != .workspace }
        #expect(model.places(spaces).isEmpty, "Personal alone has nothing to choose")
        var ws = engine.demo.session.spaces[0]
        ws.id = "ws9"
        ws.name = "Studio"
        ws.kind = .workspace
        spaces.append(ws)
        #expect(model.places(spaces).map(\.title) == ["Everywhere", "Personal", "Studio"])
        model.choose("ws9")
        await eventually("asked") { engine.transport.sent.contains { $0["kind"]?.string == "watch" && $0["name"]?.string == "reviews" && $0["args"]?["space"]?.string == "ws9" } }
        #expect(model.place == "ws9")
        #expect(ReviewModel(client: engine.client(), feedback: ScreenFeedback(toast: { _ in }), noteId: "n1").places(spaces).isEmpty)
    }

    @Test func reviewsStayInTheSidebarWithNothingDue() {
        var home = DemoEngine().homeValue
        home.rows.removeAll { $0.id == .reviews }
        #expect(!home.hasReviewCards)
        home.rows.append(HomeRow(id: .reviews, title: "Reviews", count: 0, later: 2, route: "/review"))
        #expect(home.hasReviewCards)
    }

    // MARK: the selection rectangle, on a window that's never shown

    @Test func aDragPicksCardsAndAClickClears() throws {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 400, height: 400), styleMask: [.borderless], backing: .buffered, defer: true)
        let view = SelectionSurfaceNSView(frame: NSRect(x: 0, y: 0, width: 400, height: 400))
        window.contentView = view
        let cards = SelectionFrames()
        cards.frames = ["a": CGRect(x: 50, y: 50, width: 100, height: 100), "b": CGRect(x: 50, y: 200, width: 100, height: 100)]
        let marquee = Marquee()
        view.cards = cards
        view.marquee = marquee
        view.shown = { ["a", "b"] }
        var picked: Set<String> = []
        view.picked = { picked }
        view.pick = { picked = $0 }
        // (Window points count from the bottom; the surface's from the top.)
        func event(_ type: NSEvent.EventType, _ x: CGFloat, _ y: CGFloat, _ flags: NSEvent.ModifierFlags = []) throws -> NSEvent {
            try #require(NSEvent.mouseEvent(with: type, location: NSPoint(x: x, y: 400 - y), modifierFlags: flags, timestamp: 0, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1))
        }
        view.mouseDown(with: try event(.leftMouseDown, 10, 10))
        view.mouseDragged(with: try event(.leftMouseDragged, 12, 11))
        #expect(marquee.rect == nil, "a hand that shakes draws nothing")
        view.mouseDragged(with: try event(.leftMouseDragged, 80, 80))
        #expect(picked == ["a"])
        #expect(marquee.rect == CGRect(x: 10, y: 10, width: 70, height: 70))
        view.mouseUp(with: try event(.leftMouseUp, 80, 80))
        #expect(picked == ["a"])
        #expect(marquee.rect == nil)
        // With ⌘ the next rectangle adds.
        view.mouseDown(with: try event(.leftMouseDown, 10, 320, .command))
        view.mouseDragged(with: try event(.leftMouseDragged, 80, 250, .command))
        view.mouseUp(with: try event(.leftMouseUp, 80, 250, .command))
        #expect(picked == ["a", "b"])
        view.mouseDown(with: try event(.leftMouseDown, 300, 300))
        view.mouseUp(with: try event(.leftMouseUp, 300, 300))
        #expect(picked.isEmpty)
    }
}

private enum ChangesFixture {
    static func row(counts: String) -> ChangedNoteRow {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../web/src/lib/engine/fixtures/view.changes.json").standardizedFileURL
        let all = try! JSONDecoder().decode(JSONValue.self, from: Data(contentsOf: url))
        guard case .array(let rows)? = all["value"]?["notes"], case .object(var o)? = rows.first else { fatalError("no changes fixture") }
        o["counts"] = .string(counts)
        o["title"] = .string("Plan")
        return try! JSONValue.object(o).decode(ChangedNoteRow.self)
    }
}
