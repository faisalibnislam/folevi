// Files attached to a Foli AI message, sources that open at their block, and a colleague's shared conversation.
import Foundation
import Testing
@testable import FoleviEngine
@testable import FoleviScreens

@MainActor
@Suite("Foli AI files and shared chats")
struct ChatAttachmentsTests {
    private func chat(refuse: String? = nil, failSend: Bool = false) -> (FakeEngine, FoliChatModel) {
        let engine = FakeEngine()
        engine.values["ai.capabilities"] = .object(["available": .bool(true), "vision": .bool(true), "webResearch": .bool(true), "attachments": .bool(true), "history": .bool(true), "agent": .bool(true), "unavailable": .null, "credits": .null])
        engine.onCommand = { name, args in
            switch name {
            case "ai.attach": 
                if let refuse { .object(["fileId": .null, "kind": .null, "problem": .string(refuse)]) }
                else { .object(["fileId": args["data"] == nil ? .null : .string("file_1"), "kind": .string("text"), "problem": .null]) }
            case "ai.send" where failSend: throw EngineFailure.engine(EngineError(code: "offline", message: "You're offline."))
            case "ai.send": .object(["conversationId": .string("c1"), "messageId": .null])
            default: .object(["ok": .bool(true)])
            }
        }
        return (engine, FoliChatModel(client: engine.client(), defaults: UserDefaults(suiteName: "attach.\(UUID().uuidString)")!))
    }
    private func file(_ text: String = "maples") throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).txt")
        try Data(text.utf8).write(to: url)
        return url
    }

    @Test func aFileIsCheckedUploadedAndSentOnce() async throws {
        let (engine, m) = chat()
        await eventually { m.caps != nil }
        m.mode = .chat
        #expect(m.canAttach)
        await m.files.add([try file()], space: nil)
        let asked = engine.commands(named: "ai.attach")
        #expect(asked.count == 2)
        #expect(asked.first?["data"] == nil)
        #expect(asked.last?["data"]?.string == Data("maples".utf8).base64EncodedString())
        m.send("What does it say?")
        await eventually { m.files.files.isEmpty }
        #expect(engine.commands(named: "ai.send").first?["attachments"] == .array([.string("file_1")]))
        m.mode = .research
        #expect(!m.canAttach)
    }

    @Test func aFileThatCannotBeReadIsNeverSentAndSaysWhy() async throws {
        let (engine, m) = chat(refuse: "“a.mov” isn't supported yet.")
        await m.files.add([try file()], space: nil)
        #expect(engine.commands(named: "ai.attach").count == 1)
        #expect(m.files.files.isEmpty)
        #expect(m.files.problems == ["“a.mov” isn't supported yet."])
    }

    @Test func aRefusedQuestionKeepsItsFiles() async throws {
        let (_, m) = chat(failSend: true)
        await eventually { m.caps != nil }
        await m.files.add([try file()], space: nil)
        m.send("What does it say?")
        await eventually { m.problem != nil }
        #expect(m.files.files.count == 1)
    }

    @Test func aSourceOpensAtItsBlock() {
        let (_, m) = chat()
        var at: String?, opened = 0
        m.onOpen = { _ in opened += 1 }
        m.openCitation(ChatCitation(n: 1, noteId: "d1", title: "Kyoto", blockId: "b7"))
        #expect(opened == 1)
        m.onOpenBlock = { at = "\($0)#\($1)" }
        m.openCitation(ChatCitation(n: 1, noteId: "d1", title: "Kyoto", blockId: "b7"))
        #expect(at == "d1#b7")
        #expect(opened == 1)
    }

    @Test func aSharedConversationCanOnlyBeRead() async {
        let (engine, m) = chat()
        engine.values["ai.conversation"] = .object(["found": .bool(true), "messages": .array([]), "conversation": .object(["id": .string("c9"), "title": .string("Plans"), "pinned": .bool(false), "ephemeral": .bool(false), "space": .string("ws1"), "context": .string("workspace"), "shared": .bool(true), "canShare": .bool(false), "createdAt": .number(1), "lastMessageAt": .number(2), "by": .string("Maya Chen")])])
        m.open(conversationId: "c9")
        await eventually { m.readOnly }
        #expect(m.sharedBy == "Maya Chen")
        m.send("Hello")
        #expect(engine.commands(named: "ai.send").isEmpty)
    }
}
