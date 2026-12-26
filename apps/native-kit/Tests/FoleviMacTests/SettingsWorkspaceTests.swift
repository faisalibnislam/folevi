// Settings' workspace pages, plans, tokens, connected apps and webhooks: what they say, and what they send.
#if os(macOS)
import AppKit
import SwiftUI
import Testing
import FoleviDesign
@testable import FoleviEngine
@testable import FoleviMac
@testable import FoleviScreens

/// The server's answers, in the shapes convex/ returns.
enum SettingsFixtures {
    static let billing = #"""
    {"entitlements":{"paid":true,"paidPlan":"pro","trialing":false,"trialEndsAt":null,"ai":true,"devices":null},
     "subscription":{"planId":"personal_pro_month","interval":"month","status":"active","provider":"polar","currentPeriodEnd":1801000000000,"cancelAtPeriodEnd":false},
     "storageUsedBytes":1288490188,"storageLimitBytes":21474836480,"storageRule":"own","poolWorkspaces":0,"devicesActive":3,
     "credits":{"available":160,"allowance":500,"monthlyLeft":120,"packCredits":40,"resetsAt":1801000000000,"nextPackExpiry":1805000000000,"trialing":false,"canBuy":true,"aiIncluded":true},
     "payments":[{"id":"pay1","amountCents":800,"currency":"usd","plan":"pro","interval":"month","credits":null,"status":"paid","createdAt":1799000000000},
                 {"id":"pay2","amountCents":1050,"currency":"usd","plan":"credits","interval":null,"credits":500,"status":"failed","createdAt":1798000000000}]}
    """#
    static let creditAccounts = #"""
    {"accounts":[{"kind":"personal","workspaceId":null,"name":"Personal","plan":"Pro","aiIncluded":true,"canBuy":true,"trialing":false,"available":160,"allowance":500,"monthlyLeft":120,"packCredits":40,"resetsAt":1801000000000,"nextPackExpiry":1805000000000},
                 {"kind":"seat","workspaceId":"ws_airly","name":"Airly Studio","plan":"Pro","aiIncluded":true,"canBuy":false,"trialing":false,"available":300,"allowance":500,"monthlyLeft":300,"packCredits":0,"resetsAt":1801000000000,"nextPackExpiry":null}]}
    """#
    static let aiUsage = #"""
    {"aiIncluded":true,"blockedReason":null,"account":"personal","place":"Personal","plan":"Pro","trialing":false,"canBuy":true,"available":160,"allowance":500,"monthlyLeft":120,"used":380,"packCredits":40,"resetsAt":1801000000000,
     "features":[{"feature":"chat","label":"Foli AI chat","credits":220},{"feature":"write","label":"Writing","credits":110},{"feature":"other","label":"Other or earlier","credits":50}],
     "days":[{"day":"2027-01-10","credits":0},{"day":"2027-01-11","credits":120},{"day":"2027-01-12","credits":40},{"day":"2027-01-13","credits":0},{"day":"2027-01-14","credits":170}],"untrackedDays":50,"ownKeyRequests":3}
    """#
    static let workspaceBilling = #"""
    {"workspace":{"id":"ws_airly","name":"Airly Studio"},"yourRole":"owner","entitlements":{"paid":true,"ai":true,"monthlyCredits":500,"planId":"workspace_pro_year"},
     "plan":{"id":"workspace_pro_year","tier":"pro","name":"Pro","interval":"year","seatPriceCents":9600},
     "subscription":{"provider":"polar","status":"active","cancelAtPeriodEnd":true,"currentPeriodEnd":1801000000000,"trialEndsAt":null,"quantity":4,"paymentMethod":"Visa 4242","youPay":true},
     "seats":4,"guests":2,"pendingInvites":1,"estimatedChargeCents":38400,"storageUsedBytes":5368709120,"storageLimitBytes":85899345920,"storageRule":"per_person","storagePerMemberBytes":21474836480,"yourStorageUsedBytes":2147483648,"pool":null,"overLimit":false,
     "credits":{"available":300,"allowance":500,"monthlyLeft":300,"packCredits":0,"resetsAt":1801000000000,"nextPackExpiry":null,"canBuy":true},
     "payments":[{"id":"p1","amountCents":38400,"currency":"usd","planId":"workspace_pro_year","plan":"pro","interval":"year","quantity":4,"status":"paid","createdAt":1799000000000}]}
    """#
    static func workspaces(canManageBilling: Bool) -> String {
        #"[{"id":"ws_airly","name":"Airly Studio","plan":{"name":"Pro"},"storageUsedBytes":5368709120,"storageQuotaBytes":85899345920,"storageRule":"per_person","memberAccess":"edit","canManageBilling":\#(canManageBilling),"aiDisabled":false,"deletionScheduledFor":null,"logoUrl":null}]"#
    }
    static func members(yourRole: String) -> String {
        let manage = yourRole != "member", owner = yourRole == "owner"
        return #"""
        {"yourRole":"\#(yourRole)","canManage":\#(manage),"guests":\#(manage ? "2" : "null"),
         "seats":\#(manage ? #"{"billable":4,"paid":true,"planName":"Pro","seatPriceCents":9600,"interval":"year"}"# : "null"),
         "members":[{"profileId":"u_demo","displayName":"Sam Rivera","email":"sam@example.com","role":"\#(yourRole)","memberAccess":"edit","canManageBilling":\#(owner),"isYou":true,"canManage":false},
                    {"profileId":"u2","displayName":"Ada Park","email":"ada@example.com","role":"admin","memberAccess":"edit","canManageBilling":true,"isYou":false,"canManage":\#(owner)},
                    {"profileId":"u3","displayName":"Ben Osei","email":"ben@example.com","role":"member","memberAccess":"comment","canManageBilling":false,"isYou":false,"canManage":\#(manage)}],
         "invites":\#(manage ? #"[{"id":"i1","email":"cleo@example.com","role":"member","memberAccess":"view","expiresAt":4102444800000,"expired":false},{"id":"i2","email":"dev@example.com","role":"admin","memberAccess":"edit","expiresAt":1,"expired":true}]"# : "[]")}
        """#
    }
    static let guests = #"""
    {"guests":[{"profileId":"g1","displayName":"Gia Moreno","email":"gia@example.com","pages":[{"documentId":"d1","title":"Launch plan","inTrash":false,"role":"commenter"},{"documentId":"d2","title":"Old brief","inTrash":true,"role":"viewer"}],"folders":[{"folderId":"f1","name":"Press","role":"viewer"}]}],
     "pendingInvites":[{"id":"pi1","email":"hal@example.com","documentId":"d1","title":"Launch plan","role":"editor","expiresAt":4102444800000,"expired":false}]}
    """#
    static let grants = #"[{"id":"g1","name":"Claude","redirectHost":"claude.ai","places":["Personal","Airly Studio"],"includeShared":true,"createOnly":false,"canRead":true,"canWrite":true,"connectedAt":1799000000000,"lastUsedAt":1799900000000,"recent":[{"tool":"search_notes","outcome":"ok","at":1799900000000},{"tool":"append_to_note","outcome":"denied","at":1799800000000}]}]"#
    static let tokens = #"[{"id":"t1","name":"Scripts","hint":"flv_a1b2","scopes":["notes:read","notes:write","tasks:read"],"places":["Personal"],"createdAt":1799000000000,"lastUsedAt":1799500000000,"expiresAt":4102444800000,"deviceId":null},{"id":"t2","name":"iPhone","hint":"flv_c3d4","scopes":["notes:read"],"places":["Personal"],"createdAt":1799000000000,"lastUsedAt":null,"expiresAt":null,"deviceId":"ph1"}]"#
    static let webhooks = #"[{"id":"w1","url":"https://example.com/hooks/folevi","events":["note.created","task.completed"],"places":["Personal"],"enabled":true,"disabledAt":null,"createdAt":1799000000000,"attempts":[{"type":"note.created","ok":true,"statusCode":200,"error":null,"at":1799900000000,"durationMs":84},{"type":"note.created","ok":false,"statusCode":500,"error":"Server error","at":1799800000000,"durationMs":1204}]}]"#
}

@MainActor
@Suite("Settings: workspace, plans and connected apps", .serialized)
struct SettingsWorkspaceTests {
    static func j(_ s: String) -> J { J(SettingsFixtureEngine.json(s)) }
    static let now = Date(timeIntervalSince1970: 1_800_000_000)

    /// Runs `body` with a model and returns the server functions it called, with their arguments.
    static func calls(_ body: (MacSettingsModel) async -> Void) async -> [(fn: String, args: JSONValue?)] {
        let engine = SettingsFixtureEngine(local: false)
        let frame = FrameModel(client: engine.client())
        defer { frame.stop() }
        await body(MacSettingsModel(frame: frame))
        return engine.transport.sent.filter { $0["name"]?.string == "settings.run" }.compactMap { m in
            guard let a = m["args"]?["args"], let fn = a["fn"]?.string else { return nil }
            return (fn, a["args"])
        }
    }

    // MARK: who sees and may do what

    @Test func onlyAnOwnerMakesAdmins() {
        #expect(SettingsRoles.options(yourRole: "owner").map(\.value).contains("admin"))
        #expect(!SettingsRoles.options(yourRole: "admin").map(\.value).contains("admin"))
        #expect(!SettingsRoles.options(yourRole: nil).map(\.value).contains("admin"))
    }

    /// Plan & billing follows the server's word (an admin the owner chose has it), not the role alone.
    @Test func billingShowsToAnyoneWhoManagesIt() async {
        for (role, shown) in [("owner", true), ("admin", true), ("member", false)] {
            let engine = SettingsFixtureEngine(local: false, workspace: role)
            let frame = FrameModel(client: engine.client())
            defer { frame.stop() }
            let model = MacSettingsModel(frame: frame)
            await eventually("session") { model.workspace != nil }
            _ = model.workspaceDetails("ws_airly")
            await eventually("workspaces") { model.workspaceDetails("ws_airly").exists }
            #expect(model.groups.flatMap(\.items).contains(.workspaceBilling) == shown, "\(role)")
        }
    }

    // MARK: plans

    @Test func aPlansStateIsSaid() {
        func plan(_ sub: String, trialing: String = "false", paid: String = "true") -> BillingWords.Plan {
            BillingWords.personal(Self.j(#"{"entitlements":{"paid":\#(paid),"paidPlan":"\#(paid == "true" ? "pro" : "free")","trialing":\#(trialing),"trialEndsAt":1800200000000},"subscription":\#(sub)}"#), now: Self.now, store: true)
        }
        let active = plan(#"{"provider":"polar","status":"active","interval":"year","currentPeriodEnd":1801000000000,"cancelAtPeriodEnd":false}"#)
        #expect(active == .init(name: "Pro", interval: "Annual", status: "Active", line: "Renews Jan 26, 2027."))
        let ending = plan(#"{"provider":"polar","status":"active","interval":"month","currentPeriodEnd":1801000000000,"cancelAtPeriodEnd":true}"#)
        #expect(ending.cancelScheduled && ending.line == "Ends Jan 26, 2027. Your Pro features remain available until then.")
        #expect(plan(#"{"provider":"polar","status":"past_due","interval":"month"}"#).pastDue)
        let trial = plan("null", trialing: "true", paid: "false")
        #expect(trial.name == "Pro AI trial" && trial.status == "Trial")
        #expect(trial.line == "3 days of Pro AI left (until Jan 17, 2027). Then you'll move to Free unless you choose a plan.")
        #expect(plan("null", paid: "false") == .init(name: "Free", interval: nil, status: nil, line: "Try Folevi Cloud for free."))
    }

    @Test func aWorkspacesPlanAndStorage() {
        let s = Self.j(SettingsFixtures.workspaceBilling)
        let p = BillingWords.workspace(s, now: Self.now)
        #expect(p.status == "Cancel scheduled" && p.interval == "Annual")
        #expect(s["seats"].number == 4, "seats is a number")
        #expect(BillingWords.canCancel(s))
        let mine = BillingWords.workspaceStorage(s)
        #expect(mine.title == "Your storage here" && !mine.over)
        #expect(mine.note == "Each member has 20 GB here, and their own uploads count against it. Everyone's uploads: 5 GB.")
        let pool = BillingWords.workspaceStorage(Self.j(#"{"storageRule":"shared_free","storageUsedBytes":2147483648,"storageLimitBytes":1073741824,"pool":{"workspaces":3,"includesPersonal":true}}"#))
        #expect(pool.over)
        #expect(pool.note == "Uses the owner's free 1 GB, shared with their Personal and 2 other free workspaces. Everyone's uploads here count against it.")
    }

    @Test func paymentsSayWhatTheyWereFor() {
        let list = Self.j(SettingsFixtures.billing)["payments"].array
        #expect(list.map(BillingWords.payment) == ["Pro · monthly", "500 AI credits"])
        #expect(list.map(BillingWords.amount) == ["$8 USD", "$10.50 USD"])
        #expect(BillingWords.payment(Self.j(SettingsFixtures.workspaceBilling)["payments"].array[0]) == "Pro · yearly · 4 seats")
    }

    @Test func creditsAndUsageAreSaid() {
        let c = Self.j(SettingsFixtures.billing)["credits"]
        #expect(BillingWords.credits(c, now: Self.now) == "120 of 500 monthly credits left. Resets on January 26. Plus 40 extra credits, the first expiring on March 14.")
        #expect(BillingWords.noCredits(Self.j(#"{"allowance":0,"packCredits":0,"trialing":false}"#)))
        #expect(!BillingWords.noCreditsLine(store: false).contains("Buy"))
        let days = Self.j(SettingsFixtures.aiUsage)["days"].array.map { AiUsageChart.Day(day: $0["day"].string!, credits: $0["credits"].number!) }
        #expect(AiUsageChart.summary(days) == "Credits used per day, Jan 10 to Jan 14: 330 credits in all, most on Jan 14 (170 credits).")
        #expect(AiUsageCard.seats(Self.j(SettingsFixtures.creditAccounts)).map(\.label) == ["Airly Studio (your seat)"])
    }

    /// The iPad's words leave prices out.
    @Test func seatsAndTheirPrice() {
        let s = Self.j(SettingsFixtures.members(yourRole: "owner"))["seats"]
        #expect(SettingsRoles.seatLine(s, prices: true)?.hasPrefix("Billable seats: 4 × $96 per year on Pro.") == true)
        #expect(SettingsRoles.seatLine(s, prices: false)?.contains("$") == false)
        #expect(SettingsRoles.inviteCost(s, prices: true) == "Adds a seat when they accept: +$96/year on Pro.")
        #expect(SettingsRoles.inviteCost(s, prices: false) == nil)
        #expect(SettingsRoles.seatLine(J(nil)) == nil)
    }

    @Test func invitationsSayTheirAccessAndExpiry() {
        let list = Self.j(SettingsFixtures.members(yourRole: "owner"))["invites"].array
        #expect(MembersSettings.inviteLine(list[0], now: Self.now).hasPrefix("Member · view only · expires in "))
        #expect(MembersSettings.inviteLine(list[1], now: Self.now) == "Admin · expired")
    }

    // MARK: apps, tokens and webhooks

    @Test func whatAppsTokensAndWebhooksDo() {
        let g = Self.j(SettingsFixtures.grants).array[0]
        #expect(ConnectWords.grant(g) == "Reads and adds new things in Personal, Airly Studio, plus pages shared with you")
        let edits = Self.j(#"{"canRead":true,"canWrite":true,"canEdit":true,"canShare":false,"createOnly":false,"places":["Personal"],"includeShared":false}"#)
        #expect(ConnectWords.grant(edits) == "Reads, edits and deletes notes in Personal")
        #expect(ConnectWords.scopes(["notes:read", "notes:write", "notes:edit", "tasks:read"]) == "Reads, edits and adds to notes, reads tasks")
        #expect(ConnectWords.activity(Self.j(#"{"tool":"add_file","outcome":"ok","from":"example.com","at":1799900000000}"#), now: Self.now).hasPrefix("Added a file from the web (example.com) · "))
        #expect(ConnectWords.activity(g["recent"].array[1], now: Self.now) == "Added to a note (not allowed) · 2 days ago")
        let t = Self.j(SettingsFixtures.tokens).array
        #expect(ConnectWords.tokenDoes(t[0]) == "Reads and adds to notes, reads tasks in Personal")
        #expect(ConnectWords.tokenDoes(t[1]) == "The app's widgets, share sheet, Shortcuts and Spotlight: reads notes in Personal")
        #expect(ConnectWords.tokenDates(t[1], now: Self.now).hasSuffix("not used yet · never expires"))
        let h = Self.j(SettingsFixtures.webhooks).array[0]
        #expect(ConnectWords.hookSends(h) == "note.created, task.completed in Personal")
        #expect(ConnectWords.hookLast(h, now: Self.now) == "Last attempt 1 day ago: delivered (200)")
        #expect(h["attempts"].array.map(ConnectWords.delivery) == ["200 delivered", "500, Server error"])
        #expect(ConnectWords.isEndpoint("https://example.com/x") && !ConnectWords.isEndpoint("https://") && !ConnectWords.isEndpoint("http://example.com"))
    }

    // MARK: what's sent

    @Test func membersAndGuestsSendTheirChanges() async {
        let sent = await Self.calls { m in
            _ = await m.invite(to: "ws1", email: "a@example.com", choice: "member:view")
            _ = await m.setRole(in: "ws1", of: "u3", name: "Ben", choice: "admin")
            _ = await m.setBillingManager(in: "ws1", of: "u2", name: "Ada", allowed: true)
            await m.makeOwner(of: "ws1", workspace: "Studio", profileId: "u2", name: "Ada")
            await m.makeGuest(in: "ws1", profileId: "u3", name: "Ben")
            _ = await m.setGuestAccess(in: "ws1", of: "g1", name: "Gia", documentId: "d1", title: "Plan", role: "editor")
        }
        #expect(sent.map(\.fn) == ["workspaces.invite", "workspaces.changeRole", "workspaces.setBillingManager", "workspaces.transferOwnership", "workspaces.convertMemberToGuest", "workspaces.setGuestAccess"])
        guard sent.count == 6 else { return }
        #expect(sent[0].args?["role"]?.string == "member" && sent[0].args?["memberAccess"]?.string == "view")
        #expect(sent[1].args?["role"]?.string == "admin" && sent[1].args?["memberAccess"] == nil)
        #expect(sent[2].args?["allowed"] == .bool(true))
        #expect(sent[3].args?["profileId"]?.string == "u2")
        #expect(sent[5].args?["documentId"]?.string == "d1" && sent[5].args?["role"]?.string == "editor")
    }

    @Test func tokensWebhooksAndPlansSendWhatWasChosen() async {
        let sent = await Self.calls { m in
            _ = await m.createToken(name: "Zapier", scopes: ["notes:read"], personal: false, workspaceIds: ["ws1"], days: nil)
            _ = await m.createToken(name: "Backup", scopes: ["notes:read"], personal: true, workspaceIds: [], days: 30)
            _ = await m.createWebhook(url: "https://example.com/x", events: ["note.created", "comment.created"], personal: true, workspaceIds: ["ws1"])
            await m.cancelWorkspacePlan("ws1", plan: "Pro")
            await m.resumeWorkspacePlan("ws1")
        }
        #expect(sent.map(\.fn) == ["apiTokens.create", "apiTokens.create", "webhooks.create", "workspaceBilling.cancel", "workspaceBilling.resume"])
        guard sent.count == 5 else { return }
        #expect(sent[0].args?["expiresInDays"] == .null && sent[0].args?["personal"] == .bool(false))
        #expect(sent[0].args?["workspaceIds"] == .array([.string("ws1")]))
        #expect(sent[1].args?["expiresInDays"] == .number(30))
        #expect(sent[2].args?["events"] == .array([.string("note.created"), .string("comment.created")]))
        // Every event offered is one the server has (convex/webhooks.ts).
        #expect(!ConnectWords.events.map(\.value).contains("task.updated"))
    }

    // MARK: pictures

    @Test func pictures() async throws {
        guard let out = SettingsWindowTests.out else { return }
        _ = FoleviFonts.register()
        try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        for (role, page) in [("owner", "workspace"), ("owner", "members"), ("member", "members"), ("owner", "workspace-guests"), ("owner", "workspace-billing"), ("owner", "workspace-privacy"), (nil, "billing"), (nil, "connected-apps"), (nil, "ai")] as [(String?, String)] {
            for scheme in [ColorScheme.light, .dark] {
                let (window, _, _, frame) = try await SettingsWindowTests.makeWindow(local: false, workspace: role, section: page, size: CGSize(width: 880, height: 1500), scheme: scheme)
                SettingsWindowTests.write(window, to: out.appendingPathComponent("ws-\(page)-\(role ?? "personal")-\(scheme == .dark ? "dark" : "light").png"))
                window.orderOut(nil)
                frame.stop()
            }
        }
        let engine = SettingsFixtureEngine(local: false)
        let frame = FrameModel(client: engine.client())
        defer { frame.stop() }
        await eventually("session") { frame.session.value != nil }
        let model = MacSettingsModel(frame: frame)
        let dialogs: [(String, AnyView)] = [("token", AnyView(NewTokenDialog(model: model))), ("token-made", AnyView(NewTokenDialog(model: model, token: "flv_example_token"))), ("webhook", AnyView(NewWebhookDialog(model: model)))]
        // Longer than a screen, so drawn without the window.
        let long: [(String, AnyView)] = [("usage", AnyView(AiUsageCard(model: model).padding(24).frame(width: 640))), ("apps", AnyView(ConnectedAppsSettings(model: model).padding(24).frame(width: 640)))]
        _ = [model.convex("billing.creditAccounts"), model.convex("billing.aiUsage", ["scope": .object(["kind": .string("personal")])]), model.convex("mcp.listGrants"), model.convex("apiTokens.list"), model.convex("webhooks.list")]
        await eventually("data") { model.convex("webhooks.list").value != nil && model.convex("billing.creditAccounts").value != nil }
        for (name, view) in dialogs + long {
            let host = NSHostingView(rootView: view.environment(\.settingsNative, true).background(MacLook.Colors.window).environment(\.colorScheme, .light))
            host.frame = CGRect(origin: .zero, size: host.fittingSize)
            let w = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            w.isReleasedWhenClosed = false
            w.contentView = host
            w.setFrameOrigin(CGPoint(x: -20000, y: -20000))
            w.orderFrontRegardless()
            try await SettingsWindowTests.settle(host, 3)
            if let image = DnaSnapshotTests.image(host, scale: 2), let data = DnaSnapshotTests.png(image) { try? data.write(to: out.appendingPathComponent("ws-dialog-\(name).png")) }
            w.orderOut(nil)
        }
    }
}
#endif
