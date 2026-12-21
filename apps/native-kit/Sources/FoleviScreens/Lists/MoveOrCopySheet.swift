// Move or copy to workspace (web views/MoveOrCopyDialog.tsx): takes notes, or folders with everything in them, to
// another space (Personal or a team workspace), into one of its folders or none. Moving takes the notes
// themselves; copying makes new ones. The space's folders come from `folders.tree { space }`.
import SwiftUI
import FoleviDesign
import FoleviEngine

public enum PlaceMode: String, CaseIterable, Hashable, Sendable {
    case move, copy
    public var title: String { self == .move ? "Move" : "Copy" }
}

/// What goes to another space: notes, folders (with everything in them), or both.
public struct PlaceItems: Hashable, Sendable, Identifiable {
    public struct Folder: Hashable, Sendable {
        public var id: String
        public var name: String
        public init(id: String, name: String) {
            self.id = id
            self.name = name
        }
    }

    public var notes: [String]
    public var folders: [Folder]
    /// A single note's title, for the dialog's.
    public var noteTitle: String?
    /// False: they can only be copied (a workspace you only read).
    public var canMove: Bool

    public init(notes: [String] = [], folders: [Folder] = [], noteTitle: String? = nil, canMove: Bool = true) {
        self.notes = notes
        self.folders = folders
        self.noteTitle = noteTitle
        self.canMove = canMove
    }

    public var id: String { (folders.map(\.id) + notes).joined(separator: ",") }
    public var count: Int { notes.count + folders.count }
    public var noun: String { ListSelection.noun(notes: notes.count, folders: folders.count) }

    /// The menus' name for it, wherever notes and folders have one.
    public static let label = "Move or copy to workspace…"

    public var title: String {
        let one = folders.first?.name ?? noteTitle
        let name = one.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        let what = count == 1 ? name.map { "“\($0.isEmpty ? "Untitled" : $0)”" } ?? noun : noun
        return "\(canMove ? "Move or copy" : "Copy") \(what)"
    }

    /// Where they go with no folder picked.
    public var noFolder: String { folders.isEmpty ? "Drafts" : notes.isEmpty ? "Top level" : "No folder" }

    public func about(_ mode: PlaceMode) -> String {
        switch mode {
        case .move: "Comments and version history go along. Sharing ends: people it was shared with and public links lose access. Files count toward the storage there."
        case .copy: folders.isEmpty
            ? "The original stays where it is, with its comments and version history. Files are copied too and count toward the storage there."
            : "The originals stay where they are, with their comments and version history. Files are copied too and count toward the storage there. Archived notes aren't copied."
        }
    }
}

public extension SessionValue {
    /// The other spaces notes and folders can go to: ones you can add pages to and that are unlocked here.
    var otherSpaces: [SpaceInfo] { spaces.filter { $0.id != space && $0.canEdit && !$0.locked } }
}

@MainActor
@Observable
public final class MoveOrCopyModel {
    let client: EngineClient
    public var mode: PlaceMode
    public var space: SpaceInfo? {
        didSet { if space?.id != oldValue?.id { watch() } }
    }
    private(set) var tree: ValueStore<FoldersTreeValue>?

    public init(client: EngineClient, space: SpaceInfo?, mode: PlaceMode = .move) {
        self.client = client
        self.space = space
        self.mode = mode
        watch()
    }

    private func watch() {
        tree = space.map { client.watch(.foldersTree(space: $0.id)) }
    }

    public var folders: [FolderNode] { tree?.value?.folders ?? [] }
    public var loading: Bool { tree != nil && tree?.value == nil && tree?.error == nil }
}

struct MoveOrCopySheet: View {
    let spaces: [SpaceInfo]
    let items: PlaceItems
    let onPick: (PlaceMode, SpaceInfo, FolderTarget) -> Void
    let onCancel: () -> Void
    @MadeOnce private var model: MoveOrCopyModel

    init(client: EngineClient, spaces: [SpaceInfo], items: PlaceItems, onPick: @escaping (PlaceMode, SpaceInfo, FolderTarget) -> Void, onCancel: @escaping () -> Void) {
        self.spaces = spaces
        self.items = items
        self.onPick = onPick
        self.onCancel = onCancel
        _model = MadeOnce(wrappedValue: MoveOrCopyModel(client: client, space: spaces.first, mode: items.canMove ? .move : .copy))
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if items.canMove {
                        Picker("Move or copy", selection: Binding(get: { model.mode }, set: { model.mode = $0 })) {
                            ForEach(PlaceMode.allCases, id: \.self) { Text($0.title).tag($0) }
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                    }
                    if spaces.count > 1 {
                        Picker("Workspace", selection: Binding(get: { model.space?.id ?? "" }, set: { id in model.space = spaces.first { $0.id == id } })) {
                            ForEach(spaces, id: \.id) { Text($0.name).tag($0.id) }
                        }
                        #if os(iOS)
                        .pickerStyle(.menu)
                        #endif
                    }
                } footer: {
                    Text(items.about(model.mode))
                }
                Section("\(model.mode.title) to \(model.space?.name ?? "")") {
                    if let space = model.space {
                        Button { onPick(model.mode, space, .drafts) } label: {
                            Label(items.noFolder, systemImage: items.folders.isEmpty ? "tray" : "house").foregroundStyle(Folevi.color.ink)
                        }
                        if model.loading {
                            ProgressView().frame(maxWidth: .infinity)
                        }
                        ForEach(model.folders, id: \.id) { node in
                            Button { onPick(model.mode, space, FolderTarget(id: node.id, name: node.name)) } label: {
                                HStack(spacing: 10) {
                                    FolderGlyph(colorId: node.color, size: 20)
                                    Text(node.name).foleviFont(.body).foregroundStyle(Folevi.color.ink)
                                }
                                .padding(.leading, CGFloat(node.depth) * 18)
                            }
                        }
                    }
                }
            }
            .navigationTitle(items.title)
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", action: onCancel) } }
        }
        .frame(minWidth: 360, minHeight: 420)
        .presentationDetents([.medium, .large])
        .accessibilityIdentifier("move-or-copy-sheet")
    }
}
