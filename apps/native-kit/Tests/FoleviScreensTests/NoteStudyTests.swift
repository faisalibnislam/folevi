// The note inspector's Study, Info and Related models against a scripted engine and note page.
import Foundation
import Testing
@testable import FoleviEngine
@testable import FoleviScreens

@MainActor
@Suite("Note study and details")
struct NoteStudyTests {
    private func card(_ id: String) -> JSONValue { .object(["kind": .string("card"), "id": .string(id), "question": .string("Q \(id)"), "answer": .string("A")]) }
    private func question(_ id: String, correct: Double) -> JSONValue {
        .object(["kind": .string("quiz"), "id": .string(id), "question": .string("Q \(id)"), "answer": .string("Because."), "options": .array([.string("One"), .string("Two")]), "correct": .number(correct)])
    }
    private func result(_ items: [JSONValue], others: Double = 0) -> JSONValue { .object(["items": .array(items), "others": .number(others)]) }

    @Test func cardsGoRoundUntilEachIsKnown() async {
        let engine = FakeEngine()
        engine.onEditor = { _, _ in self.result([self.card("a"), self.card("b")], others: 3) }
        let m = NoteStudyModel(client: engine.client(), noteId: "doc_1")
        await m.load()
        #expect(m.shown == .cards)
        #expect(m.others == 3)
        m.flipped = true
        m.seeAgain()
        #expect(m.card?.id == "b")
        #expect(!m.flipped)
        m.know()
        // The note changed: "b" is gone, "c" is new, and what was known or waiting stays.
        engine.onEditor = { _, _ in self.result([self.card("a"), self.card("c")]) }
        await m.load()
        #expect(m.queue == ["a", "c"])
        #expect(m.known.isEmpty)
        m.know()
        m.know()
        #expect(m.card == nil)
        m.restartCards()
        #expect(m.queue == ["a", "c"])
    }

    @Test func theFirstAnswerCountsAndTheQuizEndsWithAScore() async {
        let engine = FakeEngine()
        engine.onEditor = { _, _ in self.result([self.question("a", correct: 1), self.question("b", correct: 0)]) }
        let m = NoteStudyModel(client: engine.client(), noteId: "doc_1")
        await m.load()
        #expect(m.shown == .quiz)
        m.next()
        #expect(m.index == 0)
        m.pick(1)
        m.pick(0)
        #expect(m.answer == 1)
        m.next()
        m.pick(1)
        m.next()
        #expect(m.done)
        #expect(m.score == 1)
        // Reading the same questions again keeps the place.
        await m.load()
        #expect(m.done)
    }

    @Test func infoRelatedAndDisagreementsAreRead() async {
        let engine = FakeEngine()
        let side: (String, String) -> JSONValue = { .object(["id": .string($0), "title": .string(""), "blockId": .string($1), "quote": .string("8 pm")]) }
        engine.values["settings.query"] = .object(["data": .object([
            "createdAt": .number(1000), "updatedAt": .number(2000), "createdBy": .string("Maya"), "lastEditedBy": .string("Sam"), "wordCount": .number(12), "charCount": .number(60),
            "activity": .array([.object(["at": .number(2000), "by": .string("Sam"), "reason": .string("before_restore")])]),
            "items": .array([.object(["id": .string("doc_2"), "title": .string("Kyoto"), "reasons": .array([.string("Links here")]), "kind": .string("supersedes"), "reason": .null, "from": side("doc_1", "b1"), "to": side("doc_2", "b2")])]),
        ])])
        let m = NoteDetailsModel(client: engine.client(), noteId: "doc_1", server: true)
        await eventually { m.info != nil && m.related != nil && !m.clashes.isEmpty }
        #expect(m.info?.author == "Maya")
        #expect(m.info?.editor == "Sam")
        #expect(m.info?.blocks == nil)
        #expect(m.info?.activity.first?.what == "restored an earlier version")
        #expect(m.related == [.init(id: "doc_2", title: "Kyoto", reasons: ["Links here"])])
        #expect(m.clashes.first?.replaces == true)
        #expect(m.clashes.first?.sides.map(\.blockId) == ["b1", "b2"])
        // Someone who isn't a member of its space sees no tags to change.
        #expect(m.tags == nil)
    }

    @Test func tagsAreReusedMadeAndRemoved() async throws {
        let engine = FakeEngine()
        engine.values["settings.query"] = .object(["data": .object(["isMember": .bool(true), "document": .object(["workspaceId": .string("ws1"), "tags": .array([.object(["id": .string("t1"), "name": .string("trip")])])])])])
        engine.onCommand = { _, args in .object(["data": args["args"]?["fn"]?.string == "organization.createTag" ? .object(["id": .string("t9")]) : .null]) }
        let m = NoteDetailsModel(client: engine.client(), noteId: "doc_1", server: true)
        await eventually { m.tags != nil }
        func sent() -> [JSONValue] { engine.commands(named: "settings.run").compactMap { $0["args"] } }
        try await m.addTag("#Food", existing: [.init(id: "t2", name: "food")])
        #expect(sent().map { $0["fn"]?.string } == ["organization.setDocumentTags"])
        #expect(sent().last?["args"]?["tagIds"] == .array([.string("t1"), .string("t2")]))
        try await m.addTag("new", existing: [])
        #expect(sent().dropFirst().map { $0["fn"]?.string } == ["organization.createTag", "organization.setDocumentTags"])
        #expect(sent()[1]["args"]?["scope"] == .object(["kind": .string("workspace"), "workspaceId": .string("ws1")]))
        #expect(sent().last?["args"]?["tagIds"] == .array([.string("t1"), .string("t9")]))
        try await m.addTag("trip", existing: [.init(id: "t1", name: "trip")])
        #expect(sent().count == 3)
        try await m.removeTag("t1")
        #expect(sent().last?["args"]?["tagIds"] == .array([]))
    }
}
