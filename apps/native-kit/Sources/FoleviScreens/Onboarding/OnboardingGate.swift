// The first-run setup in the native frames (components/app/Onboarding.tsx): six short steps, each with its choices.
// The page behind runs them (its NativeGate): Continue sends this step's choice with `gate.act`, and the page saves it
// and moves on. The web's preview beside the steps isn't drawn here; the choices show their own pictures.
import SwiftUI
import FoleviDesign
import FoleviEngine

/// What each use case adds, as the web lists it (convex/lib/onboarding.ts USE_CASES). An id the engine offers that
/// isn't here still shows, by its name alone.
enum OnboardingUses {
    static let all: [(id: String, art: String, pages: [String])] = [
        ("notes", "art-05", ["Daily Page", "Brainstorm"]),
        ("work", "art-16", ["Project Brief", "Meeting Notes"]),
        ("study", "art-38", ["Class Notes", "Research Notes"]),
        ("journal", "art-09", ["Journal Entry", "Habit Tracker"]),
        ("travel", "art-30", ["Travel Plan", "Event Plan"]),
        ("team", "art-06", ["Meeting Notes", "Retrospective"]),
        ("writing", "art-46", ["Writing Draft", "Reading Notes"]),
        ("home", "art-24", ["Monthly Budget", "Recipe"]),
    ]

    /// The pages for these picks, in the order picked, each once.
    static func pages(_ ids: [String]) -> [String] {
        var out: [String] = []
        for id in ids { for p in all.first(where: { $0.id == id })?.pages ?? [] where !out.contains(p) { out.append(p) } }
        return out
    }

    /// "A", "A and B", "A, B and C".
    static func list(_ items: [String]) -> String {
        items.count < 2 ? items.first ?? "" : "\(items.dropLast().joined(separator: ", ")) and \(items[items.count - 1])"
    }

    /// The line under the choices: the pages these picks add to the ones already there.
    static func summary(_ ids: [String], applied: [String] = []) -> String {
        let there = pages(applied)
        let p = pages(ids).filter { !there.contains($0) }
        if p.isEmpty, !applied.isEmpty { return "Those pages are in your Personal." }
        return p.isEmpty ? "Nothing picked yet. You can skip this and add templates any time." : "Adds \(p.count) \(p.count == 1 ? "page" : "pages"): \(list(p))."
    }
}

/// The choices made on the step showing, before Continue saves them.
struct OnboardingPicks: Equatable {
    var useCases: [String]
    var noteStyle: String
    var appearance: String
    var aiEnabled: Bool

    init(_ info: OnboardingGateInfo?) {
        useCases = info?.useCases ?? []
        noteStyle = (info?.noteStyle).flatMap { $0.isEmpty ? nil : $0 } ?? "plain"
        appearance = info?.appearance ?? "system"
        aiEnabled = info?.aiEnabled ?? false
    }

    /// What `continue` sends on a step (Onboarding.tsx nativeValues).
    func values(step: String) -> [String: String] {
        switch step {
        case "uses": ["useCases": useCases.joined(separator: ",")]
        case "style": ["noteStyle": noteStyle]
        case "appearance": ["appearance": appearance]
        case "ai": ["aiEnabled": aiEnabled ? "true" : "false"]
        default: [:]
        }
    }
}

struct OnboardingGate: View {
    @Bindable var model: GateModel
    @State private var picks: OnboardingPicks
    @Environment(\.colorScheme) private var scheme
    @State private var room: CGFloat = 600

    init(model: GateModel) {
        self.model = model
        _picks = State(initialValue: OnboardingPicks(model.gate?.onboarding))
    }

    private func c(_ t: ColorPair) -> Color { t.resolve(scheme).color }
    private var heading: Color { c(FoleviTokens.Chrome.heading) }
    private var muted: Color { c(FoleviTokens.Chrome.inkMuted) }
    private var info: OnboardingGateInfo? { model.gate?.onboarding }
    private var index: Int { OnboardingBlock.index(info?.step ?? "workspace") }
    private var width: CGFloat { min(520, max(280, room - 32)) }

    var body: some View {
        let step = OnboardingBlock.steps[index]
        VStack(spacing: 0) {
            header.frame(width: width).padding(.top, 24)
            ScrollViewReader { proxy in
                ScrollView(.vertical) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(step.title).font(FoleviFonts.font(.display, size: 36, weight: .semibold, relativeTo: .largeTitle)).foregroundStyle(heading)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityAddTraits(.isHeader)
                            .id("top")
                        Text(step.text).foleviFont(.body).foregroundStyle(muted).lineSpacing(3)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(.top, 12)
                        content(step.key).padding(.top, 24)
                        if let e = model.errorMessage { GateProblem(text: e).padding(.top, 16) }
                    }
                    .frame(width: width, alignment: .leading)
                    .padding(.vertical, 28)
                    .frame(maxWidth: .infinity)
                }
                .scrollBounceBehavior(.basedOnSize)
                .onChange(of: step.key) { _, _ in proxy.scrollTo("top", anchor: .top) }
            }
            footer.frame(width: width).padding(.vertical, 16)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { room = $0 }
        // A step starts from what the page has saved.
        .onChange(of: info) { _, now in picks = OnboardingPicks(now) }
        .accessibilityIdentifier("gate-onboarding-\(step.key)")
    }

    // MARK: Around the steps

    private var header: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                WebFoleviLogo(height: 26, color: heading)
                Spacer(minLength: 0)
                button("skipAll", variant: .quiet)
            }
            .frame(height: 36)
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 6) {
                    ForEach(0..<OnboardingBlock.steps.count, id: \.self) { n in
                        Capsule().fill(n <= index ? heading : c(FoleviTokens.Chrome.surfaceSunken)).frame(height: 4)
                    }
                }
                (Text("\(index + 1)").foregroundStyle(heading) + Text(" of \(OnboardingBlock.steps.count) · \(OnboardingBlock.steps[index].name)"))
                    .foleviFont(.callout).foregroundStyle(muted)
            }
            .padding(.top, 24)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Step \(index + 1) of \(OnboardingBlock.steps.count): \(OnboardingBlock.steps[index].name)")
        }
    }

    private var footer: some View {
        HStack(spacing: 8) {
            button("back", variant: .ghost)
            Spacer(minLength: 0)
            // (Skip shows from the second step, where there's a choice to leave.)
            if index > 0 { button("skip", variant: .quiet) }
            button("continue", title: index == 0 ? "Get started" : nil, variant: .primary).keyboardShortcut(.defaultAction)
            button("finish", variant: .primary).keyboardShortcut(.defaultAction)
        }
    }

    /// One of the page's own buttons, when this step has it.
    @ViewBuilder private func button(_ id: String, title: String? = nil, variant: WebButtonVariant) -> some View {
        if let a = model.gate?.actions.first(where: { $0.id == id }) {
            WebButton(title ?? a.label, variant: variant) {
                let extra = id == "continue" ? picks.values(step: OnboardingBlock.steps[index].key) : [:]
                Task { await model.act(id, extra: extra) }
            }
            .disabled(!a.enabled || model.pending != nil || model.gate?.busy == true)
        }
    }

    // MARK: The steps

    @ViewBuilder private func content(_ key: String) -> some View {
        switch key {
        case "workspace":
            facts([
                (.wifiOff, "Works offline", "Your writing is saved on this device first, and syncs when you reconnect."),
                (.link2, "Pages that link up", "Type [[ to link one page to another. The page you link to shows a backlink."),
                (.users, "Yours, and easy to share", "Personal is your own space. Share single pages with anyone, or start a workspace for a team any time."),
            ])
        case "uses": uses
        case "style": styles
        case "appearance": appearances
        case "ai": ai
        default: summary
        }
    }

    private func tile(_ icon: WebIcon) -> some View {
        WebIconView(icon, size: 17).foregroundStyle(heading).frame(width: 36, height: 36)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(c(FoleviTokens.Chrome.surface)))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(c(FoleviTokens.Chrome.line)))
            .accessibilityHidden(true)
    }

    private func facts(_ items: [(WebIcon, String, String)]) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            ForEach(items, id: \.1) { icon, title, text in
                HStack(alignment: .top, spacing: 14) {
                    tile(icon)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).foleviFont(.bodyStrong).foregroundStyle(heading)
                        Text(text).foleviFont(.body).foregroundStyle(muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    /// A choice's card: a hairline, and the ink's ring while it's chosen.
    private func card(_ on: Bool, radius: CGFloat = 12) -> some View {
        RoundedRectangle(cornerRadius: radius, style: .continuous).fill(c(FoleviTokens.Chrome.surface))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).strokeBorder(on ? heading : c(FoleviTokens.Chrome.line), lineWidth: on ? 2 : 1))
    }

    private var tick: some View {
        WebIconView(.check, size: 12, strokeWidth: 3).foregroundStyle(c(FoleviTokens.Chrome.canvas)).frame(width: 20, height: 20)
            .background(Circle().fill(heading)).accessibilityHidden(true)
    }

    private func columns(_ n: Int, _ gap: CGFloat) -> [GridItem] { Array(repeating: GridItem(.flexible(), spacing: gap, alignment: .top), count: n) }

    private var uses: some View {
        let applied = info?.useCases ?? []
        return VStack(alignment: .leading, spacing: 16) {
            LazyVGrid(columns: columns(width < 440 ? 1 : 2, 10), spacing: 10) {
                ForEach(info?.useCaseOptions ?? [], id: \.id) { u in
                    let on = picks.useCases.contains(u.id)
                    let added = applied.contains(u.id)
                    let use = OnboardingUses.all.first { $0.id == u.id }
                    Button {
                        if on { picks.useCases.removeAll { $0 == u.id } } else { picks.useCases.append(u.id) }
                    } label: {
                        HStack(spacing: 12) {
                            Color.clear.frame(width: 48, height: 48).overlay { CoverFill(use.map { .theme($0.art) } ?? .plain) }
                                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                            VStack(alignment: .leading, spacing: 3) {
                                Text(u.label).foleviFont(.bodyStrong).foregroundStyle(heading)
                                if added || use != nil { Text(added ? "Added" : OnboardingUses.list(use?.pages ?? [])).foleviFont(.callout).foregroundStyle(muted) }
                            }
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 0)
                            if on { tick }
                        }
                        .padding(8)
                        .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
                        .background(card(on))
                    }
                    .buttonStyle(.webHover(radius: 12, selected: on))
                    // Its pages are made already.
                    .disabled(added)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            Text(OnboardingUses.summary(picks.useCases, applied: applied)).foleviFont(.callout).foregroundStyle(muted).fixedSize(horizontal: false, vertical: true)
        }
    }

    static func styleName(_ id: String) -> String { id == "plain" ? "Plain" : NoteTheme.named(id)?.name ?? "Plain" }

    private var styles: some View {
        VStack(alignment: .leading, spacing: 16) {
            LazyVGrid(columns: columns(3, 12), spacing: 14) {
                ForEach(info?.noteStyleOptions ?? [], id: \.self) { id in
                    let on = picks.noteStyle == id
                    Button { picks.noteStyle = id } label: {
                        VStack(spacing: 6) {
                            Color.clear.frame(height: 92)
                                .overlay {
                                    if id == "plain" {
                                        c(FoleviTokens.Chrome.surface).overlay { Text("Aa").font(FoleviFonts.font(.display, size: 24, weight: .semibold, relativeTo: .title)).foregroundStyle(heading) }
                                    } else {
                                        CoverFill(.theme(id))
                                    }
                                }
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(on ? heading : c(FoleviTokens.Chrome.line), lineWidth: on ? 2 : 1))
                                .overlay(alignment: .topTrailing) { if on { tick.padding(8) } }
                            Text(Self.styleName(id)).foleviFont(.callout).foregroundStyle(c(FoleviTokens.Chrome.ink)).lineLimit(1)
                        }
                    }
                    .buttonStyle(.webHover(radius: 12, selected: on))
                    .accessibilityLabel(Self.styleName(id))
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            Text("\(FoleviTokens.noteThemes.count) themes in all. Change any page’s theme from Style in the page tools.").foleviFont(.callout).foregroundStyle(muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var appearances: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top, spacing: 12) {
                ForEach([("light", "Light"), ("dark", "Dark"), ("system", "Match system")], id: \.0) { value, label in
                    let on = picks.appearance == value
                    Button { picks.appearance = value } label: {
                        VStack(alignment: .leading, spacing: 10) {
                            ZStack {
                                MiniWindow(scheme: value == "dark" ? .dark : .light, style: picks.noteStyle)
                                if value == "system" { MiniWindow(scheme: .dark, style: picks.noteStyle).clipShape(DiagonalHalf()) }
                            }
                            .frame(height: 96)
                            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(c(FoleviTokens.Chrome.line)))
                            Text(label).foleviFont(.bodyStrong).foregroundStyle(heading).lineLimit(2).padding(.horizontal, 4).padding(.bottom, 2)
                        }
                        .padding(8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(card(on))
                    }
                    .buttonStyle(.webHover(radius: 12, selected: on))
                    .accessibilityLabel(label)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            Text("Match system follows your device, so Folevi turns dark when your device does.").foleviFont(.callout).foregroundStyle(muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var ai: some View {
        VStack(alignment: .leading, spacing: 24) {
            facts([
                (.messageSquareText, "Ask Foli AI", "Ask a question about your notes and get an answer with links to its sources."),
                (.sparkles, "Catch me up", "On Home, a short brief of your week: recent notes and what’s due."),
                (.penLine, "Writing help", "Rewrite, shorten, fix or summarize the text you select, or press ⌘J in a note."),
            ])
            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Foli AI \(picks.aiEnabled ? "on" : "off")").foleviFont(.bodyStrong).foregroundStyle(heading)
                    Text("When you use it, your request and the notes it needs are sent to Google. Nothing is sent while it’s off, and Foli AI's buttons are hidden.").foleviFont(.callout).foregroundStyle(muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                WebSwitch(on: $picks.aiEnabled, label: "Foli AI")
            }
            .padding(16)
            .background(card(false, radius: 14))
        }
    }

    private var summary: some View {
        let pages = OnboardingUses.pages(info?.useCases ?? [])
        let style = Self.styleName(info?.noteStyle ?? "plain")
        let look = info?.appearance ?? "system"
        let rows: [(WebIcon, String, String)] = [
            (.files, pages.isEmpty ? "Starter pages" : "\(pages.count) starter \(pages.count == 1 ? "page" : "pages")", pages.isEmpty ? "None this time. You’ll find templates in the sidebar." : OnboardingUses.list(pages)),
            (.paintbrush, "Welcome to Folevi", style == "Plain" ? "Plain, like every new page" : "In the \(style) theme"),
            (.sunMoon, "Appearance", look == "system" ? "Matches your system" : look == "dark" ? "Dark" : "Light"),
            (.sparkles, "Foli AI", info?.aiEnabled == true ? "On. Press ⌘J in a note to ask." : "Off. Turn it on in Settings any time."),
        ]
        return VStack(spacing: 10) {
            ForEach(rows, id: \.1) { icon, title, text in
                HStack(spacing: 14) {
                    tile(icon)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).foleviFont(.bodyStrong).foregroundStyle(heading)
                        Text(text).foleviFont(.callout).foregroundStyle(muted).fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                    tick
                }
                .padding(12)
                .background(card(false, radius: 14))
                .accessibilityElement(children: .combine)
            }
        }
    }
}

/// A tiny window in light or dark, with the first page in its theme.
private struct MiniWindow: View {
    let scheme: ColorScheme
    let style: String

    var body: some View {
        let ink = FoleviTokens.Chrome.heading.resolve(scheme).color
        let theme = NoteTheme.named(style)
        HStack(spacing: 6) {
            VStack(alignment: .leading, spacing: 6) {
                ForEach([14.0, 20, 12, 17], id: \.self) { w in Capsule().fill(ink.opacity(0.2)).frame(width: w, height: 4) }
                Spacer(minLength: 0)
            }
            .frame(width: 22, alignment: .leading)
            .padding(.top, 4)
            VStack(alignment: .leading, spacing: 0) {
                if theme != nil { Color.clear.frame(height: 28).overlay { CoverFill(.theme(style)) }.clipped() }
                VStack(alignment: .leading, spacing: 5) {
                    Capsule().fill(ink.opacity(0.85)).frame(width: 40, height: 7)
                    Capsule().fill(ink.opacity(0.25)).frame(height: 3)
                    Capsule().fill(ink.opacity(0.25)).frame(width: 48, height: 3)
                }
                .padding(7)
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .background((theme?.paper(scheme) ?? FoleviTokens.Chrome.surface.resolve(scheme)).color)
            .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
        }
        .padding(7)
        .background(FoleviTokens.Chrome.canvas.resolve(scheme).color)
        .environment(\.colorScheme, scheme)
        .accessibilityHidden(true)
    }
}

/// The dark half of Match system's window.
private struct DiagonalHalf: Shape {
    func path(in r: CGRect) -> Path {
        Path { p in
            p.move(to: CGPoint(x: r.minX + r.width * 0.62, y: r.minY))
            p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
            p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
            p.addLine(to: CGPoint(x: r.minX + r.width * 0.38, y: r.maxY))
            p.closeSubpath()
        }
    }
}
