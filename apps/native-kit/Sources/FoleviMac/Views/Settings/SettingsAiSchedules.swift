// Settings > Foli AI's schedules and export on the Mac: Digest (AiDigest.tsx), Routines (AiRoutines.tsx) and Export
// (AiExport.tsx). Each change saves at once; the server works out when the next one is due.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine

/// Where a schedule or a memory applies: Personal and the workspaces this person can write in.
enum SettingsPlaces {
    static let personal = "personal"

    @MainActor static func options(_ model: MacSettingsModel, first: String = "Personal", prefix: String = "") -> [SettingsSelect.Option] {
        [.init(value: personal, label: first)] + (model.session?.spaces ?? []).filter { $0.kind == .workspace && $0.canEdit }.map { .init(value: $0.id, label: prefix + $0.name) }
    }

    /// The choice as the server's `scope`.
    static func scope(_ value: String) -> JSONValue {
        value == personal ? .object(["kind": .string("personal")]) : .object(["kind": .string("workspace"), "workspaceId": .string(value)])
    }

    /// A `{kind, workspaceId}` as a choice.
    static func value(_ context: J) -> String { context["kind"].string == "workspace" ? context["workspaceId"].string ?? personal : personal }
}

enum SettingsSchedule {
    static let dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    /// Monday first, as the web lists them.
    static let days: [SettingsSelect.Option] = [1, 2, 3, 4, 5, 6, 0].map { .init(value: String($0), label: dayNames[$0]) }

    static func hour(_ h: Int, locale: Locale = .current) -> String {
        var utc = Calendar(identifier: .gregorian)
        utc.timeZone = .gmt
        let date = utc.date(from: DateComponents(year: 2026, month: 1, day: 1, hour: h)) ?? Date()
        var style = Date.FormatStyle(date: .omitted, time: .shortened, locale: locale)
        style.timeZone = .gmt
        return date.formatted(style)
    }

    static var hours: [SettingsSelect.Option] { (0..<24).map { .init(value: String($0), label: hour($0)) } }

    /// "Next one: Monday 12 October at 08:00 (Asia/Dhaka)."
    static func next(_ at: Double?, zone: String) -> String {
        guard let at else { return "Not scheduled yet." }
        var style = Date.FormatStyle.dateTime.weekday(.wide).day().month(.wide).hour().minute()
        style.timeZone = TimeZone(identifier: zone) ?? .current
        return "Next one: \(Date(timeIntervalSince1970: at / 1000).formatted(style)) (\(zone))."
    }
}

/// Labelled choices two to a row (one where they don't fit).
private struct ScheduleGrid<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 190), spacing: 12, alignment: .topLeading)], alignment: .leading, spacing: 12) { content }
            .frame(maxWidth: 576, alignment: .leading)
    }
}

// MARK: Digest

/// Shown while digests are on.
struct AiDigestCard: View {
    let model: MacSettingsModel

    var body: some View {
        let d = J(model.convex("aiDigest.settings").value?.data)
        if d["enabled"].bool == true {
            SettingsCard("Digest", description: "A short summary of what changed, saved as a note in your Inbox. Each one uses a few AI credits. It's skipped when nothing changed.") {
                VStack(alignment: .leading, spacing: 12) {
                    ScheduleGrid {
                        SettingsLabelled(label: "How often") {
                            SettingsSelect(options: [.init(value: "daily", label: "Every day"), .init(value: "weekly", label: "Every week")], value: d["frequency"].string ?? "weekly", save: { await save(["frequency": .string($0)]) })
                        }
                        if d["frequency"].string == "weekly" {
                            SettingsLabelled(label: "Day") {
                                SettingsSelect(options: SettingsSchedule.days, value: String(Int(d["weekday"].number ?? 1)), save: { await save(["weekday": .number(Double($0) ?? 1)]) })
                            }
                        }
                        SettingsLabelled(label: "Time") {
                            SettingsSelect(options: SettingsSchedule.hours, value: String(Int(d["hour"].number ?? 8)), save: { await save(["hour": .number(Double($0) ?? 8)]) })
                        }
                        SettingsLabelled(label: "About") {
                            SettingsSelect(options: SettingsPlaces.options(model), value: SettingsPlaces.value(d["context"]), save: { await save(["scope": SettingsPlaces.scope($0)]) })
                        }
                    }
                    SMuted(SettingsSchedule.next(d["nextAt"].number, zone: d["timeZone"].string ?? "UTC"))
                    if let id = d["lastNoteId"].string { SButton("Open the last one", size: .sm) { model.frame.open(.web("/d/\(id)")) } }
                }
            }
        }
    }

    private func save(_ args: [String: JSONValue]) async -> Bool {
        await model.mutate("aiDigest.save", args, done: "Digest saved") != nil
    }
}

// MARK: Routines

struct AiRoutinesCard: View {
    let model: MacSettingsModel

    private struct Routine: Identifiable { var id: String; var j: J }

    static let descriptions = [
        "morning": "Every morning, a short note with your to-dos due today, what other people changed and their new comments. Skipped when there's nothing to tell.",
        "openLoops": "Once a week, up to 7 things left open: old and overdue to-dos, questions in notes you edited and contradictions between notes, each linking to its line.",
    ]

    static func credits(_ n: Int) -> String { "\(n) \(n == 1 ? "credit" : "credits")" }

    /// "About 2 credits a run, up to 62 a month. Capped at 30 a month."
    static func estimate(_ r: J) -> String {
        "About \(credits(Int(r["estimate"]["perRun"].number ?? 0))) a run, up to \(Int(r["estimate"]["perMonth"].number ?? 0)) a month. Capped at \(Int(r["monthlyCap"].number ?? 0)) a month."
    }

    var body: some View {
        let data = J(model.convex("routines.list").value?.data)
        let list = data["routines"].array.compactMap { r in r["kind"].string.map { Routine(id: $0, j: r) } }
        if !list.isEmpty, model.ai.value?.enabled != false {
            SettingsCard("Routines", description: "Foli AI writes a new note in your Inbox on a schedule and lets you know. Each run uses AI credits, up to the monthly limit you pick.") {
                VStack(alignment: .leading, spacing: 12) {
                    if list.allSatisfy({ $0.j["available"].bool != true }) {
                        HStack(spacing: 8) {
                            SMuted("Routines are part of Pro and Pro AI.")
                            #if os(macOS)
                            SButton("See plans", variant: .quiet, size: .sm) { model.frame.open(.web("/settings/billing")) }
                            #endif
                        }
                    }
                    SettingsDivided(list, gap: 14) { r in
                        AiRoutineRow(model: model, kind: r.id, r: r.j, caps: data["capChoices"].array.compactMap { $0.number.map(Int.init) }, zone: data["timeZone"].string ?? "UTC")
                    }
                }
            }
        }
    }
}

private struct AiRoutineRow: View {
    let model: MacSettingsModel
    let kind: String
    let r: J
    let caps: [Int]
    let zone: String
    @State private var running = false

    var body: some View {
        let name = r["name"].string ?? kind
        let on = r["enabled"].bool == true
        let locked = r["available"].bool != true
        let cap = Int(r["monthlyCap"].number ?? 0)
        VStack(alignment: .leading, spacing: 12) {
            SettingsPrefRow(label: name, body_: "\(AiRoutinesCard.descriptions[kind] ?? "")\n\(AiRoutinesCard.estimate(r))", isOn: on, disabled: locked && !on) { next in
                await save(["enabled": .bool(next)], done: "\(name) turned \(next ? "on" : "off")")
            }
            if on {
                ScheduleGrid {
                    if kind == "openLoops" {
                        SettingsLabelled(label: "Day") {
                            SettingsSelect(options: SettingsSchedule.days, value: String(Int(r["weekday"].number ?? 1)), save: { await save(["weekday": .number(Double($0) ?? 1)]) })
                        }
                    }
                    SettingsLabelled(label: "Time") {
                        SettingsSelect(options: SettingsSchedule.hours, value: String(Int(r["hour"].number ?? 8)), save: { await save(["hour": .number(Double($0) ?? 8)]) })
                    }
                    SettingsLabelled(label: "About") {
                        SettingsSelect(options: SettingsPlaces.options(model), value: SettingsPlaces.value(r["context"]), save: { await save(["scope": SettingsPlaces.scope($0)]) })
                    }
                    SettingsLabelled(label: "Monthly limit") {
                        SettingsSelect(options: caps.map { .init(value: String($0), label: AiRoutinesCard.credits($0)) }, value: String(cap), save: { await save(["monthlyCap": .number(Double($0) ?? Double(cap))]) })
                    }
                }
                SMuted("Used \(Int(r["spent"].number ?? 0)) of \(AiRoutinesCard.credits(cap)) this month. \(SettingsSchedule.next(r["nextAt"].number, zone: zone))")
                SettingsButtons {
                    SButton("Run now") {
                        running = true
                        Task {
                            await model.mutate("routines.runNow", ["kind": .string(kind)], done: "\(name) started. It lands in your Inbox in a minute if there's anything to tell.")
                            running = false
                        }
                    }
                    .disabled(running || locked)
                    if let id = r["lastNoteId"].string { SButton("Open the last one") { model.frame.open(.web("/d/\(id)")) } }
                }
            }
        }
    }

    private func save(_ patch: [String: JSONValue], done: String? = nil) async -> Bool {
        await model.mutate("routines.save", ["kind": .string(kind)].merging(patch) { $1 }, done: done ?? "\(r["name"].string ?? kind) saved") != nil
    }
}

// MARK: Export

struct AiExportCard: View {
    let model: MacSettingsModel
    @State private var busy = false

    var body: some View {
        SettingsCard("Export", anchor: "ai-export", description: "Download every conversation you keep as Markdown files in a .zip, in a folder for Personal and each workspace. Conversations aren't kept while history is off, so those aren't included.") {
            SButton(busy ? "Exporting…" : "Export all conversations", icon: .download) { export() }.disabled(busy)
        }
    }

    private func export() {
        busy = true
        Task {
            let r = await model.perform(.aiExportAll)
            busy = false
            guard let r else { return }
            guard let data = r.data.flatMap({ Data(base64Encoded: $0) }) else {
                model.frame.toast("You don't have any saved conversations yet.")
                return
            }
            let panel = NSSavePanel()
            panel.allowedContentTypes = [.zip]
            panel.nameFieldStringValue = r.filename
            panel.choose { response in
                guard response == .OK, let url = panel.url else { return }
                do {
                    try data.write(to: url, options: .atomic)
                    model.frame.toast("Exported \(r.count) \(r.count == 1 ? "conversation" : "conversations")")
                } catch { model.frame.toast("The file couldn't be saved there. Try another folder.", tone: .error) }
            }
        }
    }
}
#endif
