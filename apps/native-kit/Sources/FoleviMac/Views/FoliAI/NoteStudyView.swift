// The inspector's Foli AI, Study (the web's StudyMode.tsx): the note's flashcards and quiz. The work is NoteStudyModel's.
#if os(macOS)
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

public struct NoteStudyView: View {
    @Bindable var model: NoteStudyModel
    let canMake: Bool
    /// "flashcards" or "quiz", through Write's preview.
    let onMake: (String) -> Void
    @FocusState private var focused: Bool

    public init(model: NoteStudyModel, canMake: Bool, onMake: @escaping (String) -> Void) {
        self.model = model
        self.canMake = canMake
        self.onMake = onMake
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let problem = model.problem {
                Text(problem).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.red)
                Button("Try again") { Task { await model.load() } }
            } else if !model.loaded {
                ProgressView().controlSize(.small).frame(maxWidth: .infinity).padding(.vertical, 24)
            } else if let shown = model.shown {
                if !model.cards.isEmpty, !model.quiz.isEmpty {
                    Picker("Study with", selection: Binding(get: { shown }, set: { model.picked = $0 })) {
                        Text("Flashcards (\(model.cards.count))").tag(NoteStudyModel.Kind.cards)
                        Text("Quiz (\(model.quiz.count))").tag(NoteStudyModel.Kind.quiz)
                    }
                    .pickerStyle(.segmented).labelsHidden()
                }
                Group { if shown == .cards { deck } else { quiz } }
                    .focusable().focused($focused).focusEffectDisabled()
                    .onKeyPress(phases: .down) { press in press.modifiers.isEmpty && key(press.characters.lowercased(), shown) ? .handled : .ignored }
                Divider().opacity(0.45)
                Text("Make more").font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
                make
                if model.others > 0 { useAll }
            } else {
                box {
                    Text("Nothing to study yet").font(MacLook.Text.body.weight(.semibold)).foregroundStyle(MacLook.Colors.label)
                    note("Make flashcards or a quiz from this note (or the text you've selected). You'll see them before they're added, then study them here.")
                    make
                    if model.others > 0 {
                        note(model.others == 1 ? "This note has a toggle you could study as a card." : "This note has \(model.others) toggles you could study as cards.")
                        useAll
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Flashcards

    @ViewBuilder private var deck: some View {
        progress(model.known.count, model.cards.count, "\(model.known.count) of \(model.cards.count) known", model.again.isEmpty ? "" : "\(model.again.count) to go over again", label: "Cards known")
        if let card = model.card {
            box {
                Text(card.question).font(MacLook.Text.body.weight(.semibold)).foregroundStyle(MacLook.Colors.label).fixedSize(horizontal: false, vertical: true)
                if model.flipped {
                    Text(card.answer).font(MacLook.Text.body).foregroundStyle(MacLook.Colors.label).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                } else {
                    note("Answer hidden")
                }
            }
            HStack(spacing: 6) {
                Button(model.flipped ? "Hide answer" : "Show answer") { act { model.flipped.toggle() } }
                Button("Again") { act(model.seeAgain) }
                Button("Know it") { act(model.know) }.buttonStyle(.borderedProminent)
            }
            note("Keys: F flips, A again, K know it.")
        } else {
            box {
                Text("You know all \(model.cards.count) cards.").font(MacLook.Text.body.weight(.semibold)).foregroundStyle(MacLook.Colors.label)
                if !model.again.isEmpty { note(model.again.count == 1 ? "One needed another go." : "\(model.again.count) needed another go.") }
                Button("Study again") { model.restartCards() }
            }
        }
    }

    // MARK: Quiz

    @ViewBuilder private var quiz: some View {
        if model.done {
            box {
                Text("You got \(model.score) of \(model.quiz.count) right.").font(MacLook.Text.body.weight(.semibold)).foregroundStyle(MacLook.Colors.label)
                Button("Try again") { model.restartQuiz() }
            }
        } else if let q = model.question {
            let options = q.options ?? []
            progress(model.index + (model.answer == nil ? 0 : 1), model.quiz.count, "Question \(model.index + 1) of \(model.quiz.count)", "\(model.score) right", label: "Quiz progress")
            Text(q.question).font(MacLook.Text.body.weight(.semibold)).foregroundStyle(MacLook.Colors.label).fixedSize(horizontal: false, vertical: true)
            ForEach(Array(options.enumerated()), id: \.offset) { i, text in option(i, text, q) }
            if let answer = model.answer {
                let right = answer == q.correct
                Text("\(Text(right ? "Right." : "Not quite. It's \(NoteStudyModel.letter(Int(q.correct ?? 0))).").bold()) \(q.answer)")
                    .font(MacLook.Text.body).foregroundStyle(MacLook.Colors.label).fixedSize(horizontal: false, vertical: true)
                Button(model.index + 1 >= model.quiz.count ? "See your score" : "Next question") { act(model.next) }.buttonStyle(.borderedProminent)
            } else if options.count > 1 {
                note("Keys: A to \(NoteStudyModel.letter(options.count - 1)) (or 1 to \(options.count)) pick an answer.")
            }
        }
    }

    private func option(_ i: Int, _ text: String, _ q: StudyItemRow) -> some View {
        let answered = model.answer != nil
        let right = answered && i == q.correct.map { Int($0) }
        let wrong = answered && !right && i == model.answer
        return Button { act { model.pick(i) } } label: {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("\(NoteStudyModel.letter(i)).").font(MacLook.Text.smallStrong).foregroundStyle(MacLook.Colors.secondary)
                Text(text).font(MacLook.Text.body).foregroundStyle(MacLook.Colors.label).fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
                if right { WebIconView(.check, size: 13).foregroundStyle(.green) } else if wrong { WebIconView(.x, size: 13).foregroundStyle(MacLook.Colors.red) }
            }
            .padding(.horizontal, 10).padding(.vertical, 7)
            .background(right ? Color.green.opacity(0.14) : wrong ? MacLook.Colors.red.opacity(0.12) : MacLook.Colors.hover, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.webHover(radius: 8))
        .allowsHitTesting(!answered)
        .accessibilityLabel("\(NoteStudyModel.letter(i)). \(text)\(right ? " (right answer)" : wrong ? " (your answer, wrong)" : "")")
    }

    // MARK: Pieces

    private func act(_ work: () -> Void) {
        work()
        focused = true
    }

    private func key(_ k: String, _ shown: NoteStudyModel.Kind) -> Bool {
        guard shown == .quiz else {
            guard model.card != nil else { return false }
            switch k {
            case "f": model.flipped.toggle()
            case "k": model.know()
            case "a": model.seeAgain()
            default: return false
            }
            return true
        }
        guard !model.done, model.answer == nil, let c = k.unicodeScalars.first, k.count == 1 else { return false }
        let i = Int(c.value) - (("1"..."9").contains(c) ? 49 : 97)
        guard model.question?.options?.indices.contains(i) == true else { return false }
        model.pick(i)
        return true
    }

    private var make: some View {
        HStack(spacing: 6) {
            Button("Make flashcards") { onMake("flashcards") }
            Button("Make a quiz") { onMake("quiz") }
        }
        .disabled(!canMake)
    }

    private var useAll: some View {
        Button(model.all ? "Only cards made by Foli AI" : "Use all toggles") { Task { await model.useAll(!model.all) } }
    }

    private func note(_ text: String) -> some View {
        Text(text).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary).fixedSize(horizontal: false, vertical: true)
    }

    private func box(@ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 8, content: content)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.4), lineWidth: 0.5))
    }

    private func progress(_ value: Int, _ total: Int, _ left: String, _ right: String, label: String) -> some View {
        VStack(spacing: 6) {
            HStack { Text(left); Spacer(); Text(right) }.font(MacLook.Text.small).monospacedDigit().foregroundStyle(MacLook.Colors.secondary)
            ProgressView(value: Double(value), total: Double(max(total, 1))).accessibilityLabel(label)
        }
    }
}
#endif
