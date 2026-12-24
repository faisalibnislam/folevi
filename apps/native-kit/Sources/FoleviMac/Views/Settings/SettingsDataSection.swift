// Settings > Import & export (views/settings/DataSection.tsx, TakeoutCard.tsx): import files or a folder into
// Personal or the workspace (the engine runs the web's own import, lib/import/run.ts), a takeout file, and the
// space's export as a ZIP. On the Mac, Import from Apple Notes too (Model/AppleNotesReader.swift reads Notes; the
// engine imports each batch, lib/import/appleNotes.ts).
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

struct DataSettings: View {
    let model: MacSettingsModel
    let workspace: SpaceInfo?
    @State private var progress = ""
    @State private var results: [Result] = []
    @State private var importing = false
    @State private var takeoutStatus: String?
    @State private var takeoutBusy = false
    @State private var exporting = false
    @State private var exportNote: String?
    @State private var notesTask: Task<Void, Never>?
    @State private var notesDenied = false
    /// The progress bar: where the import is, its clock for the time estimate, what it counts, Stop, the summary.
    @State private var step: ImportProgress?
    @State private var clock: ImportClock?
    @State private var noun = (one: "page", many: "pages")
    @State private var stopping = false
    @State private var summary: String?
    @State private var fileTask: Task<Void, Never>?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.settingsNative) private var native

    struct Result: Decodable, Identifiable {
        struct Warning: Decodable { var line: Int?; var message: String }
        var name: String, id: String?, warnings: [Warning], error: String?, images: Int?
        var files: Int?
        /// What an import did with a page it made before (Apple Notes): "created", "updated", "merged", "unchanged".
        var outcome: String?
        var key: String { "\(name)|\(id ?? "")|\(error ?? "")" }
    }

    /// What the engine says about the import going in (data.import / data.importAppleNotes with progress: true).
    struct EngineStep: Decodable { var done: Int; var total: Int; var folder: String? }

    private var whereName: String { Self.place(workspace: workspace?.name, local: model.isLocal) }

    /// Where the import goes and what the export holds. A library on this device has no "Personal" of an account's.
    static func place(workspace: String?, local: Bool) -> String { workspace ?? (local ? "your library" : "Personal") }

    static let importWords = "Markdown and text files, a folder or a ZIP (an Obsidian vault works), a Notion export (Export → Markdown & CSV, as a ZIP), an Evernote export (.enex), Word documents (.docx), HTML and CSV files. Pages keep their headings, lists, to-dos, links, code, quotes, tables and images; Notion pages stay nested and linked, a folder or ZIP keeps its subfolders, and Evernote notes go into a folder named after the notebook. Anything Folevi can’t convert is kept as text and listed below."
    /// The Settings window's: its rows already say which files each way in takes.
    static let importKeeps = "Pages keep their headings, lists, to-dos, links, code, quotes, tables and images. Notion pages stay nested and linked, a folder or ZIP keeps its subfolders, and Evernote notes go into a folder named after the notebook. Anything Folevi can’t convert is kept as text and listed below."

    var body: some View {
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            SettingsCard("Import into \(whereName)", anchor: "import", description: MacLook.pick(native, false) ? Self.importKeeps : Self.importWords) {
                VStack(alignment: .leading, spacing: 0) {
                    #if os(macOS)
                    if native { sources } else { sourceButtons }
                    #else
                    sourceButtons
                    #endif
                    if notesDenied {
                        VStack(alignment: .leading, spacing: 8) {
                            SText("Folevi isn’t allowed to read Apple Notes. Turn on Notes under Folevi in System Settings > Privacy & Security > Automation, then try again.", "dd", color: SettingsColor.v("color-danger", scheme))
                            #if os(macOS)
                            SButton("Open System Settings") { AppleNotesReader.openAutomationSettings() }
                            #endif
                        }
                        .padding(.top, 8)
                    }
                    // (Only while there is progress to show: its room under the buttons made this card's bottom
                    // padding larger than its top and than the other cards'.)
                    if importing {
                        ImportProgressView(progress: step, clock: clock, one: noun.one, many: noun.many, status: progress, stopping: stopping, onStop: (notesTask != nil || fileTask != nil) ? { stop() } : nil)
                    } else if let summary {
                        SText(summary, "progress").padding(.top, SettingsStyle.pair("progress").light.margin.top)
                    }
                    if !results.isEmpty { resultList.padding(.top, 12) }
                }
            }
            if workspace == nil {
                SettingsCard("Takeout", description: model.isLocal ? "Import a takeout file from a Folevi account: everything in it comes into this library, in a folder of its own." : "One file with everything in your account: notes, files, history, folders and tags, and the workspaces you manage. Another account or a library on your Mac, iPhone, iPad or phone can import it.") {
                    VStack(alignment: .leading, spacing: 0) {
                        SettingsButtons {
                            if !model.isLocal { SButton("Download a takeout file") { makeTakeout() }.disabled(takeoutBusy) }
                            SButton("Import a takeout file…") { pickTakeout() }.disabled(takeoutBusy)
                        }
                        if let takeoutStatus { SText(takeoutStatus, "progress").padding(.top, 8) }
                    }
                }
            }
            if workspace == nil, !model.isLocal { KeepNotesHereCards(model: model) }
            SettingsCard("Export \(whereName)", anchor: "export", description: "A ZIP with every document in \(whereName) as Markdown (in folders matching your sidebar), all attachments in an assets folder, and a manifest.json describing folders, documents and files. Single pages can be exported from their ••• menu as Markdown, HTML or PDF.") {
                VStack(alignment: .leading, spacing: 0) {
                    SButton(exporting ? "Preparing…" : "Export \(whereName) (.zip)", variant: .primary) { export() }.disabled(exporting)
                    if let exportNote { SText(exportNote, "progress").padding(.top, 8) }
                }
            }
        }
    }

    /// The ways in as the Settings window's rows: what each one takes on the left, its button on the right. (Three
    /// buttons of three widths in a stack, two with icons and one without, read as a pile.)
    #if os(macOS)
    private var sources: some View {
        VStack(alignment: .leading, spacing: 0) {
            source("Files", "Markdown, text, Word, HTML, CSV, or a ZIP from Notion, Obsidian or Evernote.") {
                SButton("Choose files…") { pick(folder: false) }
            }
            line
            source("Folder", "Everything in it, with its subfolders.") {
                SButton("Choose folder…") { pick(folder: true) }
            }
            line
            source("Apple Notes", "Every note with its folders, tags, images, attachments and dates. Notes locked with a password stay in Notes until you remove their lock.") {
                SButton("Import…") { importAppleNotes() }
            }
        }
    }

    private var line: some View { Rectangle().fill(MacLook.Colors.separator).frame(height: 1).padding(.vertical, 12) }

    private func source<Control: View>(_ name: String, _ what: String, @ViewBuilder control: () -> Control) -> some View {
        HStack(spacing: MacLook.Space.l) {
            VStack(alignment: .leading, spacing: SettingsRowWords.gap) {
                SText(name, "row.label")
                SText(what, "row.hint")
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            control().disabled(importing)
        }
    }
    #endif

    @ViewBuilder private var sourceButtons: some View {
        SettingsButtons {
            SButton(importing ? "Importing…" : "Choose files…", icon: .upload, iconSize: 14) { pick(folder: false) }.disabled(importing)
            SButton("Import a folder…", icon: .folderUp, iconSize: 14) { pick(folder: true) }.disabled(importing)
            #if os(macOS)
            SButton("Import from Apple Notes…", icon: .notebookText, iconSize: 14) { importAppleNotes() }.disabled(importing)
            #endif
        }
        #if os(macOS)
        SText("Apple Notes: every note with its folders (empty ones too), tags, images, attachments and original dates. Notes locked with a password stay in Notes until you remove their lock.", "progress")
            .padding(.top, 8)
        #endif
    }

    private var resultList: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(results, id: \.key) { r in
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 8) {
                        // A note that was made opens from its name, which reads as a link (MAC-56).
                        if let id = r.id {
                            SettingsLink(r.name, style: "dd", weight: 500) { model.frame.open(.note(id)) }
                        } else {
                            SText(r.name, "dd", weight: 500)
                        }
                        if let e = r.error { SText(e, "dd", color: SettingsColor.v("color-danger", scheme)) }
                    }
                    if let n = r.images, n > 0 { SText(n == 1 ? "1 image uploaded" : "\(n) images uploaded", "progress") }
                    if let n = r.files, n > 0 { SText(n == 1 ? "1 attachment uploaded" : "\(n) attachments uploaded", "progress") }
                    if let o = r.outcome, let line = Self.outcomeLine[o] { SText(line, "progress") }
                    if !r.warnings.isEmpty {
                        ForEach(Array(r.warnings.enumerated()), id: \.offset) { _, w in SText("• \(w.line.map { "Line \($0): " } ?? "")\(w.message)", "progress") }
                    } else if r.id != nil, r.outcome == nil || r.outcome == "created" {
                        SText("Imported without changes.", "progress")
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .webBox(SettingsStyle.pair("card"))
            }
        }
    }

    /// What an import did with a page it had made before (the web's DataSection says the same).
    static let outcomeLine = ["updated": "Updated with the note’s changes in Apple Notes", "merged": "Kept your edits and added what was missing", "unchanged": "Already up to date"]

    /// Starts the bar for a new import.
    private func startProgress(one: String, many: String) {
        step = nil
        clock = nil
        stopping = false
        summary = nil
        noun = (one, many)
    }

    /// Where the import is now (moves only forward).
    private func moved(_ p: ImportProgress) {
        let now = Date().timeIntervalSince1970
        if clock == nil { clock = ImportClock(done: p.done, at: now) }
        clock?.step(p.done, at: now)
        if let s = step, p.done < s.done, p.total == s.total { return }
        step = p
    }

    /// Stop: the import ends after the page going in now; what's imported stays.
    private func stop() {
        stopping = true
        notesTask?.cancel()
        let key: SettingsRunKey = notesTask != nil ? .dataImportAppleNotes : .dataImport
        Task { _ = try? await model.client.command(.settingsRun(key: key, args: ["cancel": .bool(true)])) }
    }

    /// Asks the engine, twice a second while `work` runs, where the import it's running is.
    private func watching<T>(_ key: SettingsRunKey, _ work: () async -> T) async -> T {
        let poll = Task { @MainActor in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(500))
                guard !Task.isCancelled, let r = try? await model.client.command(.settingsRun(key: key, args: ["progress": .bool(true)])),
                      case .object(let o) = r.data, let s = o["step"]?.decoded(EngineStep.self) else { continue }
                moved(ImportProgress(done: s.done, total: s.total, folder: s.folder))
            }
        }
        defer { poll.cancel() }
        return await work()
    }

    private func pick(folder: Bool) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = !folder
        panel.canChooseDirectories = folder
        panel.allowsMultipleSelection = !folder
        if !folder { panel.allowedContentTypes = ["md", "markdown", "txt", "zip", "enex", "docx", "html", "htm", "csv", "png", "jpg", "jpeg", "gif", "webp"].compactMap { UTType(filenameExtension: $0) } }
        panel.choose { response in
            guard response == .OK else { return }
            let files = folder ? panel.urls.first.map(Self.files(inFolder:)) ?? [] : panel.urls.map { ($0, "") }
            run(files)
        }
    }

    /// Every file in a folder, with its path from the folder's own name ("Vault/Notes/a.md"), as a picked folder gives it.
    static func files(inFolder root: URL) -> [(URL, String)] {
        let base = root.deletingLastPathComponent().path
        let e = FileManager.default.enumerator(at: root, includingPropertiesForKeys: [.isRegularFileKey], options: [.skipsHiddenFiles])
        var out: [(URL, String)] = []
        while let u = e?.nextObject() as? URL {
            guard (try? u.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true else { continue }
            out.append((u, String(u.path.dropFirst(base.count + 1))))
        }
        return out
    }

    private static func payload(_ files: [(URL, String)]) -> JSONValue {
        .array(files.compactMap { url, path in
            guard let data = try? Data(contentsOf: url) else { return nil }
            let type = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? ""
            return .object(["name": .string(url.lastPathComponent), "path": .string(path), "type": .string(type), "data": .string(data.base64EncodedString())])
        })
    }

    private func run(_ files: [(URL, String)]) {
        guard !files.isEmpty else { return }
        importing = true
        results = []
        startProgress(one: "page", many: "pages")
        progress = "Reading files…"
        fileTask = Task {
            defer { fileTask = nil }
            var args: [String: JSONValue] = ["files": Self.payload(files)]
            if let w = workspace { args["workspaceId"] = .string(w.id) }
            progress = files.count == 1 ? "Reading \(files[0].0.lastPathComponent)…" : "Reading \(files.count) files…"
            let r = await watching(.dataImport) { await model.run(.dataImport, args, quiet: true) }
            progress = ""
            importing = false
            guard case .object(let o)? = r else { return }
            if case .array(let notes)? = o["notes"] { for case .string(let n) in notes { model.frame.toast(n) } }
            results = o["results"]?.decoded([Result].self) ?? []
            if case .string(let m)? = o["message"] {
                summary = m
                model.frame.toast(m, tone: o["allOk"] == .bool(true) ? .success : .error)
            }
        }
    }

    #if os(macOS)
    /// Apple Notes: asks once for permission, finds every note, leaves out the ones an earlier import holds as
    /// they are now (the engine asks Folevi), then reads and imports the rest 20 at a time (the engine runs the
    /// web's importer on each batch, the bar following it note by note) until done or Stop. Imported notes stay.
    private func importAppleNotes() {
        importing = true
        results = []
        notesDenied = false
        startProgress(one: "note", many: "notes")
        progress = "Asking Apple Notes…"
        notesTask = Task {
            defer {
                importing = false
                progress = ""
                notesTask = nil
                stopping = false
            }
            let reader = AppleNotesReader.shared
            switch await reader.access(ask: true) {
            case .granted: break
            case .denied: notesDenied = true; return
            case .unavailable: model.frame.toast("Apple Notes isn’t on this Mac.", tone: .error); return
            case .notDetermined: model.frame.toast("Folevi wasn’t allowed to read Apple Notes.", tone: .error); return
            }
            do {
                progress = "Finding your notes in Apple Notes…"
                let scan = try await reader.scan()
                let total = scan.notes.count
                var all: [Result] = []
                // Notes an earlier import holds as they are now aren't read again.
                progress = "Checking which notes are already in Folevi…"
                var planArgs: [String: JSONValue] = ["refs": .array(scan.notes.map(Self.json))]
                if let w = workspace { planArgs["workspaceId"] = .string(w.id) }
                var skip = Set<String>()
                if case .object(let o)? = await model.run(.dataImportAppleNotes, planArgs, quiet: true), case .array(let ids)? = o["skip"] {
                    for case .string(let id) in ids { skip.insert(id) }
                }
                var queue = scan.notes.filter { !skip.contains($0.id) }[...]
                var done = scan.notes.count - queue.count
                let unchanged = done
                moved(ImportProgress(done: done, total: total, folder: queue.first?.folder.last))
                // The first call also makes every Notes folder, empty ones too.
                var folders: JSONValue? = .array(scan.folders.map { .array($0.map { .string($0) }) })
                while (!queue.isEmpty || folders != nil), !Task.isCancelled {
                    let refs = Array(queue.prefix(20))
                    progress = total == 0 ? "Making folders…" : "Reading notes from Apple Notes…"
                    let read = refs.isEmpty ? AppleNotesReader.Read(notes: [], missing: []) : try await reader.read(ids: refs.map(\.id))
                    var bodies: [String: AppleNotesReader.Body] = [:]
                    for b in read.notes { bodies[b.id] = b }
                    let gone = Set(read.missing)
                    var notes: [JSONValue] = []
                    var handled = 0
                    for r in refs {
                        if let b = bodies[r.id] {
                            notes.append(Self.json(r, b))
                        } else if gone.contains(r.id) {
                            all.append(Result(name: (r.folder + [r.title]).joined(separator: " / "), id: nil, warnings: [], error: "Notes didn’t hand this note over (it was deleted or locked after the import started).", images: nil))
                        } else {
                            break // over the size budget: read again next time
                        }
                        handled += 1
                    }
                    if !refs.isEmpty, handled == 0 { throw AppleNotesReader.Failure(code: "failed", message: "Apple Notes didn’t hand over the next note. Try the import again.") }
                    queue = queue.dropFirst(handled)
                    if Task.isCancelled { break }
                    if !notes.isEmpty || folders != nil {
                        var args: [String: JSONValue] = ["notes": .array(notes), "offset": .number(Double(done + handled - notes.count)), "total": .number(Double(total))]
                        if let folders { args["folders"] = folders }
                        if let w = workspace { args["workspaceId"] = .string(w.id) }
                        let r = await watching(.dataImportAppleNotes) { await model.run(.dataImportAppleNotes, args, quiet: true) }
                        if case .object(let o)? = r { all += o["results"]?.decoded([Result].self) ?? [] }
                        folders = nil
                    }
                    results = all
                    done += handled
                    moved(ImportProgress(done: done, total: total, folder: queue.first?.folder.last))
                }
                var tally = ImportTally(unchanged: unchanged)
                for r in all { tally.add(outcome: r.outcome, ok: r.id != nil) }
                let line = tally.summary(total: total, cancelled: Task.isCancelled || stopping, locked: scan.locked)
                summary = line
                model.frame.toast(line, tone: !Task.isCancelled && !stopping && tally.failed == 0 ? .success : .error)
            } catch let f as AppleNotesReader.Failure where f.code == "denied" {
                notesDenied = true
            } catch {
                model.frame.toast(error.localizedDescription, tone: .error)
            }
        }
    }

    /// A scanned note as the engine's plan asks about it (no body).
    nonisolated static func json(_ r: AppleNotesReader.NoteRef) -> JSONValue {
        var o: [String: JSONValue] = ["id": .string(r.id), "title": .string(r.title), "folder": .array(r.folder.map { .string($0) })]
        if let m = r.modified { o["modified"] = .number(m) }
        return .object(o)
    }

    nonisolated static func json(_ r: AppleNotesReader.NoteRef, _ b: AppleNotesReader.Body) -> JSONValue {
        var o: [String: JSONValue] = [
            "id": .string(r.id), "title": .string(r.title), "html": .string(b.html),
            "folder": .array(r.folder.map { .string($0) }),
            "attachments": .array(b.attachments.map { a in
                var o: [String: JSONValue] = ["name": .string(a.name)]
                if let v = a.id { o["id"] = .string(v) }
                if let v = a.cid { o["cid"] = .string(v) }
                if let v = a.url { o["url"] = .string(v) }
                if let v = a.mime { o["mime"] = .string(v) }
                if let v = a.data { o["data"] = .string(v) }
                if let v = a.src { o["src"] = .string(v) }
                if let v = a.size { o["size"] = .number(Double(v)) }
                if let v = a.error { o["error"] = .string(v) }
                return .object(o)
            }),
        ]
        if let c = r.created { o["created"] = .number(c) }
        if let m = r.modified { o["modified"] = .number(m) }
        return .object(o)
    }
    #endif

    private func makeTakeout() {
        takeoutBusy = true
        takeoutStatus = "Preparing your takeout file. A large account takes a few minutes."
        Task {
            let r = await model.run(.takeoutMake)
            takeoutBusy = false
            takeoutStatus = J(r)["status"].string
        }
    }

    private func pickTakeout() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.zip]
        panel.choose { response in
            guard response == .OK, let url = panel.url else { return }
            takeoutBusy = true
            takeoutStatus = "Importing: folders and tags…"
            Task {
                let r = await model.run(.takeoutImport, ["files": Self.payload([(url, "")])])
                takeoutBusy = false
                if case .object(let o)? = r, case .string(let s)? = o["status"] { takeoutStatus = s } else { takeoutStatus = nil }
            }
        }
    }

    private func export() {
        exporting = true
        exportNote = nil
        Task {
            let scope: JSONValue = workspace.map { .object(["kind": .string("workspace"), "workspaceId": .string($0.id)]) } ?? .object(["kind": .string("personal")])
            let r = await model.mutate("exports.exportScope", ["scope": scope], action: true)
            exporting = false
            guard case .object(let o)? = r else { return }
            if case .string(let s)? = o["url"], let url = URL(string: s) { NSWorkspace.shared.open(url) }
            let docs = o["documents"].flatMap { if case .number(let n) = $0 { Int(n) } else { nil } } ?? 0
            let assets = o["assets"].flatMap { if case .number(let n) = $0 { Int(n) } else { nil } } ?? 0
            if case .array(let skipped)? = o["skippedAssets"], !skipped.isEmpty {
                let names = skipped.prefix(5).compactMap { if case .string(let s) = $0 { s } else { nil } }.joined(separator: ", ")
                let why = o["skippedReason"] == .string("size") ? "the export reached its 400 MB size limit" : "they couldn’t be read"
                exportNote = "\(skipped.count == 1 ? "1 attachment was" : "\(skipped.count) attachments were") left out because \(why): \(names)\(skipped.count > 5 ? "…" : ""). They’re listed in manifest.json."
                model.frame.toast("Exported \(docs) documents; \(skipped.count) attachments were left out", tone: .error)
            } else {
                model.frame.toast("Exported \(docs) documents and \(assets) attachments", tone: .success)
            }
        }
    }
}
#endif
