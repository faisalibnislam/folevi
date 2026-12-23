// Foli AI's Write for the open note (the web's components/ai/AiPanel.tsx, Write, and TranslateNote.tsx): a prompt or a
// one-click action runs on the selected text or the note, streams in, and is then inserted, used in place of the
// selection, made into a note, revised or discarded. The engine writes and puts the blocks in the note.
import Foundation
import Observation
import FoleviDesign
import FoleviEngine

public struct NoteWriteAction: Identifiable, Sendable {
    public let task: String
    public let label: String
    public let icon: WebIcon
    public var hint = ""
    public var id: String { task }
}

@MainActor
@Observable
public final class NoteWriteModel {
    /// "For this note".
    public nonisolated static let actions: [NoteWriteAction] = [
        .init(task: "summarize", label: "Summarize", icon: .fileText),
        .init(task: "continue", label: "Continue", icon: .penLine),
        .init(task: "actions", label: "Action items", icon: .listChecks),
        .init(task: "outline", label: "Outline", icon: .listTree),
        .init(task: "brainstorm", label: "Brainstorm", icon: .lightbulb),
        .init(task: "title", label: "Title", icon: .type),
        .init(task: "meetingSummary", label: "Meeting", icon: .users),
        .init(task: "flashcards", label: "Flashcards", icon: .layers),
        .init(task: "quiz", label: "Quiz", icon: .circleQuestionMark),
    ]
    /// "Think it through", in its two groups.
    public nonisolated static let decide: [NoteWriteAction] = [
        .init(task: "prosCons", label: "Pros and cons", icon: .scale, hint: "Both sides, side by side"),
        .init(task: "decisionMatrix", label: "Decision matrix", icon: .grid3x3, hint: "Score options against what matters"),
        .init(task: "swot", label: "SWOT analysis", icon: .layoutGrid, hint: "Strengths, weaknesses, opportunities, threats"),
        .init(task: "risks", label: "Risks and mitigations", icon: .shieldAlert, hint: "What could go wrong, and what to do"),
        .init(task: "premortem", label: "Pre-mortem", icon: .hourglass, hint: "Imagine it failed, then find out why"),
    ]
    public nonisolated static let ideas: [NoteWriteAction] = [
        .init(task: "mindMap", label: "Mind map", icon: .network, hint: "Branch out from the main idea"),
        .init(task: "howMightWe", label: "How might we", icon: .messageCircleQuestionMark, hint: "Turn problems into questions"),
        .init(task: "scamper", label: "SCAMPER", icon: .shuffle, hint: "Seven prompts to change an idea"),
        .init(task: "sixHats", label: "Six thinking hats", icon: .glasses, hint: "Look at it from six angles"),
    ]
    public static let languages = ["English", "Spanish", "French", "German", "Italian", "Portuguese", "Dutch", "Bengali", "Hindi", "Arabic", "Chinese", "Japanese", "Korean", "Turkish", "Russian"]
    public static let quickChanges = ["Shorter", "Longer", "Simpler", "More formal", "More casual"]
    /// Results that are a piece of their own: they go in below, at the end or into a new note, and never replace text.
    nonisolated static let tools: Set<String> = Set((decide + ideas).map(\.task) + ["meetingSummary", "flashcards", "quiz"])

    struct Request: Equatable {
        var task: String
        var selection: EditorSelection?
        /// What the words are about, when that isn't the selection (a result being revised).
        var text: String?
        var instruction: String?
        var place: Place = .cursor
    }

    public enum Place: Equatable, Sendable { case cursor, below, end, replace }

    public struct Result {
        public let task: String
        public let text: String
        public let changes: [AiWriteChange]
        /// Where its main button puts it.
        public let place: Place
        /// It has to-dos whose dates and people can be added.
        public let todos: Bool
        let mindmap: String?
        let people: [AiPerson]?
        let request: Request

        public var label: String { NoteWriteModel.label(task) }
        public var isTitle: Bool { task == "title" }
        public var isTool: Bool { NoteWriteModel.tools.contains(task) }
    }

    public struct Translation {
        public let language: String
        public let preview: String
        public let untranslated: Int
        let translations: String
    }

    public let client: EngineClient
    public let noteId: String
    @ObservationIgnored let feedback: ScreenFeedback
    /// A change to the whole note, for the chat's agent.
    @ObservationIgnored public var onAgent: (String) -> Void = { _ in }
    @ObservationIgnored public var onOpenNote: (String) -> Void = { _ in }

    public var prompt = ""
    /// What it's doing ("Summarize"), while it works.
    public private(set) var busy: String?
    public private(set) var result: Result?
    public private(set) var problem: EngineError?
    public private(set) var notice: String?
    public private(set) var translation: Translation?
    @ObservationIgnored private var streamId: String?
    private var streaming: ValueStore<SettingsQueryValue>?
    /// Work belongs to the run that started it: a discarded or replaced one doesn't come back.
    @ObservationIgnored private var generation = 0

    public init(client: EngineClient, noteId: String, feedback: ScreenFeedback = ScreenFeedback()) {
        self.client = client
        self.noteId = noteId
        self.feedback = feedback
    }

    /// The words so far.
    public var streamText: String { busy == nil ? "" : streaming?.value?.data["text"]?.string ?? "" }

    public nonisolated static func label(_ task: String) -> String {
        switch task {
        case "refine": "Revised"
        case "draft", "prompt": "Written for you"
        case "meetingSummary": "Meeting summary"
        default: (actions + decide + ideas).first { $0.task == task }?.label ?? "Answer"
        }
    }

    // MARK: Writing

    public func submit() {
        let text = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, busy == nil else { return }
        start(label: "Writing") { [self] in
            let sel = try await selection()
            return Request(task: "prompt", selection: sel, instruction: text)
        }
    }

    public func run(_ task: String) {
        guard busy == nil else { return }
        start(label: Self.label(task)) { [self] in
            // (The tools work on the selected text when there is some; the note's own actions, on the note.)
            guard Self.tools.contains(task) else { return Request(task: task, place: task == "continue" ? .end : .cursor) }
            let sel = try await selection()
            return Request(task: task, selection: sel, place: sel == nil ? .cursor : .below)
        }
    }

    public func tryAgain() {
        guard let r = result?.request, busy == nil else { return }
        start(label: Self.label(r.task)) { r }
    }

    /// "Shorter", "More formal": a tool runs again with the request, so its result keeps its shape.
    public func change(_ how: String) {
        guard let r = result, busy == nil else { return }
        var next = r.request
        next.instruction = how
        if !r.isTool {
            next.task = "refine"
            next.text = r.text
            next.place = r.place
        }
        start(label: Self.label(next.task)) { next }
    }

    private func selection() async throws -> EditorSelection? {
        let s = try await client.editor(.selectionGet)
        return s.text.isEmpty ? nil : s
    }

    private func start(label: String, _ make: @escaping @MainActor () async throws -> Request) {
        generation += 1
        let mine = generation
        busy = label
        problem = nil
        notice = nil
        Task {
            do {
                let request = try await make()
                // (Without a stream the words come whole.)
                let id = try? await client.command(.settingsRun(key: .convexMutation, args: ["fn": .string("ai.startStream"), "args": .object([:])])).data.string
                guard mine == generation else { return }
                if let id { watch(id) }
                let out = try await client.command(.aiWrite(noteId: noteId, task: request.task, text: request.text ?? request.selection?.text, instruction: request.instruction, streamId: id ?? nil))
                guard mine == generation else { return }
                finish()
                if out.task == "agent" {
                    prompt = ""
                    result = nil
                    onAgent(request.instruction ?? "")
                } else if !out.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    var done = request
                    done.task = out.task
                    // A revision of the selection stands in for it.
                    if out.task == "refine", request.task == "prompt" { done.place = .replace }
                    if request.task == "prompt" { prompt = "" }
                    result = Result(task: out.task, text: out.text, changes: done.place == .replace && request.text == nil ? out.changes ?? [] : [], place: done.place, todos: out.todos, mindmap: out.mindmap, people: out.people, request: done)
                }
            } catch {
                guard mine == generation else { return }
                finish()
                problem = Self.engineError(error)
            }
        }
    }

    private func watch(_ id: String) {
        streamId = id
        streaming = client.watch(.settingsQuery(key: .convex, args: ["fn": .string("ai.stream"), "args": .object(["id": .string(id)])]))
    }

    private func finish() {
        busy = nil
        streamId = nil
        streaming?.cancel()
        streaming = nil
    }

    /// Stops writing: the answer then comes back with what there was.
    public func stop() {
        guard let streamId else { return }
        Task { _ = try? await client.command(.settingsRun(key: .convexMutation, args: ["fn": .string("ai.cancelStream"), "args": .object(["id": .string(streamId)])])) }
    }

    /// The note closed, or another one opened.
    public func close() {
        stop()
        generation += 1
        finish()
    }

    // MARK: What to do with it

    /// Puts the result in the note: where it belongs, or `place`. `todos`: then checks its to-dos' dates and people.
    public func insert(_ place: Place? = nil, todos: Bool = false) {
        guard let r = result, busy == nil else { return }
        let place = place ?? r.place
        let sel = r.request.selection
        let at: MarkdownInsertArgs.At = switch place {
        case .end: .end
        case .replace where sel != nil: .replace
        case .below where sel != nil: .below
        default: .cursor
        }
        act {
            let done = try await self.client.editor(.markdownInsert(
                markdown: r.text, at: at, from: at == .replace ? sel?.from : nil, to: at == .replace || at == .below ? sel?.to : nil,
                original: at == .replace ? sel?.text : nil, mindmap: r.mindmap, todos: todos ? true : nil, people: r.people))
            if at == .replace, !done.replaced { self.notice = "The selected text changed, so the result was inserted below it." }
            self.result = nil
        }
    }

    public func useAsTitle() {
        guard let r = result, r.isTitle else { return }
        act {
            _ = try await self.client.editor(.titleSet(title: r.text))
            self.result = nil
        }
    }

    public func createNote(titled noteTitle: String) {
        guard let r = result else { return }
        let title = noteTitle.isEmpty ? r.label : "\(r.label): \(noteTitle)"
        act {
            let made = try await self.client.command(.aiSaveDraft(kind: .note, title: title, text: r.text))
            self.result = nil
            self.onOpenNote(made.id)
        }
    }

    public func copy() {
        guard let r = result else { return }
        feedback.copy(MarkdownPlain.plain(r.text))
        notice = "Copied"
    }

    public func discard() { result = nil }

    /// Find to-dos and Flowchart open in the note itself.
    public func tool(_ tool: NoteToolArgs.Tool) {
        act { _ = try await self.client.editor(.noteTool(tool: tool)) }
    }

    private func act(_ work: @escaping @MainActor () async throws -> Void) {
        problem = nil
        notice = nil
        Task {
            do { try await work() } catch { problem = Self.engineError(error) }
        }
    }

    // MARK: Translating the note

    public func translate(into language: String, replacing: Bool) {
        guard busy == nil else { return }
        generation += 1
        let mine = generation
        busy = "Translating into \(language)"
        problem = nil
        notice = nil
        translation = nil
        Task {
            do {
                let out = try await client.command(.aiTranslate(noteId: noteId, language: language, output: replacing ? .replace : .note))
                guard mine == generation else { return }
                finish()
                if let id = out.noteId {
                    notice = "Made “\(out.title ?? "Untitled")”." + (out.untranslated > 0 ? " \(Self.kept(out.untranslated))" : "")
                    feedback.toast(ScreenToast("Translated into a new note", tone: .success, actionTitle: "Open", action: { [weak self] in self?.onOpenNote(id) }))
                } else if let translations = out.translations {
                    translation = Translation(language: language, preview: out.preview ?? "", untranslated: out.untranslated, translations: translations)
                }
            } catch {
                guard mine == generation else { return }
                finish()
                problem = Self.engineError(error)
            }
        }
    }

    /// Saves a version of the note, then swaps each block's words.
    public func applyTranslation() {
        guard let t = translation, busy == nil else { return }
        busy = "Saving a version first"
        problem = nil
        Task {
            defer { busy = nil }
            do {
                _ = try await client.command(.settingsRun(key: .convexMutation, args: ["fn": .string("aiStudy.versionBeforeReplace"), "args": .object(["documentId": .string(noteId)])]))
                let done = try await client.editor(.translationApply(translations: t.translations))
                translation = nil
                let left = done.skipped == 0 ? "" : done.skipped == 1 ? " One block was edited meanwhile and kept as it is." : " \(done.skipped) blocks were edited meanwhile and kept as they are."
                notice = done.changed > 0 ? "Translated into \(t.language). Undo with ⌘Z, or restore the version saved before it from the note's history.\(left)" : "Nothing changed: the note was edited since the translation was made."
            } catch { problem = Self.engineError(error) }
        }
    }

    public func discardTranslation() { translation = nil }

    public static func kept(_ n: Int) -> String {
        n == 1 ? "One piece couldn't be translated and kept its original text." : "\(n) pieces couldn't be translated and kept their original text."
    }

    static func engineError(_ error: any Error) -> EngineError {
        if case .engine(let e)? = error as? EngineFailure { return e }
        return EngineError(code: "failed", message: FoliChatModel.message(error))
    }
}
