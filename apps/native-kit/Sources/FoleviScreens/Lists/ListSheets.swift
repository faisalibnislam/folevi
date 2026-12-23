// A note list's sheets and alerts (Move to folder, Move or copy to workspace, Generate with Foli AI, Delete permanently, Empty
// Trash, the folder menu's dialogs) as one modifier, so a host drawing its own list (the Mac's web-matched
// browser) presents the same ones NotesListScreen does.
import SwiftUI
import FoleviDesign
import FoleviEngine

public extension View {
    /// The list model's sheets and alerts: `moving`, `copying`, `generating`, `confirmation` and its folder dialogs.
    func notesListSheets(_ model: NotesListModel) -> some View {
        modifier(NotesListSheets(model: model))
    }
}

public extension View {
    /// Home's Move to folder picker, for a note's long-press menu there (`HomeModel.movingNotes`).
    func homeNoteSheets(_ model: HomeModel) -> some View {
        sheet(item: Binding { model.movingNotes.map { NotesListSheets.Request(ids: $0) } } set: { if $0 == nil { model.movingNotes = nil } }) { request in
            MoveNotesSheet(count: request.ids.count, targets: model.moveTargets) { target in
                Task { await model.move(request.ids, to: target) }
            } onCancel: { model.movingNotes = nil }
        }
    }
}

struct NotesListSheets: ViewModifier {
    @Bindable var model: NotesListModel
    @Environment(\.screenNavigator) private var navigator
    @Environment(\.screenFeedback) private var feedback

    struct Request: Identifiable {
        let ids: [String]
        var id: String { ids.joined(separator: ",") }
    }

    private var showsAlert: Bool {
        if case .emptyTrash? = model.confirmation, model.presentEmptyTrash != nil { return false }
        return model.confirmation != nil
    }

    func body(content: Content) -> some View {
        content
            // A host with its own dialogs takes Move and Copy (the Mac's Folevi dialogs, never the system's).
            .onChange(of: model.moving) { _, ids in
                guard let ids, let present = model.presentMove else { return }
                model.moving = nil
                present(ids)
            }
            .onChange(of: model.copying) { _, items in
                guard let items, let present = model.presentCopy else { return }
                model.copying = nil
                present(items)
            }
            .onChange(of: model.tagging) { _, targets in
                guard let targets, let present = model.presentTags else { return }
                model.tagging = nil
                present(targets)
            }
            .onChange(of: model.confirmation) { _, c in
                guard case .emptyTrash? = c, let present = model.presentEmptyTrash else { return }
                present()
            }
            .sheet(item: Binding { model.presentMove == nil ? model.moving.map { Request(ids: $0) } : nil } set: { if $0 == nil { model.moving = nil } }) { request in
                MoveNotesSheet(count: request.ids.count, targets: model.moveTargets) { target in
                    Task { await model.move(request.ids, to: target) }
                } onCancel: { model.moving = nil }
            }
            .sheet(item: Binding { model.presentCopy == nil ? model.copying : nil } set: { if $0 == nil { model.copying = nil } }) { items in
                MoveOrCopySheet(client: model.client, spaces: model.copyTargets, items: items) { mode, space, folder in
                    model.copying = nil
                    model.selecting = false
                    Task { await model.actions.take(items, mode, to: space, folder: folder) }
                } onCancel: { model.copying = nil }
            }
            .sheet(isPresented: Binding(get: { model.generating != nil }, set: { if !$0 { model.generating = nil } })) {
                if let g = model.generating {
                    GenerateSheet(model: g) { id in
                        model.generating = nil
                        feedback.toast(ScreenToast("Saved to Templates", tone: .success, actionTitle: "Open") { navigator.open(.note(id: id), nil) })
                    } onCancel: { model.generating = nil }
                }
            }
            .alert(model.confirmation.map { model.confirmationText($0).title } ?? "", isPresented: Binding { showsAlert } set: { if !$0 { model.confirmation = nil } }, presenting: model.confirmation) { c in
                Button("Cancel", role: .cancel) { model.confirmation = nil }
                Button(model.confirmationText(c).button, role: .destructive) { Task { await model.confirm(c) } }
                    .disabled(!model.canConfirm(c))
            } message: { c in
                Text(model.confirmationText(c).message)
            }
            .folderDialogs(model.dialogs, actions: model.actions, tree: model.tree.value?.folders ?? [])
    }
}

public extension FolderMenuItems {
    /// Runs a folder menu item outside the SwiftUI menu (a host drawing its own menus): the same actions.
    @MainActor
    static func perform(_ item: FolderMenuItem, folder: MenuFolder, context: FolderMenuContext, actions: NoteActions, dialogs: FolderDialogState, navigator: ScreenNavigator, feedback: ScreenFeedback) {
        switch item {
        case .newNote:
            Task {
                if let id = await actions.create(folderId: folder.id) { navigator.open(.note(id: id), nil) }
            }
        case .newFolderInside: dialogs.open(.newFolder(parent: folder))
        case .rename: dialogs.open(.rename(folder))
        case .color, .lock: break
        case .move: dialogs.open(.move(folder))
        case .movePlaces: navigator.open(.movePlaces(folders: [folder.id], notes: []), nil)
        case .moveToTop:
            Task { await actions.moveFolder(folder.id, to: FolderRules.Place(parentId: nil, afterId: context.links.filter { $0.parentId == nil }.last?.id), message: "Moved to the top level") }
        case .workspace: dialogs.open(.workspace(context.placeItems(folder), spaces: context.spaces))
        case .askAI: navigator.open(.foliAI(about: .folder(id: folder.id, name: folder.name)), nil)
        case .share: navigator.open(.shareFolder(id: folder.id, name: folder.name), nil)
        case .copyLink:
            feedback.copy(FoleviLinks.folder(folder.id))
            feedback.toast(ScreenToast("Link copied", tone: .success))
        case .invite:
            if let space = context.inviteSpace { navigator.open(.invite(space: space), nil) }
        case .delete: dialogs.open(.delete(folder, subfolders: context.subfolderCount(folder.id)))
        }
    }
}
