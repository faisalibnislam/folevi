// Settings' account sections on the Mac, drawn as the web's views/settings/*: Account (AccountSection.tsx), AI
// (AiSection.tsx), Notifications (NotificationsSection.tsx), Security (SecuritySection.tsx, SignInMethods.tsx,
// DeleteAccountCard.tsx), Devices (DevicesSection.tsx) and Offline & sync (SyncSection.tsx, the device's copy).
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// A row with a title, a muted sentence and a switch (AiSection.tsx PrefRow): the whole row flips it.
struct SettingsPrefRow: View {
    let label: String
    let body_: String
    let isOn: Bool
    var disabled = false
    let save: (Bool) async -> Bool

    var body: some View {
        SettingsToggleRow(isOn: isOn, label: label, disabled: disabled, alignment: MacLook.pick(.center, .top), spacing: 24, switchTop: 2, save: save) {
            VStack(alignment: .leading, spacing: 2) {
                SText(label, "ai.title")
                SText(body_, "ai.text")
            }
            .frame(maxWidth: MacLook.pick(.infinity, 560), alignment: .leading)
            // (Not on the Mac: the row gives its words the room up to the switch, and a spacer beside them took half of
            // it, so every sentence wrapped at the middle of the card.)
            #if !os(macOS)
            Spacer(minLength: 0)
            #endif
        }
    }
}

/// A labelled field (`label.text-subheadline > span.mb-1.font-medium`) with an optional hint under it.
struct SettingsLabelled<Content: View>: View {
    let label: String
    var hint: String?
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            SText(label, "field.label").padding(.bottom, 4)
            content
            if let hint { SText(hint, "row.hint").padding(.top, 4) }
        }
    }
}

// MARK: Account

struct AccountSettingsView: View {
    let model: MacSettingsModel
    @State private var name: String?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    var body: some View {
        let a = model.account.value
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SettingsCard("Profile") {
                VStack(alignment: .leading, spacing: 0) {
                    SText("Profile picture", "field.label").padding(.bottom, 8)
                    HStack(spacing: 16) {
                        avatar(a)
                        SButton(a?.avatarUrl == nil ? "Upload…" : "Change…") { pickAvatar() }
                        if a?.avatarUrl != nil { SButton("Remove", variant: .ghost) { Task { await model.perform(.settingsRemoveAvatar, done: "Removed") } } }
                    }
                    SText("PNG, JPEG, WebP or GIF, up to 2 MB. A square image works best.", "row.hint")
                        .padding(.top, 8).padding(.bottom, 20)
                    VStack(alignment: .leading, spacing: 16) {
                        SettingsLabelled(label: "Name") { SettingsField(placeholder: "", text: Binding(get: { name ?? a?.name ?? "" }, set: { name = $0 })) { save() } }
                        SettingsLabelled(label: "Email", hint: "Your sign-in address. Contact support to change it.") {
                            if native {
                                // A value, not a field: it can't be changed here.
                                Text(a?.email ?? "").font(MacLook.Text.body).foregroundStyle(SettingsColor.v("color-ink-muted", scheme)).textSelection(.enabled)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            } else {
                            Text(a?.email ?? "").webText(SettingsStyle.pair("input").resolve(scheme).text).foregroundStyle(SettingsColor.v("color-ink-muted", scheme))
                                .padding(.horizontal, 12).frame(maxWidth: .infinity, minHeight: 28, alignment: .leading)
                                .webBox(WebStyles.named("frame.sidebar.search"))
                            }
                        }
                        SettingsLabelled(label: "Time zone", hint: "Used for Today, the calendar and reminders.") {
                            #if os(macOS)
                            // A searchable picker by readable name and offset (MAC-28).
                            SettingsTimeZoneSelect(value: a?.timeZone ?? TimeZone.current.identifier) { z in
                                await model.perform(.settingsUpdate(timeZone: z), done: "Saved") != nil
                            }
                            #else
                            SettingsSelect(options: TimeZone.knownTimeZoneIdentifiers.map { .init(value: $0, label: $0) }, value: a?.timeZone ?? TimeZone.current.identifier, save: { z in
                                await model.perform(.settingsUpdate(timeZone: z), done: "Saved") != nil
                            })
                            #endif
                        }
                        SButton("Save", variant: .primary) { save() }
                            .disabled(!Self.canSave(name, stored: a?.name))
                    }
                    .frame(maxWidth: 448, alignment: .leading)
                }
            }
            AiSettingCard(model: model)
            EmailNotesCard(model: model)
        }
    }

    private func avatar(_ a: AccountSettings?) -> some View {
        ZStack {
            RoundedRectangle(cornerRadius: 12, style: .circular).fill(SettingsColor.v("glass-hover", scheme))
            if let url = a?.avatarUrl.flatMap(URL.init(string:)) {
                AsyncImage(url: url) { $0.resizable().scaledToFill() } placeholder: { Color.clear }.clipShape(RoundedRectangle(cornerRadius: 12, style: .circular))
            } else {
                Text(String((a?.name ?? "?").prefix(1)).uppercased()).sFont(.role(.title3), MacLook.Text.title3Strong).foregroundStyle(SettingsColor.v("color-heading", scheme))
            }
        }
        .frame(width: 56, height: 56)
    }

    /// There is a name to save: typed, not empty and not the one kept.
    static func canSave(_ typed: String?, stored: String?) -> Bool {
        guard let n = typed?.trimmingCharacters(in: .whitespaces), !n.isEmpty else { return false }
        return n != stored
    }

    private func save() {
        guard Self.canSave(name, stored: model.account.value?.name), let n = name?.trimmingCharacters(in: .whitespaces), !n.isEmpty else { return }
        Task { await model.perform(.settingsUpdate(name: n), done: "Saved") }
    }

    private func pickAvatar() {
        SettingsPicture.pick { data, type, name in
            Task { await model.perform(.settingsSetAvatar(data: data.base64EncodedString(), mimeType: type, name: name), done: "Saved") }
        } problem: { model.frame.toast($0, tone: .error) }
    }
}

/// Foli AI on or off for this person (AccountSection.tsx AiSettingCard).
struct AiSettingCard: View {
    let model: MacSettingsModel
    /// On the Foli AI page, whose title already names it: no heading over the card in the Settings window.
    var onItsPage = false
    @Environment(\.settingsNative) private var native

    static let what = "Foli AI answers from your notes, helps you write and sums notes up, powered by Google. When you use it, your request and the notes it needs are sent to Google; nothing is sent while it's off, and Foli AI's buttons are hidden."

    var body: some View {
        let ai = model.ai.value
        if MacLook.pick(native, false) {
            SettingsCard(onItsPage ? "" : "Foli AI", anchor: "Foli AI") {
                SettingsSwitchRow(label: "Use Foli AI", hint: Self.what, isOn: ai?.enabled ?? false) { on in await set(on) }
            }
        } else {
        // Every plan includes Foli AI since 2026-11-27, so no plan disables these switches.
        SettingsCard("Foli AI") {
            HStack(alignment: .top, spacing: 24) {
                SText(Self.what, "toggle.text")
                    .frame(maxWidth: 560, alignment: .leading)
                Spacer(minLength: 0)
                SettingsSwitch(isOn: ai?.enabled ?? false, label: "Foli AI", disabled: false) { on in await set(on) }
            }
        }
        }
    }

    private func set(_ on: Bool) async -> Bool {
        await model.perform(.settingsUpdate(aiEnabled: on), done: on ? "Foli AI turned on" : "Foli AI turned off") != nil
    }
}

// MARK: AI (account)

struct AccountAiSettings: View {
    let model: MacSettingsModel

    private struct Pref: Identifiable { var key: AiPrefKey, label: String, body: String, on: String, off: String; var id: String { key.rawValue } }
    private static let settings: [Pref] = [
        Pref(key: .memory, label: "Memory", body: "Let Foli AI remember things you approve, like the tone you like or words you use. You'll see and edit everything it remembers below.", on: "Memory turned on", off: "Memory turned off"),
        Pref(key: .suggestions, label: "Suggestions", body: "Quiet hints at the end of a note, such as related notes, possible duplicates, open questions and action items. They're found without sending anything to Foli AI.", on: "Suggestions turned on", off: "Suggestions turned off"),
        Pref(key: .attachments, label: "Read attachments", body: "Let Foli AI read files you add to a question, such as PDFs, images, text and spreadsheets, and transcribe recordings when you ask. Files are only read when you send them.", on: "Attachments turned on", off: "Attachments turned off"),
        Pref(key: .webResearch, label: "Web research", body: "Let Foli AI search the web and read pages you link when you ask it to, with links to what it found. This also turns on Research. Searches go through Google Search.", on: "Web research turned on", off: "Web research turned off"),
        Pref(key: .digests, label: "Digests", body: "A daily or weekly summary of what changed in your notes, saved as a note in your Inbox. It uses your AI credits and is never emailed.", on: "Digests turned on", off: "Digests turned off"),
    ]
    private static let images: [Pref] = [
        Pref(key: .deviceText, label: "Read text on your devices", body: "In the iPhone, iPad and Mac apps, the words in your images and handwriting are read on the device, so search finds them. Nothing is sent anywhere. The words in PDFs are always searchable.", on: "Images are read on your devices", off: "Images aren't read on your devices"),
        Pref(key: .readImages, label: "Read images with Foli AI", body: "In a browser, Foli AI reads the words in images you add, so search finds them. Each image uses a few AI credits. When this is off, choose Make text in images searchable in a note's menu whenever you want it.", on: "Foli AI reads images you add", off: "Foli AI doesn't read images you add"),
    ]

    var body: some View {
        let ai = model.ai.value
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            AiSettingCard(model: model, onItsPage: true)
            OwnAiKeyCard(model: model)
            SettingsCard("Conversations") {
                SettingsPrefRow(label: "Keep conversations", body_: "Your Foli AI conversations are saved so you can come back to them, rename, pin and search them. Only you can see them, unless you share one with your workspace. When this is off, a conversation is deleted as soon as you close it. Conversations you already have stay until you delete them.", isOn: ai?.history ?? true, disabled: false) { await set(.history, $0, "Conversations are kept", "New conversations aren't kept") }
            }
            SettingsCard("How Foli AI works for you", description: "The server checks each of these wherever the feature runs.") {
                SettingsDivided(Self.settings, gap: 14) { p in
                    SettingsPrefRow(label: p.label, body_: p.body, isOn: value(ai, p.key), disabled: false) { await set(p.key, $0, p.on, p.off) }
                }
            }
            SettingsCard("Search in images", description: "So search finds the words in your images and handwriting, like the words in your PDFs.") {
                SettingsDivided(Self.images, gap: 14) { p in
                    SettingsPrefRow(label: p.label, body_: p.body, isOn: value(ai, p.key), disabled: false) { await set(p.key, $0, p.on, p.off) }
                }
            }
            AiDigestCard(model: model)
            AiRoutinesCard(model: model)
            MemoryCard(model: model)
            AiExportCard(model: model)
        }
    }

    private func value(_ ai: AiSettings?, _ k: AiPrefKey) -> Bool {
        guard let ai else { return false }
        switch k {
        case .history: return ai.history
        case .memory: return ai.memory
        case .suggestions: return ai.suggestions
        case .attachments: return ai.attachments
        case .webResearch: return ai.webResearch
        case .digests: return ai.digests
        case .readImages: return ai.readImages
        case .deviceText: return ai.deviceText
        }
    }

    private func set(_ k: AiPrefKey, _ on: Bool, _ yes: String, _ no: String) async -> Bool {
        await model.perform(.settingsSetAiPref(key: k, on: on), done: on ? yes : no) != nil
    }
}

// MARK: Notifications

struct NotificationSettingsView: View {
    let model: MacSettingsModel
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    var body: some View {
        let n = model.notifications.value
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SettingsCard("Notifications", description: "Choose what reaches you in the app (the bell) and by email. Emails say who did what and where, with a link. They never include your notes or comment text; a reminder shows only its own to-do line. Security emails (new sign-ins, account deletion) can't be turned off.") {
                VStack(spacing: 0) {
                    HStack(alignment: .bottom, spacing: 8) {
                        SText("Notify me about", "row.hint", weight: 500).frame(maxWidth: .infinity, alignment: .leading)
                        SText("In app", "row.hint", weight: 500).frame(width: 72)
                        SText("Email", "row.hint", weight: 500).frame(width: 72)
                    }
                    .padding(.bottom, 8)
                    Rectangle().fill(SettingsColor.v("color-line", scheme)).frame(height: 1)
                    SettingsDivided(n?.topics ?? [], gap: 12, line: "row") { t in
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                                SText(t.label, "row.label")
                                SText(t.hint, "row.hint")
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            // (No "Saved" toast for each switch: it shows the change itself, and a failure says so.)
                            SettingsSwitch(isOn: t.inApp, label: "\(t.label) in the app") { on in await model.perform(.settingsSetNotificationTopic(topic: t.id, inApp: on)) != nil }.frame(width: 72)
                            if t.noEmail == true {
                                SText("Not yet", "row.hint").frame(width: 72).accessibilityLabel("\(t.label) by email: not yet")
                            } else {
                                SettingsSwitch(isOn: t.email, label: "\(t.label) by email") { on in await model.perform(.settingsSetNotificationTopic(topic: t.id, email: on)) != nil }.frame(width: 72)
                            }
                        }
                    }
                    .padding(.top, 12)
                }
                .settingsRowWidth(576, alignment: .center)
            }
            SettingsCard("Notifications on this \(ThisDevice.noun)", anchor: "notifications-device", description: "Reminders and mentions show up here even when Folevi isn’t open, following the In app choices above. A reminder shows its to-do line; a mention says only who and where.") {
                // (The Mac window calls the Mac app's own settings General.)
                SButton(native ? "Open General settings" : "Open Desktop app settings") { model.frame.open(.web("/settings/desktop")) }
            }
            SettingsCard("Email delivery", description: "How comment, reply and mention emails arrive. Shares, invitations and access changes are always sent as they happen.") {
                HStack(spacing: 16) {
                    VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                        SText("Send comment emails", "row.label")
                        SText("The daily digest lists what you haven’t read yet, by page title only, once a day.", "row.hint")
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    SettingsSelect(options: [.init(value: "off", label: "As they happen"), .init(value: "daily", label: "In a daily digest")], value: n?.digest ?? "off", width: 176, save: { v in
                        await model.perform(.settingsSetNotificationEmails(digest: NotificationEmailsArgs.Digest(rawValue: v)), done: "Saved") != nil
                    })
                }
                .settingsRowWidth(576, alignment: .center)
            }
            SettingsCard("Muted notes", description: "To stop hearing about comments on one note, open its … menu and choose Mute comment notifications. You’ll still hear when someone @mentions you there. Follow a note the same way to hear about every comment on it.") {
                SMuted("Nobody is ever notified about their own actions, or about pages they can’t open.")
            }
        }
    }
}

extension NotificationTopicSetting: Identifiable {}

// MARK: Security

struct SecuritySettingsView: View {
    let model: MacSettingsModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            PasswordCard(model: model)
            TwoFactorCard(model: model)
            PasskeysCard(model: model)
            SignInMethodsCard(model: model)
            DeleteAccountCard(model: model)
        }
    }

    static func methodName(_ m: String) -> String {
        switch m {
        case "password", "credential": "Password"
        case "google": "Google"
        case "apple": "Apple"
        case "passkey": "Passkey"
        default: m.capitalized
        }
    }
}

extension PasskeyRow: Identifiable {}
extension SessionRow: Identifiable {}

/// Delete account (DeleteAccountCard.tsx): typing the account's email schedules it, for 7 days it can be canceled,
/// and workspaces other people use come first.
struct DeleteAccountCard: View {
    let model: MacSettingsModel

    var body: some View {
        let me = J(model.convex("users.me").value?.data)["profile"]
        let email = me["email"].string ?? model.account.value?.email ?? ""
        let pending = me["status"].string == "pending_deletion"
        SettingsCard("Delete account", description: "Deletes your account, your Personal and everything in it after a 7-day grace period, along with workspaces you own that nobody else is in. Export your data first if you want to keep it.") {
            if pending {
                VStack(alignment: .leading, spacing: 12) {
                    SMuted("Scheduled for \(settingsDateTime(me["deletionScheduledFor"].number) ?? "soon").")
                    SButton("Cancel deletion") { Task { await model.mutate("users.cancelAccountDeletion", done: "Deletion canceled") } }
                }
            } else {
                let blockers = J(model.convex("users.deletionBlockers").value?.data)["workspaces"].array
                if !blockers.isEmpty {
                    let one = blockers.count == 1
                    VStack(alignment: .leading, spacing: 8) {
                        SMuted("You own \(one ? "a workspace" : "workspaces") other people use. Your account can’t be deleted until you make another member the owner (Members → Make owner) or delete \(one ? "it" : "them") (General → Delete workspace):")
                        ForEach(Array(blockers.enumerated()), id: \.offset) { _, w in
                            let n = Int(w["otherMembers"].number ?? 0)
                            SText("\(w["name"].string ?? "Workspace") · \(n) other \(n == 1 ? "member" : "members")", "row.label")
                        }
                    }
                } else {
                    SButton("Delete my account…", variant: .danger) {
                        settingsConfirmTyping("Delete your account?", message: "You can cancel within 7 days by signing in. After that, deletion is permanent and cannot be undone. You'll get a confirmation email.", match: email, confirm: "Schedule deletion", in: NSApp.keyWindow) { typed in
                            Task { await model.deleteAccount(confirmEmail: typed) }
                        }
                    }
                    .disabled(email.isEmpty)
                }
            }
        }
    }
}

// MARK: Devices

struct DevicesSettingsView: View {
    let model: MacSettingsModel
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let d = model.details.value
        let sessions = model.security.value?.sessions ?? []
        let others = sessions.filter { !$0.current }.count
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SettingsCard("Connected devices") {
                SettingsTerms(rows: [("Devices connected", d?.devicesActive.map { n in d?.deviceLimit.map { "\(n) of \($0)" } ?? "\(n)" } ?? "…", nil)])
            }
            EncryptionDevicesCard(model: model)
            SettingsCard("Signed in", description: "Browsers and apps signed in to your account. Signing a device out ends its session right away; it asks for your password and code to sign in again.") {
                VStack(alignment: .leading, spacing: 12) {
                    if model.security.value == nil { SMuted("Loading…") }
                    if !sessions.isEmpty { SettingsDivided(sessions, gap: 10, line: "row") { s in
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                                SText(s.current ? "\(s.label) · This device" : s.label, "row.label")
                                SText(Self.facts(s), "row.hint")
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            if !s.current { SButton("Sign out", size: .sm) { Task { await model.perform(.sessionRevoke(id: s.id), done: "Signed out") } } }
                        }
                    } }
                    SButton("Sign out of all other devices", variant: .danger) { signOutOthers(others) }.disabled(others == 0)
                }
            }
        }
    }

    /// "Folevi for Mac · Signed in 12 Oct 2026 · active 2 hours ago".
    static func facts(_ s: SessionRow) -> String {
        "\(s.client) · \(s.createdAt.map { "Signed in \(settingsDate($0)) · " } ?? "")active \(settingsRelative(s.lastSeenAt))"
    }

    private func signOutOthers(_ n: Int) {
        settingsConfirm("Sign out everywhere else?", message: "\(n) other \(n == 1 ? "device" : "devices") will be signed out right away. This device stays signed in.", confirm: "Sign out others", in: NSApp.keyWindow) {
            Task {
                guard let r = await model.mutate("users.revokeOtherSessions") else { return }
                let ended = Int(J(r)["ended"].number ?? 0)
                model.frame.toast("Signed out \(ended) other \(ended == 1 ? "device" : "devices")")
            }
        }
    }
}

// MARK: Offline & sync

struct SyncSettingsView: View {
    let model: MacSettingsModel

    var body: some View {
        // (Read so a Retry, which replaces the store, draws the new one.)
        let _ = model.storageGeneration
        let store = model.storage
        let s = store.value
        let sync = model.sync.value
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SettingsCard("This \(ThisDevice.noun)", description: "Folevi keeps your recent documents and every unsent change on this \(ThisDevice.noun), so you can keep writing offline and nothing is lost if a window closes.") {
                VStack(alignment: .leading, spacing: 16) {
                    // While the copy fills (Keep all on, or Download everything now): how far each space has got.
                    let filling = (s?.spaces ?? []).filter { $0.phase == "listing" || $0.phase == "filling" }
                    let downloading: [(String, String, Color?)] = (s?.available == true && s?.keepAll == true) ? filling.map { sp in
                        (filling.count > 1 ? "Downloading \(sp.name)" : "Downloading notes",
                         sp.total.map { "\(sp.have.formatted()) of \($0.formatted())" } ?? (sp.phase == "listing" ? "Getting the list…" : sp.have.formatted()), nil)
                    } : []
                    SettingsTerms(rows: [
                        ("Connection", model.session?.online == false ? "Offline" : "Online", nil),
                        ("Changes waiting to sync", "\(s?.waiting ?? 0)", nil),
                        ("Uploads waiting", "\(sync?.uploads ?? 0)", nil),
                        ("Unresolved conflicts", "\(sync?.conflicts ?? 0)", nil),
                        ("Notes kept", store.notesKeptText, nil),
                        ("Space used", store.spaceUsedText, nil),
                    ] + downloading)
                    if store.canRetryReadings {
                        HStack(spacing: 12) {
                            SText("This \(ThisDevice.noun) didn't give every reading.", "row.hint")
                            SButton("Retry", icon: .refreshCw, iconSize: 14, size: .sm) { model.remeasureStorage() }
                        }
                    }
                    if s?.available == false {
                        // A library on this device: nothing to download or remove (the owner, 2026-11-20).
                        SText("This library is kept on this \(ThisDevice.noun), so every note already opens offline.", "row.hint")
                    } else {
                    SettingsSwitchRow(label: "Keep all notes on this \(ThisDevice.noun)", hint: "Every note and its attachments stay on this \(ThisDevice.noun), so all of them open offline.", isOn: s?.keepAll ?? false, disabled: s?.available == false) { on in
                        await model.perform(.deviceKeepAll(on: on)) != nil
                    }
                    .settingsRowWidth(576, alignment: .center)
                    SettingsButtons {
                        SButton("Sync now", icon: .refreshCw, iconSize: 14) { Task { await model.perform(.engineRefresh, done: "Syncing now") } }
                            .disabled(sync?.online == false)
                        // (Says what it started: before, nothing showed it had done anything, the owner 2026-11-20.)
                        SButton("Download everything now") { Task { await model.perform(.deviceDownload, done: "Downloading every note to this \(ThisDevice.noun)") } }
                        SButton("Remove this \(ThisDevice.noun)'s copy…", variant: .danger) {
                            settingsConfirm("Remove this \(ThisDevice.noun)'s copy?", message: "Notes stay in your account. They download again when you open them.", confirm: "Remove", in: NSApp.keyWindow) {
                                Task { await model.perform(.deviceRemoveCopy(force: true), done: "Removed") }
                            }
                        }
                    }
                    }
                }
            }
        }
    }
}

/// The account sections that read the server through the Convex allowlist (SettingsAccountMore.swift).
struct AccountOnlySettings: View {
    let model: MacSettingsModel
    let section: MacSettingsSection
    var body: some View {
        if model.isLocal {
            SettingsCard("Sign in to Folevi", description: "This needs a Folevi account. Your library stays on your devices.") {
                SButton("Sign in to Folevi…") { model.frame.host?.frameSignInAnotherAccount() }
            }
        } else {
            AccountMoreSettings(model: model, section: section)
        }
    }
}
#endif
