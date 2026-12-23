// Import & export, signed in (components/migrate/MoveBetweenModes.tsx): "Keep my notes on this Mac" brings the
// account down into a library and signs out here; a library that moved into the account can go from its folder.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

struct KeepNotesHereCards: View {
    let model: MacSettingsModel

    var body: some View {
        let here = "this \(ThisDevice.noun)"
        SettingsCard("Keep my notes on \(here)", description: "Folevi copies everything in your Personal, Archive and Trash too, into a library on \(here), then signs out here. Your account isn't deleted.") {
            SButton("Keep my notes on \(here)…") {
                guard let window = NSApp.keyWindow else { return }
                SettingsDialogWindow.show(over: window) { KeepNotesHereDialog(model: model) }
            }
        }
        if let place = J(model.query(.libraryOldCopy).value?.data)["where"].string {
            SettingsCard("Your library from before", description: "The library you moved into this account is still in \(place), as it was before the move.") {
                SButton("Remove the local copy…") {
                    settingsConfirm("Remove the local copy?", message: "Folevi removes the library's notes, files and history from \(place). Everything is in your account; this can't be undone. Other files in that folder stay.", confirm: "Remove", in: NSApp.keyWindow) {
                        Task { await model.run(.libraryRemoveOldCopy) }
                    }
                }
                .disabled(model.busy.contains(SettingsRunKey.libraryRemoveOldCopy.rawValue))
            }
        }
    }
}

struct KeepNotesHereDialog: View {
    let model: MacSettingsModel
    @State private var kind = "device"
    @State private var versions = true
    @State private var chosen: Set<String> = []
    @State private var busy = false
    @State private var problem: String?
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let here = "this \(ThisDevice.noun)"
        let workspaces = (model.session?.spaces ?? []).filter { $0.kind == .workspace && $0.canManage }
        SettingsDialogView(title: "Keep your notes on \(here)", description: "Every note, folder, tag and file comes along, with the same links between them. Comments, sharing and workspace members need an account; a record of them goes in the library.", width: 460, close: { if !busy { SettingsDialogWindow.closeCurrent() } }) {
            VStack(alignment: .leading, spacing: 12) {
                SettingsLabelled(label: "Where the library goes") {
                    SettingsSelect(options: [.init(value: "device", label: "\(ThisDevice.noun == "Mac" ? "This Mac" : "This \(ThisDevice.noun)") only"), .init(value: "icloud", label: "iCloud Drive"), .init(value: "folder", label: "A folder you choose")], value: kind, onChange: { kind = $0 })
                }
                SCheckbox("Bring version history", isOn: $versions)
                if !workspaces.isEmpty {
                    SText("Workspaces you manage", "row.label")
                    ForEach(workspaces, id: \.id) { w in
                        SCheckbox("Bring “\(w.name)” as a folder", isOn: Binding(get: { chosen.contains(w.id) }, set: { on in if on { chosen.insert(w.id) } else { chosen.remove(w.id) } }))
                    }
                    SMuted("The workspace stays as it is for everyone in it.")
                }
                SMuted("Afterwards Folevi signs out on \(here). Your account is still there, and you can sign in again any time.")
                if let problem { SText(problem, "row.hint", color: SettingsColor.v("color-danger", scheme)) }
            }
        } footer: {
            SButton("Cancel") { SettingsDialogWindow.closeCurrent() }.disabled(busy)
            SButton(busy ? "Starting…" : "Bring my notes here", variant: .primary) { start() }.disabled(busy)
        }
    }

    private func start() {
        busy = true
        problem = nil
        Task {
            do {
                let r = try await model.client.command(.settingsRun(key: .libraryKeepHere, args: ["kind": .string(kind), "versions": .bool(versions), "workspaceIds": .array(chosen.sorted().map(JSONValue.string))]))
                // Nothing starts when the folder picker was closed.
                if J(r.data)["started"].bool == true { SettingsDialogWindow.closeCurrent() }
            } catch { problem = MacSettingsModel.message(error) }
            busy = false
        }
    }
}
#endif
