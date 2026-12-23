// The account sections that read the server through Settings' Convex allowlist (viewsSettings.ts QUERIES and
// MUTATIONS), drawn as the web's: Privacy (PrivacySection.tsx) here, and which file has each of the others: Plan &
// billing (SettingsBilling.swift), Connected apps (SettingsConnectedApps.swift), a workspace's General
// (SettingsWorkspaceGeneral.swift), Members and Guests (SettingsPeople.swift).
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// A read-only path into a JSON value (the server's answers, as the web's components read them).
struct J {
    let v: JSONValue?
    init(_ v: JSONValue?) { self.v = v }
    subscript(_ k: String) -> J { if case .object(let o)? = v { return J(o[k]) } else { return J(nil) } }
    var string: String? { if case .string(let s)? = v { return s } else { return nil } }
    var number: Double? { if case .number(let n)? = v { return n } else { return nil } }
    var bool: Bool? { if case .bool(let b)? = v { return b } else { return nil } }
    var array: [J] { if case .array(let a)? = v { return a.map(J.init) } else { return [] } }
    var exists: Bool { if case .null? = v { return false } else { return v != nil } }
}

struct AccountMoreSettings: View {
    let model: MacSettingsModel
    let section: MacSettingsSection

    var body: some View {
        switch section {
        case .privacy: PrivacySettings(model: model, workspace: nil)
        case .workspacePrivacy: PrivacySettings(model: model, workspace: model.workspace)
        case .billing: BillingSettings(model: model)
        case .workspaceBilling: WorkspaceBillingSettings(model: model)
        case .connectedApps: ConnectedAppsSettings(model: model)
        case .workspace: WorkspaceGeneralSettings(model: model)
        case .members: MembersSettings(model: model)
        case .workspaceGuests: GuestsSettings(model: model)
        default: EmptyView()
        }
    }
}

// MARK: Privacy

private struct PrivacySettings: View {
    let model: MacSettingsModel
    let workspace: SpaceInfo?
    var body: some View {
        let space = workspace ?? model.session?.spaces.first { $0.kind == .personal }
        VStack(alignment: .leading, spacing: 20) {
            SMuted(workspace == nil ? "Choose how much of your Personal space Folevi's servers can read. Workspaces have their own setting, chosen by their admins." : "Choose how much of \(workspace!.name) Folevi's servers can read. Owners and admins change it; members see it here.")
                .frame(maxWidth: 560, alignment: .leading)
            SettingsCard("End-to-end encryption", description: space?.encrypted == true ? "This space is end-to-end encrypted: its notes are locked on your devices, and Folevi's servers can't read them." : "Notes here are encrypted in transit and at rest. Turn on end-to-end encryption so only your devices can read them.") {
                VStack(alignment: .leading, spacing: 12) {
                    SettingsTerms(rows: [("Level", space?.encrypted == true ? "End-to-end encrypted" : "Standard", nil), ("Status", space?.locked == true ? "Locked on this \(ThisDevice.noun)" : "Open on this \(ThisDevice.noun)", nil)])
                    if space?.canLock == true || workspace == nil {
                        SButton(space?.encrypted == true ? "Lock a folder…" : "Turn on end-to-end encryption…") { model.frame.open(.web(workspace == nil ? "/settings/privacy" : "/settings/workspace-privacy")); model.frame.toast("Choose a folder and Lock it from its menu, or set encryption up when Folevi asks.") }
                    }
                }
            }
            if let workspace { WorkspaceAiCard(model: model, workspace: workspace) }
        }
    }
}
#endif
