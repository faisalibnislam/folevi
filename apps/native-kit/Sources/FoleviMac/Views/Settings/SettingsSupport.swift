// Contact support and "Your support requests" (components/support/SupportForm.tsx, SupportDialog.tsx): the form an
// account files a request with, and in Help each request with our replies and a box to answer. A library has no
// account to file one under: it writes an email.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// The rules the server checks again (lib/support.ts SUPPORT_LIMITS).
enum SupportRules {
    static let message = 5000

    /// What's wrong with the form, the first thing first; nil when it can be sent.
    static func problem(name: String, topic: String, message: String) -> String? {
        let n = name.trimmingCharacters(in: .whitespacesAndNewlines), m = message.trimmingCharacters(in: .whitespacesAndNewlines)
        if n.isEmpty { return "Enter your name." }
        if n.count > 80 { return "Keep your name under 80 characters." }
        if topic.isEmpty { return "Choose a topic." }
        if m.count < 10 { return "Tell us a little more (at least a sentence)." }
        if m.count > Self.message { return "Keep your message under 5000 characters." }
        return nil
    }

    static func status(_ s: String) -> String {
        switch s {
        case "open": "Open"
        case "pending": "Replied"
        case "closed": "Closed"
        default: s
        }
    }

    static func replies(_ n: Int) -> String { n == 0 ? "No reply yet" : n == 1 ? "1 reply" : "\(n) replies" }
}

/// Opens the contact form over the window in front (Settings, or the app's).
@MainActor
public enum SupportContact {
    public static func show(_ frame: FrameModel) {
        settingsShowDialog { SupportFormDialog(frame: frame) }
    }
}

/// A text area in the app's field look.
struct SettingsTextArea: View {
    let label: String
    var placeholder = ""
    @Binding var text: String
    var height: CGFloat = 120
    @FocusState private var focused: Bool

    var body: some View {
        TextEditor(text: $text)
            .font(.system(size: NativeField.textSize))
            .scrollContentBackground(.hidden)
            .focused($focused)
            .accessibilityLabel(label)
            .overlay(alignment: .topLeading) {
                if text.isEmpty, !placeholder.isEmpty {
                    Text(placeholder).font(.system(size: NativeField.textSize)).foregroundStyle(.tertiary)
                        .padding(.leading, 5).allowsHitTesting(false).accessibilityHidden(true)
                }
            }
            .padding(.horizontal, -5)
            .modifier(NativeFieldBox(focused: focused, height: height, vertical: 8))
    }
}

struct SupportFormDialog: View {
    let frame: FrameModel
    @MadeOnce private var account: ValueStore<AccountSettings>
    @MadeOnce private var topics: ValueStore<SupportTopicsValue>
    @State private var name: String?
    @State private var topic = "other"
    @State private var message = ""
    @State private var problem: String?
    @State private var busy = false

    init(frame: FrameModel) {
        self.frame = frame
        _account = MadeOnce(wrappedValue: frame.client.watch(.settingsAccount))
        _topics = MadeOnce(wrappedValue: frame.client.watch(.supportTopics))
    }

    private var typedName: String { name ?? account.value?.name ?? "" }

    var body: some View {
        SettingsDialogView(title: "Contact support", description: "A person on the Folevi team replies by email to your account's address, and the reply also shows in Help. You can also write to support@folevi.com.", width: 460, close: { SettingsDialogWindow.closeCurrent() }) {
            VStack(alignment: .leading, spacing: 12) {
                SettingsLabelled(label: "Your name") {
                    SettingsField(placeholder: "", text: Binding(get: { typedName }, set: { name = $0 })).accessibilityLabel("Your name")
                }
                SettingsLabelled(label: "Email", hint: "Your account's address. We reply there.") {
                    // (A space while it loads, so the dialog keeps its height.)
                    SText(account.value?.email ?? " ", "row.label").textSelection(.enabled)
                }
                SettingsLabelled(label: "Topic") {
                    SettingsSelect(options: (topics.value?.topics ?? []).map { .init(value: $0.id, label: $0.label) }, value: topic, width: 260) { topic = $0 }
                }
                SettingsLabelled(label: "Message", hint: "Don't include passwords or two-step codes. To report a vulnerability, email security@folevi.com.") {
                    SettingsTextArea(label: "Message", placeholder: "What happened, what you expected, and roughly when. Which browser or device helps too.", text: $message)
                }
                HStack(alignment: .top, spacing: 8) {
                    SettingsProblem(text: problem, reserved: true).frame(maxWidth: .infinity, alignment: .leading)
                    SText("\(message.count)/\(SupportRules.message)", "row.hint")
                }
            }
        } footer: {
            SButton("Cancel") { SettingsDialogWindow.closeCurrent() }.keyboardShortcut(.cancelAction)
            SButton(busy ? "Sending…" : "Send message", variant: .primary) { send() }.disabled(busy)
        }
    }

    private func send() {
        guard !busy else { return }
        problem = SupportRules.problem(name: typedName, topic: topic, message: message)
        guard problem == nil else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                let r = try await frame.client.command(.supportSend(topic: topic, message: message, name: typedName.trimmingCharacters(in: .whitespacesAndNewlines)))
                let email = account.value?.email ?? "your address"
                settingsShowDialog { SupportSentDialog(number: r.number, email: email) }
            } catch { problem = MacSettingsModel.message(error) }
        }
    }
}

struct SupportSentDialog: View {
    let number: Int?
    let email: String

    var body: some View {
        SettingsDialogView(title: "We got your message", description: number.map { "Your request number is #\($0)." }, width: 420, close: { SettingsDialogWindow.closeCurrent() }) {
            SMuted("We sent a confirmation to \(email) and will reply there. To add details, reply to that email. Replies also appear in Help, under Your support requests.")
        } footer: {
            SButton("Done", variant: .primary) { SettingsDialogWindow.closeCurrent() }.keyboardShortcut(.defaultAction)
        }
    }
}

/// Help's list of this account's requests.
struct SupportRequestsList: View {
    let frame: FrameModel
    @MadeOnce private var store: ValueStore<SettingsQueryValue>
    @State private var open: Int?
    @Environment(\.colorScheme) private var scheme

    struct Request: Decodable, Identifiable {
        struct Message: Decodable, Identifiable { var id: String, from: String, body: String, createdAt: Double }
        var number: Int, subject: String, topicLabel: String, status: String, lastMessageAt: Double, messages: [Message]
        var id: Int { number }
        var replies: Int { messages.filter { $0.from == "support" }.count }
    }

    init(frame: FrameModel) {
        self.frame = frame
        _store = MadeOnce(wrappedValue: frame.client.watch(.settingsQuery(key: .convex, args: ["fn": .string("support.myRequests"), "args": .object([:])])))
    }

    var body: some View {
        if let list = store.data([Request].self) {
            if list.isEmpty {
                SMuted("No support requests yet. Requests you send from here, and our replies, will show up in this list.")
            } else {
                VStack(alignment: .leading, spacing: 8) { ForEach(list) { request($0) } }
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel("Your support requests")
            }
        } else {
            SMuted("Loading…")
        }
    }

    private func request(_ r: Request) -> some View {
        let expanded = open == r.number
        return VStack(alignment: .leading, spacing: 0) {
            Button { open = expanded ? nil : r.number } label: {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 0) {
                        SText("#\(r.number) · \(r.subject)", "row.label", lines: 1)
                        SText("\(r.topicLabel) · \(SupportRules.replies(r.replies)) · \(settingsRelative(r.lastMessageAt))", "row.hint", lines: 1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    SText(SupportRules.status(r.status), "row.hint", weight: 600, color: r.status == "pending" ? SettingsColor.v("color-heading", scheme) : nil)
                    WebIconView(.chevronDown, size: 15).foregroundStyle(SettingsColor.v("color-ink-muted", scheme))
                        .rotationEffect(.degrees(expanded ? 180 : 0))
                }
                .padding(.horizontal, 16).padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.webHover(radius: 12))
            .accessibilityValue(expanded ? "Expanded" : "Collapsed")
            if expanded {
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(r.messages) { m in
                        VStack(alignment: .leading, spacing: 4) {
                            SText("\(m.from == "support" ? "Folevi support" : "You") · \(settingsRelative(m.createdAt))", "row.hint")
                            SText(m.body, "ai.title", weight: 400).textSelection(.enabled)
                        }
                        .padding(.horizontal, 12).padding(.vertical, 10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(m.from == "support" ? SettingsColor.v("glass-hover", scheme) : .clear))
                        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(m.from == "support" ? .clear : SettingsColor.v("color-line", scheme)))
                    }
                    SupportReplyBox(frame: frame, number: r.number, closed: r.status == "closed")
                }
                .padding(EdgeInsets(top: 4, leading: 16, bottom: 16, trailing: 16))
            }
        }
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(SettingsColor.v("color-line", scheme)))
    }
}

private struct SupportReplyBox: View {
    let frame: FrameModel
    let number: Int
    let closed: Bool
    @State private var text = ""
    @State private var problem: String?
    @State private var busy = false

    var body: some View {
        let label = closed ? "Reply (this reopens the request)" : "Reply"
        VStack(alignment: .leading, spacing: 8) {
            SettingsLabelled(label: label) { SettingsTextArea(label: label, text: $text, height: 72) }
            HStack(spacing: 8) {
                SettingsProblem(text: problem).frame(maxWidth: .infinity, alignment: .leading)
                SButton(busy ? "Sending…" : "Send reply", variant: .primary) { send() }.disabled(busy)
            }
        }
    }

    private func send() {
        guard !busy else { return }
        guard text.trimmingCharacters(in: .whitespacesAndNewlines).count >= 2 else { problem = "Write a reply first."; return }
        busy = true
        problem = nil
        Task {
            defer { busy = false }
            do {
                _ = try await frame.client.command(.settingsRun(key: .convexMutation, args: ["fn": .string("support.replyToMyRequest"), "args": .object(["number": .number(Double(number)), "message": .string(text)])]))
                text = ""
                frame.toast("Reply added to request #\(number)")
            } catch { problem = MacSettingsModel.message(error) }
        }
    }
}
#endif
