// The account sections that read the server through Settings' Convex allowlist (viewsSettings.ts QUERIES and
// MUTATIONS), drawn as the web's, and which file has each: Privacy (SettingsEncryption.swift), Plan &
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
        case .privacy: EncryptionSettings(model: model, workspace: nil)
        case .workspacePrivacy: EncryptionSettings(model: model, workspace: model.workspace)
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
#endif
