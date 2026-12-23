// The first-run setup's choices (OnboardingGate): what Continue sends, and the words that follow the picks. With
// FOLEVI_YOURS_SHOTS=<folder> each step is drawn too.
import SwiftUI
import Testing
import FoleviDesign
import FoleviEngine
@testable import FoleviScreens

@Suite("Onboarding gate") @MainActor
struct OnboardingGateTests {
    static func gate(_ step: String) -> GateChangedEvent {
        var e = AccountEngine.gate("event.gate.changed.onboarding.json")
        let i = OnboardingBlock.index(step)
        e.onboarding?.step = step
        e.onboarding?.index = i
        let names = ["notes": "Personal notes", "work": "Work projects", "study": "Study and research", "journal": "Journaling", "travel": "Trips and events", "team": "Team knowledge", "writing": "Writing", "home": "Home and health"]
        e.onboarding?.useCaseOptions = OnboardingUses.all.map { OnboardingChoice(id: $0.id, label: names[$0.id] ?? $0.id) }
        e.onboarding?.useCases = i == 0 ? [] : i == 1 ? ["work"] : ["work", "team"]
        e.onboarding?.noteStyle = "art-39"
        e.onboarding?.noteStyleOptions = ["plain", "art-03", "art-39", "art-40", "art-09", "art-01", "art-30", "art-49", "art-57"]
        e.actions = i == 5
            ? [GateAction(id: "finish", label: "Open Folevi", style: .primary, enabled: true)]
            : [GateAction(id: "continue", label: "Continue", style: .primary, enabled: true), GateAction(id: "skip", label: "Skip", style: .quiet, enabled: i > 0), GateAction(id: "skipAll", label: "Skip setup", style: .quiet, enabled: true)]
        if i > 0 { e.actions.append(GateAction(id: "back", label: "Back", style: .quiet, enabled: true)) }
        return e
    }

    @Test func eachStepSendsItsOwnChoice() {
        var p = OnboardingPicks(Self.gate("uses").onboarding)
        p.aiEnabled = false
        p.useCases.append("team")
        #expect(p.values(step: "uses") == ["useCases": "work,team"])
        #expect(p.values(step: "style") == ["noteStyle": "art-39"])
        #expect(p.values(step: "appearance") == ["appearance": "system"])
        #expect(p.values(step: "ai") == ["aiEnabled": "false"])
        #expect(p.values(step: "workspace").isEmpty)
    }

    @Test func continueCarriesTheChoiceToTheEngine() async {
        let engine = AccountEngine()
        let model = GateModel(client: engine.client(), device: .mac, gate: Self.gate("uses"))
        await model.act("continue", extra: ["useCases": "work,team"])
        let sent = engine.fake.commands(named: "gate.act").last
        #expect(sent?["action"]?.string == "continue")
        #expect(sent?["values"]?["useCases"]?.string == "work,team")
    }

    @Test func aSharedPageIsCountedOnce() {
        #expect(OnboardingUses.summary(["work", "team"]) == "Adds 3 pages: Project Brief, Meeting Notes and Retrospective.")
        #expect(OnboardingUses.summary(["work", "team"], applied: ["work"]) == "Adds 1 page: Retrospective.")
        #expect(OnboardingUses.summary(["work"], applied: ["work"]) == "Those pages are in your Personal.")
        #expect(OnboardingUses.summary([]) == "Nothing picked yet. You can skip this and add templates any time.")
    }

    #if os(macOS)
    @Test func pictures() async throws {
        guard let out = ProcessInfo.processInfo.environment["FOLEVI_YOURS_SHOTS"].map({ URL(fileURLWithPath: $0) }) else { return }
        _ = FoleviFonts.register()
        for step in OnboardingBlock.steps.map(\.key) {
            for scheme in [ColorScheme.light, .dark] {
                let model = GateModel(client: AccountEngine().client(), device: .mac, gate: Self.gate(step))
                let host = NSHostingView(rootView: WebGateScreen(model: model).frame(width: 1000, height: 760).environment(\.colorScheme, scheme))
                let w = NSWindow(contentRect: CGRect(x: -20000, y: -20000, width: 1000, height: 760), styleMask: [.borderless], backing: .buffered, defer: false)
                w.isReleasedWhenClosed = false
                w.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
                w.contentView = host
                w.orderFrontRegardless()
                for _ in 0..<4 { host.layoutSubtreeIfNeeded(); try await Task.sleep(for: .milliseconds(120)) }
                let rep = try #require(host.bitmapImageRepForCachingDisplay(in: host.bounds))
                host.cacheDisplay(in: host.bounds, to: rep)
                try rep.representation(using: .png, properties: [:])?.write(to: out.appendingPathComponent("onboarding-\(step)-\(scheme == .dark ? "dark" : "light").png"))
                w.orderOut(nil)
            }
        }
    }
    #endif
}
