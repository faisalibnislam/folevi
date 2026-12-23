// The inspector's Foli AI, Write (the web's AiPanel.tsx): a prompt, one-click actions for the note, "Think it through",
// translating the note, and the result with what can be done with it. The work is NoteWriteModel's.
#if os(macOS)
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

public struct NoteWriteView: View {
    @Bindable var model: NoteWriteModel
    let title: String
    let readOnly: Bool
    /// Foli AI can draw flowcharts here (not in local mode).
    let flowcharts: Bool
    var purchases = false
    var onBilling: () -> Void = {}
    @State private var language = "Spanish"
    @State private var replacing = false
    @FocusState private var typing: Bool

    public init(model: NoteWriteModel, title: String, readOnly: Bool, flowcharts: Bool, purchases: Bool = false, onBilling: @escaping () -> Void = {}) {
        self.model = model
        self.title = title
        self.readOnly = readOnly
        self.flowcharts = flowcharts
        self.purchases = purchases
        self.onBilling = onBilling
    }

    public var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 18) {
                composer
                section("For this note") { actions }
                status
                if let r = model.result, model.busy == nil { resultCard(r) }
                section("Think it through") {
                    frameworks("Decide", NoteWriteModel.decide)
                    frameworks("Explore ideas", NoteWriteModel.ideas).padding(.top, 6)
                }
                section("Translate this note") { translate }
            }
            .padding(MacLook.Space.m)
            .padding(.bottom, MacLook.Space.m)
        }
        .scrollIndicators(.never)
    }

    private var working: Bool { model.busy != nil }

    private func section(_ title: String, @ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(MacLook.Text.smallStrong).foregroundStyle(MacLook.Colors.secondary).accessibilityAddTraits(.isHeader)
            content()
        }
    }

    // MARK: the prompt

    private var composer: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .bottom, spacing: 6) {
                TextField("Write a friendly intro paragraph…", text: $model.prompt, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(MacLook.Text.body)
                    .lineLimit(2...8)
                    .focused($typing)
                    .onSubmit { model.submit() }
                    .disabled(readOnly)
                    .accessibilityLabel("Tell Foli AI what to write")
                Button { model.submit() } label: {
                    WebIconView(.arrowUp, size: 14)
                        .foregroundStyle(MacLook.Colors.container)
                        .frame(width: 26, height: 26)
                        .background(MacLook.Colors.label, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                }
                .buttonStyle(.webHover(radius: 8))
                .disabled(!canSubmit)
                .opacity(canSubmit ? 1 : 0.3)
                .foleviTooltip("Write")
                .accessibilityLabel("Write")
            }
            .padding(10)
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(typing ? MacLook.Colors.tertiary : MacLook.Colors.separator.opacity(0.5), lineWidth: typing ? 1 : 0.5))
            Text(readOnly ? "You can only read this note." : "Write something new, or ask for a change and Foli AI edits the note.")
                .font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var canSubmit: Bool { !readOnly && !working && !model.prompt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    // MARK: actions

    private var actions: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 6), GridItem(.flexible(), spacing: 6)], spacing: 6) {
            ForEach(NoteWriteModel.actions) { a in
                // (A note that can only be read can still be summarized, or have a tool's result made into a note.)
                tile(a.label, a.icon) { model.run(a.task) }
                    .disabled(working || (readOnly && !["summarize", "meetingSummary", "flashcards", "quiz"].contains(a.task)))
            }
            tile("Find to-dos", .calendarCheck) { model.tool(.findTodos) }.disabled(working || readOnly)
            if flowcharts { tile("Flowchart", .workflow) { model.tool(.flowchart) }.disabled(working || readOnly) }
        }
    }

    private func tile(_ label: String, _ icon: WebIcon, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 7) {
                WebIconView(icon, size: 14).foregroundStyle(MacLook.Colors.secondary)
                Text(label).font(MacLook.Text.body).foregroundStyle(MacLook.Colors.label).lineLimit(1)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 9)
            .frame(height: 32)
        }
        .buttonStyle(NoteWriteTile())
    }

    private func frameworks(_ label: String, _ list: [NoteWriteAction]) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(MacLook.Text.headline).foregroundStyle(MacLook.Colors.label).padding(.bottom, 4)
            ForEach(list) { a in
                Button { model.run(a.task) } label: {
                    HStack(alignment: .top, spacing: 9) {
                        WebIconView(a.icon, size: 14).foregroundStyle(MacLook.Colors.secondary).padding(.top, 1)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(a.label).font(MacLook.Text.body).foregroundStyle(MacLook.Colors.label)
                            Text(a.hint).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary).fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 9)
                    .padding(.vertical, 6)
                }
                .buttonStyle(NoteWriteTile(quiet: true))
                .disabled(working)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(label)
    }

    // MARK: while it works, and what went wrong

    @ViewBuilder
    private var status: some View {
        if let busy = model.busy {
            card {
                HStack(spacing: 7) {
                    ProgressView().controlSize(.small)
                    Text("\(busy)…").font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
                    Spacer(minLength: 0)
                    if !model.streamText.isEmpty { Button("Stop") { model.stop() }.controlSize(.small) }
                }
                if !model.streamText.isEmpty { AiAnswerText(blocks: MarkdownBlocks.parse(model.streamText[...])) }
            }
        }
        if let p = model.problem { AiProblemNotice(problem: AiProblem(p), purchases: purchases, onBilling: onBilling) }
        if let n = model.notice {
            Text(n).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary).fixedSize(horizontal: false, vertical: true)
        }
    }

    private func card(@ViewBuilder _ content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 10) { content() }
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(MacLook.Colors.panel, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.5), lineWidth: 0.5))
    }

    // MARK: the result

    private func resultCard(_ r: NoteWriteModel.Result) -> some View {
        card {
            HStack {
                Text(r.label).font(MacLook.Text.smallStrong).foregroundStyle(MacLook.Colors.secondary)
                Spacer(minLength: 0)
                icon(.copy, "Copy") { model.copy() }
                icon(.rotateCcw, "Try again") { model.tryAgain() }
                icon(.x, "Discard") { model.discard() }
            }
            if r.isTitle {
                Text(r.text).font(.system(size: 16, weight: .semibold)).foregroundStyle(MacLook.Colors.label).textSelection(.enabled)
            } else if !r.changes.isEmpty {
                Self.changes(r.changes).font(MacLook.Text.body).textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                Text("Struck out: removed. Underlined: added.").font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
            } else {
                AiAnswerText(blocks: MarkdownBlocks.parse(r.text[...]))
            }
            buttons(r)
            if !r.isTitle {
                NoteWriteFlow(spacing: 5) {
                    ForEach(NoteWriteModel.quickChanges, id: \.self) { how in
                        Button(how) { model.change(how) }.buttonStyle(.bordered).controlSize(.small)
                    }
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Quick changes")
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Foli AI result")
    }

    @ViewBuilder
    private func buttons(_ r: NoteWriteModel.Result) -> some View {
        NoteWriteFlow(spacing: 6) {
            if r.isTitle {
                main("Use as title") { model.useAsTitle() }
            } else if r.place == .replace {
                main("Replace selection") { model.insert() }
                other("Insert below") { model.insert(.cursor) }
            } else if r.isTool {
                main(r.place == .below ? "Insert below" : "Insert into note") { model.insert() }
                other("Append") { model.insert(.end) }
                Button("Create note") { model.createNote(titled: title) }.buttonStyle(.bordered)
            } else {
                main(r.place == .end ? "Add to the end" : "Insert into note") { model.insert() }
            }
            if r.todos { other("Add dates and people") { model.insert(todos: true) } }
        }
    }

    private func main(_ label: String, action: @escaping () -> Void) -> some View {
        Button(label, action: action).buttonStyle(.borderedProminent).tint(MacLook.Colors.accent).disabled(readOnly)
    }
    private func other(_ label: String, action: @escaping () -> Void) -> some View {
        Button(label, action: action).buttonStyle(.bordered).disabled(readOnly)
    }
    private func icon(_ icon: WebIcon, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { WebIconView(icon, size: 13).foregroundStyle(MacLook.Colors.secondary).frame(width: 24, height: 22).contentShape(Rectangle()) }
            .buttonStyle(.webHover(radius: 6)).foleviTooltip(label).accessibilityLabel(label)
    }

    /// What a rewrite takes out and puts in (AiDiffView.tsx), told apart without colour too.
    static func changes(_ parts: [AiWriteChange]) -> Text {
        var all = AttributedString()
        for p in parts {
            var t = AttributedString(p.text)
            switch p.kind {
            case "removed":
                t.foregroundColor = MacLook.Colors.red
                t.strikethroughStyle = .single
            case "added":
                t.foregroundColor = MacLook.Colors.green
                t.underlineStyle = .single
            default: t.foregroundColor = MacLook.Colors.label
            }
            all += t
        }
        return Text(all)
    }

    // MARK: translate

    private var translate: some View {
        VStack(alignment: .leading, spacing: 8) {
            Picker("Translate into", selection: $language) { ForEach(NoteWriteModel.languages, id: \.self) { Text($0).tag($0) } }.labelsHidden()
            Picker("Where the translation goes", selection: Binding(get: { replacing && !readOnly }, set: { replacing = $0 })) {
                Text("New note").tag(false)
                Text("Replace text").tag(true)
            }
            .pickerStyle(.segmented).labelsHidden().disabled(readOnly)
            Text(replacing && !readOnly ? "Shows the translation first. A version of the note is saved before anything changes." : "Makes a copy titled “… (\(language))” next to this note.")
                .font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary).fixedSize(horizontal: false, vertical: true)
            Button { model.translate(into: language, replacing: replacing && !readOnly) } label: { Text("Translate").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent).tint(MacLook.Colors.accent).controlSize(.large).disabled(working)
            if let t = model.translation, !working {
                card {
                    Text("In \(t.language)").font(MacLook.Text.smallStrong).foregroundStyle(MacLook.Colors.secondary)
                    AiAnswerText(blocks: MarkdownBlocks.parse(t.preview[...]))
                    if t.untranslated > 0 { Text(NoteWriteModel.kept(t.untranslated)).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary) }
                    HStack(spacing: 6) {
                        main("Replace note text") { model.applyTranslation() }
                        Button("Discard") { model.discardTranslation() }.buttonStyle(.bordered)
                    }
                }
            }
        }
    }
}

private struct NoteWriteTile: ButtonStyle {
    var quiet = false
    @State private var hovering = false
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: 8, style: .continuous)
        configuration.label
            .background(hovering || configuration.isPressed ? MacLook.Colors.hover : quiet ? .clear : MacLook.Colors.panel, in: shape)
            .contentShape(shape)
            .opacity(enabled ? 1 : 0.4)
            .onHover { hovering = $0 && enabled }
    }
}

/// Buttons in rows, wrapping where the inspector is narrow.
private struct NoteWriteFlow: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = place(proposal.width ?? .infinity, subviews)
        return CGSize(width: proposal.width ?? rows.width, height: rows.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (v, p) in zip(subviews, place(bounds.width, subviews).points) { v.place(at: CGPoint(x: bounds.minX + p.x, y: bounds.minY + p.y), proposal: .unspecified) }
    }

    private func place(_ width: CGFloat, _ subviews: Subviews) -> (points: [CGPoint], width: CGFloat, height: CGFloat) {
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, widest: CGFloat = 0
        var points: [CGPoint] = []
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0, x + s.width > width { x = 0; y += row + spacing; row = 0 }
            points.append(CGPoint(x: x, y: y))
            x += s.width + spacing
            row = max(row, s.height)
            widest = max(widest, x - spacing)
        }
        return (points, widest, y + row)
    }
}
#endif
