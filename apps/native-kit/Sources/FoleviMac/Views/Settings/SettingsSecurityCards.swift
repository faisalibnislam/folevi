// Settings > Security's cards on the Mac, as the web's: Password and Two-step verification (SecuritySection.tsx,
// TwoFactor.tsx), Passkeys, and Sign-in methods (SignInMethods.tsx). The engine's `security.*` commands ask the
// sign-in service. What's typed or shown here (passwords, codes, the authenticator key) lives only in its own
// dialog or field, is cleared once sent, and is never logged or put in a toast.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import CoreImage.CIFilterBuiltins
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine

// MARK: shared

/// Shows a Settings dialog over the window in front; a dialog already showing gives way to it.
@MainActor
func settingsShowDialog<V: View>(@ViewBuilder _ content: () -> V) {
    #if os(macOS)
    // (The window under a sheet, read before that sheet goes: the next step must not hang off a closed one.)
    guard let key = NSApp.keyWindow ?? NSApp.mainWindow else { return }
    let window = key.sheetParent ?? key
    #else
    guard let window = NSApp.keyWindow else { return }
    #endif
    SettingsDialogWindow.show(over: window, content: content)
}

@MainActor
private func closeDialog() { SettingsDialogWindow.closeCurrent() }

/// "3 days ago", "Never" when there's no time.
func settingsRelative(_ ms: Double) -> String {
    RelativeDateTimeFormatter().localizedString(for: Date(timeIntervalSince1970: ms / 1000), relativeTo: Date())
}

func settingsDate(_ ms: Double) -> String { Date(timeIntervalSince1970: ms / 1000).formatted(date: .abbreviated, time: .omitted) }

/// Copies something secret: clipboard managers are asked not to keep it.
@MainActor
private func copySecret(_ text: String) {
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(text, forType: .string)
    #if os(macOS)
    NSPasteboard.general.setString("", forType: .init("org.nspasteboard.ConcealedType"))
    #endif
}

/// A problem under a form; `reserved` keeps its line so a dialog doesn't change height.
struct SettingsProblem: View {
    let text: String?
    var reserved = false
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        if let text {
            SText(text, "row.hint", color: SettingsColor.v("color-danger", scheme)).accessibilityIdentifier("settings.problem")
        } else if reserved {
            SText(" ", "row.hint").accessibilityHidden(true)
        }
    }
}

// MARK: Password

struct PasswordRules {
    static let minLength = 10
    /// Why the new password can't be sent, or nil.
    static func problem(new: String, again: String) -> String? {
        if new.count < minLength { return "Use at least 10 characters for the new password." }
        return new == again ? nil : "The two new passwords don't match."
    }
}

struct PasswordCard: View {
    let model: MacSettingsModel
    @State private var current = ""
    @State private var new = ""
    @State private var again = ""
    @State private var problem: String?
    @State private var busy = false

    var body: some View {
        SettingsCard("Password", description: "Changing your password signs you out on every other device.") {
            VStack(alignment: .leading, spacing: 14) {
                field("Current password", $current, .password)
                field("New password", $new, .newPassword, hint: "At least 10 characters.")
                field("Repeat new password", $again, .newPassword)
                SettingsProblem(text: problem)
                SettingsButtons {
                    SButton("Change password", variant: .primary) { change() }
                        .disabled(busy || current.isEmpty || new.isEmpty || again.isEmpty)
                    SButton("Forgot your current password?", variant: .quiet) {
                        if let url = URL(string: "https://folevi.com/forgot-password") { model.frame.host?.frameOpenExternal(url) }
                    }
                }
            }
            .frame(maxWidth: 448, alignment: .leading)
        }
        .onDisappear { clear() }
    }

    private func field(_ label: String, _ text: Binding<String>, _ type: SettingsSecretKind, hint: String? = nil) -> some View {
        SettingsLabelled(label: label, hint: hint) {
            SettingsField(placeholder: "", text: text, secure: true) { change() }
                .settingsSecret(type)
                .accessibilityLabel(label)
        }
    }

    private func clear() { current = ""; new = ""; again = "" }

    private func change() {
        guard !busy, !current.isEmpty else { return }
        problem = PasswordRules.problem(new: new, again: again)
        guard problem == nil else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                _ = try await model.client.command(.securityChangePassword(current: current, password: new))
                clear()
                model.frame.toast("Password changed. Other devices were signed out.")
            } catch { problem = MacSettingsModel.message(error) }
        }
    }
}

enum SettingsSecretKind { case password, newPassword, oneTimeCode }

extension View {
    /// What a secret field holds, for the system's password filling.
    @ViewBuilder func settingsSecret(_ kind: SettingsSecretKind) -> some View {
        #if os(macOS)
        switch kind {
        case .password: textContentType(.password)
        case .newPassword: textContentType(.newPassword)
        case .oneTimeCode: textContentType(.oneTimeCode)
        }
        #else
        switch kind {
        case .password: textContentType(.password)
        case .newPassword: textContentType(.newPassword)
        case .oneTimeCode: textContentType(.oneTimeCode).keyboardType(.numberPad)
        }
        #endif
    }
}

// MARK: Two-step verification

struct TwoFactorCard: View {
    let model: MacSettingsModel

    var body: some View {
        let on = model.security.value?.twoFactor
        SettingsCard("Two-step verification", description: on == true
            ? "Folevi asks for a code from your authenticator app every time you sign in on a new device."
            : "Optional. When it's on, signing in on a new device needs a code from your authenticator app as well as your password, so a stolen password isn't enough.") {
            VStack(alignment: .leading, spacing: 12) {
                SettingsTerms(rows: [("Status", on == true ? "On (authenticator app)" : on == false ? "Off" : "…", nil)])
                if on == true {
                    SMuted("When you tick “Trust this device for 30 days” while signing in, that browser skips the code for 30 days. Signing out, revoking the session below, or changing your password ends it.")
                    SettingsButtons {
                        SButton("Move to a new authenticator app") { gate(.move) }
                        SButton("Get new backup codes") { gate(.codes) }
                        SButton("Turn off", variant: .danger) { gate(.off) }
                    }
                } else if on == false {
                    SButton("Turn on two-step verification", variant: .primary) { gate(.on) }
                }
            }
        }
    }

    private func gate(_ kind: TwoFactorGate) { settingsShowDialog { TwoFactorPasswordDialog(model: model, gate: kind) } }
}

/// What the password is asked for.
enum TwoFactorGate {
    case on, off, codes, move

    var title: String {
        switch self {
        case .on: "Protect your account"
        case .off: "Turn off two-step verification?"
        case .codes: "New backup codes"
        case .move: "Move to a new authenticator app"
        }
    }

    var text: String {
        switch self {
        case .on: "Turn on two-step verification so a code from your authenticator app is needed as well as your password. First, confirm your password."
        case .off: "Signing in will only need your password. Your authenticator entry and backup codes stop working; you can turn it on again at any time."
        case .codes: "Your old backup codes stop working as soon as new ones are created."
        case .move: "Shows your authenticator key again so you can add Folevi to another app or phone."
        }
    }

    var button: String {
        switch self {
        case .on: "Continue"
        case .off: "Turn off"
        case .codes: "Create new codes"
        case .move: "Show my key"
        }
    }
}

struct TwoFactorPasswordDialog: View {
    let model: MacSettingsModel
    let gate: TwoFactorGate
    @State private var password = ""
    @State private var problem: String?
    @State private var busy = false

    var body: some View {
        SettingsDialogView(title: gate.title, description: gate.text, width: 440, close: closeDialog) {
            VStack(alignment: .leading, spacing: 8) {
                SettingsLabelled(label: "Password") {
                    SettingsField(placeholder: "", text: $password, secure: true) { go() }
                        .settingsSecret(.password)
                        .accessibilityLabel("Password")
                }
                SettingsProblem(text: problem, reserved: true)
            }
        } footer: {
            SButton("Cancel") { closeDialog() }.keyboardShortcut(.cancelAction)
            SButton(gate.button, variant: gate == .off ? .danger : .primary) { go() }.disabled(busy || password.isEmpty)
        }
        .onDisappear { password = "" }
    }

    private func go() {
        guard !busy, !password.isEmpty else { return }
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do {
                switch gate {
                case .on:
                    let e = try await model.client.command(.securityTwoFactorStart(password: password))
                    settingsShowDialog { TwoFactorScanDialog(model: model, uri: e.totpUri, codes: e.codes) }
                case .off:
                    _ = try await model.client.command(.securityTwoFactorOff(password: password))
                    closeDialog()
                    model.frame.toast("Two-step verification is off")
                case .codes:
                    let r = try await model.client.command(.securityBackupCodes(password: password))
                    settingsShowDialog { BackupCodesDialog(model: model, codes: r.codes, setup: false) }
                case .move:
                    let r = try await model.client.command(.securityTotpKey(password: password))
                    settingsShowDialog { TwoFactorScanDialog(model: model, uri: r.totpUri, codes: nil) }
                }
            } catch { problem = MacSettingsModel.message(error) }
        }
    }
}

/// The authenticator key, as a QR code and typed out. With `codes` it's the setup's second step: the app's first
/// code turns two-step verification on.
struct TwoFactorScanDialog: View {
    let model: MacSettingsModel
    let uri: String
    let codes: [String]?
    @State private var code = ""
    @State private var problem: String?
    @State private var busy = false

    var body: some View {
        SettingsDialogView(title: codes == nil ? "Add Folevi to your new authenticator" : "Add Folevi to your authenticator",
                           description: codes == nil ? "Scan the code or enter the key, then check that the codes match." : "Then enter the 6-digit code it shows to confirm.",
                           width: 440, close: closeDialog) {
            VStack(alignment: .leading, spacing: 12) {
                SMuted("Scan with an authenticator app (1Password, Google Authenticator, Authy, Microsoft Authenticator…), or enter this key:")
                HStack(alignment: .center, spacing: 16) {
                    if let qr = TotpKey.qr(uri) {
                        Image(decorative: qr, scale: 1).interpolation(.none).resizable()
                            .frame(width: 148, height: 148)
                            .padding(10)
                            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(.white))
                            .accessibilityElement()
                            .accessibilityLabel("QR code for your authenticator app")
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        Text(TotpKey.grouped(uri)).font(.system(size: 13, design: .monospaced)).textSelection(.enabled)
                            .fixedSize(horizontal: false, vertical: true)
                            .privacySensitive()
                        SText("Time-based, 6 digits, every 30 seconds.", "row.hint")
                        SButton("Copy key", icon: .copy, size: .sm) {
                            copySecret(TotpKey.secret(uri))
                            model.frame.toast("Key copied")
                        }
                    }
                }
                if codes != nil {
                    SettingsLabelled(label: "6-digit code") {
                        SettingsField(placeholder: "", text: $code) { confirm() }
                            .settingsSecret(.oneTimeCode)
                            .accessibilityLabel("6-digit code")
                            .frame(maxWidth: 160)
                    }
                    SettingsProblem(text: problem, reserved: true)
                }
            }
        } footer: {
            if codes != nil {
                SButton("Cancel") { closeDialog() }.keyboardShortcut(.cancelAction)
                SButton("Confirm", variant: .primary) { confirm() }.disabled(busy)
            } else {
                SButton("Done", variant: .primary) { closeDialog() }.keyboardShortcut(.defaultAction)
            }
        }
    }

    private func confirm() {
        let digits = code.filter(\.isNumber)
        guard digits.count == 6 else { problem = "Enter all 6 digits."; return }
        guard !busy, let codes else { return }
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do {
                _ = try await model.client.command(.securityTwoFactorConfirm(code: digits))
                settingsShowDialog { BackupCodesDialog(model: model, codes: codes, setup: true) }
            } catch {
                code = ""
                problem = MacSettingsModel.message(error)
            }
        }
    }
}

/// The backup codes, shown once: Done waits until they're said to be saved.
struct BackupCodesDialog: View {
    let model: MacSettingsModel
    let codes: [String]
    /// The last step of turning two-step verification on; else new codes for an account that has it.
    let setup: Bool
    @State private var saved = false

    static func file(_ codes: [String]) -> String {
        "Folevi backup codes\nEach code works once. Keep them somewhere safe.\n\n\(codes.joined(separator: "\n"))\n"
    }

    var body: some View {
        // (No Escape and no Cancel: closing this loses the codes.)
        SettingsDialogView(title: setup ? "Save your backup codes" : "Save your new backup codes",
                           description: setup ? "If you lose your phone, a backup code gets you in. You'll only see these once." : "Each code works once. You'll only see these now.",
                           width: 440, close: closeDialog) {
            VStack(alignment: .leading, spacing: 12) {
                LazyVGrid(columns: [GridItem(.flexible(), alignment: .leading), GridItem(.flexible(), alignment: .leading)], alignment: .leading, spacing: 8) {
                    ForEach(codes, id: \.self) { Text($0).font(.system(size: 13, design: .monospaced)).textSelection(.enabled) }
                }
                .privacySensitive()
                SettingsButtons {
                    SButton("Copy", icon: .copy) {
                        copySecret(Self.file(codes))
                        model.frame.toast("Codes copied")
                    }
                    SButton("Download", icon: .download) { download() }
                }
                SCheckbox("I saved these codes somewhere safe. Each one works once, and they're the only way in if I lose my authenticator app.", isOn: $saved)
            }
        } footer: {
            SButton("Done", variant: .primary) {
                closeDialog()
                model.frame.toast(setup ? "Two-step verification is on" : "New backup codes saved")
            }
            .disabled(!saved)
            .background {
                // Takes Escape, which would close the sheet and lose the codes.
                Button("") {}.keyboardShortcut(.cancelAction).opacity(0).accessibilityHidden(true)
            }
        }
    }

    private func download() {
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.plainText]
        panel.nameFieldStringValue = "folevi-backup-codes.txt"
        panel.choose { response in
            guard response == .OK, let url = panel.url else { return }
            do { try Data(Self.file(codes).utf8).write(to: url, options: .atomic) } catch {
                model.frame.toast("The codes couldn't be saved there. Try another folder.", tone: .error)
            }
        }
    }
}

/// The authenticator key in an otpauth:// address, and its QR code, drawn on this device.
enum TotpKey {
    static func secret(_ uri: String) -> String {
        URLComponents(string: uri)?.queryItems?.first { $0.name.lowercased() == "secret" }?.value ?? ""
    }

    /// "ABCD EFGH IJKL".
    static func grouped(_ uri: String) -> String {
        let s = Array(secret(uri))
        return stride(from: 0, to: s.count, by: 4).map { String(s[$0..<min($0 + 4, s.count)]) }.joined(separator: " ")
    }

    static func qr(_ uri: String) -> CGImage? {
        guard !uri.isEmpty else { return nil }
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(uri.utf8)
        filter.correctionLevel = "M"
        guard let image = filter.outputImage else { return nil }
        return CIContext(options: [.cacheIntermediates: false]).createCGImage(image, from: image.extent)
    }
}

// MARK: Passkeys

struct PasskeysCard: View {
    let model: MacSettingsModel

    var body: some View {
        SettingsCard("Passkeys", description: "Sign in with your fingerprint, face or screen lock instead of typing your password. A passkey only works on Folevi, so it can't be phished or reused.") {
            VStack(alignment: .leading, spacing: 12) {
                if let keys = model.security.value?.passkeys, !keys.isEmpty {
                    SettingsDivided(keys, gap: 10, line: "row") { k in
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: 0) {
                                SText(k.name, "row.label")
                                SText(Self.facts(k), "row.hint")
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            SButton("Rename", size: .sm) { settingsShowDialog { RenamePasskeyDialog(model: model, passkey: k) } }
                                .accessibilityLabel("Rename \(k.name)")
                            SButton("Remove", variant: .danger, size: .sm) { remove(k) }
                                .accessibilityLabel("Remove \(k.name)")
                        }
                    }
                } else {
                    SMuted("No passkeys yet")
                }
                #if os(macOS)
                SMuted("The Mac app can't use passkeys yet. Add one in your browser and sign in there with it.")
                #endif
                SButton("Open Security in your browser", icon: .externalLink) {
                    if let url = URL(string: "https://folevi.com/settings/security") { model.frame.host?.frameOpenExternal(url) }
                }
            }
        }
    }

    static func facts(_ k: PasskeyRow) -> String {
        var s = k.createdAt.map { "Added \(settingsDate($0))" } ?? "Added earlier"
        if let b = k.backedUp { s += b ? " · syncs across your devices" : " · on one device" }
        return s + (k.lastUsedAt.map { " · Last used \(settingsRelative($0))" } ?? " · Not used yet")
    }

    private func remove(_ k: PasskeyRow) {
        settingsConfirm("Remove this passkey?", message: "“\(k.name)” stops working for Folevi right away. You can also delete it from your device or password manager.", confirm: "Remove", in: NSApp.keyWindow) {
            Task { await model.perform(.securityRemovePasskey(id: k.id), done: "Passkey removed") }
        }
    }
}

struct RenamePasskeyDialog: View {
    let model: MacSettingsModel
    let passkey: PasskeyRow
    @State private var name: String
    @State private var busy = false

    init(model: MacSettingsModel, passkey: PasskeyRow) {
        self.model = model
        self.passkey = passkey
        _name = State(initialValue: passkey.name)
    }

    var body: some View {
        SettingsDialogView(title: "Rename passkey", description: nil, width: 400, close: closeDialog) {
            SettingsLabelled(label: "Name") { SettingsField(placeholder: "", text: $name) { save() }.accessibilityLabel("Name") }
        } footer: {
            SButton("Cancel") { closeDialog() }.keyboardShortcut(.cancelAction)
            SButton("Save", variant: .primary) { save() }.disabled(busy || trimmed.isEmpty)
        }
    }

    private var trimmed: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func save() {
        guard !busy, !trimmed.isEmpty else { return }
        busy = true
        Task {
            if await model.perform(.securityRenamePasskey(id: passkey.id, name: trimmed), done: "Passkey renamed") != nil { closeDialog() }
            busy = false
        }
    }
}

// MARK: Sign-in methods

struct SignInMethodsCard: View {
    let model: MacSettingsModel

    var body: some View {
        let s = model.security.value
        SettingsCard("Sign-in methods", description: "Sign in with Apple or Google instead of your password. You can use any address there, including Apple's Hide My Email.") {
            VStack(alignment: .leading, spacing: 12) {
                if let rows = s?.methodRows, !rows.isEmpty {
                    SettingsDivided(rows, gap: 10, line: "row") { m in
                        let name = SecuritySettingsView.methodName(m.id)
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: 0) {
                                SText(name, "row.label")
                                SText(m.linked ? m.linkedAt.map { "Linked \(settingsDate($0))" } ?? "Linked" : "Not linked", "row.hint")
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            if m.linked, let method = UnlinkMethodArgs.Method(rawValue: m.id) {
                                SButton("Remove", variant: .danger, size: .sm) { remove(method, name) }.accessibilityLabel("Remove \(name)")
                            }
                        }
                    }
                    if rows.contains(where: { !$0.linked }) { SMuted("To link one, open Settings > Security in your browser.") }
                } else {
                    SettingsTerms(rows: [("Sign-in methods", (s?.methods ?? []).map(SecuritySettingsView.methodName).joined(separator: ", "), nil)])
                }
            }
        }
    }

    private func remove(_ method: UnlinkMethodArgs.Method, _ name: String) {
        settingsConfirm("Remove \(name)?", message: "You won't be able to sign in with \(name) until you link it again. Your notes stay as they are.", confirm: "Remove", in: NSApp.keyWindow) {
            Task {
                do {
                    _ = try await model.client.command(.securityUnlinkMethod(method: method))
                    model.frame.toast("\(name) removed")
                } catch EngineFailure.engine(let e) where e.code == "session_not_fresh" {
                    settingsConfirm("Sign in again to remove it", message: "For your security, removing a way to sign in needs a sign-in from the last 10 minutes. Sign in again, then come back here.", confirm: "Sign in again", destructive: false, in: NSApp.keyWindow) {
                        model.frame.host?.frameSignOut(place: model.client.place)
                    }
                } catch { model.frame.toast(MacSettingsModel.message(error), tone: .error) }
            }
        }
    }
}

extension SignInMethodRow: Identifiable {}
#endif
