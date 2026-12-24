// Settings' cards that came over from the web in docs/MAC_WEB_PARITY.md "Settings: yours": Security, Email to
// Folevi, Digest and Routines, Export, support, Touch ID. With FOLEVI_YOURS_SHOTS=<folder> it also draws each page
// whole and each dialog, light and dark, offscreen.
#if os(macOS)
import AppKit
import SwiftUI
import Testing
import FoleviDesign
import FoleviEngine
import FoleviScreens
@testable import FoleviMac

@MainActor
@Suite("Settings: yours", .serialized)
struct SettingsYoursTests {
    private func model(_ engine: SettingsFixtureEngine) async -> MacSettingsModel {
        let frame = FrameModel(client: engine.client())
        await eventually("session") { frame.session.value != nil }
        return MacSettingsModel(frame: frame)
    }

    @Test func passwordRules() {
        #expect(PasswordRules.problem(new: "short", again: "short") == "Use at least 10 characters for the new password.")
        #expect(PasswordRules.problem(new: "lantern orchard", again: "lantern orchid") == "The two new passwords don't match.")
        #expect(PasswordRules.problem(new: "lantern orchard", again: "lantern orchard") == nil)
    }

    @Test func theAuthenticatorKeyAndItsCode() throws {
        let uri = "otpauth://totp/Folevi:sam%40example.com?secret=ABCDEFGHIJKLMNOPQR&issuer=Folevi"
        #expect(TotpKey.grouped(uri) == "ABCD EFGH IJKL MNOP QR")
        #expect(TotpKey.grouped("not an address") == "")
        // The QR code reads back as the same address.
        let qr = try #require(TotpKey.qr(uri))
        let big = try #require(CGContext(data: nil, width: 600, height: 600, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        big.setFillColor(.white)
        big.fill(CGRect(x: 0, y: 0, width: 600, height: 600))
        big.interpolationQuality = .none
        big.draw(qr, in: CGRect(x: 60, y: 60, width: 480, height: 480))
        let image = CIImage(cgImage: try #require(big.makeImage()))
        let found = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: nil)?.features(in: image).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
        #expect(found == [uri])
    }

    @Test func backupCodesFileMatchesTheWeb() {
        #expect(BackupCodesDialog.file(["aaaa-1111", "bbbb-2222"]) == "Folevi backup codes\nEach code works once. Keep them somewhere safe.\n\naaaa-1111\nbbbb-2222\n")
    }

    @Test func passkeyAndDeviceFacts() {
        let now = Date().timeIntervalSince1970 * 1000
        #expect(PasskeysCard.facts(PasskeyRow(id: "p", name: "Mac", createdAt: nil, lastUsedAt: nil)) == "Added earlier · Not used yet")
        #expect(PasskeysCard.facts(PasskeyRow(id: "p", name: "Mac", createdAt: now, lastUsedAt: nil, backedUp: true)).hasSuffix(" · syncs across your devices · Not used yet"))
        #expect(DevicesSettingsView.facts(SessionRow(id: "s", label: "Safari", client: "iPhone", current: false, lastSeenAt: now)).hasPrefix("iPhone · active "))
    }

    @Test func schedulesSayWhenAndHowMuch() {
        #expect(SettingsSchedule.days.map(\.value) == ["1", "2", "3", "4", "5", "6", "0"], "Monday first")
        let eight = SettingsSchedule.hour(8, locale: Locale(identifier: "en_GB")), evening = SettingsSchedule.hour(20, locale: Locale(identifier: "en_GB"))
        #expect(eight.hasSuffix("8:00") && evening == "20:00", "the hour itself, whatever this Mac's time zone: \(eight), \(evening)")
        #expect(SettingsSchedule.hours.count == 24)
        #expect(SettingsSchedule.next(nil, zone: "Asia/Dhaka") == "Not scheduled yet.")
        #expect(SettingsSchedule.next(1_800_100_000_000, zone: "Asia/Dhaka").hasSuffix("(Asia/Dhaka)."))
        let r = J(SettingsFixtureEngine.json(#"{"monthlyCap":30,"estimate":{"perRun":1,"perMonth":31}}"#))
        #expect(AiRoutinesCard.estimate(r) == "About 1 credit a run, up to 31 a month. Capped at 30 a month.")
        #expect(SettingsPlaces.scope("personal")["kind"]?.string == "personal")
        #expect(SettingsPlaces.scope("ws1")["workspaceId"]?.string == "ws1")
    }

    @Test func emailSummaryCounts() {
        #expect(EmailNotesCard.summary(J(SettingsFixtureEngine.json(#"{"count":0,"rejectedCount":0}"#))) == "No email has arrived yet.")
        #expect(EmailNotesCard.summary(J(SettingsFixtureEngine.json(#"{"count":1,"rejectedCount":1}"#))) == "1 note so far. 1 email from other senders ignored.")
    }

    @Test func supportRules() {
        #expect(SupportRules.problem(name: " ", topic: "other", message: "A long enough message") == "Enter your name.")
        #expect(SupportRules.problem(name: "Sam", topic: "", message: "A long enough message") == "Choose a topic.")
        #expect(SupportRules.problem(name: "Sam", topic: "other", message: "Help") == "Tell us a little more (at least a sentence).")
        #expect(SupportRules.problem(name: "Sam", topic: "other", message: String(repeating: "a", count: 5001)) == "Keep your message under 5000 characters.")
        #expect(SupportRules.problem(name: "Sam", topic: "other", message: "Sync stopped on my iPad") == nil)
        #expect([0, 1, 2].map(SupportRules.replies) == ["No reply yet", "1 reply", "2 replies"])
        #expect(["open", "pending", "closed"].map(SupportRules.status) == ["Open", "Replied", "Closed"])
    }

    @Test func requestsDecode() async {
        let m = await model(SettingsFixtureEngine(local: false))
        defer { m.frame.stop() }
        let store = m.convex("support.myRequests")
        await eventually("requests") { store.value != nil }
        let list = store.data([SupportRequestsList.Request].self)
        #expect(list?.first?.number == 1042)
        #expect(list?.first?.replies == 1)
    }

    /// A page that asks again for the same thing gets the store it has: the arguments were compared by a dictionary's
    /// description, whose order changes from one dictionary to the next.
    @Test func theSameQueryIsTheSameStore() async {
        let m = await model(SettingsFixtureEngine(local: false))
        defer { m.frame.stop() }
        let args: [String: JSONValue] = ["workspaceId": .string("ws_airly"), "from": .number(1), "to": .number(2), "kind": .string("all")]
        let first = m.convex("ai.usage", args)
        for _ in 0..<200 {
            var again: [String: JSONValue] = [:]
            for (k, v) in args.shuffled() { again[k] = v }
            #expect(m.convex("ai.usage", again) === first)
        }
        #expect(m.convex("ai.usage", ["workspaceId": .string("ws_airly")]) !== first)
    }

    @Test func onlyFolevisOwnPeopleSeeTheAdminConsole() async {
        for admin in [false, true] {
            let engine = SettingsFixtureEngine(local: false)
            engine.admin = admin
            let m = await model(engine)
            _ = m.isAdmin
            await eventually("me") { m.convex("users.me").value != nil }
            #expect(m.isAdmin == admin)
            #expect(MacSettingsCategories.groups(m).last?.items.contains { $0.id == MacSettingsCategories.admin && $0.action } == admin)
            m.frame.stop()
        }
    }

    /// A refused password's error is the engine's words, and what was typed is in no toast.
    @Test func secretsStayOutOfToasts() async {
        let engine = SettingsFixtureEngine(local: false)
        engine.refusals["security.changePassword"] = EngineError(code: "failed", message: "That password isn't right.")
        let m = await model(engine)
        defer { m.frame.stop() }
        do {
            _ = try await m.client.command(.securityChangePassword(current: "lantern orchard", password: "orchard lantern"))
            Issue.record("the refusal was lost")
        } catch { #expect(MacSettingsModel.message(error) == "That password isn't right.") }
        #expect(engine.transport.sent.contains { $0["name"]?.string == "security.changePassword" && $0["args"]?["current"]?.string == "lantern orchard" })
    }

    // MARK: pictures

    static let out = ProcessInfo.processInfo.environment["FOLEVI_YOURS_SHOTS"].map { URL(fileURLWithPath: $0) }

    @Test func pictures() async throws {
        guard let out = Self.out else { return }
        _ = FoleviFonts.register()
        try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        let m = await model(SettingsFixtureEngine(local: false))
        defer { m.frame.stop() }
        m.frame.touchId = TouchIdHook(status: { (true, true) }, turnOn: { true })
        let uri = "otpauth://totp/Folevi:sam%40example.com?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567&issuer=Folevi"
        let codes = (0..<10).map { "k7qm\($0)-2rtx\($0)" }
        let dialogs: [(String, AnyView)] = [
            ("gate", AnyView(TwoFactorPasswordDialog(model: m, gate: .on))),
            ("scan", AnyView(TwoFactorScanDialog(model: m, uri: uri, codes: codes))),
            ("codes", AnyView(BackupCodesDialog(model: m, codes: codes, setup: true))),
            ("support", AnyView(SupportFormDialog(frame: m.frame))),
            ("sent", AnyView(SupportSentDialog(number: 1043, email: "sam@example.com"))),
        ]
        let pages: [(String, AnyView)] = [
            ("account", AnyView(AccountSettingsView(model: m))), ("ai", AnyView(AccountAiSettings(model: m))),
            ("notifications", AnyView(NotificationSettingsView(model: m))), ("security", AnyView(SecuritySettingsView(model: m))),
            ("devices", AnyView(DevicesSettingsView(model: m))), ("sync", AnyView(SyncSettingsView(model: m))),
            ("touchid", AnyView(TouchIdCard(model: m))),
        ]
        for scheme in [ColorScheme.light, .dark] {
            for (name, v) in pages.map({ ($0.0, AnyView($0.1.frame(width: 600).padding(20))) }) + dialogs.map({ ("dialog-\($0.0)", $0.1) }) + [("help", AnyView(HelpScreen(model: m.frame).frame(width: 900, height: 900)))] {
                try await Self.draw(v, scheme, to: out.appendingPathComponent("\(name)-\(scheme == .dark ? "dark" : "light").png"))
            }
        }
    }

    static func draw(_ v: AnyView, _ scheme: ColorScheme, to url: URL) async throws {
        let host = NSHostingView(rootView: v.environment(\.settingsNative, true).environment(\.settingsWindowed, true).controlSize(MacLook.controlSize)
            .background(MacLook.Colors.window).environment(\.colorScheme, scheme))
        let w = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 10, height: 10), styleMask: [.borderless], backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false
        w.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
        w.contentView = host
        w.setFrameOrigin(CGPoint(x: -20000, y: -20000))
        w.orderFrontRegardless()
        try await SettingsWindowTests.settle(host, 4)
        w.setContentSize(host.fittingSize)
        try await SettingsWindowTests.settle(host, 3)
        if let image = DnaSnapshotTests.image(host, scale: 1), let data = DnaSnapshotTests.png(image) { try data.write(to: url) }
        w.orderOut(nil)
    }
}
#endif
