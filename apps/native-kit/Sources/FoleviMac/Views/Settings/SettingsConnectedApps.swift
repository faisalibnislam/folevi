// Settings > Connected apps: using Folevi from other apps and the ones connected (ConnectedAppsSection.tsx), whether
// their changes wait for you, personal access tokens (ApiTokens.tsx) and webhooks (Webhooks.tsx).
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// What a connected app, a token and a webhook may do, in the web's words.
enum ConnectWords {
    static let address = "https://app.folevi.com/mcp"
    static let steps: [(app: String, steps: String)] = [
        ("Claude", "Settings → Connectors → Add custom connector, paste the address, then Connect."),
        ("ChatGPT", "Settings → Apps → Advanced → Developer mode, then Create app with the address."),
        ("Claude Code", "Run: claude mcp add --transport http folevi <address>, then /mcp to sign in."),
        ("Cursor and VS Code", "Add an HTTP MCP server with the address; they open Folevi to sign in."),
    ]

    static let scopes: [SettingsSelect.Option] = [
        .init(value: "notes:read", label: "Search and read notes"), .init(value: "notes:write", label: "Create notes and add to them"),
        .init(value: "notes:edit", label: "Edit, organize and delete notes, and add files"), .init(value: "notes:share", label: "Publish notes and invite people (each one waits for you)"),
        .init(value: "tasks:read", label: "See tasks"), .init(value: "tasks:write", label: "Add, change and complete tasks"),
    ]
    static let expiries: [SettingsSelect.Option] = [.init(value: "30", label: "In 30 days"), .init(value: "90", label: "In 90 days"), .init(value: "365", label: "In a year"), .init(value: "never", label: "Never")]
    static let events: [SettingsSelect.Option] = [
        .init(value: "note.created", label: "A note is created"), .init(value: "note.updated", label: "A note is changed (at most once a minute per note)"),
        .init(value: "note.deleted", label: "A note is moved to Trash"), .init(value: "task.created", label: "A task is added"),
        .init(value: "task.completed", label: "A task is completed"), .init(value: "comment.created", label: "A comment is written"),
    ]
    static let maxTokens = 20
    static let maxWebhooks = 5

    private static let tools = [
        "list_places": "Listed places", "search_notes": "Searched notes", "get_note": "Read a note", "resources/read": "Read a note", "list_recent_notes": "Listed recent notes",
        "list_folders": "Listed folders", "list_tags": "Listed tags", "list_tasks": "Listed tasks", "create_note": "Created a note", "append_to_note": "Added to a note",
        "edit_note": "Edited a note", "rewrite_note": "Rewrote a note", "update_note": "Organized a note", "duplicate_note": "Duplicated a note",
        "delete_note": "Moved a note to Trash", "restore_note": "Restored a note", "create_folder": "Created a folder", "update_folder": "Changed a folder", "delete_folder": "Deleted a folder",
        "add_file": "Added a file from the web", "start_upload": "Started an upload", "finish_upload": "Added a file",
        "list_versions": "Looked at a note's versions", "get_version": "Read a note's version", "restore_version": "Went back to a version",
        "list_comments": "Read comments", "add_comment": "Commented", "resolve_comment": "Resolved a comment",
        "get_sharing": "Looked at who a note is shared with", "publish_note": "Asked to publish a note", "invite_to_note": "Asked to share a note", "stop_sharing": "Stopped sharing a note",
        "get_change": "Checked on a change", "add_task": "Added a task", "complete_task": "Checked off a task", "update_task": "Changed a task",
    ]

    /// "Searched notes (failed) · 2 hours ago".
    static func activity(_ e: J, now: Date = Date()) -> String {
        let tool = e["tool"].string ?? ""
        let how = switch e["outcome"].string { case "denied": " (not allowed)"; case "ok", nil: ""; default: " (failed)" }
        let site = e["from"].string.map { " (\($0))" } ?? ""
        return "\(tools[tool] ?? tool)\(site)\(how) · \(SettingsWords.relative(e["at"].number ?? 0, now: now))"
    }

    /// "Reads, edits and deletes notes in Personal, Studio, plus pages shared with you".
    static func grant(_ g: J) -> String {
        let edits = g["canShare"].bool == true ? "Reads, edits and deletes notes, and asks to share them," : "Reads, edits and deletes notes"
        let does = g["canRead"].bool != true ? "Only adds new things" : g["canEdit"].bool == true ? edits : g["canWrite"].bool == true ? "Reads and adds new things" : "Reads only"
        return "\(does) in \(SettingsWords.places(g))\(g["includeShared"].bool == true ? ", plus pages shared with you" : "")"
    }

    /// "Reads, edits and adds to notes, adds and changes tasks".
    static func scopes(_ list: [String]) -> String {
        let has = { (scope: String) in list.contains(scope) }
        let known = has("notes:read") || has("notes:edit")
        let does = [has("notes:read") ? "reads" : nil, has("notes:edit") ? "edits" : nil, has("notes:write") ? (known ? "adds to" : "adds") : nil, has("notes:share") ? "shares" : nil].compactMap { $0 }
        let notes = does.isEmpty ? nil : (does.count > 1 ? "\(does.dropLast().joined(separator: ", ")) and \(does[does.count - 1])" : does[0]) + " notes"
        let tasks: String? = switch (has("tasks:read"), has("tasks:write")) {
        case (true, true): "reads and changes tasks"
        case (true, false): "reads tasks"
        case (false, true): "adds and changes tasks"
        default: nil
        }
        return SettingsWords.capitalized([notes, tasks].compactMap { $0 }.joined(separator: ", "))
    }

    static func tokenDoes(_ t: J) -> String {
        let s = scopes(t["scopes"].array.compactMap(\.string))
        let line = "\(s) in \(SettingsWords.places(t))"
        return t["deviceId"].string == nil ? line : "The app's widgets, share sheet, Shortcuts and Spotlight: " + line.prefix(1).lowercased() + line.dropFirst()
    }

    /// "Made 3 days ago · not used yet · expires in 3 months".
    static func tokenDates(_ t: J, now: Date = Date()) -> String {
        let used = t["lastUsedAt"].number.map { "last used \(SettingsWords.relative($0, now: now))" } ?? "not used yet"
        let expires = t["expiresAt"].number.map { $0 / 1000 <= now.timeIntervalSince1970 ? "expired" : "expires \(Date(timeIntervalSince1970: $0 / 1000).formatted(date: .abbreviated, time: .omitted))" } ?? "never expires"
        return "Made \(SettingsWords.relative(t["createdAt"].number ?? 0, now: now)) · \(used) · \(expires)"
    }

    static func hookSends(_ h: J) -> String {
        let on = h["events"].array.compactMap(\.string)
        let what = on.count >= events.count ? "Every event" : on.joined(separator: ", ")
        return "\(what) in \(SettingsWords.places(h))"
    }

    static func hookLast(_ h: J, now: Date = Date()) -> String {
        let off = h["disabledAt"].number.map { "Turned off \(SettingsWords.relative($0, now: now)) because deliveries kept failing. " } ?? ""
        guard let a = h["attempts"].array.first else { return off + "Nothing sent yet" }
        let code = a["statusCode"].number.map { "\(Int($0))" }
        return off + "Last attempt \(SettingsWords.relative(a["at"].number ?? 0, now: now)): " + (a["ok"].bool == true ? "delivered (\(code ?? "OK"))" : "failed (\(code ?? a["error"].string ?? "no answer"))")
    }

    static func delivery(_ a: J) -> String {
        let code = a["statusCode"].number.map { "\(Int($0))" }
        if a["ok"].bool == true { return "\(code ?? "") delivered".trimmingCharacters(in: .whitespaces) }
        if let code { return code + (a["error"].string.map { ", \($0)" } ?? "") }
        return a["error"].string ?? "failed"
    }

    /// Whether a webhook can go to this address: an https one with a host.
    static func isEndpoint(_ s: String) -> Bool {
        guard let u = URL(string: s.trimmingCharacters(in: .whitespaces)) else { return false }
        return u.scheme?.lowercased() == "https" && u.host()?.isEmpty == false
    }
}

extension MacSettingsModel {
    /// The workspaces a token or a webhook can work in.
    var workspacesToChoose: [SpaceInfo] { (session?.spaces ?? []).filter { $0.kind == .workspace } }

    /// Makes a token and returns it: this is the only time the server sends it. `days` nil: it never expires.
    func createToken(name: String, scopes: [String], personal: Bool, workspaceIds: [String], includeShared: Bool = false, days: Double?) async -> String? {
        J(await mutate("apiTokens.create", [
            "name": .string(name), "scopes": .array(scopes.map(JSONValue.string)), "personal": .bool(personal),
            "workspaceIds": .array(workspaceIds.map(JSONValue.string)), "includeShared": .bool(includeShared), "expiresInDays": days.map(JSONValue.number) ?? .null,
        ]))["token"].string
    }

    /// Adds a webhook and returns its signing secret: this is the only time the server sends it.
    func createWebhook(url: String, events: [String], personal: Bool, workspaceIds: [String]) async -> String? {
        J(await mutate("webhooks.create", [
            "url": .string(url), "events": .array(events.map(JSONValue.string)), "personal": .bool(personal), "workspaceIds": .array(workspaceIds.map(JSONValue.string)),
        ]))["secret"].string
    }
}

struct ConnectedAppsSettings: View {
    let model: MacSettingsModel
    @State private var deliveries: Set<String> = []

    var body: some View {
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            connect
            grants
            review
            tokens
            webhooks
        }
    }

    private var connect: some View {
        SettingsCard("Use Folevi from other apps", description: "AI apps like Claude, ChatGPT and Cursor can search, write, edit and organize your notes and manage tasks through Folevi's MCP server. You choose what each one may do and where when you connect it. It uses the app's own AI, so no Folevi AI credits are spent.") {
            VStack(alignment: .leading, spacing: 14) {
                SettingsLabelled(label: "Server address") { SettingsSecret(value: ConnectWords.address) { model.frame.toast("Address copied") } }
                ForEach(ConnectWords.steps, id: \.app) { s in
                    VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                        SText(s.app, "row.label")
                        SText(s.steps, "row.hint")
                    }
                }
            }
        }
    }

    private var grants: some View {
        let store = J(model.convex("mcp.listGrants").value?.data)
        return SettingsCard("Connected apps", description: "Disconnecting stops an app at once; it has to ask again to come back. A version is saved before an app changes a note’s text, and notes it deletes go to Trash.") {
            if !store.exists { SMuted("Loading…") } else if store.array.isEmpty { SMuted("No apps are connected") } else {
                SettingsDivided(SettingsJRow.list(store.array), gap: 12, line: "row") { r in
                    let g = r.j, name = g["name"].string ?? "App"
                    HStack(alignment: .top, spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            SText(name, "row.label")
                            SText("\(g["redirectHost"].string.map { "Returns to \($0) · " } ?? "")Connected \(SettingsWords.relative(g["connectedAt"].number ?? 0)) · \(g["lastUsedAt"].number.map { "last used \(SettingsWords.relative($0))" } ?? "not used yet")", "row.hint")
                            SText(ConnectWords.grant(g), "row.hint")
                            let recent = Array(g["recent"].array.prefix(5))
                            if !recent.isEmpty {
                                VStack(alignment: .leading, spacing: 1) {
                                    ForEach(Array(recent.enumerated()), id: \.offset) { _, e in SText(ConnectWords.activity(e), "row.hint") }
                                }
                                .padding(.top, 4)
                                .accessibilityElement(children: .contain)
                                .accessibilityLabel("Recent activity")
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        SButton("Disconnect…", size: .sm) {
                            settingsConfirm("Disconnect \(name)?", message: "It stops at once, and has to ask again to come back.", confirm: "Disconnect", in: NSApp.keyWindow) {
                                Task { await model.mutate("mcp.revokeGrant", ["grantId": .string(r.id)], done: "\(name) was disconnected") }
                            }
                        }
                    }
                }
            }
        }
    }

    private var review: some View {
        SettingsCard("Review changes") {
            SettingsSwitchRow(
                label: "Ask me before changes are made to existing notes",
                hint: "When an app or a token changes the text of a note you already have, or deletes a note or folder, it waits in Changes for you to accept or reject. New notes, names, folders, tags and tasks still happen at once. Publishing and inviting always wait. A change you don't answer expires after 14 days.",
                isOn: model.general.value?.reviewAppEdits ?? false, disabled: model.general.value == nil
            ) { on in
                await model.perform(.settingsUpdate(reviewAppEdits: on), done: on ? "Apps will ask before changing your notes" : "Apps will change your notes directly") != nil
            }
        }
    }

    private var tokens: some View {
        let store = J(model.convex("apiTokens.list").value?.data)
        // The ones an iPhone or iPad made for itself don't count.
        let full = store.array.filter { $0["deviceId"].string == nil }.count >= ConnectWords.maxTokens
        return SettingsCard("Personal access tokens", anchor: "API tokens", description: "For your own scripts and automation tools (Zapier, n8n, Make) through Folevi's REST API at /api/v1. A token works as you, only in the places and for the things you choose. Treat it like a password.") {
            VStack(alignment: .leading, spacing: 14) {
                if !store.exists { SMuted("Loading…") } else if store.array.isEmpty { SMuted("No tokens yet") }
                SettingsDivided(SettingsJRow.list(store.array), gap: 12, line: "row") { r in
                    let t = r.j, name = t["name"].string ?? "Token"
                    HStack(alignment: .top, spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 8) {
                                SText(name, "row.label")
                                if let hint = t["hint"].string { Text("\(hint)…").sMono() }
                            }
                            SText(ConnectWords.tokenDoes(t), "row.hint")
                            SText(ConnectWords.tokenDates(t), "row.hint")
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        SButton("Revoke…", variant: .ghost, size: .sm) {
                            settingsConfirm("Revoke “\(name)”?", message: "Anything using it stops working at once.", confirm: "Revoke", in: NSApp.keyWindow) {
                                Task { await model.mutate("apiTokens.revoke", ["tokenId": .string(r.id)], done: "“\(name)” was revoked") }
                            }
                        }
                    }
                }
                SettingsButtons {
                    SButton("New token…") { show { NewTokenDialog(model: model) } }.disabled(!store.exists || full)
                    SButton("How to use the API", variant: .ghost) { help("rest-api") }
                }
                if full { SText("You can have up to \(ConnectWords.maxTokens) tokens.", "row.hint") }
            }
        }
    }

    private var webhooks: some View {
        let store = J(model.convex("webhooks.list").value?.data)
        let full = store.array.count >= ConnectWords.maxWebhooks
        return SettingsCard("Webhooks", description: "Folevi tells your server when notes, tasks and comments change, with a signed request to an https address. Events carry a note's title and link, never its content.") {
            VStack(alignment: .leading, spacing: 14) {
                if !store.exists { SMuted("Loading…") } else if store.array.isEmpty { SMuted("No webhooks yet") }
                SettingsDivided(SettingsJRow.list(store.array), gap: 14, line: "row") { webhook($0) }
                SettingsButtons {
                    SButton("Add webhook…") { show { NewWebhookDialog(model: model) } }.disabled(!store.exists || full)
                    SButton("How webhooks work", variant: .ghost) { help("webhooks") }
                }
                if full { SText("You can have up to \(ConnectWords.maxWebhooks) webhooks.", "row.hint") }
            }
        }
    }

    private func webhook(_ r: SettingsJRow) -> some View {
        let h = r.j, url = h["url"].string ?? "", open = deliveries.contains(r.id)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(url).sMono().lineLimit(1).truncationMode(.middle).textSelection(.enabled).foleviTooltip(url)
                    SText(ConnectWords.hookSends(h), "row.hint")
                    SText(ConnectWords.hookLast(h), "row.hint")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                SettingsSwitch(isOn: h["enabled"].bool ?? true, label: "Send to \(url)") { on in
                    await model.mutate("webhooks.setEnabled", ["webhookId": .string(r.id), "enabled": .bool(on)]) != nil
                }
            }
            SettingsButtons {
                SButton("Send test event", size: .sm) { Task { await model.mutate("webhooks.sendTest", ["webhookId": .string(r.id)], done: "Test event sent") } }
                SButton(open ? "Hide deliveries" : "Recent deliveries", size: .sm) { if open { deliveries.remove(r.id) } else { deliveries.insert(r.id) } }
                SButton("Delete…", variant: .ghost, size: .sm) {
                    settingsConfirm("Delete this webhook?", message: "Folevi stops sending events to \(url).", confirm: "Delete", in: NSApp.keyWindow) {
                        Task { await model.mutate("webhooks.remove", ["webhookId": .string(r.id)], done: "Webhook deleted") }
                    }
                }
            }
            if open { WebhookDeliveries(attempts: h["attempts"].array) }
        }
    }

    private func help(_ page: String) {
        if let u = URL(string: "https://folevi.com/help-center/\(page)") { model.frame.host?.frameOpenExternal(u) }
    }

    private func show<V: View>(@ViewBuilder _ dialog: () -> V) {
        guard let window = NSApp.keyWindow else { return }
        SettingsDialogWindow.show(over: window, content: dialog)
    }
}

/// A webhook's last deliveries: when, what and how it went.
struct WebhookDeliveries: View {
    let attempts: [J]
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if attempts.isEmpty { SText("No deliveries yet. Send a test event to try it.", "row.hint") } else {
            Grid(alignment: .topLeading, horizontalSpacing: 16, verticalSpacing: 4) {
                GridRow { SText("When", "field.label"); SText("Event", "field.label"); SText("Result", "field.label") }
                ForEach(Array(attempts.enumerated()), id: \.offset) { _, a in
                    GridRow {
                        SText(settingsDateTime(a["at"].number) ?? "", "row.hint")
                        SText(a["type"].string ?? "", "row.hint")
                        SText("\(ConnectWords.delivery(a)) · \(SettingsWords.count(a["durationMs"].number ?? 0)) ms", "row.hint", color: a["ok"].bool == true ? nil : SettingsColor.v("color-danger", scheme))
                    }
                }
            }
        }
    }
}

/// Personal and each workspace, as checkboxes.
private struct PlacesPicker: View {
    let model: MacSettingsModel
    @Binding var personal: Bool
    @Binding var chosen: Set<String>
    /// Pages other people shared with the person (tokens only).
    var shared: Binding<Bool>?

    var body: some View {
        SettingsLabelled(label: "Where") {
            VStack(alignment: .leading, spacing: 6) {
                SCheckbox("Personal", isOn: $personal)
                ForEach(model.workspacesToChoose, id: \.id) { w in SCheckbox(w.name, isOn: $chosen.has(w.id)) }
                if let shared { SCheckbox("Pages other people shared with you", isOn: shared) }
            }
        }
    }
}

private extension Binding where Value == Set<String> {
    func has(_ id: String) -> Binding<Bool> {
        Binding<Bool>(get: { wrappedValue.contains(id) }, set: { if $0 { wrappedValue.insert(id) } else { wrappedValue.remove(id) } })
    }
}

/// A new token: its name, what it may do, where, and for how long; then the token, once.
struct NewTokenDialog: View {
    let model: MacSettingsModel
    @State private var name = ""
    @State private var scopes: Set<String> = ["notes:read"]
    @State private var personal = true
    @State private var workspaces: Set<String> = []
    @State private var includeShared = false
    @State private var expires = "90"
    @State private var busy = false
    @State var token: String?

    private var ready: Bool { !name.trimmingCharacters(in: .whitespaces).isEmpty && !scopes.isEmpty && (personal || !workspaces.isEmpty) && !busy }

    var body: some View {
        if let token {
            SettingsDialogView(title: "Copy your new token", description: "This is the only time it's shown. Folevi keeps only a fingerprint of it, so if you lose it, revoke it and make another.", width: 460, close: { SettingsDialogWindow.closeCurrent() }) {
                SettingsSecret(value: token) { model.frame.toast("Token copied") }
            } footer: {
                SButton("Done", variant: .primary) { SettingsDialogWindow.closeCurrent() }
            }
        } else {
            SettingsDialogView(title: "New personal access token", description: nil, width: 460, close: { SettingsDialogWindow.closeCurrent() }) {
                VStack(alignment: .leading, spacing: 16) {
                    SettingsLabelled(label: "Name") { SettingsField(placeholder: "Zapier, my backup script…", text: Binding(get: { name }, set: { name = String($0.prefix(60)) })) }
                    SettingsLabelled(label: "What it can do") {
                        VStack(alignment: .leading, spacing: 6) { ForEach(ConnectWords.scopes, id: \.value) { s in SCheckbox(s.label, isOn: $scopes.has(s.value)) } }
                    }
                    PlacesPicker(model: model, personal: $personal, chosen: $workspaces, shared: $includeShared)
                    SettingsLabelled(label: "Expires") { SettingsSelect(options: ConnectWords.expiries, value: expires, width: 176) { expires = $0 } }
                }
            } footer: {
                SButton("Cancel") { SettingsDialogWindow.closeCurrent() }
                SButton(busy ? "Creating…" : "Create token", variant: .primary) { create() }.disabled(!ready)
            }
        }
    }

    private func create() {
        busy = true
        Task {
            token = await model.createToken(name: name.trimmingCharacters(in: .whitespaces), scopes: ConnectWords.scopes.map(\.value).filter(scopes.contains), personal: personal, workspaceIds: workspaces.sorted(), includeShared: includeShared, days: Double(expires))
            busy = false
        }
    }
}

/// A new webhook: its address, events and places; then its signing secret, once.
struct NewWebhookDialog: View {
    let model: MacSettingsModel
    @State private var url = "https://"
    @State private var events: Set<String> = ["note.created", "task.completed"]
    @State private var personal = true
    @State private var workspaces: Set<String> = []
    @State private var busy = false
    @State var secret: String?

    private var ready: Bool { ConnectWords.isEndpoint(url) && !events.isEmpty && (personal || !workspaces.isEmpty) && !busy }

    var body: some View {
        if let secret {
            SettingsDialogView(title: "Copy the signing secret", description: "Your server uses it to check that a request really came from Folevi (the Folevi-Signature header). It's shown only now.", width: 460, close: { SettingsDialogWindow.closeCurrent() }) {
                SettingsSecret(value: secret) { model.frame.toast("Secret copied") }
            } footer: {
                SButton("Done", variant: .primary) { SettingsDialogWindow.closeCurrent() }
            }
        } else {
            SettingsDialogView(title: "Add a webhook", description: nil, width: 460, close: { SettingsDialogWindow.closeCurrent() }) {
                VStack(alignment: .leading, spacing: 16) {
                    SettingsLabelled(label: "Endpoint address") { SettingsField(placeholder: "https://example.com/hooks/folevi", text: $url) }
                    SettingsLabelled(label: "Events") {
                        VStack(alignment: .leading, spacing: 6) { ForEach(ConnectWords.events, id: \.value) { e in SCheckbox(e.label, isOn: $events.has(e.value)) } }
                    }
                    PlacesPicker(model: model, personal: $personal, chosen: $workspaces)
                }
            } footer: {
                SButton("Cancel") { SettingsDialogWindow.closeCurrent() }
                SButton(busy ? "Adding…" : "Add webhook", variant: .primary) { create() }.disabled(!ready)
            }
        }
    }

    private func create() {
        busy = true
        Task {
            secret = await model.createWebhook(url: url.trimmingCharacters(in: .whitespaces), events: ConnectWords.events.map(\.value).filter(events.contains), personal: personal, workspaceIds: workspaces.sorted())
            busy = false
        }
    }
}
#endif
