// End-to-end encryption in Settings (components/e2ee: PrivacyPanel, SetupWizard, LowerLevelDialog, RecoveryKeyPanel,
// EncryptionDevices): how private a space is, the features that may read it, the account's ways to unlock and the
// devices that hold the key. The page's key code does the work (e2ee.* commands); passphrases and recovery keys are
// held only by the dialog that shows them. Passkeys are added in the browser: the apps have none for encryption.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// The words the web uses (lib/e2ee/copy.ts).
enum EncryptionWords {
    static func title(_ level: E2eeLevel) -> String {
        switch level {
        case .standard: "Standard"
        case .selected: "Encrypted, with the features you pick"
        case .full: "Fully encrypted"
        }
    }

    static func body(_ level: E2eeLevel) -> String {
        switch level {
        case .standard: "Folevi's servers can read your notes so search, Foli AI, apps and email-to-note work everywhere. This is how Folevi works today."
        case .selected: "Your notes are encrypted on your devices before they're sent. Folevi can't read them. Features that need to read notes are off until you turn them on below, and each one says what it shares."
        case .full: "Your notes are encrypted on your devices and nothing is ever shared in a readable form. Search runs on your devices. Foli AI, apps, email-to-note and notification previews are off."
        }
    }

    static func method(_ kind: E2eeMethodKind) -> String {
        switch kind {
        case .recoveryKey: "Recovery key"
        case .passphrase: "Encryption passphrase"
        case .passkey: "Passkey"
        case .device: "Another device"
        }
    }

    static func methodBody(_ kind: E2eeMethodKind) -> String {
        switch kind {
        case .recoveryKey: "A code to print or save. Works anywhere."
        case .passphrase: "A passphrase only you know. Use a different one from your sign-in password."
        case .passkey: "Unlock with Face ID, Touch ID or your security key, in your browser."
        case .device: "Approve new devices from one you already use. Counts once you have two."
        }
    }

    struct Feature: Identifiable {
        let id: String
        let label: String
        let body: String
        let path: WritableKeyPath<E2eeSwitches, Bool>
    }

    @MainActor static let features: [Feature] = [
        Feature(id: "backgroundAi", label: "Foli AI in the background", body: "Catch me up, related notes, suggestions, routines and search by meaning. To work while you're away, they need a readable copy of your notes on Folevi's servers.", path: \.backgroundAi),
        Feature(id: "searchEverywhere", label: "Search everywhere", body: "Keeps a readable copy of titles, note text and text found in files on Folevi's servers, so search works instantly on any device. Off: search runs on each device.", path: \.searchEverywhere),
        Feature(id: "apps", label: "Apps and integrations", body: "Lets connected apps (MCP), the REST API, webhooks and calendar feeds read your notes. Keeps a readable copy on Folevi's servers for them.", path: \.apps),
        Feature(id: "emailToNote", label: "Email to note", body: "Mail you send to your Folevi address is readable by Folevi's servers while it arrives, then encrypted until one of your devices files it.", path: \.emailToNote),
        Feature(id: "webClipper", label: "Web clipper", body: "Clips are readable by Folevi's servers while they arrive, then encrypted until one of your devices files them.", path: \.webClipper),
        Feature(id: "notificationPreviews", label: "Notification previews", body: "Shows note titles and a short excerpt in push notifications, emails and reminders. Off: notifications only say that something happened.", path: \.notificationPreviews),
    ]

    /// What Folevi can read at each level (copy.meaning), Standard first.
    static let meaning: [(String, [String])] = {
        let read = "Folevi can read it", sealed = "Encrypted", ifOn = "Only if you turn it on", off = "Off"
        return [
            ("Your notes, titles, folder and tag names, icons, covers, comments, attachments and history", [read, sealed, sealed]),
            ("Search on Folevi's servers", [read, ifOn, off]),
            ("Foli AI", [read, ifOn, off]),
            ("Foli AI in the background", [read, ifOn, off]),
            ("Apps and integrations", [read, ifOn, off]),
            ("Email to note and web clipper", [read, ifOn, off]),
            ("Notification previews", [read, ifOn, off]),
        ]
    }()
    static let always = "Your name, email and plan. Workspace names, members and roles. Who can open which note. When notes are created, changed and deleted, how big they are and how they're arranged in folders. Who is mentioned or commented where. Reminder times and daily note dates. The devices you use."
    static let things = [
        "Notes are encrypted from the moment you turn this on. Copies made before then can stay in Folevi's backups for up to 30 days.",
        "Your devices keep a readable copy so Folevi works offline.",
        "People you share with can copy what they see.",
        "If you lose every way to unlock, nobody can read your encrypted notes again, not even Folevi.",
    ]
}

extension MacSettingsModel {
    /// A space's encryption, live (`e2ee.settings`).
    func encryption(_ space: String) -> ValueStore<E2eeSettingsValue> { frame.encryptionStore(space) }
}

@MainActor private var encryptionStores = NSMapTable<FrameModel, EncryptionStores>.weakToStrongObjects()
private final class EncryptionStores {
    var bySpace: [String: ValueStore<E2eeSettingsValue>] = [:]
    var members: [String: ValueStore<E2eeMembersValue>] = [:]
}

extension FrameModel {
    /// One subscription a space, shared by Settings' pages and the sidebar's progress line.
    func encryptionStore(_ space: String) -> ValueStore<E2eeSettingsValue> {
        let stores = encryptionStores.object(forKey: self) ?? EncryptionStores()
        encryptionStores.setObject(stores, forKey: self)
        if let s = stores.bySpace[space] { return s }
        let s = client.watch(.e2eeSettings(space: space))
        stores.bySpace[space] = s
        return s
    }

    /// Who in an encrypted workspace still waits for its key.
    func encryptionMembers(_ space: String) -> ValueStore<E2eeMembersValue> {
        let stores = encryptionStores.object(forKey: self) ?? EncryptionStores()
        encryptionStores.setObject(stores, forKey: self)
        if let s = stores.members[space] { return s }
        let s = client.watch(.e2eeMembers(space: space))
        stores.members[space] = s
        return s
    }
}

/// The sidebar's one line while the open space is being encrypted or decrypted; it opens Settings > Privacy.
public struct EncryptionSidebarLine: View {
    let model: FrameModel
    public init(model: FrameModel) { self.model = model }

    public var body: some View {
        if let session = model.session.value, session.mode == .account {
            let workspace = session.spaces.first { $0.id == session.space && $0.kind == .workspace }
            if let p = model.encryptionStore(workspace?.id ?? "personal").value?.progress {
                Button { model.open(.web(workspace == nil ? "/settings/privacy" : "/settings/workspace-privacy")) } label: {
                    VStack(alignment: .leading, spacing: 5) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            MacSymbol(p.paused ? "pause" : "lock", size: 11, weight: .medium)
                            Text(p.paused ? "Paused. Open Folevi on a device to continue." : p.line).font(MacLook.Text.small).multilineTextAlignment(.leading)
                        }
                        GeometryReader { g in
                            Capsule().fill(MacLook.Colors.label.opacity(0.1))
                                .overlay(alignment: .leading) { Capsule().fill(MacLook.Colors.label).frame(width: max(g.size.width * min(1, p.fraction), 4)) }
                        }
                        .frame(height: 4)
                    }
                    .foregroundStyle(MacLook.Colors.secondary)
                    .padding(.horizontal, MacLook.rowPadding).padding(.vertical, 6)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: MacLook.rowRadius, style: .continuous))))
                .accessibilityLabel(p.line)
                .accessibilityHint("Opens Privacy settings")
                .padding(.horizontal, MacLook.sidebarInset).padding(.vertical, 6)
            }
        }
    }
}

// MARK: Privacy

struct EncryptionSettings: View {
    let model: MacSettingsModel
    /// Nil: Personal.
    let workspace: SpaceInfo?
    @Environment(\.colorScheme) private var scheme

    private var space: String { workspace?.id ?? "personal" }

    var body: some View {
        let store = model.encryption(space)
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SMuted(intro(store.value)).frame(maxWidth: 560, alignment: .leading)
            if let v = store.value {
                if let p = v.progress { EncryptionProgressCard(model: model, progress: p) }
                if v.level != .standard, v.keyHolders == 1, workspace != nil {
                    SMuted("Only you can unlock this workspace. If you lose your recovery methods, its notes are gone. Make sure another admin has set up encryption.")
                }
                levels(v)
                if v.state == .locked || v.state == .unlocking { lockedCard }
                if v.level == .selected { features(v) }
                if v.state != .none { ways(v) }
            } else if let e = store.error {
                SMuted(e.message)
            } else {
                SMuted("Loading…")
            }
        }
        .id(space)
    }

    private func intro(_ v: E2eeSettingsValue?) -> String {
        guard let w = workspace else { return "Choose how much of your Personal space Folevi's servers can read. Workspaces have their own setting, chosen by their admins." }
        return v?.canManage == false ? "Only this workspace's owner and admins can change these settings." : "Choose what Folevi's servers can read in \(w.name). Only the owner and admins can change this."
    }

    private func levels(_ v: E2eeSettingsValue) -> some View {
        SettingsCard("How private your notes are") {
            VStack(alignment: .leading, spacing: 16) {
                SettingsDivided(E2eeLevel.allCases.map(LevelRow.init), gap: 14) { row in
                    HStack(alignment: .top, spacing: 16) {
                        VStack(alignment: .leading, spacing: 2) {
                            SText(EncryptionWords.title(row.level), "row.label")
                            SText(EncryptionWords.body(row.level), "row.hint")
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if row.level == v.level {
                            SText("Current", "device.here", lines: 1)
                        } else if v.canManage {
                            SButton(v.level == .standard ? "Turn on…" : row.level == .standard ? "Turn off…" : "Change…") { change(to: row.level, from: v) }
                                .accessibilityLabel("Change to \(EncryptionWords.title(row.level))")
                                // Turning on again waits for the decrypting to end.
                                .disabled(v.progress != nil || (v.state != .none && v.state != .unlocked))
                        }
                    }
                }
                if v.lockedCount > 0 { SMuted("\(v.lockedCount) \(v.lockedCount == 1 ? "folder or note is" : "folders and notes are") always fully encrypted.") }
                SMuted("You can also mark single folders or notes as Always fully encrypted from their menu.")
                SButton("What each choice means", variant: .quiet) { EncryptionDialogs.show { EncryptionMeaningDialog() } }
            }
        }
    }

    private struct LevelRow: Identifiable {
        let level: E2eeLevel
        var id: String { level.rawValue }
    }

    private func change(to level: E2eeLevel, from v: E2eeSettingsValue) {
        if v.level == .standard {
            EncryptionDialogs.show { EncryptionSetupDialog(model: model, space: space, workspaceName: workspace?.name, level: level) }
        } else if level == .full {
            settingsConfirm("Change to Fully encrypted?", message: "Folevi will delete the readable copies your features use.", confirm: "Change", destructive: false, in: NSApp.keyWindow) {
                Task { await model.setEncryptionLevel(space, .full) }
            }
        } else {
            EncryptionDialogs.show { EncryptionLowerDialog(model: model, space: space, level: level, kinds: Set(v.methods.map(\.kind))) }
        }
    }

    private var lockedCard: some View {
        SettingsCard("Locked on this \(ThisDevice.noun)", description: "Open an encrypted note, or the Vault, to unlock. Then you can change these settings here.") { EmptyView() }
    }

    private func features(_ v: E2eeSettingsValue) -> some View {
        SettingsCard("Features that need to read your notes", description: "Folders and notes marked Always fully encrypted never use these features.") {
            VStack(alignment: .leading, spacing: 16) {
                HStack(alignment: .top, spacing: 16) {
                    VStack(alignment: .leading, spacing: 2) {
                        SText("Foli AI", "row.label")
                        SText("When you use Foli AI, the notes it needs are sent to it in a readable form for that request. Nothing is kept on Folevi's servers afterwards.", "row.hint")
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    SettingsSelect(options: [.init(value: "off", label: "Off"), .init(value: "ask", label: "Ask me each time"), .init(value: "auto", label: "Automatically")], value: v.switches.foliAi.rawValue, width: 170, disabled: !v.canManage) { (choice: String) async -> Bool in
                        var next = current(v)
                        next.foliAi = E2eeAiSwitch(rawValue: choice) ?? .off
                        return await save(next)
                    }
                    .accessibilityLabel("Foli AI")
                }
                ForEach(EncryptionWords.features) { f in
                    SettingsSwitchRow(label: f.label, hint: f.body, isOn: v.switches[keyPath: f.path], disabled: !v.canManage) { on in
                        var next = current(v)
                        next[keyPath: f.path] = on
                        return await save(next)
                    }
                }
            }
        }
    }

    /// The switches as they are now: one flipped a moment ago isn't undone by the next.
    private func current(_ v: E2eeSettingsValue) -> E2eeSwitches { model.encryption(space).value?.switches ?? v.switches }

    private func save(_ next: E2eeSwitches) async -> Bool {
        await model.perform(.e2eeSwitchesSet(space: space, switches: next)) != nil
    }

    private func ways(_ v: E2eeSettingsValue) -> some View {
        SettingsCard("Ways to unlock", description: "If this device is lost, these are how you get back in. Keep at least two. They open every encrypted space you have.") {
            VStack(alignment: .leading, spacing: 12) {
                SettingsDivided(v.methods.filter { $0.kind != .device }.map(MethodRow.init), gap: 12) { row in
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                            SText(EncryptionWords.method(row.method.kind), "row.label")
                            SText("Added \(Date(timeIntervalSince1970: row.method.createdAt / 1000).formatted(date: .abbreviated, time: .omitted))", "row.hint")
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if v.state == .unlocked {
                            if row.method.kind != .passkey {
                                SButton("Replace…", size: .sm) { add(row.method.kind) }
                                    .accessibilityLabel("Replace \(EncryptionWords.method(row.method.kind))")
                            }
                            SButton("Remove…", size: .sm) { remove(row.method) }
                                .accessibilityLabel("Remove \(EncryptionWords.method(row.method.kind))")
                                .disabled(!Self.canRemove(row.method, from: v))
                        }
                    }
                }
                if v.state == .unlocked {
                    let missing = [E2eeMethodKind.recoveryKey, .passphrase].filter { k in !v.methods.contains { $0.kind == k } }
                    if !missing.isEmpty {
                        SettingsButtons {
                            ForEach(missing, id: \.self) { k in SButton("Add \(EncryptionWords.method(k).lowercased())…") { add(k) } }
                        }
                    }
                    SMuted("To use a passkey, open Folevi in your browser and set it up there.")
                }
                if v.kinds.count <= 2 { SMuted("You need at least two ways to unlock. Add another before removing one.") }
                SMuted("\(v.devices.filter(\.canUnlock).count) \(v.devices.filter(\.canUnlock).count == 1 ? "device" : "devices") can unlock your encrypted notes.")
                SButton("Manage devices") { model.frame.open(.web("/settings/devices")) }
            }
        }
    }

    private struct MethodRow: Identifiable {
        let method: E2eeMethodRow
        var id: String { method.id }
    }

    /// Two kinds must stay: the last of its kind goes only when two others are left (the server checks it too).
    static func canRemove(_ m: E2eeMethodRow, from v: E2eeSettingsValue) -> Bool {
        if v.methods.contains(where: { $0.kind == m.kind && $0.id != m.id }) { return true }
        return v.kinds.filter { $0 != m.kind }.count >= 2
    }

    private func add(_ kind: E2eeMethodKind) {
        EncryptionDialogs.show { EncryptionSetupDialog(model: model, space: space, workspaceName: nil, level: nil, start: kind == .recoveryKey ? .recovery : .passphrase) }
    }

    private func remove(_ m: E2eeMethodRow) {
        let name = EncryptionWords.method(m.kind)
        settingsConfirm("Remove \(name.lowercased())?", message: "It won't unlock your encrypted notes any more.", confirm: "Remove", in: NSApp.keyWindow) {
            Task { await model.perform(.e2eeMethodRemove(id: m.id), done: "Removed \(name.lowercased())") }
        }
    }
}

extension MacSettingsModel {
    /// Raises a space's level (lowering asks for a recovery method: EncryptionLowerDialog).
    @discardableResult
    func setEncryptionLevel(_ space: String, _ level: E2eeLevel) async -> Bool {
        await perform(.e2eeLevelSet(space: space, level: level), done: "Changed to \(EncryptionWords.title(level))") != nil
    }
}

/// "Encrypting your notes: 1,240 of 1,800", what's left, and trying the failed ones again.
struct EncryptionProgressCard: View {
    let model: MacSettingsModel
    let progress: E2eeProgress

    var body: some View {
        SettingsCard(progress.line) {
            VStack(alignment: .leading, spacing: 8) {
                ProgressView(value: min(1, max(0, progress.fraction))).accessibilityLabel(progress.line)
                SMuted(progress.paused ? "Paused. Open Folevi on a device to continue." : progress.details)
                if progress.failed > 0 {
                    HStack(spacing: 12) {
                        SMuted("\(progress.failed) \(progress.failed == 1 ? "note" : "notes") couldn't be done.")
                        SButton("Try again", size: .sm) { Task { await model.perform(.e2eeProgressRetry) } }
                    }
                }
            }
        }
    }
}

// MARK: Devices

/// Settings > Devices, once the account has encryption: what holds the key, and removing one.
struct EncryptionDevicesCard: View {
    let model: MacSettingsModel

    var body: some View {
        if let v = model.encryption("personal").value, v.state != .none {
            SettingsCard("Encrypted notes", description: "Devices and browsers that can unlock your encrypted notes. Removing one also signs it out.") {
                SettingsDivided(v.devices.map(DeviceRow.init), gap: 10, line: "row") { row in
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                            SText(row.device.current ? "\(row.device.label) · This device" : row.device.label, "row.label")
                            SText("\(Self.standing(row.device)) · Seen \(RelativeDateTimeFormatter().localizedString(for: Date(timeIntervalSince1970: row.device.lastSeenAt / 1000), relativeTo: Date()))", "row.hint")
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if !row.device.current, v.state == .unlocked {
                            SButton("Remove…", size: .sm) {
                                EncryptionDialogs.show { EncryptionRemoveDeviceDialog(model: model, device: row.device, hasPassphrase: v.methods.contains { $0.kind == .passphrase }, hasPasskey: v.methods.contains { $0.kind == .passkey }) }
                            }
                            .accessibilityLabel("Remove \(row.device.label) from encryption")
                        }
                    }
                }
            }
        }
    }

    private struct DeviceRow: Identifiable {
        let device: E2eeDeviceRow
        var id: String { device.id }
    }

    static func standing(_ d: E2eeDeviceRow) -> String {
        d.kind == "session" ? "Public session" : d.canUnlock ? "Can unlock encrypted notes" : "Can't unlock encrypted notes"
    }
}

// MARK: dialogs

@MainActor
enum EncryptionDialogs {
    static func show<V: View>(@ViewBuilder _ content: () -> V) {
        guard let window = NSApp.keyWindow else { return }
        SettingsDialogWindow.show(over: window, content: content)
    }

    static func close() { SettingsDialogWindow.closeCurrent() }
}

private struct EncryptionProblem: View {
    let text: String?
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        if let text { SText(text, "row.hint", color: SettingsColor.v("color-danger", scheme)) }
    }
}

/// Turning encryption on, or adding one way to unlock (SetupWizard.tsx). With a `level`: before you start, at least
/// two ways to unlock, then the choice again before anything is encrypted.
struct EncryptionSetupDialog: View {
    enum Step { case start, methods, recovery, check, passphrase, confirm, done }
    let model: MacSettingsModel
    let space: String
    let workspaceName: String?
    /// Nil: only adding or replacing a way to unlock.
    let level: E2eeLevel?
    @State private var step: Step
    @State private var key: String?
    @State private var group3 = ""
    @State private var group7 = ""
    @State private var passphrase = ""
    @State private var again = ""
    @State private var problem: String?
    @State private var busy = false

    init(model: MacSettingsModel, space: String, workspaceName: String?, level: E2eeLevel?, start: Step = .start) {
        self.model = model
        self.space = space
        self.workspaceName = workspaceName
        self.level = level
        _step = State(initialValue: start)
    }

    private var value: E2eeSettingsValue? { model.encryption(space).value }
    private var kinds: [E2eeMethodKind] { value?.kinds ?? [] }

    var body: some View {
        SettingsDialogView(title: title, description: subtitle, width: 460, close: { if !busy { EncryptionDialogs.close() } }) {
            VStack(alignment: .leading, spacing: 12) {
                content
                EncryptionProblem(text: problem)
                Spacer(minLength: 0)
            }
            .frame(height: 240, alignment: .top)
            .onChange(of: group3) { problem = nil }
            .onChange(of: group7) { problem = nil }
            .onChange(of: passphrase) { problem = nil }
            .onChange(of: again) { problem = nil }
        } footer: {
            footer
        }
        .task { if step == .recovery, key == nil { await makeKey() } }
    }

    private var title: String {
        switch step {
        case .start: workspaceName == nil ? "Turn on encryption" : "Encrypt this workspace"
        case .methods: "Ways to unlock"
        case .recovery: "Your recovery key"
        case .check: "Check the key you saved"
        case .passphrase: "Encryption passphrase"
        case .confirm: workspaceName.map { "Encrypt \($0)" } ?? "Encrypt my Personal space"
        case .done: "Encryption is on"
        }
    }

    private var subtitle: String {
        switch step {
        case .start: "Turning on encryption takes a few minutes. Your notes stay usable while Folevi encrypts them in the background."
        case .methods: "If this device is lost, you'll need another way to unlock your notes. Pick at least two."
        case .recovery: "Keep this somewhere safe, away from this device. Anyone with it can unlock your notes."
        case .check: "Type group 3 and group 7 from the key you saved. This makes sure you can find it if you ever need it."
        case .passphrase: "If you forget it and lose your other ways to unlock, your notes can't be recovered."
        case .confirm: "Check your choices."
        case .done: "Folevi is encrypting your existing notes in the background. You can keep working."
        }
    }

    @ViewBuilder private var content: some View {
        switch step {
        case .start:
            if workspaceName != nil { SMuted("Every member will need to set up encryption to open it. Members without it lose access until they do.") }
            SMuted(EncryptionWords.things[0])
            SMuted(EncryptionWords.things[3])
        case .methods:
            ForEach([E2eeMethodKind.recoveryKey, .passphrase, .device], id: \.self) { kind in
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                        SText(EncryptionWords.method(kind), "row.label")
                        SText(EncryptionWords.methodBody(kind), "row.hint")
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if kinds.contains(kind) {
                        SText("Added", "device.here", lines: 1)
                    } else if kind != .device {
                        SButton("Add", size: .sm) { problem = nil; if kind == .recoveryKey { Task { await makeKey() } } else { step = .passphrase } }
                            .accessibilityLabel("Add \(EncryptionWords.method(kind).lowercased())")
                            .disabled(busy)
                    }
                }
            }
            SMuted("To use a passkey, open Folevi in your browser and set it up there.")
        case .recovery:
            if let key { EncryptionKeyCard(key: key, email: model.session?.profile.email ?? "", model: model) } else if problem == nil { SSpinner() }
        case .check:
            HStack(alignment: .top, spacing: 12) {
                SettingsLabelled(label: "Group 3") { SettingsField(placeholder: "4 characters", text: $group3) { confirmKey() } }
                SettingsLabelled(label: "Group 7") { SettingsField(placeholder: "4 characters", text: $group7) { confirmKey() } }
            }
        case .passphrase:
            SettingsLabelled(label: "Passphrase") { SettingsField(placeholder: "", text: $passphrase, secure: true) }
            SettingsLabelled(label: "Type it again") { SettingsField(placeholder: "", text: $again, secure: true) { savePassphrase() } }
            SMuted("Use at least 12 characters. A few unrelated words are easy to remember and hard to guess.")
        case .confirm:
            if let level {
                SettingsTerms(rows: [
                    ("Level", EncryptionWords.title(level), nil),
                    ("Ways to unlock", kinds.map(EncryptionWords.method).joined(separator: ", "), nil),
                ])
                if level == .selected { SMuted("Foli AI asks you each time. You can turn other features on later in Settings > Privacy.") }
            }
        case .done:
            if let p = value?.progress { ProgressView(value: min(1, max(0, p.fraction))); SMuted(p.line) }
        }
    }

    @ViewBuilder private var footer: some View {
        switch step {
        case .start:
            SButton("Cancel") { EncryptionDialogs.close() }.disabled(busy)
            SButton(busy ? "Setting up…" : "Continue", variant: .primary) { begin() }.disabled(busy)
        case .methods:
            SMuted("\(min(kinds.count, 2)) of 2 needed")
            SButton("Cancel") { EncryptionDialogs.close() }.disabled(busy)
            SButton("Continue", variant: .primary) { step = .confirm }.disabled(busy || kinds.count < 2)
        case .recovery:
            SButton(level == nil ? "Cancel" : "Back") { leave() }
            SButton("I've saved it", variant: .primary) { step = .check }.disabled(key == nil)
        case .check:
            SButton("Show the key again") { problem = nil; step = .recovery }.disabled(busy)
            SButton("Check and continue", variant: .primary) { confirmKey() }.disabled(busy || !groupsTyped)
        case .passphrase:
            SButton(level == nil ? "Cancel" : "Back") { leave() }.disabled(busy)
            SButton(busy ? "Saving…" : "Save passphrase", variant: .primary) { savePassphrase() }.disabled(busy)
        case .confirm:
            SButton("Back") { problem = nil; step = .methods }.disabled(busy)
            SButton(busy ? "Turning on…" : "Turn on encryption", variant: .primary) { turnOn() }.disabled(busy)
        case .done:
            SButton("Done", variant: .primary) { EncryptionDialogs.close() }
        }
    }

    private var groupsTyped: Bool { [group3, group7].allSatisfy { $0.trimmingCharacters(in: .whitespaces).count == 4 } }

    /// Back to the ways to unlock, or out when only one was being added. What was typed goes.
    private func leave() {
        clearSecrets()
        problem = nil
        if level == nil { EncryptionDialogs.close() } else { step = .methods }
    }

    private func clearSecrets() {
        key = nil
        group3 = ""
        group7 = ""
        passphrase = ""
        again = ""
    }

    private func attempt(_ work: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        problem = nil
        Task {
            do { try await work() } catch { problem = MacSettingsModel.message(error) }
            busy = false
        }
    }

    private func begin() {
        attempt {
            _ = try await model.client.command(.e2eeKeysCreate)
            step = kinds.count >= 2 ? .confirm : .methods
        }
    }

    private func makeKey() async {
        busy = true
        problem = nil
        do {
            key = try await model.client.command(.e2eeRecoveryKeyCreate).key
            step = .recovery
        } catch { problem = MacSettingsModel.message(error) }
        busy = false
    }

    private func confirmKey() {
        guard groupsTyped else { return }
        attempt {
            _ = try await model.client.command(.e2eeRecoveryKeyConfirm(group3: group3, group7: group7))
            model.frame.toast("Recovery key added")
            leave()
        }
    }

    private func savePassphrase() {
        if passphrase.count < 12 { problem = "Use at least 12 characters."; return }
        if passphrase != again { problem = "The two passphrases don't match."; return }
        attempt {
            _ = try await model.client.command(.e2eePassphraseSet(passphrase: passphrase))
            model.frame.toast("Encryption passphrase added")
            leave()
        }
    }

    private func turnOn() {
        guard let level else { return }
        attempt {
            _ = try await model.client.command(.e2eeLevelSet(space: space, level: level))
            step = .done
        }
    }
}

/// The recovery key's nine groups, numbered, with Copy, Save and (on the Mac) Print.
struct EncryptionKeyCard: View {
    let key: String
    let email: String
    let model: MacSettingsModel

    static func file(_ key: String, email: String, on date: Date = Date()) -> String {
        "Folevi recovery key\n\n\(key)\n\nKeep this somewhere safe, away from your devices. Anyone with it can unlock your encrypted notes.\nAccount: \(email)\nMade on \(date.formatted(date: .long, time: .omitted))\n"
    }

    var body: some View {
        let groups = key.split(separator: "-").map(String.init)
        VStack(alignment: .leading, spacing: 12) {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                ForEach(Array(groups.enumerated()), id: \.offset) { i, g in
                    HStack(spacing: 6) {
                        Text("\(i + 1)").font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
                        Text(g).font(MacLook.pick(WebFont.uiMono(13), .system(.body, design: .monospaced))).foregroundStyle(MacLook.Colors.label)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 6)
                    .background(RoundedRectangle(cornerRadius: 6).fill(MacLook.Colors.hover))
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("Group \(i + 1): \(g.map(String.init).joined(separator: " "))")
                }
            }
            SettingsButtons {
                SButton("Copy") {
                    NSPasteboard.general.clearContents()
                    NSPasteboard.general.setString(key, forType: .string)
                    model.frame.toast("Recovery key copied")
                }
                SButton("Save…") { save() }
                #if os(macOS)
                SButton("Print…") { printKey() }
                #endif
            }
        }
    }

    private func save() {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = "Folevi recovery key.txt"
        let text = Self.file(key, email: email)
        panel.choose { response in
            guard response == .OK, let url = panel.url else { return }
            do { try text.write(to: url, atomically: true, encoding: .utf8) } catch { model.frame.toast("The recovery key couldn't be saved there.", tone: .error) }
        }
    }

    #if os(macOS)
    private func printKey() {
        let view = NSTextView(frame: NSRect(x: 0, y: 0, width: 468, height: 648))
        view.font = .monospacedSystemFont(ofSize: 13, weight: .regular)
        view.string = Self.file(key, email: email)
        let print = NSPrintOperation(view: view)
        print.jobTitle = "Folevi recovery key"
        print.run()
    }
    #endif
}

/// A lower level (LowerLevelDialog.tsx): one recovery method again, typed here, proves who's asking.
struct EncryptionLowerDialog: View {
    let model: MacSettingsModel
    let space: String
    let level: E2eeLevel
    @State private var method: E2eeRecheckMethod
    @State private var secret = ""
    @State private var problem: String?
    @State private var busy = false
    private let methods: [E2eeRecheckMethod]

    init(model: MacSettingsModel, space: String, level: E2eeLevel, kinds: Set<E2eeMethodKind>) {
        self.model = model
        self.space = space
        self.level = level
        methods = (kinds.contains(.passphrase) ? [.passphrase] : []) + (kinds.contains(.recoveryKey) ? [.recovery] : [])
        _method = State(initialValue: kinds.contains(.passphrase) ? .passphrase : .recovery)
    }

    private var off: Bool { level == .standard }

    var body: some View {
        SettingsDialogView(title: off ? "Turn off encryption?" : "Turn on feature choices?", description: off ? "Folevi will decrypt your notes and store them in a readable form again. Search, Foli AI and apps will read them like before. This takes a while and runs in the background." : "Nothing changes until you turn a feature on.", width: 460, close: { if !busy { EncryptionDialogs.close() } }) {
            VStack(alignment: .leading, spacing: 12) {
                if methods.isEmpty {
                    SMuted("Add a recovery key or a passphrase first. This change asks for one of them.")
                } else {
                    SMuted("To confirm, unlock with one of your recovery methods.")
                    if methods.count > 1 {
                        SettingsSelect(options: [.init(value: E2eeRecheckMethod.passphrase.rawValue, label: "Encryption passphrase"), .init(value: E2eeRecheckMethod.recovery.rawValue, label: "Recovery key")], value: method.rawValue, onChange: { v in
                            method = E2eeRecheckMethod(rawValue: v) ?? .passphrase
                            secret = ""
                            problem = nil
                        })
                    }
                    SettingsLabelled(label: method == .passphrase ? "Encryption passphrase" : "Recovery key") {
                        SettingsField(placeholder: "", text: $secret, secure: method == .passphrase) { submit() }
                    }
                }
                EncryptionProblem(text: problem)
                Spacer(minLength: 0)
            }
            .frame(height: 170, alignment: .top)
            .onChange(of: secret) { problem = nil }
        } footer: {
            SButton("Cancel") { EncryptionDialogs.close() }.disabled(busy)
            SButton(off ? "Turn off encryption" : "Change", variant: off ? .danger : .primary) { submit() }.disabled(busy || methods.isEmpty || secret.isEmpty)
        }
    }

    private func submit() {
        guard !busy, !secret.isEmpty else { return }
        busy = true
        Task {
            do {
                let r = try await model.client.command(.e2eeLevelSet(space: space, level: level, method: method, secret: secret))
                if r.status == .ok {
                    model.frame.toast(off ? "Turning off encryption. Folevi is decrypting your notes in the background." : "Changed to \(EncryptionWords.title(level))")
                    EncryptionDialogs.close()
                } else {
                    problem = r.message ?? "That didn't unlock your notes."
                }
            } catch { problem = MacSettingsModel.message(error) }
            busy = false
        }
    }
}

/// "Remove <device>?" (EncryptionDevices.tsx): changing the key too is on for a device not seen in two weeks, and
/// then the new recovery key shows, once.
struct EncryptionRemoveDeviceDialog: View {
    let model: MacSettingsModel
    let device: E2eeDeviceRow
    let hasPassphrase: Bool
    let hasPasskey: Bool
    @State private var changeKey: Bool
    @State private var passphrase = ""
    @State private var problem: String?
    @State private var busy = false
    @State private var newKey: String?

    init(model: MacSettingsModel, device: E2eeDeviceRow, hasPassphrase: Bool, hasPasskey: Bool, now: Date = Date()) {
        self.model = model
        self.device = device
        self.hasPassphrase = hasPassphrase
        self.hasPasskey = hasPasskey
        _changeKey = State(initialValue: Self.staleByNow(device, now: now))
    }

    static func staleByNow(_ d: E2eeDeviceRow, now: Date) -> Bool { now.timeIntervalSince1970 * 1000 - d.lastSeenAt > 14 * 86_400_000 }

    var body: some View {
        if let newKey {
            SettingsDialogView(title: "Your new recovery key", description: "Your encryption key changed, so the old recovery key no longer works. Save this one.", width: 460, close: { EncryptionDialogs.close() }) {
                EncryptionKeyCard(key: newKey, email: model.session?.profile.email ?? "", model: model)
                    .frame(height: 230, alignment: .top)
            } footer: {
                SButton("I've saved it", variant: .primary) { EncryptionDialogs.close() }
            }
        } else {
            SettingsDialogView(title: "Remove \(device.label)?", description: "It won't be able to unlock your encrypted notes any more, and it's signed out.", width: 460, close: { if !busy { EncryptionDialogs.close() } }) {
                VStack(alignment: .leading, spacing: 12) {
                    SCheckbox("Also change your encryption key", isOn: $changeKey)
                    SMuted("Do this if the device was lost or stolen. New notes get a key it never had.")
                    if changeKey, hasPassphrase {
                        SettingsLabelled(label: "Your encryption passphrase", hint: "Type it to keep it working with the new key. Left empty, it stops working and you can add it again.") {
                            SettingsField(placeholder: "", text: $passphrase, secure: true)
                        }
                    }
                    if changeKey, hasPasskey { SMuted("Your passkey stops working. Add it again in your browser.") }
                    EncryptionProblem(text: problem)
                    Spacer(minLength: 0)
                }
                .frame(height: 230, alignment: .top)
                .onChange(of: passphrase) { problem = nil }
            } footer: {
                SButton("Cancel") { EncryptionDialogs.close() }.disabled(busy)
                SButton(busy ? "Removing…" : "Remove", variant: .danger) { submit() }.disabled(busy)
            }
        }
    }

    private func submit() {
        guard !busy else { return }
        busy = true
        Task {
            do {
                let r = try await model.client.command(.e2eeDeviceRemove(id: device.id, changeKey: changeKey, passphrase: changeKey && !passphrase.isEmpty ? passphrase : nil))
                passphrase = ""
                model.frame.toast("\(device.label) can't unlock encrypted notes any more")
                if let key = r.key { newKey = key } else { EncryptionDialogs.close() }
            } catch { problem = MacSettingsModel.message(error) }
            busy = false
        }
    }
}

/// "What each choice means" (WhatEachChoiceMeans.tsx).
struct EncryptionMeaningDialog: View {
    var body: some View {
        SettingsDialogView(title: "What each choice means", description: nil, width: 460, close: { EncryptionDialogs.close() }) {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(EncryptionWords.meaning, id: \.0) { row in
                        VStack(alignment: .leading, spacing: 4) {
                            SText(row.0, "row.label")
                            ForEach(Array(zip(["Standard", "Features you pick", "Fully encrypted"], row.1)), id: \.0) { level, cell in
                                HStack { SMuted(level); Spacer(minLength: 8); SMuted(cell) }
                            }
                        }
                        .accessibilityElement(children: .combine)
                    }
                    SText("What Folevi can always see", "row.label")
                    SMuted(EncryptionWords.always)
                    SText("Things to know", "row.label")
                    ForEach(EncryptionWords.things, id: \.self) { SMuted($0) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.trailing, 8)
            }
            .frame(height: 400)
        } footer: {
            SButton("Close", variant: .primary) { EncryptionDialogs.close() }
        }
    }
}
#endif
