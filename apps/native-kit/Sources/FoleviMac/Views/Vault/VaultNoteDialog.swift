// The Vault's note dialog (Files.tsx NoteDialog): its document in the Mac's editor, every save keeping the version
// before; closing with changes asks first; a custodian can move the note out of the Vault.
#if os(macOS) || os(iOS)
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine
import FoleviScreens

#if os(macOS)
struct NoteDialog: View {
    @Bindable var model: VaultModel
    let row: VaultItemRow
    var openNote: (String) -> Void = { _ in }
    @State private var note: VaultNoteValue?
    @State private var editing: VaultNoteEditing?
    @State private var busy = false
    @State private var asking: Asking?
    @Environment(\.colorScheme) private var scheme

    private enum Asking { case discard, moveOut }

    var body: some View {
        switch asking {
        case nil: noteBody
        case .discard: discard
        case .moveOut: moveOut
        }
    }

    private var noteBody: some View {
        WebDialog(row.title, width: 640, close: close) {
            if let editing {
                VaultNoteEditor(editing: editing)
            } else {
                RoundedRectangle(cornerRadius: 6).fill(VS.color("surface", scheme)).frame(height: 160)
            }
        } footer: {
            // (A Vault that's only on this device has no way out.)
            if editing != nil, model.value?.role != "member", model.value?.local == false {
                WebButton("Move out of the Vault…", variant: .quiet) { asking = .moveOut }
            }
            if note?.canChange == true {
                WebButton("Share") { share() }.disabled(busy)
            }
            WebButton("Close", action: close)
            if note?.canChange == true {
                WebButton(busy ? "Saving…" : "Save", variant: .primary) { Task { await save() } }
                    .disabled(busy || editing?.changed != true)
                    .keyboardShortcut("s", modifiers: .command)
            }
        }
        .task {
            guard note == nil, let vaultId = model.vaultId else { return }
            do {
                let n = try await model.client.command(.vaultNoteOpen(vaultId: vaultId, itemId: row.id))
                let e = VaultNoteEditing(doc: n.doc, editable: n.canChange)
                note = n
                editing = e
                model.mayClose = {
                    guard e.changed else { return true }
                    asking = .discard
                    return false
                }
            } catch { model.toast(VaultModel.message(error), tone: .error) }
        }
    }

    private var discard: some View {
        WebDialog("Discard changes?", width: 384, close: { asking = nil }) {
            Text("What you wrote in this note since it was last saved will be lost.")
        } footer: {
            WebButton("Keep writing") { asking = nil }
            WebButton("Discard", variant: .primary) { model.dialog = nil }
        }
    }

    private var moveOut: some View {
        WebDialog("Move out of the Vault?", width: 384, close: { asking = nil }) {
            Text("It becomes a regular note here, which anyone who can see this place's notes may open, and search and Foli AI can read. Its Vault history goes; the Vault's log keeps that it moved and where.")
        } footer: {
            WebButton("Cancel") { asking = nil }.disabled(busy)
            WebButton(busy ? "Moving…" : "Move out", variant: .primary) { Task { await move() } }.disabled(busy)
        }
    }

    private func close() {
        if model.mayClose?() ?? true { model.dialog = nil }
    }

    @discardableResult private func save() async -> Bool {
        guard let vaultId = model.vaultId, let n = note, let editing, !busy else { return false }
        busy = true
        defer { busy = false }
        let doc = editing.json
        do {
            let r = try await model.client.command(.vaultNoteSave(vaultId: vaultId, itemId: row.id, revision: n.revision, doc: doc))
            note = VaultNoteValue(id: n.id, title: n.title, text: n.text, canChange: n.canChange, revision: r.revision, doc: doc)
            editing.didSave(doc)
            model.toast("Saved")
            return true
        } catch {
            model.toast(VaultModel.message(error), tone: .error)
            return false
        }
    }

    /// (Sharing takes this dialog's place, so what's typed is saved first.)
    private func share() {
        Task {
            if editing?.changed == true, await !save() { return }
            model.dialog = .share(itemId: row.id, title: row.title, note: true)
        }
    }

    private func move() async {
        guard let vaultId = model.vaultId, let editing else { return }
        busy = true
        defer { busy = false }
        do {
            let r = try await model.client.command(.vaultNoteMoveOut(vaultId: vaultId, itemId: row.id, doc: editing.json))
            model.toast("Moved out of the Vault")
            model.dialog = nil
            openNote(r.documentId)
        } catch { model.toast(VaultModel.message(error), tone: .error) }
    }
}
#else
/// A vault note (Files.tsx NoteDialog): its text, editable by who may change it, each save keeping the version before.
struct NoteDialog: View {
    /// The Mac's native look: interface text in the system font (WebFont.interface).
    @Environment(\.nativeChrome) private var chrome
    @Bindable var model: VaultModel
    let row: VaultItemRow
    var openNote: (String) -> Void = { _ in }
    @State private var note: VaultNoteValue?
    @State private var text = ""
    @State private var busy = false
    @Environment(\.colorScheme) private var scheme
    @FocusState private var focused: Bool

    var body: some View {
        WebDialog(row.title, width: 640, close: { model.dialog = nil }) {
            if note != nil {
                // In the input's box, with the focus ring while it's being written in (MAC-40).
                TextEditor(text: $text)
                    .font(WebFont.interface(chrome, size: 15))
                    .scrollContentBackground(.hidden)
                    .disabled(note?.canChange != true)
                    .focused($focused)
                    .padding(6)
                    .frame(minHeight: 260, maxHeight: 420)
                    .webBox(focused ? webFocused(VS.pair("vault.gate.input")) : VS.pair("vault.gate.input"))
            } else {
                RoundedRectangle(cornerRadius: 6).fill(VS.color("surface", scheme)).frame(height: 160)
            }
        } footer: {
            if note?.canChange == true {
                WebButton("Share") { model.dialog = .share(itemId: row.id, title: row.title, note: true) }
            }
            WebButton("Close") { model.dialog = nil }
            if note?.canChange == true {
                WebButton("Save", variant: .primary) { save() }.disabled(busy || text == note?.text)
            }
        }
        .task {
            guard let vaultId = model.vaultId else { return }
            do {
                let n = try await model.client.command(.vaultNoteOpen(vaultId: vaultId, itemId: row.id))
                note = n
                text = n.text
            } catch { model.toast(VaultModel.message(error), tone: .error) }
        }
    }

    private func save() {
        guard let vaultId = model.vaultId, let n = note else { return }
        busy = true
        let body = text
        Task { @MainActor in
            do {
                let r = try await model.client.command(.vaultNoteSave(vaultId: vaultId, itemId: row.id, revision: n.revision, text: body))
                note = VaultNoteValue(id: n.id, title: n.title, text: body, canChange: n.canChange, revision: r.revision, doc: n.doc)
                model.toast("Saved")
            } catch { model.toast(VaultModel.message(error), tone: .error) }
            busy = false
        }
    }
}
#endif

/// Import and export's dialogs (ImportExport.tsx): a backup's passphrase, or what an export means.
struct VaultTransferDialog: View {
    @Bindable var model: VaultModel
    let what: VaultTransfer
    @State private var passphrase = ""
    @State private var busy = false

    var body: some View {
        WebDialog(title, width: 420, close: { model.dialog = nil }) {
            VStack(alignment: .leading, spacing: 12) {
                if let words { Text(words).fixedSize(horizontal: false, vertical: true) }
                if needsPassphrase {
                    VStack(alignment: .leading, spacing: NativeField.labelGap) {
                        NativeFieldLabel("Passphrase")
                        SecureField("", text: $passphrase).nativeTextField().onSubmit(go).accessibilityLabel("Passphrase")
                    }
                }
            }
        } footer: {
            WebButton("Cancel") { model.dialog = nil }
            WebButton(busy ? "Working…" : isImport ? "Import" : "Export", variant: .primary, action: go).disabled(!ready)
        }
    }

    private var isImport: Bool { if case .openBackup = what { return true }; return false }
    private var needsPassphrase: Bool { if case .readableCsv = what { return false }; return true }
    private var ready: Bool { !busy && (!needsPassphrase || passphrase.count >= (isImport ? 1 : 10)) }
    private var title: String {
        switch what {
        case .openBackup: return "Open the backup"
        case .encryptedBackup: return "Encrypted backup"
        case .readableCsv: return "Export a readable CSV?"
        }
    }
    private var words: String? {
        switch what {
        case .openBackup: return nil
        case .encryptedBackup: return "Choose a passphrase of at least 10 characters. Folevi can't open the file without it. Custodians are told about the export, and it's in the log."
        case .readableCsv: return "Every password, key and secret goes into a plain file that anyone who gets it can read. Custodians are told about the export, and it's in the log. Prefer the encrypted backup."
        }
    }

    private func go() {
        guard ready, let vaultId = model.vaultId else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                if case .openBackup(let file) = what {
                    let r = try await model.client.command(.vaultImport(vaultId: vaultId, file: file, passphrase: passphrase))
                    model.toast(VaultTransferFiles.imported(r), tone: r.status == "done" ? .success : .error)
                } else {
                    let f = try await model.client.command(.vaultExport(vaultId: vaultId, passphrase: needsPassphrase ? passphrase : nil))
                    guard try await VaultTransferFiles.save(f) else { return }
                    model.toast(needsPassphrase ? "Exported \(f.count), encrypted with your passphrase" : "Exported \(f.count). The file is readable: delete it when you're done.")
                }
                model.dialog = nil
            } catch { model.toast(VaultModel.message(error), tone: .error) }
        }
    }
}

/// The Vault's files in and out of this Mac: chosen in the system's panels, held in memory only.
@MainActor
enum VaultTransferFiles {
    static func imported(_ r: VaultImportResult) -> String {
        guard r.status == "done" else { return "Nothing in that file could be imported." }
        if r.source == "Folevi backup" { return "Imported \(r.imported) from the backup" }
        return "Imported \(r.imported) from \(r.source)\(r.skipped > 0 ? " (\(r.skipped) skipped)" : ""). Delete the file now: it isn't encrypted."
    }

    /// Asks where, then writes it. False when the person cancelled.
    static func save(_ f: VaultExportedFile) async throws -> Bool {
        #if os(macOS)
        let panel = NSSavePanel()
        panel.nameFieldStringValue = f.name
        guard await chosen(panel), let url = panel.url else { return false }
        try Data(f.text.utf8).write(to: url, options: .atomic)
        return true
        #else
        return false
        #endif
    }

    /// Reads a CSV or a backup and imports it; a backup asks for its passphrase first.
    static func importFile(_ model: VaultModel) {
        #if os(macOS)
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.commaSeparatedText, .json, .plainText]
        panel.message = "Choose a CSV from another password app, or a Folevi Vault backup."
        model.run {
            guard await chosen(panel), let url = panel.url, let vaultId = model.vaultId else { return }
            guard let data = try? Data(contentsOf: url), let file = String(data: data, encoding: .utf8) ?? String(data: data, encoding: .utf16) ?? String(data: data, encoding: .isoLatin1) else {
                return model.toast("That file couldn't be read.", tone: .error)
            }
            model.toast("Importing…")
            let r = try await model.client.command(.vaultImport(vaultId: vaultId, file: file))
            if r.status == "needsPassphrase" { model.dialog = .transfer(.openBackup(file: file)) } else { model.toast(imported(r), tone: r.status == "done" ? .success : .error) }
        }
        #endif
    }

    #if os(macOS)
    private static func chosen(_ panel: NSSavePanel) async -> Bool {
        await withCheckedContinuation { c in panel.choose { c.resume(returning: $0 == .OK) } }
    }
    #endif
}
#endif
