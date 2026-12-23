// Study in a note (the web's components/ai/StudyMode.tsx and study.ts): runs through the note's flashcards and quiz.
// The note page reads them out of the note; progress is practice, kept only while the note is open.
import Foundation
import Observation
import FoleviEngine

@MainActor
@Observable
public final class NoteStudyModel {
    public enum Kind: Hashable, Sendable { case cards, quiz }

    public private(set) var cards: [StudyItemRow] = []
    public private(set) var quiz: [StudyItemRow] = []
    /// Toggles people wrote themselves, which "Use all toggles" adds.
    public private(set) var others = 0
    public private(set) var loaded = false
    public private(set) var problem: String?
    /// Every toggle, not only Foli AI's cards.
    public private(set) var all = false
    public var picked: Kind = .cards

    // Flashcards: a queue. "Know it" takes the card out; "Again" puts it at the back.
    public private(set) var queue: [String] = []
    public private(set) var known: [String] = []
    public private(set) var again: Set<String> = []
    public var flipped = false

    // The quiz: one question at a time; the first answer counts.
    public private(set) var index = 0
    public private(set) var answers: [Int: Int] = [:]
    public private(set) var done = false

    @ObservationIgnored private let client: EngineClient
    public let noteId: String

    public init(client: EngineClient, noteId: String) {
        self.client = client
        self.noteId = noteId
    }

    /// What's shown: the picked kind, or the one the note has.
    public var shown: Kind? {
        if !cards.isEmpty, picked == .cards || quiz.isEmpty { return .cards }
        return quiz.isEmpty ? nil : .quiz
    }
    public var card: StudyItemRow? { cards.first { $0.id == queue.first } }
    public var question: StudyItemRow? { quiz.indices.contains(index) ? quiz[index] : nil }
    public var answer: Int? { answers[index] }
    public var score: Int { quiz.enumerated().count { answers[$0.offset] == $0.element.correct } }

    /// Reads the note again: new cards join the queue, removed ones leave it.
    public func load() async {
        let wanted = all
        do {
            let r = try await client.editor(.studyItems(all: wanted))
            guard wanted == all else { return }
            let quizBefore = quiz.map(\.id)
            cards = r.items.filter { $0.kind == .card }
            quiz = r.items.filter { $0.kind == .quiz }
            others = Int(r.others)
            let ids = cards.map(\.id)
            known.removeAll { !ids.contains($0) }
            again.formIntersection(ids)
            let current = queue.first
            queue = queue.filter(ids.contains) + ids.filter { !queue.contains($0) && !known.contains($0) }
            if queue.first != current { flipped = false }
            if quiz.map(\.id) != quizBefore { restartQuiz() }
            problem = nil
        } catch {
            problem = FoliChatModel.message(error)
        }
        loaded = true
    }

    public func useAll(_ on: Bool) async {
        all = on
        await load()
    }

    public func know() {
        guard let id = queue.first else { return }
        queue.removeFirst()
        known.append(id)
        flipped = false
    }

    public func seeAgain() {
        guard let id = queue.first else { return }
        queue.removeFirst()
        queue.append(id)
        again.insert(id)
        flipped = false
    }

    public func restartCards() {
        queue = cards.map(\.id)
        known = []
        again = []
        flipped = false
    }

    public func pick(_ option: Int) {
        guard !done, answers[index] == nil, question?.options?.indices.contains(option) == true else { return }
        answers[index] = option
    }

    public func next() {
        guard answers[index] != nil else { return }
        if index + 1 >= quiz.count { done = true } else { index += 1 }
    }

    public func restartQuiz() {
        index = 0
        answers = [:]
        done = false
    }

    public static func letter(_ i: Int) -> String { i < 6 ? String(Array("ABCDEF")[i]) : "\(i + 1)" }
}
