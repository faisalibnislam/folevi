// The open workspace's General (WorkspaceSection.tsx): its name and logo, plan, storage and your role; leaving it;
// and, for its owner, deleting it (typing its name, with 7 days to cancel).
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine

/// A date and time as people read it ("28 Dec 2026 at 14:05"), from milliseconds.
func settingsDateTime(_ ms: Double?) -> String? {
    ms.map { Date(timeIntervalSince1970: $0 / 1000).formatted(date: .abbreviated, time: .shortened) }
}

/// Choosing a profile picture or a logo, with the web's limits (identityImages.ts), checked before anything is sent.
enum SettingsPicture {
    static let maxBytes = 2 * 1024 * 1024
    static let types: [String: String] = ["jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"]

    /// Why the file can't be used, or nil.
    static func problem(type: String?, bytes: Int) -> String? {
        if type == nil { return "Choose a PNG, JPEG, WebP or GIF image." }
        if bytes > maxBytes { return "Images can be up to 2 MB." }
        return bytes == 0 ? "That file is empty." : nil
    }

    @MainActor
    static func pick(_ done: @escaping @MainActor (Data, String, String) -> Void, problem fail: @escaping @MainActor (String) -> Void) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.jpeg, .png, .webP, .gif]
        panel.choose { response in
            guard response == .OK, let url = panel.url else { return }
            let type = types[url.pathExtension.lowercased()]
            // The size first: a huge file isn't read just to be refused.
            let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
            if let p = problem(type: type, bytes: size) { return fail(p) }
            guard let type, let data = try? Data(contentsOf: url) else { return fail("That file couldn't be read.") }
            done(data, type, url.lastPathComponent)
        }
    }
}

extension MacSettingsModel {
    /// The open workspace as the web's useAppState has it (workspaces.mine): plan, storage, access, deletion.
    func workspaceDetails(_ id: String) -> J {
        J(convex("workspaces.mine").value?.data).array.first { $0["id"].string == id } ?? J(nil)
    }

    @discardableResult
    func setWorkspaceLogo(_ workspaceId: String, data: Data, mimeType: String, name: String) async -> Bool {
        busy.insert("workspace.logo")
        defer { busy.remove("workspace.logo") }
        return await perform(.workspaceSetLogo(workspaceId: workspaceId, data: data.base64EncodedString(), mimeType: mimeType, name: name), done: "Workspace logo updated") != nil
    }

    /// The server compares `confirmName` with the workspace's name.
    @discardableResult
    func deleteWorkspace(_ workspaceId: String, name: String, confirmName: String) async -> Bool {
        await mutate("workspaces.scheduleDeletion", ["workspaceId": .string(workspaceId), "confirmName": .string(confirmName)], done: "\(name) is scheduled for deletion") != nil
    }

    /// The server compares `confirmEmail` with the account's email.
    @discardableResult
    func deleteAccount(confirmEmail: String) async -> Bool {
        await mutate("users.requestAccountDeletion", ["confirmEmail": .string(confirmEmail)], done: "Account deletion scheduled") != nil
    }
}

struct WorkspaceGeneralSettings: View {
    let model: MacSettingsModel
    @State private var name: String?
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if let w = model.workspace {
            let d = model.workspaceDetails(w.id)
            let scheduled = d["deletionScheduledFor"].number
            // Owners and admins change settings; nothing changes while deletion is scheduled.
            let canAdmin = w.canManage && scheduled == nil
            VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                if let scheduled { scheduledCard(w, at: scheduled) }
                SettingsCard("Workspace", description: "You're \(Self.roleText(role: w.role, access: d["memberAccess"].string)) of this workspace.") {
                    VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
                        nameField(w, canAdmin: canAdmin)
                        logo(w, url: logoURL(w, d), canAdmin: canAdmin)
                        plan(w, d)
                    }
                    .frame(maxWidth: 448, alignment: .leading)
                }
                if w.role != "owner" {
                    leaveCard(w)
                } else if scheduled == nil {
                    SettingsCard("Leave workspace", description: "You own this workspace, so you can’t leave it. Make another member the owner first (Members → Make owner), or delete the workspace below.") {
                        SButton("Go to Members") { model.frame.open(.web("/settings/members")) }
                    }
                    deleteCard(w)
                }
            }
            .id(w.id)
        }
    }

    static func roleText(role: String, access: String?) -> String {
        switch role {
        case "owner": "the owner"
        case "admin": "an admin"
        default: access == "comment" ? "a member who can comment" : access == "view" ? "a member with view-only access" : "a member"
        }
    }

    static func storageLabel(rule: String?, role: String) -> String {
        switch rule {
        case "shared_free": role == "owner" ? "Your free storage, shared with the free workspaces you own" : "The owner’s free storage"
        case "per_person": "Your storage here"
        default: "Workspace storage"
        }
    }

    private func logoURL(_ w: SpaceInfo, _ d: J) -> URL? {
        (d["logoUrl"].string ?? model.details.value?.spaces.first { $0.id == w.id }?.logoUrl).flatMap(URL.init(string:))
    }

    @ViewBuilder private func nameField(_ w: SpaceInfo, canAdmin: Bool) -> some View {
        if canAdmin {
            VStack(alignment: .leading, spacing: 12) {
                SettingsLabelled(label: "Name") { SettingsField(placeholder: "", text: Binding(get: { name ?? w.name }, set: { name = String($0.prefix(80)) })) { rename(w) } }
                SButton("Rename", variant: .primary) { rename(w) }.disabled(renamed(w) == nil)
            }
        } else {
            SettingsLabelled(label: "Name", hint: "Owners and admins can rename it.") { SText(w.name, "row.label") }
        }
    }

    private func renamed(_ w: SpaceInfo) -> String? {
        let n = (name ?? w.name).trimmingCharacters(in: .whitespaces)
        return n.isEmpty || n == w.name ? nil : n
    }

    private func rename(_ w: SpaceInfo) {
        guard let n = renamed(w) else { return }
        Task { if await model.mutate("workspaces.rename", ["workspaceId": .string(w.id), "name": .string(n)], done: "Renamed") != nil { name = nil } }
    }

    private func logo(_ w: SpaceInfo, url: URL?, canAdmin: Bool) -> some View {
        let busy = model.busy.contains("workspace.logo")
        return VStack(alignment: .leading, spacing: 8) {
            SText("Logo", "field.label")
            HStack(spacing: 16) {
                tile(w, url: url)
                if canAdmin {
                    SettingsButtons {
                        SButton(busy ? "Uploading…" : url == nil ? "Upload…" : "Change…") { pickLogo(w) }
                        if url != nil {
                            SButton("Remove", variant: .ghost) { Task { await model.mutate("workspaces.removeLogo", ["workspaceId": .string(w.id)], done: "Workspace logo removed") } }
                        }
                    }
                    .disabled(busy)
                }
            }
            .accessibilityElement(children: .contain)
            .accessibilityLabel("Workspace logo")
            SText(canAdmin ? "PNG, JPEG, WebP or GIF, up to 2 MB. A square image works best." : "Owners and admins can change the logo.", "row.hint")
        }
    }

    private func tile(_ w: SpaceInfo, url: URL?) -> some View {
        let shape = RoundedRectangle(cornerRadius: 12, style: .circular)
        return ZStack {
            shape.fill(SettingsColor.v("glass-hover", scheme))
            Text(String(w.name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased()).sFont(.role(.title3), MacLook.Text.title3Strong).foregroundStyle(SettingsColor.v("color-heading", scheme))
            if let url {
                AsyncImage(url: url) { $0.resizable().scaledToFill() } placeholder: { Color.clear }
                    .frame(width: 56, height: 56).clipShape(shape)
            }
        }
        .frame(width: 56, height: 56)
        .accessibilityHidden(true)
    }

    private func pickLogo(_ w: SpaceInfo) {
        SettingsPicture.pick { data, type, name in
            Task { await model.setWorkspaceLogo(w.id, data: data, mimeType: type, name: name) }
        } problem: { model.frame.toast($0, tone: .error) }
    }

    private func plan(_ w: SpaceInfo, _ d: J) -> some View {
        let used = d["storageUsedBytes"].number, quota = d["storageQuotaBytes"].number
        let over = (used ?? 0) > (quota ?? .infinity)
        return VStack(alignment: .leading, spacing: 8) {
            SettingsTerms(rows: [
                ("Plan", d["plan"]["name"].string ?? "…", nil),
                ("Your role", Self.roleLabel(role: w.role, access: d["memberAccess"].string), nil),
            ])
            SText("\(Self.storageLabel(rule: d["storageRule"].string, role: w.role)): \(Self.size(used)) of \(Self.size(quota)) used", "row.hint")
            if let used, let quota, quota > 0 {
                ProgressView(value: min(1, used / quota)).tint(over ? .red : nil)
                    .accessibilityLabel("Storage used").accessibilityValue("\(Int((used / quota * 100).rounded()))%")
            }
            if over { SText("Over the storage limit. Everything already stored stays available; new uploads are paused until space is freed\(d["canManageBilling"].bool == true ? " or the plan is upgraded" : "").", "row.hint", color: .red) }
            if d["canManageBilling"].bool == true { SButton("Plan & billing") { model.frame.open(.web("/settings/workspace-billing")) } }
        }
    }

    static func roleLabel(role: String, access: String?) -> String {
        switch role {
        case "owner": "Owner"
        case "admin": "Admin"
        default: access == "comment" ? "Member, can comment" : access == "view" ? "Member, view only" : "Member"
        }
    }

    private static func size(_ n: Double?) -> String { n.map { ByteCountFormatter.string(fromByteCount: Int64($0), countStyle: .file) } ?? "…" }

    private func scheduledCard(_ w: SpaceInfo, at: Double) -> some View {
        SettingsCard("Scheduled for deletion", description: "\(w.name) will be deleted on \(settingsDateTime(at) ?? "")." + " Until then it’s read-only for you and hidden from members and guests.") {
            SButton("Cancel deletion") {
                Task { await model.mutate("workspaces.cancelDeletion", ["workspaceId": .string(w.id)], done: "\(w.name) won’t be deleted. If it had a paid plan, resume it in Plan & billing.") }
            }
        }
    }

    private func leaveCard(_ w: SpaceInfo) -> some View {
        SettingsCard("Leave workspace", description: "You’ll lose access to its pages, folders and tasks. Pages you wrote stay in the workspace. Your Personal isn’t affected.") {
            SButton("Leave \(w.name)…", variant: .danger) {
                settingsConfirm("Leave \(w.name)?", message: "To come back, an owner or admin has to invite you again.", confirm: "Leave workspace", in: NSApp.keyWindow) {
                    Task { await model.mutate("workspaces.removeMember", ["workspaceId": .string(w.id), "profileId": .string(model.session?.profile.id ?? "")], done: "You left \(w.name)") }
                }
            }
        }
    }

    private func deleteCard(_ w: SpaceInfo) -> some View {
        SettingsCard("Delete workspace", description: "Deletes this workspace and everything in it (pages, folders, tasks, files and comments) for everyone, after a 7-day grace period. Export it first if you want to keep a copy. Nobody’s Personal is affected.") {
            SButton("Delete \(w.name)…", variant: .danger) {
                settingsConfirmTyping("Delete \(w.name)?", message: "Members and guests lose access right away and are told. You can cancel within 7 days; after that it’s gone for good. A paid plan ends with its current period.", match: w.name, confirm: "Schedule deletion", in: NSApp.keyWindow) { typed in
                    Task { await model.deleteWorkspace(w.id, name: w.name, confirmName: typed) }
                }
            }
        }
    }
}
#endif
