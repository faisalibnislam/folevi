// Settings > Account's Email to Folevi on the Mac (EmailToNote.tsx): an address of your own whose mail becomes notes
// in the Inbox, where they go, and who can send.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

struct EmailNotesCard: View {
    let model: MacSettingsModel
    @State private var sender = ""

    static let maxSenders = 5
    private struct Sender: Identifiable { var id: String; var own: Bool }

    /// "12 notes so far, the last 2 days ago. 3 emails from other senders ignored."
    static func summary(_ s: J) -> String {
        let n = Int(s["count"].number ?? 0), rejected = Int(s["rejectedCount"].number ?? 0)
        var out = n == 0 ? "No email has arrived yet." : "\(n) \(n == 1 ? "note" : "notes") so far\(s["lastReceivedAt"].number.map { ", the last \(settingsRelative($0))" } ?? "")."
        if rejected > 0 { out += " \(rejected) \(rejected == 1 ? "email" : "emails") from other senders ignored." }
        return out
    }

    var body: some View {
        let store = model.convex("emailNotes.status")
        let s = J(store.value?.data)
        SettingsCard("Email to Folevi", description: "Send or forward email to this address and it becomes a note in your Inbox.") {
            if store.value == nil {
                SMuted("Loading…")
            } else if let address = s["address"].string {
                VStack(alignment: .leading, spacing: 16) {
                    SettingsLabelled(label: "Your address", hint: Self.summary(s)) {
                        HStack(spacing: 8) {
                            SText(address, "row.label", lines: 1).textSelection(.enabled)
                            SButton("Copy", icon: .copy, size: .sm) {
                                NSPasteboard.general.clearContents()
                                NSPasteboard.general.setString(address, forType: .string)
                                model.frame.toast("Address copied")
                            }
                        }
                    }
                    SettingsLabelled(label: "Notes go to") {
                        SettingsSelect(options: SettingsPlaces.options(model), value: SettingsPlaces.value(s["place"]), width: 240, save: { v in
                            await model.mutate("emailNotes.setPlace", ["scope": SettingsPlaces.scope(v)], done: "Saved") != nil
                        })
                    }
                    senders(s)
                    SettingsButtons {
                        SButton("Get a new address…") {
                            settingsConfirm("Get a new address?", message: "Your current address stops working at once. Anything sent to it later is ignored.", confirm: "Get a new address", in: NSApp.keyWindow) {
                                Task { await model.mutate("emailNotes.rotate", done: "You have a new address") }
                            }
                        }
                        SButton("Turn off…", variant: .danger) {
                            settingsConfirm("Turn off email to Folevi?", message: "Your address stops working at once. Notes you already saved stay.", confirm: "Turn off", in: NSApp.keyWindow) {
                                Task { await model.mutate("emailNotes.remove", done: "Email to Folevi is off") }
                            }
                        }
                    }
                }
                .settingsRowWidth(576)
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    SMuted("Only email from your own address is saved. Mail from anyone else is ignored.")
                    SButton("Create my address", variant: .primary) { Task { await model.mutate("emailNotes.create", done: "Your address is ready") } }
                }
            }
        }
    }

    private func senders(_ s: J) -> some View {
        let extra = s["extraSenders"].array.compactMap(\.string)
        let all = [Sender(id: s["ownAddress"].string ?? "", own: true)] + extra.map { Sender(id: $0, own: false) }
        return SettingsLabelled(label: "Who can send", hint: "Email must come from one of these addresses, and your email provider must sign it (Gmail, Outlook and iCloud do).") {
            VStack(alignment: .leading, spacing: 10) {
                SettingsDivided(all, gap: 8, line: "row") { a in
                    HStack(spacing: 8) {
                        VStack(alignment: .leading, spacing: 0) {
                            SText(a.id, "row.label")
                            if a.own { SText("Your account’s address", "row.hint") }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        if !a.own {
                            SButton("Remove", variant: .ghost, size: .sm) { Task { await model.mutate("emailNotes.removeSender", ["email": .string(a.id)], done: "Address removed") } }
                                .accessibilityLabel("Remove \(a.id)")
                        }
                    }
                }
                if extra.count < Self.maxSenders {
                    HStack(spacing: 8) {
                        SettingsField(placeholder: "Another address of yours", text: $sender) { add() }
                        SButton("Add") { add() }.disabled(sender.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                } else {
                    SText("You can add up to 5 other addresses.", "row.hint")
                }
            }
        }
    }

    private func add() {
        let v = sender.trimmingCharacters(in: .whitespaces)
        guard !v.isEmpty else { return }
        Task { if await model.mutate("emailNotes.addSender", ["email": .string(v)], done: "Address added") != nil { sender = "" } }
    }
}
#endif
