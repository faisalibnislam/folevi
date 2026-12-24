// Plan & billing: yours (BillingSection.tsx) and a workspace's (WorkspaceBillingSection.tsx). The plan and its state,
// storage, AI credits and payments. Choosing a plan and buying credits happen on the web ("See plans…"); the iPad
// shows the plan as it is, with no prices (App Store 3.1.1).
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// What the billing pages say, worked out from the server's answers.
enum BillingWords {
    struct Plan: Equatable {
        var name: String
        var interval: String?
        var status: String?
        var line: String
        var pastDue: Bool { status == "Past due" }
        var cancelScheduled: Bool { status == "Cancel scheduled" }
    }

    static func blurb(_ tier: String?, workspace: Bool) -> String {
        switch tier {
        case "core": workspace ? "More room for every member." : "More room in Folevi Cloud."
        case "pro": workspace ? "More room and AI for every member." : "More room, and Foli AI most days."
        case "pro_ai": workspace ? "AI as much as your team needs." : "For people who use Foli AI all day."
        default: workspace ? "For simple collaboration." : "Try Folevi Cloud for free."
        }
    }

    private static func interval(_ i: String?) -> String? { i.map { $0 == "year" ? "Annual" : "Monthly" } }

    /// Your Personal plan (billing.mine).
    static func personal(_ d: J, now: Date = Date(), store: Bool = SettingsWords.sellsHere) -> Plan {
        let e = d["entitlements"], sub = d["subscription"]
        let paid = e["paid"].bool == true, trialing = e["trialing"].bool == true
        let name = SettingsWords.tier(e["paidPlan"].string)
        let end = sub["currentPeriodEnd"].number
        let ending = paid && sub["cancelAtPeriodEnd"].bool == true && end != nil
        let pastDue = paid && sub["status"].string == "past_due"
        let manual = sub["provider"].string == "manual"
        var line = blurb(e["paidPlan"].string, workspace: false)
        if trialing, let until = e["trialEndsAt"].number {
            let days = max(1, Int(((until / 1000 - now.timeIntervalSince1970) / 86_400).rounded(.up)))
            line = "\(days) \(days == 1 ? "day" : "days") of Pro AI left (until \(SettingsWords.billingDate(until))). Then you'll move to Free\(store ? " unless you choose a plan" : "")."
        } else if pastDue {
            line = sub["provider"].string == "polar" && store ? "Your last payment failed. Update your payment method in Manage billing to keep your plan." : "Your last payment failed."
        } else if paid, let end {
            line = ending ? "Ends \(SettingsWords.billingDate(end)). Your \(name) features remain available until then." : "\(manual ? "Set by the Folevi team until" : "Renews") \(SettingsWords.billingDate(end))."
        } else if paid, manual {
            line = "Set by the Folevi team."
        }
        return Plan(name: trialing ? "Pro AI trial" : name, interval: paid ? interval(sub["interval"].string) : nil,
                    status: trialing ? "Trial" : !paid ? nil : pastDue ? "Past due" : ending ? "Cancel scheduled" : "Active", line: line)
    }

    /// A workspace's plan (workspaceBilling.summary).
    static func workspace(_ d: J, now: Date = Date()) -> Plan {
        let sub = d["subscription"], tier = d["plan"]["tier"].string
        let paid = d["entitlements"]["paid"].bool == true
        let name = SettingsWords.tier(tier)
        let end = sub["currentPeriodEnd"].number, trial = sub["trialEndsAt"].number
        let ending = paid && sub["cancelAtPeriodEnd"].bool == true && end != nil
        let trialing = paid && (trial ?? 0) / 1000 > now.timeIntervalSince1970
        let pastDue = paid && sub["status"].string == "past_due"
        let polar = sub["provider"].string == "polar", manual = sub["provider"].string == "manual"
        var line = blurb(tier, workspace: true)
        if pastDue {
            line = "The last payment failed." + (polar ? " The person who pays can update the payment method in Manage billing. The plan stays on while payment is retried." : "")
        } else if ending, let end {
            line = "Ends \(SettingsWords.billingDate(end)). \(name) features remain available until then."
        } else if trialing, let trial {
            line = "Trial until \(SettingsWords.billingDate(trial))."
        } else if paid, let end {
            line = "\(manual ? "Set by the Folevi team until" : "Renews") \(SettingsWords.billingDate(end))."
        } else if paid, manual {
            line = "Set by the Folevi team."
        }
        return Plan(name: name, interval: paid ? interval(d["plan"]["interval"].string) : nil,
                    status: !paid ? nil : pastDue ? "Past due" : ending ? "Cancel scheduled" : trialing ? "Trial" : "Active", line: line)
    }

    static func personalStorage(_ d: J) -> String {
        let limit = d["storageLimitBytes"].number.map(SettingsWords.bytes) ?? ""
        switch d["storageRule"].string {
        case "shared_free":
            if let n = d["poolWorkspaces"].number, n > 0 { return "Shared by your Personal and the \(SettingsWords.plural(n, "free workspace")) you own." }
            return "Shared with any free workspaces you create."
        case "override": return "A limit set by the Folevi team."
        default: return d["entitlements"]["trialing"].bool == true ? "Your own \(limit) during your trial." : "Your own \(limit) on \(SettingsWords.tier(d["entitlements"]["paidPlan"].string))."
        }
    }

    struct Storage: Equatable {
        var title: String
        var used: Double
        var limit: Double
        var note: String
        var over: Bool { used > limit }
    }

    /// The owner's free pool on Free, each member's own share on a paid plan, or a limit set by hand.
    static func workspaceStorage(_ d: J) -> Storage {
        let all = d["storageUsedBytes"].number ?? 0, limit = d["storageLimitBytes"].number ?? 0
        if d["storageRule"].string == "per_person", let each = d["storagePerMemberBytes"].number {
            return Storage(title: "Your storage here", used: d["yourStorageUsedBytes"].number ?? 0, limit: each,
                           note: "Each member has \(SettingsWords.bytes(each)) here, and their own uploads count against it. Everyone's uploads: \(SettingsWords.bytes(all)).")
        }
        if d["storageRule"].string == "override" { return Storage(title: "Workspace storage", used: all, limit: limit, note: "A limit set by the Folevi team.") }
        // The pool counts this workspace too.
        let others = max(0, (d["pool"]["workspaces"].number ?? 1) - 1)
        let shared = [d["pool"]["includesPersonal"].bool == true ? "their Personal" : nil, others > 0 ? SettingsWords.plural(others, "other free workspace") : nil].compactMap { $0 }.joined(separator: " and ")
        return Storage(title: "Workspace storage", used: all, limit: limit,
                       note: "Uses the owner's free \(SettingsWords.bytes(limit))\(shared.isEmpty ? "" : ", shared with \(shared)"). Everyone's uploads here count against it.")
    }

    /// No monthly credits on the plan (Core) and none bought.
    static func noCredits(_ c: J) -> Bool { c["trialing"].bool != true && c["allowance"].number == 0 && c["packCredits"].number == 0 }
    static func noCreditsLine(store: Bool = SettingsWords.sellsHere) -> String { "Your plan has no monthly AI credits.\(store ? " Buy credits or upgrade to use Foli AI." : "")" }

    /// "120 of 500 monthly credits left. Resets on January 1. Plus 40 extra credits, the first expiring on March 3."
    static func credits(_ c: J, now: Date = Date()) -> String {
        let left = SettingsWords.count(c["monthlyLeft"].number ?? 0), of = SettingsWords.count(c["allowance"].number ?? 0)
        let date = SettingsWords.creditDate(c["resetsAt"].number ?? 0, now: now)
        var line = c["trialing"].bool == true ? "\(left) of \(of) trial credits left. Your trial ends on \(date)." : "\(left) of \(of) monthly credits left. Resets on \(date)."
        if let extra = c["packCredits"].number, extra > 0 {
            line += " Plus \(SettingsWords.plural(extra, "extra credit"))" + (c["nextPackExpiry"].number.map { ", the first expiring on \(SettingsWords.creditDate($0, now: now))" } ?? "") + "."
        }
        return line
    }

    /// What a payment was for: "Pro · yearly", "Pro AI · monthly · 4 seats", "500 AI credits".
    static func payment(_ p: J) -> String {
        if p["plan"].string == "credits" { return SettingsWords.credits(p["credits"].number ?? 0) }
        return "\(SettingsWords.tier(p["plan"].string)) · \(p["interval"].string == "year" ? "yearly" : "monthly")" + (p["quantity"].number.map { $0 > 0 ? " · \(SettingsWords.plural($0, "seat"))" : "" } ?? "")
    }

    static func amount(_ p: J) -> String { "\(SettingsWords.price(p["amountCents"].number ?? 0)) \((p["currency"].string ?? "usd").uppercased())" }

    /// Whether the workspace's plan can be ended or resumed here (a plan the Folevi team set can't).
    static func canCancel(_ d: J) -> Bool { d["entitlements"]["paid"].bool == true && d["subscription"]["provider"].string != "manual" }
}

/// The plan's name with its interval and state, and what happens next.
private struct PlanHeading: View {
    let plan: BillingWords.Plan
    var line = true
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                Text(plan.name).sFont(.role(.title3), MacLook.Text.title3Strong).foregroundStyle(SettingsColor.v("color-heading", scheme))
                if let i = plan.interval { SettingsChip(i) }
                if let s = plan.status { SettingsChip(s, danger: plan.pastDue) }
            }
            if line { SMuted(plan.line) }
        }
    }
}

/// One figure of a plan: a title, its value, and more about it.
private struct PlanPart<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            SText(title, "row.label")
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
    }
}

/// What's left of one place's AI credits.
private struct CreditLines: View {
    let c: J
    var body: some View {
        if BillingWords.noCredits(c) { SText(BillingWords.noCreditsLine(), "row.hint") } else {
            SText("\(SettingsWords.credits(c["available"].number ?? 0)) left", "row.hint")
            if let all = c["allowance"].number, all > 0 { SettingsMeter(label: "Monthly AI credits left", fraction: (c["monthlyLeft"].number ?? 0) / all, left: true) }
            SText(BillingWords.credits(c), "row.hint")
        }
    }
}

/// Payments, newest first.
private struct PaymentsCard: View {
    let payments: [J]
    var description: String?

    var body: some View {
        SettingsCard("Billing history", description: description) {
            if payments.isEmpty { SMuted("No payments yet") } else {
                SettingsDivided(SettingsJRow.list(payments), gap: 10, line: "row") { r in
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                            SText(BillingWords.payment(r.j), "row.label")
                            SText(settingsDateTime(r.j["createdAt"].number) ?? "", "row.hint")
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        SettingsChip((r.j["status"].string ?? "").capitalized, danger: r.j["status"].string == "failed")
                        SText(BillingWords.amount(r.j), "row.label").monospacedDigit()
                    }
                }
            }
        }
    }
}

extension MacSettingsModel {
    /// The web's page where plans are chosen and credits bought.
    func openPlans(workspace: Bool) {
        if let u = URL(string: "https://app.folevi.com/settings/\(workspace ? "workspace-billing" : "billing")") { frame.host?.frameOpenExternal(u) }
    }

    func openAddress(_ r: JSONValue?) {
        if let u = J(r)["url"].string.flatMap(URL.init(string:)) { frame.host?.frameOpenExternal(u) }
    }

    func cancelWorkspacePlan(_ workspaceId: String, plan: String) async {
        await mutate("workspaceBilling.cancel", ["workspaceId": .string(workspaceId)], done: "\(plan) will end at the close of this billing period.", action: true)
    }

    func resumeWorkspacePlan(_ workspaceId: String) async {
        await mutate("workspaceBilling.resume", ["workspaceId": .string(workspaceId)], done: "The plan will keep renewing.", action: true)
    }
}

struct BillingSettings: View {
    let model: MacSettingsModel

    var body: some View {
        let b = J(model.convex("billing.mine").value?.data)
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SettingsCard("Your plan") {
                if !b.exists { SMuted("Loading your plan…") } else {
                    VStack(alignment: .leading, spacing: 18) {
                        PlanHeading(plan: BillingWords.personal(b))
                        if SettingsWords.sellsHere {
                            SettingsButtons {
                                if b["subscription"]["provider"].string == "polar" { SButton("Manage billing…") { Task { model.openAddress(await model.mutate("billing.portal", [:], action: true)) } } }
                                SButton("See plans…", variant: b["entitlements"]["paid"].bool == true ? .secondary : .primary) { model.openPlans(workspace: false) }
                            }
                        } else {
                            SText("Plans are changed on the web, at folevi.com.", "row.hint")
                        }
                        PlanPart(title: "Storage") {
                            let used = b["storageUsedBytes"].number ?? 0, limit = b["storageLimitBytes"].number ?? 0
                            SText("\(SettingsWords.bytes(used)) of \(SettingsWords.bytes(limit)) used", "row.hint")
                            SettingsMeter(label: "Storage used", fraction: used / max(1, limit))
                            SText(BillingWords.personalStorage(b), "row.hint")
                        }
                        PlanPart(title: "AI credits") {
                            if b["credits"]["aiIncluded"].bool == true { CreditLines(c: b["credits"]) } else {
                                SText("Foli AI is turned off, so nothing in your notes is sent to an AI model. Turn it on in Settings → Foli AI.", "row.hint")
                            }
                        }
                        PlanPart(title: "Devices") {
                            HStack(spacing: 8) {
                                SText(Self.devices(b), "row.hint")
                                SButton("Show devices", variant: .ghost, size: .sm) { model.frame.open(.web("/settings/devices")) }
                            }
                        }
                    }
                }
            }
            if SettingsWords.sellsHere, b.exists {
                accounts
                PaymentsCard(payments: b["payments"].array)
            }
        }
    }

    static func devices(_ b: J) -> String {
        let n = b["devicesActive"].number ?? 0
        guard let limit = b["entitlements"]["devices"].number else { return "\(SettingsWords.plural(n, "device")), no limit" }
        return "\(SettingsWords.count(min(n, limit))) of \(SettingsWords.count(limit)) in use"
    }

    /// Credits in every place you have your own.
    private var accounts: some View {
        let d = J(model.convex("billing.creditAccounts").value?.data)
        return SettingsCard("AI credits", description: "Monthly credits reset each billing period. Extra credits you buy last 12 months and are used after the monthly ones.") {
            VStack(alignment: .leading, spacing: 12) {
                if !d.exists { SMuted("Loading your AI credits…") }
                SettingsDivided(SettingsJRow.list(d["accounts"].array, key: "workspaceId"), gap: 10, line: "row") { r in
                    let a = r.j
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                            SText("\(a["name"].string ?? "") · \(a["plan"].string ?? "")", "row.label")
                            SText(a["aiIncluded"].bool != true ? "Foli AI is turned off here. Nothing is sent to an AI model." : BillingWords.noCredits(a) ? BillingWords.noCreditsLine() : "\(SettingsWords.credits(a["available"].number ?? 0)) left. \(BillingWords.credits(a))", "row.hint")
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if a["canBuy"].bool == true { SButton("Buy credits…", size: .sm) { model.openPlans(workspace: a["kind"].string == "seat") } }
                    }
                }
                SText("In free workspaces, and on pages shared with you as a guest, AI uses your Personal credits.", "row.hint")
            }
        }
    }
}

struct WorkspaceBillingSettings: View {
    let model: MacSettingsModel

    var body: some View {
        if let w = model.workspace {
            let s = J(model.convex("workspaceBilling.summary", ["workspaceId": .string(w.id)]).value?.data)
            VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                SettingsCard("Workspace plan") {
                    if !s.exists { SMuted("Loading the workspace plan…") } else if !SettingsWords.sellsHere {
                        VStack(alignment: .leading, spacing: 12) {
                            PlanHeading(plan: BillingWords.workspace(s), line: false)
                            SText("Billable seats: \(SettingsWords.count(s["seats"].number ?? 0))", "row.hint")
                            SText("Plans are changed on the web, at folevi.com.", "row.hint")
                        }
                    } else {
                        details(w, s)
                    }
                }
                if s.exists, SettingsWords.sellsHere { PaymentsCard(payments: s["payments"].array, description: "Payments for \(w.name) only.") }
            }
            .id(w.id)
        }
    }

    private func details(_ w: SpaceInfo, _ s: J) -> some View {
        let plan = BillingWords.workspace(s), sub = s["subscription"], paid = s["entitlements"]["paid"].bool == true
        let seat = SettingsWords.price(s["plan"]["seatPriceCents"].number ?? 0), per = SettingsWords.per(s["plan"]["interval"].string)
        let seats = SettingsWords.count(s["seats"].number ?? 0)
        let storage = BillingWords.workspaceStorage(s)
        return VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 4) {
                PlanHeading(plan: plan)
                if paid { SText("\(seat) per member / \(per)\(sub["paymentMethod"].string.map { " · Paid with \($0)" } ?? "")", "row.hint") }
                if sub["provider"].string == "polar", sub["youPay"].bool != true {
                    SText("The person who started this subscription pays for it, and only they can open the billing portal for invoices and the payment method. You can still change, cancel or resume the plan here.", "row.hint")
                }
            }
            SettingsButtons {
                if sub["youPay"].bool == true { SButton("Manage billing…") { Task { model.openAddress(await model.mutate("workspaceBilling.portal", ["workspaceId": .string(w.id)], action: true)) } } }
                SButton("See plans…", variant: paid ? .secondary : .primary) { model.openPlans(workspace: true) }
                if BillingWords.canCancel(s) {
                    if plan.cancelScheduled {
                        SButton("Resume subscription") { Task { await model.resumeWorkspacePlan(w.id) } }
                    } else {
                        SButton("Cancel plan…", variant: .ghost) { cancel(w, s, plan.name) }
                    }
                }
            }
            PlanPart(title: "Billable seats: \(seats)") {
                SText("Guests: \(SettingsWords.count(s["guests"].number ?? 0)) · Not billed", "row.hint")
                if let n = s["pendingInvites"].number, n > 0 { SText("\(SettingsWords.plural(n, "pending invitation")), billed once accepted.", "row.hint") }
            }
            PlanPart(title: "Estimated charge") {
                SText(paid && s["plan"]["interval"].exists ? "\(seats) × \(seat) = \(SettingsWords.price(s["estimatedChargeCents"].number ?? 0))/\(per)" : "Free. Nothing is charged.", "row.hint")
            }
            PlanPart(title: storage.title) {
                SText("\(SettingsWords.bytes(storage.used)) of \(SettingsWords.bytes(storage.limit)) used", "row.hint")
                SettingsMeter(label: "\(storage.title) used", fraction: storage.used / max(1, storage.limit))
                SText(storage.note, "row.hint")
                if storage.over { SText("Over the storage limit. Everything already stored stays available, but new uploads are paused until space is freed or the plan is upgraded.", "row.hint", color: .red) }
            }
            PlanPart(title: "AI credits") { credits(s, paid: paid) }
        }
    }

    @ViewBuilder private func credits(_ s: J, paid: Bool) -> some View {
        if s["entitlements"]["ai"].bool != true {
            SText("Foli AI is turned off in this workspace, so nothing here is sent to an AI model.", "row.hint")
        } else if !paid {
            SText("On Free, each member uses their own personal AI credits here.", "row.hint")
        } else if s["credits"].exists {
            SText("Yours in this workspace. Every member has their own.", "row.hint")
            CreditLines(c: s["credits"])
            if s["credits"]["canBuy"].bool == true { SButton("Buy credits…", size: .sm) { model.openPlans(workspace: true) } }
        } else {
            SText("\(SettingsWords.count(s["entitlements"]["monthlyCredits"].number ?? 0)) AI credits per member each month.", "row.hint")
        }
    }

    private func cancel(_ w: SpaceInfo, _ s: J, _ plan: String) {
        let until = s["subscription"]["currentPeriodEnd"].number.map { " until \(SettingsWords.billingDate($0))" } ?? " until the end of this billing period"
        settingsConfirm("Cancel \(plan) for \(w.name)?", message: "\(plan) features remain available\(until). Then the workspace moves to Free. You can resume the plan before that.", confirm: "Cancel plan", in: NSApp.keyWindow) {
            Task { await model.cancelWorkspacePlan(w.id, plan: plan) }
        }
    }
}
#endif
