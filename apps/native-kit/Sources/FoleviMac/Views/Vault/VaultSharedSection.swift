// Shared with Me's "From Vaults" (components/vault/SharedVaultItems.tsx): what others share from their Vaults with this
// person. Each opens with this person's own account key, and opening it or saving a note is in that Vault's log. The
// page puts `VaultSharedSection(frame:)` under its list; it draws nothing while there's nothing shared.
#if os(macOS)
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

public struct VaultSharedSection: View {
    private let app: FrameModel
    /// Told how many there are, for a page that says when nothing is shared.
    private let onCount: ((Int) -> Void)?
    @State private var list: VaultSharedListResult?
    @Environment(\.colorScheme) private var scheme

    public init(frame: FrameModel, onCount: ((Int) -> Void)? = nil) {
        app = frame
        self.onCount = onCount
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let list, !list.items.isEmpty {
                Text("From Vaults").font(WebFont.ui(13, 600)).foregroundStyle(Color.primary.opacity(0.62))
                    .accessibilityAddTraits(.isHeader)
                if list.locked { Text("Unlock encryption on this Mac to open these.").font(WebFont.ui(12)).foregroundStyle(Color.primary.opacity(0.62)) }
                VaultList {
                    ForEach(list.items, id: \.shareId) { row in
                        Button { open(row) } label: { label(row) }.buttonStyle(.webHover(radius: 8)).disabled(list.locked)
                    }
                }
            }
        }
        .task { await load() }
    }

    private func label(_ r: VaultSharedRow) -> some View {
        HStack(alignment: .top, spacing: 12) {
            WebIconView(.keyRound, size: 16).foregroundStyle(Color.primary.opacity(0.62)).padding(.top, 2)
            VStack(alignment: .leading, spacing: 2) {
                Text(r.title ?? "Encrypted").font(WebFont.ui(13, 500)).foregroundStyle(Color.primary)
                Text(Self.detail(r)).font(WebFont.ui(12)).foregroundStyle(Color.primary.opacity(0.6))
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .contentShape(Rectangle())
    }

    static func detail(_ r: VaultSharedRow) -> String {
        let until = r.expiresAt.map { " · until \(VaultTime.dateTime($0))" } ?? ""
        return "Shared by \(r.sharedBy) · \(r.kindLabel) · \(r.canEdit ? "Can edit" : "Can view")\(until) · updated \(VaultTime.relative(r.updatedAt))"
    }

    private func load() async {
        guard app.session.value?.mode != .local else { return }
        // (A failed reload keeps what was there.)
        if let next = try? await app.client.command(.vaultSharedList) { list = next }
        onCount?(list?.items.count ?? 0)
    }

    private func open(_ row: VaultSharedRow) {
        let state = VaultSharedState()
        FrameSheets.present(app, onClose: { Task { await load() } }, mayClose: { state.mayClose() }) { close in
            VaultSharedDialog(client: app.client, row: row, state: state, toast: { [weak app] in app?.toast($0, tone: $1) }, close: close)
                .nativeDialogContent()
                .nativeShadow(.overlay)
        }
    }
}

@MainActor @Observable
final class VaultSharedState {
    var editing: VaultNoteEditing?
    var discarding = false

    /// Closing with changes asks first.
    func mayClose() -> Bool {
        guard editing?.changed == true else { return true }
        discarding = true
        return false
    }
}

private struct VaultSharedDialog: View {
    let client: EngineClient
    let row: VaultSharedRow
    @Bindable var state: VaultSharedState
    let toast: (String, FrameToast.Tone) -> Void
    let close: @MainActor () -> Void
    @State private var item: VaultSharedItem?
    @State private var revision = 0
    @State private var shown: Set<String> = []
    @State private var busy = false

    var body: some View {
        if state.discarding {
            WebDialog("Discard changes?", width: 384, close: { state.discarding = false }) {
                Text("What you wrote in this note since it was last saved will be lost.")
            } footer: {
                WebButton("Keep writing") { state.discarding = false }
                WebButton("Discard", variant: .primary, action: close)
            }
        } else {
            WebDialog(item?.title ?? "Opening…", description: "Shared from a Vault by \(row.sharedBy). Opening it and any change is recorded in that Vault's log, with your name.", width: row.kind == "note" ? 640 : 480, close: tryClose) {
                if let editing = state.editing {
                    VaultNoteEditor(editing: editing)
                } else if let item {
                    VStack(spacing: 0) { ForEach(item.fields, id: \.key, content: field) }
                } else {
                    RoundedRectangle(cornerRadius: 6).fill(Color.primary.opacity(0.06)).frame(height: 96)
                }
            } footer: {
                WebButton("Close", action: tryClose)
                if state.editing != nil, item?.canEdit == true {
                    WebButton(busy ? "Saving…" : "Save", variant: .primary, action: save).disabled(busy || state.editing?.changed != true).keyboardShortcut("s", modifiers: .command)
                }
            }
            .task {
                guard item == nil else { return }
                do {
                    let i = try await client.command(.vaultSharedOpen(shareId: row.shareId))
                    if let doc = i.doc { state.editing = VaultNoteEditing(doc: doc, editable: i.canEdit) }
                    item = i
                    revision = i.revision
                } catch {
                    toast(VaultModel.message(error), .error)
                    close()
                }
            }
        }
    }

    private func field(_ f: VaultFieldValue) -> some View {
        // (A 2FA setup key is as good as a password: hidden until Show too.)
        let secret = f.type == "secret" || f.type == "totp"
        let hidden = secret && !shown.contains(f.key)
        return HStack(spacing: 12) {
            Text(f.label).font(WebFont.ui(12)).foregroundStyle(Color.primary.opacity(0.62)).frame(width: 120, alignment: .leading)
            Text(hidden ? "••••••••" : f.value).font(secret ? WebFont.uiMono(13) : WebFont.ui(13))
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityLabel(hidden ? "Hidden" : f.value)
            if hidden { WebButton("Show", variant: .quiet) { shown.insert(f.key) } }
            WebIconButton(.copy, label: "Copy \(f.label)") {
                VaultModel.copySecret(f.value)
                toast("\(f.label) copied. The clipboard clears in 30 seconds.", .info)
            }
        }
        .padding(.vertical, 6)
    }

    private func tryClose() { if state.mayClose() { close() } }

    private func save() {
        guard let editing = state.editing else { return }
        busy = true
        Task {
            defer { busy = false }
            let doc = editing.json
            do {
                revision = try await client.command(.vaultSharedSave(shareId: row.shareId, revision: revision, doc: doc)).revision
                editing.didSave(doc)
                toast("Saved", .success)
            } catch { toast(VaultModel.message(error), .error) }
        }
    }
}
#endif
