// Settings > Privacy and Devices: encryption (SettingsEncryption.swift) on a scripted engine. With
// FOLEVI_SETTINGS_SHOTS=<folder> it also draws the page at each standing and the dialogs, light and dark.
#if os(macOS)
import AppKit
import Foundation
import SwiftUI
import Testing
import FoleviDesign
@testable import FoleviEngine
@testable import FoleviMac

@MainActor
@Suite("Encryption settings", .serialized)
struct EncryptionSettingsTests {
    nonisolated static let off = #"{"foliAi":"off","backgroundAi":false,"searchEverywhere":false,"apps":false,"emailToNote":false,"webClipper":false,"notificationPreviews":false}"#
    nonisolated static let standard = #"{"state":"none","level":"standard","switches":\#(off),"canManage":true,"lockedCount":0,"keyHolders":0,"methods":[],"kinds":[],"devices":[],"progress":null}"#
    nonisolated static let selected = #"""
    {"state":"unlocked","level":"selected","switches":{"foliAi":"ask","backgroundAi":false,"searchEverywhere":true,"apps":false,"emailToNote":false,"webClipper":false,"notificationPreviews":false},"canManage":true,"lockedCount":2,"keyHolders":1,
     "methods":[{"id":"w1","kind":"recoveryKey","label":"Recovery key","createdAt":1799000000000},{"id":"w2","kind":"passphrase","label":"Encryption passphrase","createdAt":1799000000000},{"id":"w3","kind":"device","label":"This Mac","createdAt":1799000000000}],
     "kinds":["recoveryKey","passphrase"],
     "devices":[{"id":"d1","label":"Folevi on this Mac","kind":"app","canUnlock":true,"lastSeenAt":1799990000000,"current":true},{"id":"d2","label":"Safari on iPhone","kind":"browser","canUnlock":true,"lastSeenAt":1790000000000,"current":false}],
     "progress":{"line":"Encrypting your notes: 1,240 of 1,800","details":"Notes: 1,240 of 1,800. History: done. Attachments: done.","fraction":0.69,"paused":false,"failed":2}}
    """#

    static func value(_ json: String) throws -> E2eeSettingsValue { try JSONDecoder().decode(E2eeSettingsValue.self, from: Data(json.utf8)) }

    private func model(_ json: String = Self.selected) async -> (MacSettingsModel, SettingsFixtureEngine) {
        let engine = SettingsFixtureEngine(local: false)
        engine.encryption = SettingsFixtureEngine.json(json)
        let m = MacSettingsModel(frame: FrameModel(client: engine.client()))
        let store = m.encryption("personal")
        await eventually("encryption") { store.value != nil }
        return (m, engine)
    }

    @Test func oneWayGoesOnlyWhenTwoKindsStay() throws {
        var v = try Self.value(Self.selected)
        #expect(!EncryptionSettings.canRemove(v.methods[0], from: v), "two kinds: neither can go")
        v.kinds = [.recoveryKey, .passphrase, .device]
        #expect(EncryptionSettings.canRemove(v.methods[0], from: v))
        v.kinds = [.recoveryKey, .passphrase]
        v.methods.append(E2eeMethodRow(id: "w4", kind: .recoveryKey, label: "", createdAt: 1))
        #expect(EncryptionSettings.canRemove(v.methods[0], from: v), "another of the same kind stays")
    }

    @Test func aDeviceUnseenForTwoWeeksChangesTheKey() throws {
        let d = try Self.value(Self.selected).devices[1]
        let seen = Date(timeIntervalSince1970: d.lastSeenAt / 1000)
        #expect(!EncryptionRemoveDeviceDialog.staleByNow(d, now: seen.addingTimeInterval(13 * 86400)))
        #expect(EncryptionRemoveDeviceDialog.staleByNow(d, now: seen.addingTimeInterval(15 * 86400)))
    }

    @Test func theSavedKeySaysWhatItOpens() {
        let text = EncryptionKeyCard.file("AAAA-BBBB", email: "sam@example.com")
        #expect(text.contains("\nAAAA-BBBB\n"))
        #expect(text.contains("Account: sam@example.com"))
    }

    @Test func oneSubscriptionServesEveryPage() async {
        let (m, engine) = await model()
        defer { m.frame.stop() }
        #expect(m.encryption("personal") === m.encryption("personal"))
        #expect(MacSettingsModel(frame: m.frame).encryption("personal") === m.encryption("personal"))
        #expect(engine.transport.sent.filter { $0["kind"]?.string == "watch" && $0["name"]?.string == "e2ee.settings" }.count == 1)
    }

    @Test func raisingTheLevelNamesTheSpace() async {
        let (m, engine) = await model()
        defer { m.frame.stop() }
        engine.answers["e2ee.level.set"] = SettingsFixtureEngine.json(#"{"status":"ok","message":null}"#)
        #expect(await m.setEncryptionLevel("personal", .full))
        let sent = engine.transport.sent.last { $0["name"]?.string == "e2ee.level.set" }?["args"]
        #expect(sent?["space"]?.string == "personal")
        #expect(sent?["level"]?.string == "full")
    }

    /// Making keys outlasts the ordinary 10-second limit; a recovery key made must reach its screen.
    @Test func slowKeyWorkHasNoTimeLimit() {
        for name in ["e2ee.keys.create", "e2ee.level.set", "e2ee.recoveryKey.create", "e2ee.recoveryKey.confirm", "e2ee.passphrase.set", "e2ee.device.remove"] {
            #expect(EngineClient.longCommands.contains(name), "\(name)")
        }
    }

    /// A big takeout or import goes on for minutes: giving up at 10 seconds showed an error while it still ran.
    @Test func slowSettingsHaveNoTimeLimit() {
        for key in [SettingsRunKey.takeoutImport, .takeoutMake, .libraryKeepHere, .dataImport] { #expect(EngineClient.longSettings.contains(key), "\(key)") }
        #expect(!EngineClient.longSettings.contains(.convexMutation))
    }

    @Test func securityCodeReadsInFourGroups() {
        #expect(MemberCodeDialog.groups("123456789012") == "123 456 789 012")
    }

    @Test func pictures() async throws {
        guard let out = SettingsWindowTests.out else { return }
        _ = FoleviFonts.register()
        try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
        for scheme in [ColorScheme.light, .dark] {
            let look = scheme == .dark ? "dark" : "light"
            for (name, json) in [("standard", Self.standard), ("selected", Self.selected)] {
                let (m, engine) = await model(json)
                engine.answers["e2ee.recoveryKey.create"] = SettingsFixtureEngine.json(#"{"key":"AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH-JJJJ"}"#)
                func shot<V: View>(_ view: V, _ file: String) async throws {
                    try await Self.draw(view, to: out.appendingPathComponent("encryption-\(file)-\(look).png"), scheme)
                }
                try await shot(EncryptionSettings(model: m, workspace: nil).padding(24).frame(width: 620), name)
                if name == "selected" {
                    let v = try Self.value(json)
                    try await shot(EncryptionDevicesCard(model: m).padding(24).frame(width: 620), "devices")
                    try await shot(EncryptionSetupDialog(model: m, space: "personal", workspaceName: nil, level: .selected), "dialog-start")
                    try await shot(EncryptionSetupDialog(model: m, space: "personal", workspaceName: nil, level: .selected, start: .methods), "dialog-methods")
                    try await shot(EncryptionSetupDialog(model: m, space: "personal", workspaceName: nil, level: nil, start: .recovery), "dialog-recovery")
                    try await shot(EncryptionSetupDialog(model: m, space: "personal", workspaceName: nil, level: nil, start: .passphrase), "dialog-passphrase")
                    try await shot(EncryptionLowerDialog(model: m, space: "personal", level: .standard, kinds: [.passphrase, .recoveryKey]), "dialog-lower")
                    try await shot(EncryptionRemoveDeviceDialog(model: m, device: v.devices[1], hasPassphrase: true, hasPasskey: true), "dialog-device")
                    try await shot(EncryptionMeaningDialog(), "dialog-meaning")
                    try await shot(EncryptionSidebarLine(model: m.frame).frame(width: 240), "sidebar-line")
                    try await shot(KeepNotesHereDialog(model: m), "keep-here")
                }
                m.frame.stop()
            }
        }
    }

    /// Off screen, never key: the owner keeps working.
    static func draw<V: View>(_ view: V, to url: URL, _ scheme: ColorScheme) async throws {
        let host = NSHostingView(rootView: view.environment(\.settingsNative, true).environment(\.settingsWindowed, true).background(MacLook.Colors.window).environment(\.colorScheme, scheme))
        host.frame = CGRect(origin: .zero, size: host.fittingSize)
        let w = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
        w.isReleasedWhenClosed = false
        w.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
        w.contentView = host
        w.setFrameOrigin(CGPoint(x: -20000, y: -20000))
        w.orderFrontRegardless()
        try await SettingsWindowTests.settle(host, 3)
        if let image = DnaSnapshotTests.image(host, scale: 2), let data = DnaSnapshotTests.png(image) { try data.write(to: url) }
        w.orderOut(nil)
    }
}
#endif
