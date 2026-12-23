// Attach files to a Foli AI message: the paperclip, the chips for what's attached, and why a file can't be.
#if os(macOS) || os(iOS)
import SwiftUI
import UniformTypeIdentifiers
import FoleviDesign
import FoleviEngine
import FoleviScreens

/// The paperclip: files from this device, or from the notes the chat is about.
public struct AiAttachButton: View {
    let model: FoliChatModel
    @State private var picking = false
    @State private var over = false

    public init(model: FoliChatModel) { self.model = model }

    public var body: some View {
        let notes = model.context.filter { $0.kind == .note }.map(\.id)
        Group {
            if model.files.noteFiles.isEmpty {
                Button { picking = true } label: { icon }.buttonStyle(.plain) // (hover: drawn by icon)
            } else {
                Menu {
                    Button("Upload from this device") { picking = true }
                    Section(notes.count > 1 ? "In these notes" : "In this note") {
                        ForEach(model.files.noteFiles) { f in
                            Button { Task { await model.files.pick(f) } } label: { Text(f.name); Text(f.reason ?? Int64(f.size).formatted(.byteCount(style: .file))) }
                                .disabled(f.reason != nil)
                        }
                    }
                } label: { icon }
                .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize()
            }
        }
        .onHover { over = $0 }
        .disabled(model.isWorking)
        .opacity(model.isWorking ? 0.3 : 1)
        .foleviTooltip("Attach files")
        .accessibilityLabel("Attach files")
        .task(id: notes) { await model.files.loadNoteFiles(notes) }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.item], allowsMultipleSelection: true) { r in
            guard case .success(let urls) = r else { return }
            model.attach(urls)
        }
    }

    private var icon: some View {
        WebIconView(.paperclip, size: 15)
            .foregroundStyle(over ? MacLook.Colors.label : MacLook.Colors.secondary)
            .frame(width: 28, height: 28)
            .background(over ? MacLook.Colors.hover : .clear, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .contentShape(Rectangle())
    }
}

/// What's attached to the next message, and what was refused.
public struct AiAttachRow: View {
    let model: FoliChatModel
    public init(model: FoliChatModel) { self.model = model }

    public var body: some View {
        let files = model.files
        if !files.files.isEmpty || !files.problems.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                if !files.problems.isEmpty {
                    HStack(alignment: .top, spacing: 6) {
                        Text(files.problems.joined(separator: "\n")).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.red)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        close("Dismiss") { files.dismissProblems() }
                    }
                }
                ForEach(files.files) { f in
                    HStack(spacing: 6) {
                        if f.fileId == nil { ProgressView().controlSize(.mini) } else { WebIconView(FoliAttachment.icon(f.kind), size: 12).foregroundStyle(MacLook.Colors.secondary) }
                        Text(f.name).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.label).lineLimit(1).truncationMode(.middle)
                        Text(Int64(f.size).formatted(.byteCount(style: .file))).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary).lineLimit(1).fixedSize()
                        close("Remove \(f.name)") { files.remove(f.id) }
                    }
                    .padding(.leading, 8)
                    .frame(height: 26)
                    .background(MacLook.Colors.hover, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(f.fileId == nil ? "\(f.name), uploading" : f.name)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func close(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { WebIconView(.x, size: 11).foregroundStyle(MacLook.Colors.secondary).frame(width: 24, height: 24).contentShape(Rectangle()) }
            .buttonStyle(.webHover(radius: 6)).accessibilityLabel(label)
    }
}
#endif
