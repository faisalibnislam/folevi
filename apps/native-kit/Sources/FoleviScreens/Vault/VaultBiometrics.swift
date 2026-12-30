// Face ID or Touch ID to open the Vault on this device, for the iPhone, the iPad and the Mac.
import Foundation
import LocalAuthentication
import Security
import SwiftUI
import FoleviDesign
import FoleviEngine
#if canImport(UIKit)
import UIKit
#endif

/// The passcode kept in this device's Keychain, readable only after Face ID or Touch ID with the faces or fingers
/// enrolled when it was turned on (`biometryCurrentSet`), never synced or backed up
/// (`WhenPasscodeSetThisDeviceOnly`). Offered once after a passcode unlock; off in the Vault's Settings. The Vault still
/// locks itself after its idle minutes; this only stands in for typing the passcode.
///
/// On the Mac the item is in the data protection Keychain, the only one with `biometryCurrentSet`; it needs the app's
/// Keychain group, so a build without it (unsigned, tests) can't keep a passcode and `turnOn` answers false.
@MainActor
public enum VaultBiometrics {
    #if os(macOS)
    private static let service = "com.folevi.mac.vault-unlock"
    #else
    private static let service = "com.folevi.ios.vault-unlock"
    #endif

    /// Tests stand in for the sensor and the Keychain.
    public struct Stub {
        public var available: Bool
        public var kept: [String: String]
        /// What Face ID or Touch ID answers: true opens the kept passcode, false is a cancel.
        public var matches: Bool
        public init(available: Bool = true, kept: [String: String] = [:], matches: Bool = true) {
            self.available = available
            self.kept = kept
            self.matches = matches
        }
    }
    public static var stub: Stub?

    private static var type: LABiometryType {
        let c = LAContext()
        _ = c.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        return c.biometryType
    }

    public static var available: Bool { stub?.available ?? LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) }

    public static var name: String {
        #if os(macOS)
        return "Touch ID"
        #else
        switch type {
        case .touchID: return "Touch ID"
        case .opticID: return "Optic ID"
        default: return "Face ID"
        }
        #endif
    }

    /// (The web's icons have no face or fingerprint: the keyhole lock.)
    public static var icon: WebIcon { .lockKeyhole }

    public static var device: String {
        #if os(macOS)
        return "Mac"
        #else
        return UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
        #endif
    }

    private static func query(_ vaultId: String) -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: vaultId]
        #if os(macOS)
        q[kSecUseDataProtectionKeychain as String] = true
        #endif
        return q
    }

    /// Whether a passcode is kept for this Vault (asked without Face ID: the item's existence only).
    public static func isOn(vaultId: String) -> Bool {
        guard !vaultId.isEmpty, available else { return false }
        if let stub { return stub.kept[vaultId] != nil }
        let context = LAContext()
        context.interactionNotAllowed = true
        var q = query(vaultId)
        q[kSecUseAuthenticationContext as String] = context
        let status = SecItemCopyMatching(q as CFDictionary, nil)
        return status == errSecSuccess || status == errSecInteractionNotAllowed
    }

    private static func declinedKey(_ vaultId: String) -> String { "folevi.vault.biometrics.declined.\(vaultId)" }

    public static func shouldOffer(vaultId: String) -> Bool { available && !UserDefaults.standard.bool(forKey: declinedKey(vaultId)) }

    public static func decline(vaultId: String) { UserDefaults.standard.set(true, forKey: declinedKey(vaultId)) }

    /// Keeps `passcode` behind Face ID or Touch ID (replacing one kept before). False if the device refused.
    public static func turnOn(vaultId: String, passcode: String) async -> Bool {
        if stub != nil {
            stub?.kept[vaultId] = passcode
            return true
        }
        guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, nil) else { return false }
        SecItemDelete(query(vaultId) as CFDictionary)
        var add = query(vaultId)
        add[kSecAttrAccessControl as String] = access
        add[kSecValueData as String] = Data(passcode.utf8)
        let ok = SecItemAdd(add as CFDictionary, nil) == errSecSuccess
        if ok { UserDefaults.standard.removeObject(forKey: declinedKey(vaultId)) }
        return ok
    }

    public static func turnOff(vaultId: String) {
        if stub != nil {
            stub?.kept[vaultId] = nil
            return
        }
        SecItemDelete(query(vaultId) as CFDictionary)
    }

    /// The kept passcode, after Face ID or Touch ID; nil when cancelled, failed or not kept.
    public static func passcode(vaultId: String) async -> String? {
        if let stub { return stub.matches ? stub.kept[vaultId] : nil }
        let context = LAContext()
        context.localizedCancelTitle = "Use Passcode"
        #if os(macOS)
        // ("Folevi is trying to open the Vault.")
        context.localizedReason = "open the Vault"
        #else
        context.localizedReason = "Open the Vault"
        #endif
        var q = query(vaultId)
        q[kSecReturnData as String] = true
        q[kSecUseAuthenticationContext as String] = context
        let request = q
        return await withCheckedContinuation { done in
            DispatchQueue.global(qos: .userInitiated).async {
                var out: CFTypeRef?
                let status = SecItemCopyMatching(request as CFDictionary, &out)
                done.resume(returning: status == errSecSuccess ? (out as? Data).flatMap { String(data: $0, encoding: .utf8) } : nil)
            }
        }
    }
}

/// The Vault just opened by passcode on a device whose Face ID or Touch ID could do it next time.
public struct BiometricsOffer: Sendable {
    public let vaultId: String
    let passcode: String
}

extension VaultModel {
    /// Opens the Vault with the passcode kept behind Face ID or Touch ID. Nil when it opened, or the person cancelled
    /// (they type the passcode instead); otherwise what to say.
    public func unlockWithBiometrics(vaultId: String, started: () -> Void = {}) async -> String? {
        guard let kept = await VaultBiometrics.passcode(vaultId: vaultId) else { return nil }
        started()
        do {
            let r = try await client.command(.vaultUnlock(vaultId: vaultId, passcode: kept))
            if r.status == "wrong" || r.status == "oldPasscode" {
                // The passcode changed on another device: it can't open the Vault any more.
                VaultBiometrics.turnOff(vaultId: vaultId)
                return "\(VaultBiometrics.name) is off for this Vault: its passcode changed. Unlock with the passcode to turn it on again."
            }
            return r.status == "ok" ? nil : r.message
        } catch { return Self.message(error) }
    }

    /// The Vault just opened with `passcode`: the kept one follows it, or Face ID or Touch ID is offered (once).
    public func opened(vaultId: String, passcode: String) async {
        if VaultBiometrics.isOn(vaultId: vaultId) {
            _ = await VaultBiometrics.turnOn(vaultId: vaultId, passcode: passcode)
        } else if VaultBiometrics.shouldOffer(vaultId: vaultId) {
            biometricsOffer = BiometricsOffer(vaultId: vaultId, passcode: passcode)
        }
    }

    /// The offer's answer.
    public func answer(_ offer: BiometricsOffer, _ yes: Bool) {
        biometricsOffer = nil
        guard yes else { return VaultBiometrics.decline(vaultId: offer.vaultId) }
        Task { @MainActor in
            if await VaultBiometrics.turnOn(vaultId: offer.vaultId, passcode: offer.passcode) {
                biometricsOn = true
                toast("\(VaultBiometrics.name) opens the Vault on this \(VaultBiometrics.device) now.", tone: .success)
            } else {
                toast("\(VaultBiometrics.name) couldn't be turned on for the Vault on this \(VaultBiometrics.device).", tone: .error)
            }
        }
    }
}

extension View {
    /// Asks, once, whether Face ID or Touch ID should open the Vault from now on (the iPhone's, iPad's and Mac's Vault).
    public func vaultBiometricsOffer(_ model: VaultModel) -> some View {
        alert(
            "Open the Vault with \(VaultBiometrics.name)?",
            isPresented: Binding(get: { model.biometricsOffer != nil }, set: { if !$0 { model.biometricsOffer = nil } }),
            presenting: model.biometricsOffer
        ) { offer in
            Button("Use \(VaultBiometrics.name)") { model.answer(offer, true) }
                #if os(macOS)
                .keyboardShortcut(.defaultAction)
                #endif
            Button("Not now", role: .cancel) { model.answer(offer, false) }
        } message: { _ in
            Text("This \(VaultBiometrics.device) asks for \(VaultBiometrics.name) instead of your passcode to open the Vault. You can turn it off in the Vault's Settings.")
        }
    }
}
