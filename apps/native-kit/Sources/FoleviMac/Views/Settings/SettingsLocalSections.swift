// Settings' sections a library has (local mode), drawn as the web's: Library (views/settings/LibrarySection.tsx),
// AI on the device (LocalAiSection.tsx, AiMemory.tsx), Appearance (AppearanceSection.tsx), Desktop app
// (DesktopSection.tsx). Their words come from the engine (viewsSettings.ts), as the web words them.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

// MARK: shapes from settings.query

struct LibraryData: Decodable {
    struct Connection: Decodable {
        var provider: String, name: String, state: String, text: String, account: String, offline: String?, connectLabel: String, canConnect: Bool, canSignOut: Bool, signInWait: String
    }
    struct Choice: Decodable, Identifiable { var kind: String, title: String, detail: String; var id: String { kind } }
    struct Place: Decodable {
        var kind: String, path: String, status: String, problem: String?, canSync: Bool, canMove: Bool, connection: Connection?, moveChoices: [Choice]
    }
    struct Device: Decodable, Identifiable { var id: String, phone: Bool, name: String, here: String?, detail: String, when: String }
    struct HealthItem: Decodable, Identifiable { var path: String, title: String?, since: String, detail: String?; var id: String { path } }
    struct HealthGroup: Decodable, Identifiable { var key: String, title: String, icon: String, why: String, count: Int, items: [HealthItem], more: String?; var id: String { key } }
    struct Health: Decodable { var description: String, clean: Bool, groups: [HealthGroup] }
    struct Passphrase: Decodable { var encrypted: Bool, description: String, min: Int }
    struct LockChoice: Decodable { var value: Int, label: String }
    struct Lock: Decodable { var on: Bool, unavailable: Bool, label: String, description: String, after: Int, afterLabel: String, choices: [LockChoice] }
    struct Ai: Decodable { var description: String, keysWhere: String }
    struct Forget: Decodable { var title: String, description: String, button: String, dialogTitle: String, dialogDescription: String }
    var local: Bool
    var place: Place
    var devices: [Device]?
    var health: Health?
    var passphrase: Passphrase?
    var lock: Lock?
    var ai: Ai
    var forget: Forget?
}

struct LocalAiData: Decodable {
    struct OnDevice: Decodable { var title: String, status: String, name: String, text: String, more: String? }
    struct Key: Decodable, Identifiable { var provider: String, label: String, stored: Bool, status: String, canTest: Bool, canAdd: Bool, keyUrl: String?; var id: String { provider } }
    struct Option: Decodable { var value: String, label: String }
    struct ModelInfo: Decodable {
        var missing: String?
        var description: String?
        var providers: [Option]
        var provider: String
        var modelLabel: String?
        var models: [Option]
        var model: String?
        var note: String
        var answering: String?
    }
    var hosted: Bool, loaded: Bool, on: Bool, history: Bool, onText: String, checking: String
    var onDevice: OnDevice
    var keysDescription: String
    var keys: [Key]
    var model: ModelInfo
    var historyText: String
    var memory: Bool
}

struct DesktopData: Decodable {
    struct Settings: Decodable { var quickAddShortcut: String, shortcutLabel: String, defaultShortcut: String, defaultLabel: String, error: String?, openAtLogin: Bool, menuBarIcon: Bool, notifications: Bool
        /// Nil where the app has no Spotlight (a page without the Mac's bridge for it).
        var spotlight: Bool? }
    var bridge: Bool, loaded: Bool
    var settings: Settings?
}

extension ValueStore where Value == SettingsQueryValue {
    func data<T: Decodable>(_ t: T.Type) -> T? { value?.data.decoded(T.self) }
}

// MARK: Library

struct LibrarySettings: View {
    let model: MacSettingsModel
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    var body: some View {
        let store = model.query(.library)
        if let d = store.data(LibraryData.self) {
            VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                placeCard(d)
                if let devices = d.devices { devicesCard(devices) }
                if let h = d.health { healthCard(h) }
                if let p = d.passphrase { passphraseCard(p) }
                if let l = d.lock { lockCard(l) }
                SettingsCard("Foli AI", description: d.ai.description) {
                    // Only the link opens Foli AI's settings (MAC-55); the rest of the sentence is text.
                    SettingsLinkedText(before: "Choose the model and add your keys in ", link: "Settings, under Foli AI", after: d.ai.keysWhere, style: "link.text") {
                        model.frame.open(.web("/settings/ai"))
                    }
                }
                SettingsCard("Folevi account", description: "Sign in to Folevi to share notes and work on them with other people. Your library comes with you into the account.") {
                    SButton("Sign in to Folevi…") { model.frame.host?.frameSignInAnotherAccount() }
                }
                if let f = d.forget { forgetCard(f) }
            }
        } else {
            SMuted("Loading…")
        }
    }

    private func placeCard(_ d: LibraryData) -> some View {
        SettingsCard("Where your library is", description: "Folevi keeps your notes as files in one folder. Other devices that use the same place share the library.") {
            VStack(alignment: .leading, spacing: 0) {
                SettingsTerms(rows: [("Syncs with", d.place.kind, nil), ("Location", d.place.path, nil), ("Status", d.place.status, nil)] + (d.place.problem.map { [("Last problem", $0, SettingsColor.v("color-danger", scheme))] } ?? []))
                if let c = d.place.connection { connection(c) }
                SettingsButtons {
                    SButton(model.busy.contains("library.syncNow") ? "Syncing…" : "Sync now") { Task { await model.run(.librarySyncNow, tone: .info) } }
                        .disabled(!d.place.canSync || model.busy.contains("library.syncNow"))
                    SButton("Move library…") { move(d) }.disabled(!d.place.canMove)
                }
                .padding(.top, SettingsStyle.pair("buttons").light.margin.top)
            }
        }
    }

    private func connection(_ c: LibraryData.Connection) -> some View {
        let line = SettingsColor.v("color-line", scheme)
        return VStack(alignment: .leading, spacing: 12) {
            if model.busy.contains("library.cloudConnect") {
                HStack(spacing: 12) {
                    SSpinner()
                    SText(c.signInWait, "dd").frame(maxWidth: .infinity, alignment: .leading)
                    SButton("Cancel", size: .sm) { Task { await model.run(.libraryCloudCancel, quiet: true) } }
                }
            } else {
                if c.state == "connected" || c.state == "offline" {
                    (Text("Connected as ") + Text(c.account).foregroundColor(SettingsColor.v("color-heading", scheme)) + Text(c.offline ?? "").foregroundColor(SettingsColor.v("color-ink-muted", scheme)))
                        .sFont(SettingsStyle.pair("dd").resolve(scheme).text, MacLook.Text.body).fixedSize(horizontal: false, vertical: true)
                } else {
                    SText(c.text, c.state == "reconnect" ? "dd" : "muted")
                }
                HStack(spacing: 8) {
                    if c.canConnect { SButton(c.connectLabel, variant: .primary, size: .sm) { Task { await model.run(.libraryCloudConnect, ["provider": .string(c.provider)]) } } }
                    if c.canSignOut {
                        SButton("Sign out of \(c.name)…", size: .sm) {
                            settingsConfirm("Sign out of \(c.name)?", message: "Folevi stops syncing with \(c.name). Your notes stay on this Mac and in \(c.name). To sync again, connect again or move the library somewhere else.", confirm: "Sign out", in: NSApp.keyWindow) {
                                Task { await model.run(.libraryCloudSignOut, tone: .info) }
                            }
                        }
                    }
                }
            }
        }
        .padding(EdgeInsets(top: 12, leading: 16, bottom: 12, trailing: 16))
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(line, lineWidth: 1))
        .padding(.top, 16)
    }

    private func move(_ d: LibraryData) {
        guard let window = NSApp.keyWindow else { return }
        SettingsDialogWindow.show(over: window) {
            MoveLibraryDialog(model: model, choices: d.place.moveChoices)
        }
    }

    private func devicesCard(_ devices: [LibraryData.Device]) -> some View {
        SettingsCard("Devices", description: "Every device that opens this library, and when each last synced with it.") {
            if devices.isEmpty {
                SMuted("No device has synced yet.")
            } else {
                SettingsDivided(devices, gap: 10, line: "key.row") { d in DeviceRow(device: d) }
            }
        }
    }

    private func healthCard(_ h: LibraryData.Health) -> some View {
        SettingsCard("Library health", description: h.description) {
            VStack(alignment: .leading, spacing: 16) {
                if h.clean { SMuted("Nothing to fix.") }
                ForEach(h.groups) { g in
                    VStack(alignment: .leading, spacing: 0) {
                        HStack(spacing: 8) {
                            SIcon(g.icon == "triangleAlert" ? .triangleAlert : g.icon == "cloudDownload" ? .cloudDownload : .hourglass, size: 15)
                                .foregroundStyle(g.icon == "triangleAlert" ? SettingsColor.v("color-danger", scheme) : SettingsColor.v("color-ink-muted", scheme))
                            SText(g.title, "dd", weight: 600, color: SettingsColor.v("color-heading", scheme))
                            SText("\(g.count)", "muted")
                        }
                        SText(g.why, "muted").frame(maxWidth: 576, alignment: .leading).padding(.top, 4)
                        VStack(alignment: .leading, spacing: 4) {
                            ForEach(g.items) { i in
                                HStack(alignment: .firstTextBaseline, spacing: 8) {
                                    SText(i.title ?? i.path, "dd", weight: 500)
                                    if i.title != nil { Text(i.path).sMono().foregroundStyle(SettingsColor.v("color-ink-faint", scheme)).lineLimit(1) }
                                    SText(i.since, "muted")
                                }
                                if let detail = i.detail { SMuted(detail) }
                            }
                            if let more = g.more { SMuted(more) }
                        }
                        .padding(.top, 8)
                    }
                }
            }
        }
    }

    private func passphraseCard(_ p: LibraryData.Passphrase) -> some View {
        SettingsCard("Passphrase", description: p.description) {
            SettingsButtons {
                if p.encrypted {
                    SButton("Change passphrase…") { passphrase(.change, min: p.min) }
                    // The quiet button in the danger colour, with the quiet button's hover and press fills (MAC-56);
                    // a destructive push button in the Settings window.
                    if native {
                        SButton("Remove passphrase…", variant: .danger) { passphrase(.remove, min: p.min) }
                    } else {
                    Button { passphrase(.remove, min: p.min) } label: {
                        Text("Remove passphrase…").webText(WebStyles.named("button.quiet.md").resolve(scheme).text)
                            .foregroundStyle(SettingsColor.v("color-danger", scheme))
                            .webElement(WebStyles.named("button.quiet.md"))
                    }
                    .buttonStyle(WebHoverRowStyle(radius: WebStyles.named("button.quiet.md").resolve(scheme).radius, hover: WebStyles.vars["mac-hover"], press: WebStyles.vars["mac-press"], selected: false))
                    }
                } else {
                    SButton("Encrypt with a passphrase…") { passphrase(.set, min: p.min) }
                }
            }
        }
    }

    private func passphrase(_ kind: PassphraseDialog.Kind, min: Int) {
        guard let window = NSApp.keyWindow else { return }
        SettingsDialogWindow.show(over: window) { PassphraseDialog(model: model, kind: kind, min: min) }
    }

    private func lockCard(_ l: LibraryData.Lock) -> some View {
        SettingsCard("App lock", description: l.description) {
            VStack(alignment: .leading, spacing: SettingsStyle.pair("lock.row").light.gap) {
                HStack {
                    SText(l.label, "lock.label")
                    Spacer(minLength: 16)
                    SettingsSwitch(isOn: l.on, label: l.label, disabled: l.unavailable || model.busy.contains("library.lock")) { on in
                        await model.run(.libraryLock, ["lock": .bool(on)], quiet: false) != nil
                    }
                }
                .frame(height: SettingsStyle.pair("lock.row").light.height)
                if l.on {
                    HStack {
                        SText("Ask again when you come back", "lock.label")
                        Spacer(minLength: 12)
                        SettingsSelect(options: l.choices.map { .init(value: String($0.value), label: $0.label) }, value: String(l.after), width: 192, save: { v in
                            await model.run(.libraryLock, ["lockAfter": .number(Double(v) ?? 0)]) != nil
                        })
                    }
                }
            }
        }
    }

    private func forgetCard(_ f: LibraryData.Forget) -> some View {
        SettingsCard(f.title, anchor: "forget", description: f.description) {
            SButton(f.button, variant: .danger) {
                settingsConfirm(f.dialogTitle, message: f.dialogDescription, confirm: "Remove", in: NSApp.keyWindow) {
                    Task { await model.run(.libraryForget) }
                }
            }
            .disabled(model.busy.contains("library.forget"))
        }
    }
}

private struct DeviceRow: View {
    let device: LibraryData.Device
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let icon = SettingsStyle.pair("device.icon")
        let row = SettingsStyle.pair("device.row").light
        HStack(spacing: row.gap) {
            SIcon(device.phone ? .smartphone : .laptop, size: 16)
                .frame(width: icon.light.width, height: icon.light.height)
                .foregroundStyle(icon.resolve(scheme).color.color)
                .webBox(icon)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: SettingsStyle.pair("device.here").light.margin.left) {
                    SText(device.name, "device.name", lines: 1)
                    if let here = device.here { SText(here, "device.here", lines: 1) }
                }
                SText(device.detail, "device.sub", lines: 1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            SText(device.when, "device.when", lines: 1)
        }
    }
}

/// Move library: the places, then library.move (the provider's sign-in first, when it's one).
private struct MoveLibraryDialog: View {
    let model: MacSettingsModel
    let choices: [LibraryData.Choice]
    @State private var busy: String?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    var body: some View {
        SettingsDialogView(title: "Move your library", description: "Folevi copies every file to the new place, checks each one arrived, then uses it. Keep Folevi open until it's done. Other devices need to be moved too.", width: 512, close: { SettingsDialogWindow.closeCurrent() }) {
            VStack(spacing: 10) {
                ForEach(choices) { c in
                    Button {
                        busy = c.kind
                        Task {
                            let r = await model.run(.libraryMove, ["kind": .string(c.kind)])
                            busy = nil
                            if case .object(let o)? = r, o["moved"] == .bool(true) { SettingsDialogWindow.closeCurrent() }
                        }
                    } label: {
                        HStack(alignment: .top, spacing: 12) {
                            SIcon(c.kind == "icloud" ? .cloud : c.kind == "folder" ? .folder : .hardDrive, size: 20)
                            VStack(alignment: .leading, spacing: 2) {
                                SText(c.title, "dd", weight: 600, color: SettingsColor.v("color-heading", scheme))
                                SMuted(c.detail)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            if busy == c.kind { SSpinner() }
                        }
                        .padding(14)
                        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(SettingsColor.v("color-line", scheme)))
                        .contentShape(Rectangle())
                    }
                    // Each place is a choice with a hover and press fill (MAC-56).
                    .buttonStyle(WebHoverRowStyle(radius: 10, hover: WebStyles.vars["mac-hover"], press: WebStyles.vars["mac-press"], selected: false))
                    .disabled(busy != nil)
                }
            }
        } footer: {
            // A sheet has no close box in the Settings window: Cancel (Escape) closes it.
            if native { SButton("Cancel") { SettingsDialogWindow.closeCurrent() }.keyboardShortcut(.cancelAction).disabled(busy != nil) }
        }
    }
}

/// Encrypt with a passphrase, Change passphrase, Remove the passphrase (LibrarySection.tsx's dialogs).
private struct PassphraseDialog: View {
    enum Kind { case set, change, remove }
    let model: MacSettingsModel
    let kind: Kind
    let min: Int
    @State private var current = ""
    @State private var passphrase = ""
    @State private var confirm = ""
    @State private var understood = false
    @State private var problem: String?
    @State private var busy = false
    @Environment(\.colorScheme) private var scheme

    private var title: String { kind == .set ? "Encrypt with a passphrase" : kind == .change ? "Change passphrase" : "Remove the passphrase?" }
    private var description: String {
        switch kind {
        case .set: "Folevi rewrites every file in the library, encrypted. A large library takes a few minutes; keep Folevi open. Other devices ask for the passphrase once."
        case .change: "Your other devices ask for the new passphrase the next time they sync."
        case .remove: "Folevi rewrites every file without encryption. Anyone who can open the folder, or your account with the sync service, can then read your notes."
        }
    }

    var body: some View {
        SettingsDialogView(title: title, description: description, width: kind == .remove ? 384 : 512, close: { if !busy { SettingsDialogWindow.closeCurrent() } }) {
            VStack(alignment: .leading, spacing: 12) {
                if kind != .set { labelled(kind == .change ? "Current passphrase" : "Passphrase") { SettingsField(placeholder: "", text: $current, secure: true, height: 40) } }
                if kind != .remove {
                    HStack(alignment: .top, spacing: 10) {
                        SIcon(.shieldAlert, size: 18).foregroundStyle(SettingsColor.v("color-danger", scheme))
                        (Text("If you lose this passphrase, nobody can open the synced copy of your notes.").font(MacLook.Text.headline) + Text(" Folevi can't reset it or recover it. Write it down and keep it somewhere safe."))
                            .sFont(.role(.body), MacLook.Text.body).foregroundStyle(SettingsColor.v("color-ink", scheme)).fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(EdgeInsets(top: 12, leading: 14, bottom: 12, trailing: 14))
                    .background(RoundedRectangle(cornerRadius: 10).fill(SettingsColor.v("color-danger", scheme).opacity(0.09)))
                    labelled(kind == .change ? "New passphrase" : "Passphrase") { SettingsField(placeholder: "", text: $passphrase, secure: true, height: 40) }
                    labelled("Type it again") { SettingsField(placeholder: "", text: $confirm, secure: true, height: 40) }
                    SMuted("Use at least \(min) characters. A few unrelated words are easy to remember and hard to guess.")
                    SCheckbox("I understand Folevi can't recover a lost passphrase", isOn: $understood)
                }
                if let problem { Text(problem).sFont(.role(.body), MacLook.Text.body).foregroundStyle(SettingsColor.v("color-danger", scheme)) }
            }
            .onChange(of: current) { problem = nil }
            .onChange(of: passphrase) { problem = nil }
            .onChange(of: confirm) { problem = nil }
        } footer: {
            SButton("Cancel") { SettingsDialogWindow.closeCurrent() }.disabled(busy)
            SButton(kind == .set ? (busy ? "Encrypting…" : "Encrypt") : kind == .change ? "Change passphrase" : (busy ? "Removing…" : "Remove passphrase"), variant: kind == .remove ? .danger : .primary) { submit() }.disabled(busy)
        }
    }

    private func labelled<C: View>(_ label: String, @ViewBuilder _ field: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            SMuted(label)
            field()
        }
    }

    private func submit() {
        if kind != .set, current.isEmpty { problem = kind == .change ? "Enter the current passphrase." : "Enter the passphrase to confirm."; return }
        if kind != .remove {
            if passphrase.count < min { problem = "Use at least \(min) characters."; return }
            if passphrase != confirm { problem = "The two passphrases don't match."; return }
            if !understood { problem = "Tick the box to say you understand a lost passphrase can't be recovered."; return }
        }
        busy = true
        Task {
            let key: SettingsRunKey = kind == .set ? .librarySetPassphrase : kind == .change ? .libraryChangePassphrase : .libraryRemovePassphrase
            var args: [String: JSONValue] = [:]
            if kind != .set { args["current"] = .string(current) }
            if kind != .remove { args["passphrase"] = .string(passphrase) }
            do {
                let r = try await model.client.command(.settingsRun(key: key, args: args))
                if case .object(let o) = r.data, case .string(let m)? = o["message"] { model.frame.toast(m, tone: kind == .remove ? .info : .success) }
                SettingsDialogWindow.closeCurrent()
            } catch {
                problem = MacSettingsModel.message(error)
            }
            busy = false
        }
    }
}

// MARK: AI on the device

struct LocalAiSettings: View {
    let model: MacSettingsModel
    @State private var keyBusy = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    var body: some View {
        let store = model.query(.localAi)
        if let d = store.data(LocalAiData.self) {
            VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                toggleCard("Foli AI", row: "Use Foli AI", text: d.onText, isOn: d.on, label: "Foli AI", named: false) { on in
                    await model.mutate("users.updateProfile", ["aiEnabled": .bool(on)], done: on ? "Foli AI turned on" : "Foli AI turned off") != nil
                }
                if !d.hosted {
                    SettingsCard("On this device") { SMuted("Foli AI in a library on your devices needs Folevi for Mac: it runs on Apple Intelligence there, or on your own key.") }
                } else {
                    if !d.loaded {
                        HStack(spacing: 8) { SSpinner(size: 13); SMuted(d.checking) }
                    }
                    onDeviceCard(d.onDevice)
                    SettingsCard("Your own keys", description: d.keysDescription) {
                        SettingsDivided(d.keys, gap: 14) { k in KeyRow(model: model, key: k, busy: $keyBusy) }
                    }
                    modelCard(d.model)
                    toggleCard("Conversations", row: "Keep conversations", text: d.historyText, isOn: d.history, label: "Keep conversations") { on in
                        await model.mutate("users.updateProfile", ["aiPrefs": .object(["history": .bool(on)])], done: on ? "Conversations are kept" : "New conversations aren't kept") != nil
                    }
                    if d.memory { MemoryCard(model: model) }
                }
            }
        } else {
            SMuted("Loading…")
        }
    }

    /// `row`: the setting's own name in the Settings window, where a switch is a row as every other. `named` false: no
    /// heading over the card there (the page's title already says "Foli AI").
    @ViewBuilder private func toggleCard(_ title: String, row: String, text: String, isOn: Bool, label: String, named: Bool = true, save: @escaping (Bool) async -> Bool) -> some View {
        if MacLook.pick(native, false) {
            SettingsCard(named ? title : "", anchor: title) {
                SettingsSwitchRow(label: row, hint: text, isOn: isOn, save: save)
            }
        } else {
        SettingsCard(title) {
            HStack(alignment: .top, spacing: SettingsStyle.pair("toggle.row").light.gap) {
                SText(text, "toggle.text").frame(maxWidth: 65 * 8.6, alignment: .leading)
                Spacer(minLength: 0)
                SettingsSwitch(isOn: isOn, label: label, save: save)
            }
        }
        }
    }

    private func onDeviceCard(_ o: LocalAiData.OnDevice) -> some View {
        SettingsCard(o.title) {
            HStack(alignment: .top, spacing: 12) {
                let badge = SettingsStyle.pair("ai.badge")
                SIcon(.laptop, size: 16)
                    .foregroundStyle(badge.resolve(scheme).color.color)
                    .frame(width: badge.light.width, height: badge.light.height)
                    .webBox(badge)
                    .padding(.top, badge.light.margin.top)
                VStack(alignment: .leading, spacing: 0) {
                    SText(o.name, "ai.title")
                    SText(o.text, "ai.text").padding(.top, 2)
                    if let more = o.more { SText(more, "ai.more").padding(.top, 4) }
                }
            }
        }
    }

    private func modelCard(_ m: LocalAiData.ModelInfo) -> some View {
        SettingsCard("Model", description: m.description) {
            if let none = m.missing {
                SMuted(none)
            } else {
                VStack(alignment: .leading, spacing: SettingsStyle.pair("model.grid").light.gap) {
                    field("Provider") {
                        SettingsSelect(options: m.providers.map { .init(value: $0.value, label: $0.label) }, value: m.provider, save: { v in
                            await model.run(.localAiSetChoice, ["provider": .string(v)]) != nil
                        })
                    }
                    if let label = m.modelLabel, let current = m.model {
                        VStack(alignment: .leading, spacing: 4) {
                            field(label) {
                                SettingsSelect(options: m.models.map { .init(value: $0.value, label: $0.label) }, value: current, save: { v in
                                    await model.run(.localAiSetChoice, ["provider": .string(m.provider == "auto" ? (providerOf(current, m) ?? "auto") : m.provider), "model": .string(v)]) != nil
                                })
                            }
                            SText(m.note, "row.hint")
                        }
                    }
                    if let a = m.answering { SText(a, "model.status") }
                }
                .frame(maxWidth: SettingsStyle.pair("model.grid").light.width, alignment: .leading)
            }
        }
    }

    private func providerOf(_ model: String, _ m: LocalAiData.ModelInfo) -> String? {
        if model.hasPrefix("gpt") { return "openai" }
        if model.hasPrefix("claude") { return "anthropic" }
        if model.hasPrefix("gemini") { return "google" }
        return nil
    }

    private func field<C: View>(_ label: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: SettingsStyle.pair("field.label").light.margin.bottom) {
            SText(label, "field.label")
            content()
        }
    }
}

private struct KeyRow: View {
    let model: MacSettingsModel
    let key: LocalAiData.Key
    @Binding var busy: Bool
    @State private var adding = false
    @State private var value = ""
    @State private var result: (ok: Bool, text: String)?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                Group {
                    if native {
                        // The native look: the icon in the rows' icon column, the name and its state beside it.
                        HStack(alignment: .center, spacing: 8) {
                            SIcon(.keyRound, size: 14).foregroundStyle(SettingsStyle.pair("key.icon").resolve(scheme).color.color)
                            VStack(alignment: .leading, spacing: 2) {
                                SText(key.label, "key.name", lines: 1)
                                SText(key.status, "key.status")
                            }
                        }
                    } else {
                        VStack(alignment: .leading, spacing: 0) {
                            HStack(spacing: SettingsStyle.pair("key.name").light.gap) {
                                SIcon(.keyRound, size: 14).foregroundStyle(SettingsStyle.pair("key.icon").resolve(scheme).color.color)
                                SText(key.label, "key.name", lines: 1)
                            }
                            SText(key.status, "key.status").padding(.top, 2)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 8) {
                    if key.stored {
                        if key.canTest { SButton("Test", size: .sm) { test() }.disabled(busy) }
                        SButton("Remove", variant: .ghost, size: .sm) { remove() }.disabled(busy)
                    } else if !adding {
                        SButton("Add key…", size: .sm) { adding = true }.disabled(busy || !key.canAdd)
                    }
                }
            }
            if adding && !key.stored {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 8) {
                        SettingsField(placeholder: "Paste your \(key.label) key", text: $value, secure: true, onSubmit: save)
                        SButton("Save", variant: .primary, size: .sm) { save() }.disabled(busy || value.trimmingCharacters(in: .whitespaces).isEmpty)
                        SButton("Cancel", variant: .ghost, size: .sm) { adding = false; value = ""; result = nil }
                    }
                    if let url = key.keyUrl.flatMap(URL.init(string:)) {
                        SettingsLink("Get a key from \(key.label)", style: "muted") { NSWorkspace.shared.open(url) }
                    }
                }
                .padding(.top, 12)
            }
            if let result {
                HStack(spacing: 6) {
                    if result.ok { SIcon(.check, size: 14) }
                    SText(result.text, "muted", color: result.ok ? SettingsColor.v("color-heading", scheme) : nil)
                }
                .padding(.top, 8)
            }
        }
    }

    private func save() {
        busy = true
        Task {
            do {
                let r = try await model.client.command(.settingsRun(key: .localAiSetKey, args: ["provider": .string(key.provider), "key": .string(value)]))
                value = ""
                adding = false
                result = nil
                if case .object(let o) = r.data, case .string(let m)? = o["message"] { model.frame.toast(m, tone: .success) }
            } catch {
                result = (false, MacSettingsModel.message(error))
            }
            busy = false
        }
    }

    private func remove() {
        busy = true
        Task {
            await model.run(.localAiRemoveKey, ["provider": .string(key.provider)], tone: .info)
            result = nil
            busy = false
        }
    }

    private func test() {
        busy = true
        result = nil
        Task {
            if case .object(let o)? = await model.run(.localAiTestKey, ["provider": .string(key.provider)], quiet: true), case .string(let t)? = o["text"] {
                result = (o["ok"] == .bool(true), t)
            }
            busy = false
        }
    }
}

/// Foli AI's memory (AiMemory.tsx's MemoryList): add with a kind, edit, delete, clear.
struct MemoryCard: View {
    let model: MacSettingsModel
    @State private var kind = "instruction"
    /// Where a new memory applies: everywhere, or one workspace.
    @State private var place = SettingsPlaces.personal
    @State private var text = ""
    @State private var editing: String?
    @State private var editKind = ""
    @State private var editText = ""
    @Environment(\.colorScheme) private var scheme

    static let kinds: [SettingsSelect.Option] = [.init(value: "tone", label: "Tone"), .init(value: "language", label: "Language"), .init(value: "length", label: "Length"), .init(value: "term", label: "Term"), .init(value: "instruction", label: "Instruction")]
    static let placeholder = ["tone": "Friendly and direct", "language": "Use British spelling", "length": "Keep answers short", "term": "Atlas is our spring launch", "instruction": "Use metric units"]

    struct Memory: Decodable {
        struct Item: Decodable, Identifiable { var id: String, kind: String, text: String; var workspace: Space? }
        struct Space: Decodable { var name: String }
        var on: Bool, items: [Item], max: Int
    }

    var body: some View {
        SettingsCard("Memory", description: "What Foli AI remembers about how you like it to write. It only keeps what you add here or save from a chat.") {
            if let m = model.convex("aiMemory.list").data(Memory.self) {
                VStack(alignment: .leading, spacing: SettingsStyle.pair("memory.form").light.margin.bottom) {
                    if !m.on {
                        SMuted("Memory is off. Nothing here is used, and Foli AI won't offer to remember anything. What's saved stays until you delete it.")
                            .padding(EdgeInsets(top: 8, leading: 12, bottom: 8, trailing: 12))
                            .background(RoundedRectangle(cornerRadius: 10).fill(SettingsColor.v("glass-hover", scheme)))
                    } else {
                        HStack(spacing: SettingsStyle.pair("memory.form").light.gap) {
                            SettingsSelect(options: Self.kinds, value: kind, width: SettingsStyle.pair("memory.select").light.width, style: "memory.select") { kind = $0 }
                            SettingsField(placeholder: Self.placeholder[kind] ?? "", text: $text, onSubmit: add)
                            SButton("Add") { add() }.disabled(text.trimmingCharacters(in: .whitespaces).isEmpty || m.items.count >= m.max)
                        }
                    }
                    let places = SettingsPlaces.options(model, first: "Everywhere", prefix: "Only in ")
                    if m.on, places.count > 1 {
                        HStack(spacing: 8) {
                            SText("Applies", "row.hint")
                            SettingsSelect(options: places, value: place, width: 240) { place = $0 }
                        }
                    }
                    if m.items.isEmpty {
                        VStack(spacing: 0) {
                            SText("Nothing yet", "empty.title")
                            SText("Add something here, like “Use British spelling” or “Keep answers short”, or save one when a chat or the agent offers it.", "empty.text")
                                .multilineTextAlignment(.center).padding(.top, 4)
                        }
                        .padding(SettingsStyle.pair("empty").light.padding.edgeInsets)
                        .frame(maxWidth: SettingsStyle.pair("empty").light.width)
                        .frame(maxWidth: .infinity)
                    } else {
                        SettingsDivided(m.items, gap: 8) { item in row(item) }
                        SButton("Clear all", variant: .quiet, size: .sm) {
                            settingsConfirm("Clear memory?", message: "Everything Foli AI remembers about you is deleted, everywhere. This can't be undone.", confirm: "Clear all", in: NSApp.keyWindow) {
                                Task { await model.mutate("aiMemory.clear", done: "Memory cleared") }
                            }
                        }
                    }
                }
                .settingsRowWidth(576)
            } else {
                SMuted("Loading…")
            }
        }
    }

    @ViewBuilder private func row(_ item: Memory.Item) -> some View {
        if editing == item.id {
            HStack(spacing: 8) {
                SettingsSelect(options: Self.kinds, value: editKind, width: 144, style: "memory.select") { editKind = $0 }
                SettingsField(placeholder: "", text: $editText) { save(item) }
                SIconButton(.check, label: "Save") { save(item) }
                SIconButton(.x, label: "Cancel") { editing = nil }
            }
        } else {
            HStack(spacing: 12) {
                SText(Self.kinds.first { $0.value == item.kind }?.label ?? item.kind, "row.hint", weight: 500).frame(width: 96, alignment: .leading)
                HStack(spacing: 8) {
                    SText(item.text, "ai.title", weight: 400)
                    if let w = item.workspace { SText("Only in \(w.name)", "row.hint", color: SettingsColor.v("color-ink-faint", scheme)) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                SIconButton(.pencil, label: "Edit \"\(item.text)\"") { editing = item.id; editKind = item.kind; editText = item.text }
                SIconButton(.trash, label: "Delete \"\(item.text)\"") { Task { await model.mutate("aiMemory.remove", ["id": .string(item.id)], done: "Memory deleted") } }
            }
        }
    }

    private func add() {
        let v = text.trimmingCharacters(in: .whitespaces)
        guard !v.isEmpty else { return }
        let only: [String: JSONValue] = place == SettingsPlaces.personal ? [:] : ["workspaceId": .string(place)]
        Task { if await model.mutate("aiMemory.add", ["kind": .string(kind), "text": .string(v)].merging(only) { $1 }, done: "Remembered") != nil { text = "" } }
    }

    private func save(_ item: Memory.Item) {
        let v = editText.trimmingCharacters(in: .whitespaces)
        guard !v.isEmpty else { return }
        Task { if await model.mutate("aiMemory.update", ["id": .string(item.id), "kind": .string(editKind), "text": .string(v)], done: "Memory updated") != nil { editing = nil } }
    }
}

// MARK: Appearance

struct AppearanceSettingsView: View {
    let model: MacSettingsModel
    @State private var zoom = SettingsPending<Double>()
    /// The theme chosen while the change is on its way (MAC-04): the tile shows it at once.
    @State private var theme = SettingsPending<String>()
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsWindowed) private var windowed
    @Environment(\.settingsNative) private var native

    var body: some View {
        if native { nativeBody } else { webBody }
    }

    /// The native look: the theme as three pictures of the window to choose from, the text size on the system's slider with its value and a
    /// line of note text at that size (note text keeps Folevi's own type).
    @ViewBuilder private var nativeBody: some View {
        let a = model.appearance.value
        let stored = a?.appearance.rawValue ?? model.session?.appearance.rawValue ?? "system"
        let storedZoom = a?.editorZoom ?? 1
        VStack(alignment: .leading, spacing: MacSettingsLook.groupGap) {
            SettingsCard("Theme", description: "Dark mode has its own colors: document colors are softened and code stays readable.") {
                // Three pictures of the window across the card (ThemeTiles), not a small segmented control.
                ThemeTiles(selected: theme.shown(stored)) { chooseTheme($0) }
            }
            SettingsCard("Note lists", description: "Choose how your note lists open.") {
                NoteListsTiles()
            }
            SettingsCard("Editor text size") {
                let shownZoom = zoom.shown(storedZoom)
                let value = Binding<Double>(get: { zoom.shown(storedZoom) }, set: { zoom.begin($0) })
                VStack(alignment: .leading, spacing: MacLook.Space.m) {
                    HStack(spacing: MacLook.Space.m) {
                        Slider(value: value, in: 0.85...1.35, step: 0.05) {
                            Text("Editor text size")
                        } minimumValueLabel: {
                            Text("Smaller").font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
                        } maximumValueLabel: {
                            Text("Larger").font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
                        } onEditingChanged: { editing in
                            if !editing { saveZoom(zoom.shown(storedZoom), stored: storedZoom) }
                        }
                        .labelsHidden()
                        .tint(MacLook.Colors.accent)
                        Text("\(Int((shownZoom * 100).rounded()))%").font(MacLook.Text.body).monospacedDigit()
                            .foregroundStyle(MacLook.Colors.label)
                            .lineLimit(1)
                            .fixedSize()
                            .frame(minWidth: MacLook.pick(44, 56), alignment: .trailing)
                    }
                    .frame(maxWidth: 448, alignment: .leading)
                    Text("Notes read like this.")
                        .webText(WebTextStyle(size: 16 * shownZoom, leading: 26 * shownZoom, weight: 400))
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                        .accessibilityHidden(true)
                }
                .onChange(of: storedZoom) { _, v in if zoom.value == v { zoom.stored(v) } }
            }
        }
        .onChange(of: stored) { _, v in theme.stored(v) }
    }

    private func chooseTheme(_ value: String) {
        guard value != theme.shown(model.appearance.value?.appearance.rawValue ?? model.session?.appearance.rawValue ?? "system") else { return }
        theme.begin(value)
        Task { @MainActor in
            let ok = await model.perform(.settingsUpdate(appearance: SettingsUpdateArgs.Appearance(rawValue: value))) != nil
            guard theme.value == value else { return }
            theme.finish(ok: ok, stored: model.appearance.value?.appearance.rawValue ?? model.session?.appearance.rawValue ?? "system")
        }
    }

    @ViewBuilder private var webBody: some View {
        let a = model.appearance.value
        let stored = a?.appearance.rawValue ?? model.session?.appearance.rawValue ?? "system"
        let current = theme.shown(stored)
        let storedZoom = a?.editorZoom ?? 1
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SettingsCard("Theme", description: "Dark mode has its own colors: document colors are softened and code stays readable.") {
                HStack(spacing: SettingsStyle.pair("theme.grid").light.gap) {
                    tile("light", "Light", .sun, current)
                    tile("dark", "Dark", .moon, current)
                    tile("system", "System", .monitor, current)
                }
                .frame(maxWidth: windowed ? .infinity : SettingsStyle.pair("theme.grid").light.width)
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Theme")
            }
            SettingsCard("Editor text size") {
                // As the web's: Smaller, the range (0.85 to 1.35 in 0.05 steps) and Larger, at most 448 wide; Folevi's
                // own slider (MAC-24), the size it gives and a line of text at that size, live while it moves.
                let shownZoom = zoom.shown(storedZoom)
                let value = Binding<Double>(get: { zoom.shown(storedZoom) }, set: { zoom.begin($0) })
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 12) {
                        Text("Smaller").webText(.role(.subheadline)).foregroundStyle(SettingsColor.v("color-ink", scheme))
                        WebSlider(value: value, in: 0.85...1.35, step: 0.05, label: "Editor text size") { z in saveZoom(z, stored: storedZoom) }
                        Text("Larger").webText(.role(.subheadline)).foregroundStyle(SettingsColor.v("color-ink", scheme))
                        Text("\(Int((shownZoom * 100).rounded()))%").webText(.role(.subheadline, weight: 500)).monospacedDigit()
                            .foregroundStyle(SettingsColor.v("color-heading", scheme))
                            .frame(width: 44, alignment: .trailing)
                    }
                    Text("Notes read like this.")
                        .webText(WebTextStyle(size: 16 * shownZoom, leading: 26 * shownZoom, weight: 400))
                        .foregroundStyle(SettingsColor.v("color-ink", scheme))
                        .lineLimit(1)
                        .accessibilityHidden(true)
                }
                .frame(maxWidth: 448, alignment: .leading)
                .onChange(of: storedZoom) { _, v in if zoom.value == v { zoom.stored(v) } }
            }
        }
        .onChange(of: stored) { _, v in theme.stored(v) }
    }

    private func saveZoom(_ z: Double, stored: Double) {
        Task { @MainActor in
            let ok = await model.perform(.settingsUpdate(editorZoom: z)) != nil
            guard zoom.value == z else { return }
            zoom.finish(ok: ok, stored: model.appearance.value?.editorZoom ?? stored)
        }
    }

    private func tile(_ value: String, _ label: String, _ icon: WebIcon, _ current: String) -> some View {
        let on = value == current
        let pair = SettingsStyle.pair(on ? "theme.tile.on" : "theme.tile")
        let s = pair.resolve(scheme)
        return Button {
            guard !on else { return }
            theme.begin(value)
            Task { @MainActor in
                let ok = await model.perform(.settingsUpdate(appearance: SettingsUpdateArgs.Appearance(rawValue: value))) != nil
                guard theme.value == value else { return }
                theme.finish(ok: ok, stored: model.appearance.value?.appearance.rawValue ?? model.session?.appearance.rawValue ?? "system")
            }
        } label: {
            VStack(spacing: s.gap) {
                SIcon(icon, size: 18)
                Text(label).webText(s.text).lineLimit(1)
            }
            .foregroundStyle(s.color.color)
            .padding(s.padding.edgeInsets)
            .frame(maxWidth: .infinity)
            .frame(height: s.height)
            .webBox(pair)
            .contentShape(Rectangle())
        }
        .buttonStyle(SettingsHoverOverlayStyle(radius: s.radius, enabled: !on))
        .accessibilityAddTraits(on ? [.isSelected] : [])
    }
}

/// Touch ID before this Mac opens encrypted notes (components/e2ee/TouchIdCard.tsx): for an account with keys.
struct TouchIdCard: View {
    let model: MacSettingsModel
    /// Counts the changes made here: the hook's status isn't observed.
    @State private var changes = 0

    var body: some View {
        if let hook = model.frame.touchId, !model.isLocal, let state = model.e2ee.value?.state, state != .none {
            let _ = changes
            let status = hook.status()
            SettingsCard("Encrypted notes") {
                SettingsSwitchRow(
                    label: "Ask for Touch ID to unlock encrypted notes",
                    hint: status.available ? "This Mac asks for Touch ID before it opens your encrypted notes, each time Folevi opens." : "This Mac has no Touch ID, or it isn't set up in System Settings.",
                    isOn: status.on, disabled: !status.available && !status.on
                ) { on in await set(on, hook) }
                .settingsRowWidth(SettingsStyle.pair("rows").light.width)
            }
        }
    }

    /// Touch ID canceled leaves the setting as it was, without a message.
    private func set(_ on: Bool, _ hook: TouchIdHook) async -> Bool {
        do {
            let now = try await (on ? hook.turnOn() : hook.turnOff())
            changes += 1
            guard now == on else { return false }
            model.frame.toast(on ? "Touch ID will be asked for" : "Touch ID won't be asked for")
            return true
        } catch {
            changes += 1
            return false
        }
    }
}

// MARK: Desktop app

struct DesktopSettingsView: View {
    let model: MacSettingsModel
    @State private var recording = false
    @State private var hint: String?
    @State private var monitor: Any?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    var body: some View {
        let d = model.query(.desktop).data(DesktopData.self)
        if d?.bridge == false {
            SettingsCard("Folevi for Mac", description: "These settings are for the Folevi Mac app: a note from the menu bar, opening at login, the menu bar icon and Mac notifications. Open Settings in the Mac app to change them.") {
                SMuted("You're using Folevi in a browser.")
            }
        } else if let s = d?.settings {
            VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                SettingsCard("Menu bar note", description: "Write a note from any app: it opens under the menu bar icon and is saved to Drafts, or the folder you pick, like any other note. Quick Add Task is in its menu.") {
                    if native { nativeShortcut(s) } else { shortcut(s) }
                }
                SettingsCard("On this Mac") {
                    SettingsDivided(rows(s), gap: 12, line: "row") { r in
                        SettingsSwitchRow(label: r.label, hint: r.hint, isOn: r.on) { on in await save(r.id, .bool(on)) }
                    }
                    .settingsRowWidth(SettingsStyle.pair("rows").light.width)
                }
                TouchIdCard(model: model)
            }
        } else {
            SMuted("Loading…")
        }
    }

    private struct Row: Identifiable { var id: String, label: String, hint: String, on: Bool }

    private func rows(_ s: DesktopData.Settings) -> [Row] {
        [
            Row(id: "openAtLogin", label: "Open at login", hint: "Folevi starts when you log in, so your menu bar note is always ready.", on: s.openAtLogin),
            Row(id: "menuBarIcon", label: "Menu bar icon", hint: "A note from the menu bar, with New Note, Quick Add Task, Search and recent notes in its menu.", on: s.menuBarIcon),
            Row(id: "notifications", label: "Mac notifications", hint: "Comments, mentions and reminders appear as Mac notifications while Folevi isn't the app in front. The Dock icon shows how many are unread.", on: s.notifications),
        ] + (s.spotlight.map { [Row(id: "spotlight", label: "Show notes in Spotlight", hint: "Find any note by its words from Spotlight, archived ones too. Locked and encrypted notes are never added.", on: $0)] } ?? [])
    }

    private func set(_ key: String, _ value: JSONValue) {
        Task { await save(key, value) }
    }

    /// Saves one of the app's settings; a failure says so (the switch that asked goes back).
    private func save(_ key: String, _ value: JSONValue) async -> Bool {
        guard await model.run(.desktopSet, [key: value], quiet: true) != nil else {
            model.frame.toast("That setting couldn't be changed. Try again.", tone: .error)
            return false
        }
        return true
    }

    /// The shortcut as a settings row (the native look): its name and what to do leading, the recorder and its
    /// buttons trailing, as every other row.
    private func nativeShortcut(_ s: DesktopData.Settings) -> some View {
        let error = hint ?? s.error
        return HStack(alignment: .center, spacing: MacLook.Space.s) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Shortcut").font(MacLook.Text.body).foregroundStyle(MacLook.Colors.label)
                Text(error ?? (recording ? "Press the keys together. Esc cancels." : "Click, then press the keys you want."))
                    .font(MacLook.Text.small)
                    .foregroundStyle(error != nil ? MacLook.Colors.red : MacLook.Colors.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: MacLook.Space.m)
            // The shortcut as a push button that records the next keys pressed (the accent ring while it does).
            Button { recording ? stop() : start() } label: {
                Text(recording ? "Press keys…" : s.shortcutLabel)
                    .foregroundStyle(recording ? MacLook.Colors.secondary : MacLook.Colors.label)
                    .frame(minWidth: 64)
            }
            .buttonStyle(.bordered)
            .buttonBorderShape(.capsule)
            .overlay(Capsule().strokeBorder(MacLook.Colors.accent, lineWidth: recording ? 2 : 0).padding(-2))
            .accessibilityLabel(recording ? "Press the new shortcut" : "Menu bar note shortcut: \(s.shortcutLabel). Change")
            if !s.quickAddShortcut.isEmpty { SButton("Turn off") { set("quickAddShortcut", .string("")) } }
            if s.quickAddShortcut != s.defaultShortcut { SButton("Use \(s.defaultLabel)") { set("quickAddShortcut", .string(s.defaultShortcut)) } }
        }
        .frame(minHeight: 36)
        .onDisappear { stop() }
    }

    private func shortcut(_ s: DesktopData.Settings) -> some View {
        let field = SettingsStyle.pair("shortcut")
        let f = field.resolve(scheme)
        let error = hint ?? s.error
        return VStack(alignment: .leading, spacing: 0) {
            SText("Shortcut", "shortcut.label")
            HStack(spacing: SettingsStyle.pair("shortcut.row").light.gap) {
                if native {
                    // The shortcut as a push button that records the next keys pressed (the accent ring while it does).
                    Button { recording ? stop() : start() } label: {
                        Text(recording ? "Press keys…" : s.shortcutLabel)
                            .foregroundStyle(recording ? MacLook.Colors.secondary : MacLook.Colors.label)
                            .frame(minWidth: 120, alignment: .leading)
                    }
                    .buttonStyle(.bordered)
                    .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(MacLook.Colors.accent, lineWidth: recording ? 2 : 0).padding(-2))
                    .accessibilityLabel(recording ? "Press the new shortcut" : "Menu bar note shortcut: \(s.shortcutLabel). Change")
                } else {
                    webShortcutField(s, field: field, f: f)
                }
                if !s.quickAddShortcut.isEmpty { SButton("Turn off") { set("quickAddShortcut", .string("")) } }
                if s.quickAddShortcut != s.defaultShortcut { SButton("Use \(s.defaultLabel)") { set("quickAddShortcut", .string(s.defaultShortcut)) } }
            }
            .padding(.top, SettingsStyle.pair("shortcut.row").light.margin.top)
            SText(error ?? (recording ? "Press the keys together. Esc cancels." : "Click, then press the keys you want."), "shortcut.hint", color: error != nil ? SettingsColor.v("color-danger", scheme) : nil)
                .padding(.top, SettingsStyle.pair("shortcut.hint").light.margin.top)
        }
        .onDisappear { stop() }
    }

    private func webShortcutField(_ s: DesktopData.Settings, field: WebStylePair, f: WebComputedStyle) -> some View {
                Button { recording ? stop() : start() } label: {
                    Text(recording ? "Press keys…" : s.shortcutLabel)
                        .webText(f.text).lineLimit(1)
                        .foregroundStyle(recording ? SettingsColor.v("color-ink-muted", scheme) : f.color.color)
                        .padding(f.padding.edgeInsets)
                        .frame(minWidth: f.width, alignment: .leading)
                        .frame(height: f.height)
                        .webBox(field)
                        .overlay(RoundedRectangle(cornerRadius: f.radius).strokeBorder(SettingsColor.v("color-focus", scheme), lineWidth: recording ? 2 : 0))
                        .contentShape(Rectangle())
                }
                // The field shows the hover fill and takes no system dimming (MAC-56).
                .buttonStyle(SettingsHoverOverlayStyle(radius: f.radius, enabled: !recording))
                .accessibilityLabel(recording ? "Press the new shortcut" : "Menu bar note shortcut: \(s.shortcutLabel). Change")
    }

    private func start() {
        recording = true
        hint = nil
        Task { await model.run(.desktopPauseShortcut, ["paused": .bool(true)], quiet: true) }
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in
            let flags = e.modifierFlags.intersection(.deviceIndependentFlagsMask)
            if e.keyCode == 53, flags.intersection([.command, .control, .option]).isEmpty {
                stop()
                return nil
            }
            guard let acc = Self.accelerator(e) else {
                hint = "Hold ⌘, ⌥ or ⌃ with the key."
                return nil
            }
            stop()
            set("quickAddShortcut", .string(acc))
            return nil
        }
    }

    private func stop() {
        guard recording || monitor != nil else { return }
        recording = false
        if let monitor { NSEvent.removeMonitor(monitor) }
        monitor = nil
        Task { await model.run(.desktopPauseShortcut, ["paused": .bool(false)], quiet: true) }
    }

    /// lib/desktop.ts `acceleratorFrom`: "Alt+Space", "Command+Shift+K"; nil without a modifier other than Shift.
    static func accelerator(_ e: NSEvent) -> String? {
        let f = e.modifierFlags
        var mods: [String] = []
        if f.contains(.command) { mods.append("Command") }
        if f.contains(.control) { mods.append("Control") }
        if f.contains(.option) { mods.append("Alt") }
        if f.contains(.shift) { mods.append("Shift") }
        guard mods.contains(where: { $0 != "Shift" }) else { return nil }
        let named: [UInt16: String] = [49: "Space", 126: "Up", 125: "Down", 123: "Left", 124: "Right", 36: "Return", 53: "Escape", 51: "Backspace", 117: "Delete", 48: "Tab", 115: "Home", 119: "End", 116: "PageUp", 121: "PageDown"]
        let fkeys: [UInt16: Int] = [122: 1, 120: 2, 99: 3, 118: 4, 96: 5, 97: 6, 98: 7, 100: 8, 101: 9, 109: 10, 103: 11, 111: 12]
        var key: String?
        if let n = named[e.keyCode] { key = n } else if let n = fkeys[e.keyCode] { key = "F\(n)" } else if let c = e.charactersIgnoringModifiers?.uppercased(), c.count == 1 {
            let ch = c.first!
            if ch.isLetter || ch.isNumber { key = String(ch) } else if "`-=[]\\;',./".contains(ch) { key = String(ch) } else if ch == "+" { key = "Plus" }
        }
        guard let key else { return nil }
        return (mods + [key]).joined(separator: "+")
    }
}

private struct NoteListsTiles: View {
    @State private var columnsOn = WebSidebarController.defaults.bool(forKey: "folevi.noteColumns")

    var body: some View {
        HStack(alignment: .top, spacing: MacLook.Space.m) {
            tile(columns: false, name: "Cards and rows", caption: "Grid or rows")
            tile(columns: true, name: "Columns", caption: "List beside note")
        }
        .frame(maxWidth: .infinity)
        .onReceive(NotificationCenter.default.publisher(for: Notification.Name("com.folevi.noteColumnsChanged"))) { _ in
            let next = WebSidebarController.defaults.bool(forKey: "folevi.noteColumns")
            if columnsOn != next {
                columnsOn = next
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Note lists")
    }

    private func tile(columns: Bool, name: String, caption: String) -> some View {
        let selected = columnsOn == columns
        return Button {
            guard columnsOn != columns else { return }
            columnsOn = columns
            WebSidebarController.defaults.set(columns, forKey: "folevi.noteColumns")
            NotificationCenter.default.post(name: Notification.Name("com.folevi.noteColumnsChanged"), object: nil)
        } label: {
            VStack(alignment: .leading, spacing: MacLook.Space.s) {
                NoteListsThumbnail(columns: columns)
                    .aspectRatio(160.0 / 100.0, contentMode: .fit)
                    .frame(maxWidth: .infinity)
                HStack(alignment: .top, spacing: 7) {
                    ZStack {
                        Circle().fill(selected ? MacLook.Colors.accent : Color.clear)
                        Circle().strokeBorder(selected ? Color.clear : MacLook.Colors.secondary.opacity(0.55), lineWidth: 1)
                        if selected {
                            WebIconView(.check, size: 9, strokeWidth: 3)
                                .foregroundStyle(MacLook.Colors.onAccent)
                        }
                    }
                    .frame(width: 15, height: 15)
                    .padding(.top, 1)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(name)
                            .font(selected ? MacLook.Text.headline : MacLook.Text.body)
                            .foregroundStyle(MacLook.Colors.label)
                        Text(caption)
                            .font(MacLook.Text.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                    }
                    .lineLimit(1)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(6)
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .strokeBorder(selected ? MacLook.Colors.accent : MacLook.Colors.separator, lineWidth: selected ? 2 : 1)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.webHover(radius: 12))
        .accessibilityLabel(name)
        .accessibilityHint(caption)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }
}

private struct NoteListsThumbnail: View {
    let columns: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let bg = scheme == .dark ? Color.white.opacity(0.06) : Color.black.opacity(0.04)
        let pane = scheme == .dark ? Color.white.opacity(0.10) : Color.white
        let line = scheme == .dark ? Color.white.opacity(0.14) : Color.black.opacity(0.10)
        GeometryReader { _ in
            HStack(spacing: 4) {
                // Sidebar miniature
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(0..<4, id: \.self) { i in
                        RoundedRectangle(cornerRadius: 2)
                            .fill(i == 1 ? MacLook.Colors.accent.opacity(0.45) : line)
                            .frame(height: 5)
                    }
                    Spacer()
                }
                .padding(5)
                .frame(width: 34)
                .background(RoundedRectangle(cornerRadius: 5).fill(bg))

                if columns {
                    // Middle column miniature
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(0..<5, id: \.self) { i in
                            RoundedRectangle(cornerRadius: 2.5)
                                .fill(i == 1 ? MacLook.Colors.accent.opacity(0.25) : line)
                                .frame(height: 11)
                        }
                        Spacer()
                    }
                    .padding(4)
                    .frame(width: 44)
                    .background(RoundedRectangle(cornerRadius: 5).fill(pane))

                    // Open note pane miniature
                    VStack(alignment: .leading, spacing: 5) {
                        RoundedRectangle(cornerRadius: 2).fill(line).frame(width: 42, height: 6)
                        RoundedRectangle(cornerRadius: 2).fill(line.opacity(0.75)).frame(height: 4)
                        RoundedRectangle(cornerRadius: 2).fill(line.opacity(0.75)).frame(width: 46, height: 4)
                        Spacer()
                    }
                    .padding(6)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(RoundedRectangle(cornerRadius: 5).fill(pane))
                } else {
                    // Cards and rows miniature
                    VStack(spacing: 4) {
                        HStack(spacing: 4) {
                            RoundedRectangle(cornerRadius: 4).fill(pane)
                            RoundedRectangle(cornerRadius: 4).fill(pane)
                            RoundedRectangle(cornerRadius: 4).fill(pane)
                        }
                        HStack(spacing: 4) {
                            RoundedRectangle(cornerRadius: 4).fill(pane)
                            RoundedRectangle(cornerRadius: 4).fill(pane)
                            RoundedRectangle(cornerRadius: 4).fill(pane)
                        }
                    }
                    .padding(4)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(RoundedRectangle(cornerRadius: 5).fill(bg))
                }
            }
            .padding(6)
            .background(RoundedRectangle(cornerRadius: 8).fill(bg.opacity(0.6)))
        }
    }
}
#endif
