// Foli AI's Write in a note (NoteWriteModel) against a scripted engine and note page.
import Foundation
import Testing
@testable import FoleviEngine
@testable import FoleviScreens

@MainActor
@Suite("Foli AI Write")
struct NoteWriteTests {
    private func writer(selection: String = "", task: String = "draft", text: String = "Maple season", replaced: Bool = true) -> (FakeEngine, NoteWriteModel) {
        let engine = FakeEngine()
        engine.values["settings.query"] = .object(["data": .object(["text": .string("Maple"), "status": .string("streaming")])])
        engine.onCommand = { name, _ in
            switch name {
            case "settings.run": .object(["data": .string("st_1")])
            case "ai.write": .object(["task": .string(task), "text": .string(text), "mindmap": .null, "changes": .array([.object(["kind": .string("added"), "text": .string(text)])]), "todos": .bool(false), "people": .null])
            case "ai.saveDraft": .object(["id": .string("doc_new")])
            case "ai.translate": .object(["noteId": .null, "title": .null, "preview": .string("Hola"), "translations": .string("[]"), "untranslated": .number(0)])
            default: .object(["ok": .bool(true)])
            }
        }
        engine.onEditor = { name, _ in
            switch name {
            case "selection.get": .object(["text": .string(selection), "from": .number(3), "to": .number(9)])
            case "markdown.insert": .object(["replaced": .bool(replaced)])
            case "translation.apply": .object(["changed": .number(2), "skipped": .number(1)])
            default: .object(["ok": .bool(true)])
            }
        }
        return (engine, NoteWriteModel(client: engine.client(), noteId: "doc_1"))
    }

    @Test func aPromptIsWrittenAndInsertedAtTheCaret() async {
        let (engine, m) = writer()
        m.prompt = " A haiku "
        m.submit()
        await eventually { m.result != nil }
        #expect(engine.commands(named: "ai.write").first?["task"]?.string == "prompt")
        #expect(engine.commands(named: "ai.write").first?["streamId"]?.string == "st_1")
        #expect(m.prompt.isEmpty)
        m.insert()
        await eventually { m.result == nil }
        let sent = engine.editors.last { $0.name == "markdown.insert" }
        #expect(sent?.args["at"]?.string == "cursor")
        #expect(sent?.args["markdown"]?.string == "Maple season")
    }

    @Test func aRevisionReplacesTheSelectionAndSaysWhenItCouldNot() async {
        let (engine, m) = writer(selection: "maples", task: "refine", replaced: false)
        m.prompt = "Make this shorter"
        m.submit()
        await eventually { m.result != nil }
        #expect(m.result?.place == .replace)
        #expect(m.result?.changes.count == 1)
        m.insert()
        await eventually { m.notice != nil }
        let sent = engine.editors.last { $0.name == "markdown.insert" }
        #expect(sent?.args["original"]?.string == "maples")
        #expect(m.notice == "The selected text changed, so the result was inserted below it.")
    }

    @Test func aChangeToTheWholeNoteGoesToTheAgent() async {
        let (_, m) = writer(task: "agent", text: "")
        var asked: String?
        m.onAgent = { asked = $0 }
        m.prompt = "Fix the headings"
        m.submit()
        await eventually { asked != nil }
        #expect(asked == "Fix the headings")
        #expect(m.result == nil)
    }

    @Test func aToolRunsAgainWithTheChangeAndCanBecomeANote() async {
        let (engine, m) = writer(selection: "maples", task: "swot")
        m.run("swot")
        await eventually { m.result != nil }
        #expect(m.result?.place == .below)
        m.change("Shorter")
        await eventually { m.busy == nil && engine.commands(named: "ai.write").count == 2 }
        #expect(engine.commands(named: "ai.write").last?["task"]?.string == "swot")
        #expect(engine.commands(named: "ai.write").last?["instruction"]?.string == "Shorter")
        var opened: String?
        m.onOpenNote = { opened = $0 }
        m.createNote(titled: "Kyoto")
        await eventually { opened != nil }
        #expect(engine.commands(named: "ai.saveDraft").first?["title"]?.string == "SWOT analysis: Kyoto")
    }

    @Test func aDiscardedRunDoesNotComeBack() async {
        let (_, m) = writer()
        m.run("summarize")
        m.close()
        try? await Task.sleep(for: .milliseconds(100))
        #expect(m.result == nil)
        #expect(m.busy == nil)
    }

    @Test func aTranslationIsShownThenReplacesTheTextAfterAVersion() async {
        let (engine, m) = writer()
        m.translate(into: "Spanish", replacing: true)
        await eventually { m.translation != nil }
        #expect(engine.editors.isEmpty)
        m.applyTranslation()
        await eventually { m.notice != nil }
        #expect(engine.commands(named: "settings.run").last?["args"]?["fn"]?.string == "aiStudy.versionBeforeReplace")
        #expect(m.notice?.contains("One block was edited meanwhile") == true)
    }
}
