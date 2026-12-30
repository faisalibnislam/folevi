// Touch ID and Face ID opening the Vault (FoleviScreens/Vault/VaultBiometrics.swift), on the demo engine with a stand-in
// for the sensor and the Keychain: offered once after a passcode unlock, opens without typing, a cancel leaves the
// passcode, and a passcode changed on another device turns it off instead of failing for ever.
#if os(macOS)
import Foundation
import Testing
import FoleviEngine
@testable import FoleviMac
@testable import FoleviScreens

@Suite("Vault biometrics", .serialized) @MainActor
struct VaultBiometricsTests {
    private static let id = "01JVAULT000000000000000001"
    private static let declined = "folevi.vault.biometrics.declined.\(id)"

    private func demo(_ stub: VaultBiometrics.Stub) -> (DemoEngine, VaultModel) {
        UserDefaults.standard.removeObject(forKey: Self.declined)
        VaultBiometrics.stub = stub
        let d = DemoEngine()
        d.vaultState = .locked
        return (d, VaultModel(client: d.client(), feedback: ScreenFeedback(toast: { _ in }), section: nil))
    }

    private func done() {
        VaultBiometrics.stub = nil
        UserDefaults.standard.removeObject(forKey: Self.declined)
    }

    @Test func offeredOnceThenOpensWithoutTyping() async throws {
        defer { done() }
        let (d, model) = demo(.init())
        #expect(!VaultBiometrics.isOn(vaultId: Self.id))
        await model.opened(vaultId: Self.id, passcode: "246810")
        let offer = try #require(model.biometricsOffer)
        model.answer(offer, true)
        for _ in 0..<50 where !VaultBiometrics.isOn(vaultId: Self.id) { try await Task.sleep(for: .milliseconds(10)) }
        #expect(VaultBiometrics.isOn(vaultId: Self.id))
        #expect(model.biometricsOffer == nil)
        #expect(await model.unlockWithBiometrics(vaultId: Self.id) == nil)
        #expect(d.vaultState == .open)
        #expect(d.vaultUnlocks == ["246810"])
        // On already: nothing is offered, and a new passcode is what it keeps from now on.
        await model.opened(vaultId: Self.id, passcode: "13571357")
        #expect(model.biometricsOffer == nil)
        #expect(await VaultBiometrics.passcode(vaultId: Self.id) == "13571357")
    }

    @Test func notNowIsRemembered() async throws {
        defer { done() }
        let (_, model) = demo(.init())
        await model.opened(vaultId: Self.id, passcode: "246810")
        model.answer(try #require(model.biometricsOffer), false)
        #expect(!VaultBiometrics.isOn(vaultId: Self.id))
        await model.opened(vaultId: Self.id, passcode: "246810")
        #expect(model.biometricsOffer == nil)
    }

    @Test func aCancelLeavesThePasscode() async {
        defer { done() }
        let (d, model) = demo(.init(kept: [Self.id: "246810"], matches: false))
        #expect(await model.unlockWithBiometrics(vaultId: Self.id) == nil)
        #expect(d.vaultState == .locked)
        #expect(d.vaultUnlocks.isEmpty)
        #expect(VaultBiometrics.isOn(vaultId: Self.id))
    }

    @Test func aPasscodeChangedElsewhereTurnsItOff() async {
        defer { done() }
        let (d, model) = demo(.init(kept: [Self.id: "111111"]))
        let said = await model.unlockWithBiometrics(vaultId: Self.id)
        #expect(said == "Touch ID is off for this Vault: its passcode changed. Unlock with the passcode to turn it on again.")
        #expect(!VaultBiometrics.isOn(vaultId: Self.id))
        #expect(d.vaultState == .locked)
    }

    @Test func nothingWithoutTheSensor() async {
        defer { done() }
        let (_, model) = demo(.init(available: false))
        await model.opened(vaultId: Self.id, passcode: "246810")
        #expect(model.biometricsOffer == nil)
        #expect(!VaultBiometrics.isOn(vaultId: Self.id))
    }
}
#endif
