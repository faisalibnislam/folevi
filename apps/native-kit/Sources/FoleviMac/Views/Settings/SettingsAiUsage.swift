// Settings > Foli AI > Usage (AiUsage.tsx): the AI credits used this period, by feature and by day; yours in Personal,
// or for your seat in a paid workspace.
#if os(macOS) || os(iOS)
import SwiftUI
import FoleviDesign
import FoleviEngine

struct AiUsageCard: View {
    let model: MacSettingsModel
    @State private var which = "personal"

    var body: some View {
        let seats = Self.seats(J(model.convex("billing.creditAccounts").value?.data))
        let pick = seats.contains { $0.value == which } ? which : "personal"
        let scope: [String: JSONValue] = pick == "personal" ? ["kind": .string("personal")] : ["kind": .string("workspace"), "workspaceId": .string(pick)]
        let u = J(model.convex("billing.aiUsage", ["scope": .object(scope)]).value?.data)
        SettingsCard("Usage", description: u.exists ? Self.about(u) : nil) {
            VStack(alignment: .leading, spacing: 18) {
                if !seats.isEmpty {
                    SettingsSelect(options: [.init(value: "personal", label: "Personal")] + seats, value: pick, width: 224) { which = $0 }
                        .accessibilityLabel("Credits for")
                }
                if !u.exists { SMuted("Loading your usage…") } else if u["aiIncluded"].bool != true {
                    SMuted(SettingsWords.sellsHere ? (u["blockedReason"].string ?? "Foli AI is turned off here.") : "Foli AI isn't available here right now.")
                } else {
                    summary(u)
                }
            }
        }
    }

    /// The workspaces where you have credits of your own.
    static func seats(_ accounts: J) -> [SettingsSelect.Option] {
        accounts["accounts"].array.filter { $0["kind"].string == "seat" }.compactMap { a in
            a["workspaceId"].string.map { .init(value: $0, label: "\(a["name"].string ?? "") (your seat)") }
        }
    }

    static func about(_ u: J) -> String {
        let plan = u["plan"].string ?? ""
        return u["account"].string == "seat"
            ? "AI credits for your seat in \(u["place"].string ?? "this workspace") (\(plan)). Seats have their own credits."
            : "Your Personal AI credits (\(plan)), the same as in Plan & billing. They're also used in free workspaces and on pages shared with you."
    }

    @ViewBuilder private func summary(_ u: J) -> some View {
        let features = u["features"].array, most = max(1, features.compactMap { $0["credits"].number }.max() ?? 1)
        let days = u["days"].array.map { AiUsageChart.Day(day: $0["day"].string ?? "", credits: $0["credits"].number ?? 0) }
        HStack(alignment: .top, spacing: 16) {
            figure(u["trialing"].bool == true ? "Trial credits" : "Monthly credits", u["allowance"])
            figure("Used this period", u["used"])
            figure("Extra credits", u["packCredits"])
            figure("Left", u["available"])
        }
        VStack(alignment: .leading, spacing: 6) {
            SText("\(u["trialing"].bool == true ? "Your trial ends" : "Monthly credits reset") on \(SettingsWords.creditDate(u["resetsAt"].number ?? 0)). Extra credits are used after the monthly ones.", "row.hint")
            if u["canBuy"].bool == true, SettingsWords.sellsHere { SButton("Buy more…", size: .sm) { model.openPlans(workspace: u["account"].string == "seat") } }
        }
        VStack(alignment: .leading, spacing: 8) {
            SText("By feature", "field.label")
            ForEach(SettingsJRow.list(features, key: "feature")) { f in
                let n = f.j["credits"].number ?? 0
                HStack(spacing: 12) {
                    SText(f.j["label"].string ?? "", "row.hint", lines: 1).frame(width: 136, alignment: .leading)
                    ProgressView(value: n / most).accessibilityHidden(true)
                    SText(SettingsWords.count(n), "row.hint").monospacedDigit().frame(minWidth: 28, alignment: .trailing)
                }
                .accessibilityElement(children: .combine)
            }
        }
        VStack(alignment: .leading, spacing: 8) {
            SText("By day", "field.label")
            if days.contains(where: { $0.credits > 0 }) { AiUsageChart(days: days) } else {
                SMuted((u["used"].number ?? 0) > 0 ? "Nothing to show by day yet." : "No credits used yet this period.")
            }
            if let n = u["untrackedDays"].number, n > 0 { SText("\(SettingsWords.plural(n, "credit")) used before daily tracking started aren't in the chart.", "row.hint") }
            if let n = u["ownKeyRequests"].number, n > 0 { SText("Your key: \(SettingsWords.plural(n, "request")) this period, no credits used.", "row.hint") }
        }
    }

    private func figure(_ label: String, _ n: J) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            SText(label, "row.hint")
            SText(SettingsWords.count(n.number ?? 0), "row.label").monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Credits per day as bars. Each day's number is its tooltip and what VoiceOver reads.
struct AiUsageChart: View {
    struct Day: Equatable { var day: String; var credits: Double }
    let days: [Day]
    @Environment(\.colorScheme) private var scheme
    private static let height: CGFloat = 96

    static func summary(_ days: [Day]) -> String {
        let total = days.reduce(0) { $0 + $1.credits }
        guard let first = days.first, let last = days.last, total > 0 else { return "No credits used yet this period." }
        let peak = days.reduce(first) { $1.credits > $0.credits ? $1 : $0 }
        return "Credits used per day, \(SettingsWords.shortDay(first.day)) to \(SettingsWords.shortDay(last.day)): \(SettingsWords.plural(total, "credit")) in all, most on \(SettingsWords.shortDay(peak.day)) (\(SettingsWords.plural(peak.credits, "credit")))."
    }

    var body: some View {
        let most = max(1, days.map(\.credits).max() ?? 1)
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .bottom, spacing: 2) {
                ForEach(days, id: \.day) { d in
                    UnevenRoundedRectangle(topLeadingRadius: 3, topTrailingRadius: 3)
                        .fill(SettingsColor.v("color-heading", scheme).opacity(0.55))
                        .frame(height: d.credits > 0 ? max(2, d.credits / most * (Self.height - 8)) : 0)
                        .frame(maxWidth: .infinity, minHeight: Self.height, maxHeight: Self.height, alignment: .bottom)
                        .contentShape(Rectangle())
                        .foleviTooltip("\(SettingsWords.shortDay(d.day)): \(SettingsWords.plural(d.credits, "credit"))")
                }
            }
            .overlay(alignment: .bottom) { Rectangle().fill(SettingsColor.v("color-line", scheme)).frame(height: 1) }
            HStack {
                SText(days.first.map { SettingsWords.shortDay($0.day) } ?? "", "row.hint")
                Spacer()
                if days.count > 1 { SText(SettingsWords.shortDay(days[days.count - 1].day), "row.hint") }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Self.summary(days))
    }
}
#endif
