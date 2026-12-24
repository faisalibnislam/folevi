// A workspace's people: Members (MembersSection.tsx, InviteDialog.tsx), Guests (GuestsSection.tsx) and whether Foli
// AI works there (WorkspacePrivacySection.tsx).
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

enum SettingsRoles {
    /// The roles you may give: only an owner makes admins.
    static func options(yourRole: String?) -> [SettingsSelect.Option] {
        [.init(value: "member:edit", label: "Member"), .init(value: "member:comment", label: "Member · can comment"), .init(value: "member:view", label: "Member · view only")]
            + (yourRole == "owner" ? [.init(value: "admin", label: "Admin")] : [])
    }

    /// "admin", or "member:<access>" as role and memberAccess (`setChoice`).
    static func args(_ choice: String) -> [String: JSONValue] {
        choice == "admin" ? ["role": .string("admin")] : ["role": .string("member"), "memberAccess": .string(String(choice.dropFirst("member:".count)))]
    }

    static func choice(_ j: J) -> String { j["role"].string == "admin" ? "admin" : "member:\(j["memberAccess"].string ?? "edit")" }

    static func nowIs(_ choice: String) -> String {
        switch choice {
        case "admin": "an admin"
        case "member:comment": "a member who can comment"
        case "member:view": "a view-only member"
        default: "a member"
        }
    }

    static func access(_ j: J) -> String? {
        guard j["role"].string == "member" else { return nil }
        return switch j["memberAccess"].string { case "comment": "Can comment"; case "view": "View only"; default: nil }
    }

    static let page: [SettingsSelect.Option] = [.init(value: "viewer", label: "Can view"), .init(value: "commenter", label: "Can comment"), .init(value: "editor", label: "Can edit")]
    static func pageWords(_ role: String?) -> String { page.first { $0.value == role }?.label ?? "Can view" }

    /// Who takes a seat and what one costs, over the list of members.
    static func seatLine(_ s: J, prices: Bool = SettingsWords.sellsHere) -> String? {
        guard s.exists, let n = s["billable"].number, let plan = s["planName"].string else { return nil }
        let who = "Owners, admins and members each take a seat; guests and pending invitations are free."
        guard s["paid"].bool == true else { return "Billable seats: \(SettingsWords.count(n)) (the \(plan) plan is free). Guests and pending invitations never take a seat." }
        if prices, let cents = s["seatPriceCents"].number, let interval = s["interval"].string {
            return "Billable seats: \(SettingsWords.count(n)) × \(SettingsWords.price(cents)) per \(SettingsWords.per(interval)) on \(plan). \(who)"
        }
        return "Billable seats: \(SettingsWords.count(n)) on \(plan). \(who)"
    }

    /// What inviting one more person costs, on a paid plan.
    static func inviteCost(_ s: J, prices: Bool = SettingsWords.sellsHere) -> String? {
        guard prices, s["paid"].bool == true, let interval = s["interval"].string, let cents = s["seatPriceCents"].number else { return nil }
        return "Adds a seat when they accept: +\(SettingsWords.price(cents))/\(SettingsWords.per(interval)) on \(s["planName"].string ?? "this plan")."
    }

    /// "expires in 5 days", or "expired".
    static func expiry(_ j: J, now: Date = Date()) -> String {
        if j["expired"].bool == true { return "expired" }
        return j["expiresAt"].number.map { "expires \(SettingsWords.relative($0, now: now))" } ?? "waiting"
    }
}

/// Foli AI on or off for everyone in the workspace.
struct WorkspaceAiCard: View {
    let model: MacSettingsModel
    let workspace: SpaceInfo

    var body: some View {
        let d = model.workspaceDetails(workspace.id)
        let on = d["aiDisabled"].bool != true
        SettingsCard("Foli AI", anchor: "workspace-ai") {
            SettingsSwitchRow(
                label: "Foli AI in this workspace",
                hint: on ? "Members and guests can use Foli AI on this workspace's pages. Turn it off and nothing here is sent to an AI model, for anyone." : "Foli AI is off here. Nothing in this workspace is sent to an AI model, for anyone.",
                isOn: on, disabled: !workspace.canManage || !d.exists
            ) { v in
                await model.mutate("workspaces.setAiDisabled", ["workspaceId": .string(workspace.id), "disabled": .bool(!v)], done: "Foli AI turned \(v ? "on" : "off") for this workspace") != nil
            }
        }
    }
}

struct MembersSettings: View {
    let model: MacSettingsModel
    @State private var email = ""
    @State private var role = "member:edit"

    var body: some View {
        if let w = model.workspace {
            let store = model.convex("workspaces.members", ["workspaceId": .string(w.id)])
            let d = J(store.value?.data)
            let keys = w.encrypted ? model.frame.encryptionMembers(w.id).value : nil
            VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                if w.canManage {
                    SettingsCard("Invite people", description: "Members can open everything in this workspace that isn't restricted. Invitations are tied to the email address you enter and expire after 7 days.") {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack(spacing: 8) {
                                SettingsField(placeholder: "name@example.com", text: $email) { invite(w) }
                                SettingsSelect(options: SettingsRoles.options(yourRole: d["yourRole"].string), value: role, width: 176) { role = $0 }
                                SButton("Invite", variant: .primary) { invite(w) }.disabled(!email.contains("@"))
                            }
                            if let cost = SettingsRoles.inviteCost(d["seats"]) { SText(cost, "row.hint") }
                        }
                        .settingsRowWidth(576, alignment: .leading)
                    }
                }
                SettingsCard("Members", description: SettingsRoles.seatLine(d["seats"])) {
                    VStack(alignment: .leading, spacing: 12) {
                        if !d.exists { SMuted("Loading members…") }
                        if let line = keys?.rotating { SText(line, "row.label") }
                        if w.canManage, let n = keys?.waiting.count, n > 0 {
                            SText("\(n == 1 ? "1 person is" : "\(n) people are") waiting for the key. An admin's device shares the key automatically when it's open.", "row.hint")
                        }
                        SettingsDivided(SettingsJRow.list(d["members"].array, key: "profileId"), gap: 10, line: "row") { r in
                            MemberRow(model: model, w: w, id: r.id, m: r.j, owner: d["yourRole"].string == "owner", encrypted: keys?.encrypted == true, waiting: keys?.waiting.contains(r.id) == true)
                        }
                        if let guests = d["guests"].number {
                            HStack(spacing: 8) {
                                SText("Guests: \(SettingsWords.count(guests)) · Not billed", "row.hint")
                                SButton("Show guests", variant: .ghost, size: .sm) { model.frame.open(.web("/settings/workspace-guests")) }
                            }
                        }
                        if d.exists, d["canManage"].bool != true { SText("Only owners and admins can invite people or change roles.", "row.hint") }
                    }
                }
                if !d["invites"].array.isEmpty {
                    SettingsCard("Pending invitations", anchor: "Invitations") {
                        SettingsDivided(SettingsJRow.list(d["invites"].array), gap: 10, line: "row") { r in
                            HStack(spacing: 12) {
                                VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                                    SText(r.j["email"].string ?? "", "row.label")
                                    SText(Self.inviteLine(r.j), "row.hint")
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                if w.canManage { SButton("Revoke", variant: .ghost, size: .sm) { Task { await model.mutate("workspaces.revokeInvite", ["inviteId": .string(r.id)], done: "Invitation revoked") } } }
                            }
                        }
                    }
                }
            }
            .id(w.id)
        }
    }

    /// "Member · can comment · expires in 5 days".
    static func inviteLine(_ j: J, now: Date = Date()) -> String {
        [(j["role"].string ?? "member").capitalized, SettingsRoles.access(j)?.lowercased(), SettingsRoles.expiry(j, now: now)].compactMap { $0 }.joined(separator: " · ")
    }

    private func invite(_ w: SpaceInfo) {
        let e = email.trimmingCharacters(in: .whitespaces)
        guard e.contains("@") else { return }
        Task { if await model.invite(to: w.id, email: e, choice: role) { email = "" } }
    }
}

extension MacSettingsModel {
    func invite(to workspaceId: String, email: String, choice: String) async -> Bool {
        await mutate("workspaces.invite", ["workspaceId": .string(workspaceId), "email": .string(email)].merging(SettingsRoles.args(choice)) { a, _ in a }, done: "Invitation sent to \(email)") != nil
    }

    func setRole(in workspaceId: String, of profileId: String, name: String, choice: String) async -> Bool {
        await mutate("workspaces.changeRole", ["workspaceId": .string(workspaceId), "profileId": .string(profileId)].merging(SettingsRoles.args(choice)) { a, _ in a }, done: "\(name) is now \(SettingsRoles.nowIs(choice))") != nil
    }

    func setBillingManager(in workspaceId: String, of profileId: String, name: String, allowed: Bool) async -> Bool {
        await mutate("workspaces.setBillingManager", ["workspaceId": .string(workspaceId), "profileId": .string(profileId), "allowed": .bool(allowed)], done: allowed ? "\(name) can manage billing" : "\(name) can no longer manage billing") != nil
    }

    func makeOwner(of workspaceId: String, workspace: String, profileId: String, name: String) async {
        await mutate("workspaces.transferOwnership", ["workspaceId": .string(workspaceId), "profileId": .string(profileId)], done: "\(name) now owns \(workspace)")
    }

    func makeGuest(in workspaceId: String, profileId: String, name: String) async {
        await mutate("workspaces.convertMemberToGuest", ["workspaceId": .string(workspaceId), "profileId": .string(profileId)], done: "\(name) is now a guest")
    }

    func setGuestAccess(in workspaceId: String, of profileId: String, name: String, documentId: String, title: String, role: String) async -> Bool {
        await mutate("workspaces.setGuestAccess", ["workspaceId": .string(workspaceId), "profileId": .string(profileId), "documentId": .string(documentId), "role": .string(role)], done: "\(name): \(SettingsRoles.pageWords(role).lowercased()) on \(title)") != nil
    }
}

private struct MemberRow: View {
    let model: MacSettingsModel
    let w: SpaceInfo
    let id: String
    let m: J
    /// You own the workspace.
    let owner: Bool
    /// The workspace is end-to-end encrypted, and this person still waits for its key.
    var encrypted = false
    var waiting = false

    var body: some View {
        let name = m["displayName"].string ?? m["email"].string ?? "This person"
        let admin = m["role"].string == "admin"
        let manage = m["canManage"].bool == true
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                    SText("\(name)\(m["isYou"].bool == true ? " (you)" : "")", "row.label")
                    SText(m["email"].string ?? "", "row.hint")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if waiting { SettingsChip("Waiting for the key") }
                if admin, !owner, m["canManageBilling"].bool == true { SettingsChip("Can manage billing") }
                if manage {
                    SettingsSelect(options: SettingsRoles.options(yourRole: owner ? "owner" : nil), value: SettingsRoles.choice(m), width: 176, save: { v in
                        await model.setRole(in: w.id, of: id, name: name, choice: v)
                    })
                    .accessibilityLabel("Role for \(name)")
                } else {
                    if let access = SettingsRoles.access(m) { SettingsChip(access) }
                    SText((m["role"].string ?? "").capitalized, "row.hint")
                }
            }
            if owner, admin {
                HStack(spacing: 10) {
                    SettingsSwitch(isOn: m["canManageBilling"].bool == true, label: "\(name) can manage billing") { on in
                        await model.setBillingManager(in: w.id, of: id, name: name, allowed: on)
                    }
                    SText("Can manage billing", "row.hint")
                }
            }
            let hasCode = encrypted && !waiting && m["isYou"].bool != true
            if hasCode, !manage { SettingsButtons { securityCode(name) } }
            if manage {
                SettingsButtons {
                    if hasCode { securityCode(name) }
                    if owner { SButton("Make owner…", size: .sm) { makeOwner(name) } }
                    SButton("Convert to guest…", size: .sm) { makeGuest(name) }
                    SButton("Remove…", variant: .ghost, size: .sm) { remove(name) }
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(name)
    }

    private func securityCode(_ name: String) -> some View {
        SButton("Security code", size: .sm) {
            guard let window = NSApp.keyWindow else { return }
            SettingsDialogWindow.show(over: window) { MemberCodeDialog(model: model, profileId: id, name: name) }
        }
    }

    private func makeOwner(_ name: String) {
        settingsConfirm("Make \(name) the owner?", message: "\(name) will own \(w.name), and be the only one who can manage admins, billing, or hand it on again. You'll stay on as an admin. The workspace's plan stays with the workspace.", confirm: "Transfer ownership", destructive: false, in: NSApp.keyWindow) {
            Task { await model.makeOwner(of: w.id, workspace: w.name, profileId: id, name: name) }
        }
    }

    private func makeGuest(_ name: String) {
        settingsConfirm("Make \(name) a guest?", message: "\(name) leaves the workspace's members (one seat less) and keeps access only to pages they created or were given, except restricted ones. They won't see anything else here.", confirm: "Convert to guest", destructive: false, in: NSApp.keyWindow) {
            Task { await model.makeGuest(in: w.id, profileId: id, name: name) }
        }
    }

    private func remove(_ name: String) {
        settingsConfirm("Remove \(name)?", message: "\(name) will lose access to \(w.name) and any pages shared with them here. Their pages stay in the workspace, and their Personal isn't affected.", confirm: "Remove", in: NSApp.keyWindow) {
            Task { await model.mutate("workspaces.removeMember", ["workspaceId": .string(w.id), "profileId": .string(id)], done: "Removed \(name)") }
        }
    }
}

/// 12 digits from a member's key, in four groups, to compare in person or on a call.
struct MemberCodeDialog: View {
    let model: MacSettingsModel
    let profileId: String
    let name: String
    @State private var code: String?
    @State private var note = "Loading…"

    var body: some View {
        SettingsDialogView(title: "Security code for \(name)", description: "Compare these numbers with \(name), in person or on a call. If they match, the key Folevi gave you is really theirs.", width: 400, close: { SettingsDialogWindow.closeCurrent() }) {
            if let code {
                Text(Self.groups(code)).font(WebFont.uiMono(22, 600)).textSelection(.enabled)
                    .frame(maxWidth: .infinity).padding(.vertical, 8)
                    .accessibilityLabel(code.map(String.init).joined(separator: " "))
            } else { SMuted(note) }
        } footer: {
            SButton("Close") { SettingsDialogWindow.closeCurrent() }
        }
        .task {
            do {
                code = try await model.client.command(.e2eeMemberCode(profileId: profileId)).code
                if code == nil { note = "\(name) hasn't set up encryption yet." }
            } catch { note = MacSettingsModel.message(error) }
        }
    }

    static func groups(_ code: String) -> String {
        stride(from: 0, to: code.count, by: 3).map { String(code.dropFirst($0).prefix(3)) }.joined(separator: " ")
    }
}

struct GuestsSettings: View {
    let model: MacSettingsModel

    var body: some View {
        if let w = model.workspace {
            let d = J(model.convex("workspaces.guests", ["workspaceId": .string(w.id)]).value?.data)
            let list = d["guests"].array, waiting = d["pendingInvites"].array
            VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                SettingsCard("Guests", description: "People outside \(w.name) who were given access to single pages (and the pages inside them). Guests don't see anything else here, and they're never billed.") {
                    if !d.exists {
                        SMuted("Loading guests…")
                    } else if list.isEmpty {
                        VStack(alignment: .leading, spacing: 2) {
                            SText("No guests", "row.label")
                            SText("Share a page with someone from its Share button to add one.", "row.hint")
                        }
                    } else {
                        SettingsDivided(SettingsJRow.list(list, key: "profileId"), gap: 14, line: "row") { r in guest(w, r) }
                    }
                }
                if !waiting.isEmpty {
                    SettingsCard("Waiting to accept", description: "Pages shared with addresses that don't have a Folevi account yet. Nothing is shared until they sign up and accept.") {
                        SettingsDivided(SettingsJRow.list(waiting), gap: 10, line: "row") { r in
                            HStack(spacing: 12) {
                                VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                                    SText(r.j["email"].string ?? "", "row.label")
                                    SText("\(Self.title(r.j)) · \(SettingsRoles.pageWords(r.j["role"].string)) · \(SettingsRoles.expiry(r.j))", "row.hint")
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                SButton("Revoke", variant: .ghost, size: .sm) { Task { await model.perform(.sharingCancelInvite(inviteId: r.id), done: "Invitation revoked") } }
                            }
                        }
                    }
                }
            }
            .id(w.id)
        }
    }

    /// A page's title; an encrypted page's can only be read on a device that has its key.
    static func title(_ j: J) -> String { j["sealed"].exists ? "Encrypted page" : (j["title"].string ?? "Untitled") }

    private func guest(_ w: SpaceInfo, _ r: SettingsJRow) -> some View {
        let name = r.j["displayName"].string ?? r.j["email"].string ?? "This guest"
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                    SText(name, "row.label")
                    SText(r.j["email"].string ?? "", "row.hint")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                SButton("Convert to member…", size: .sm) {
                    settingsConfirm("Invite \(name) to become a member?", message: "They get an invitation. Once they accept, they're a member of \(w.name) (one billable seat on a paid plan) and keep the pages they already have.", confirm: "Send invitation", destructive: false, in: NSApp.keyWindow) {
                        Task { await model.mutate("workspaces.convertGuestToMember", ["workspaceId": .string(w.id), "profileId": .string(r.id)], done: "Invitation sent to \(name)") }
                    }
                }
                SButton("Remove…", variant: .ghost, size: .sm) {
                    settingsConfirm("Remove \(name) from \(w.name)?", message: "\(name) will lose access to every page of \(w.name) that was shared with them.", confirm: "Remove", in: NSApp.keyWindow) {
                        Task { await model.mutate("workspaces.removeGuest", ["workspaceId": .string(w.id), "profileId": .string(r.id)], done: "Removed \(name)") }
                    }
                }
            }
            ForEach(SettingsJRow.list(r.j["pages"].array, key: "documentId")) { p in
                let title = Self.title(p.j)
                HStack(spacing: 12) {
                    Button { model.frame.open(.note(p.id)) } label: {
                        SText("\(title)\(p.j["inTrash"].bool == true ? " (in Trash)" : "")", "row.hint", lines: 1).underline()
                    }
                    .buttonStyle(.webLink)
                    .foleviTooltip("Open \(title)")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    SettingsSelect(options: SettingsRoles.page, value: p.j["role"].string ?? "viewer", width: 144, save: { v in
                        await model.setGuestAccess(in: w.id, of: r.id, name: name, documentId: p.id, title: title, role: v)
                    })
                    .accessibilityLabel("Access for \(name) on \(title)")
                }
                .padding(.leading, 12)
            }
            ForEach(SettingsJRow.list(r.j["folders"].array, key: "folderId")) { f in
                SText("Folder: \(f.j["name"].string ?? "Untitled") · \(SettingsRoles.pageWords(f.j["role"].string))", "row.hint").padding(.leading, 12)
            }
        }
    }
}
#endif
