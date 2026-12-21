// A folder's menu on the iPhone (the web folder card's "…" and its long press): the kit's items in its groups
// (FolderMenuItem.groups: new note, new folder inside, rename, colour, move, …, delete) as the phone's menu,
// Change color opening the folder colours as a menu of its own. What they do is the kit's (NoteActions, the
// folder dialogs the screen shows with `.folderDialogs`).
#if os(iOS)
import SwiftUI
import UIKit
import FoleviDesign
import FoleviEngine
import FoleviScreens

public struct PhoneFolderMenuHooks {
    public var open: (String) -> Void
    public var openNote: (String) -> Void
    /// New folder's card, inside this folder.
    public var newFolder: (String) -> Void
    public var askAI: (String, String) -> Void
    public var toast: (String) -> Void
    /// The folder's Share dialog (its id and name).
    public var share: (String, String) -> Void = { _, _ in }
    /// "Move or copy notes" with these folders picked.
    public var movePlaces: ([String]) -> Void = { _ in }

    public init(open: @escaping (String) -> Void, openNote: @escaping (String) -> Void, newFolder: @escaping (String) -> Void, askAI: @escaping (String, String) -> Void, toast: @escaping (String) -> Void) {
        self.open = open
        self.openNote = openNote
        self.newFolder = newFolder
        self.askAI = askAI
        self.toast = toast
    }
}

@MainActor
public enum PhoneFolderMenu {
    /// Shows the menu for `folder` out of `anchor`.
    public static func show(_ folder: MenuFolder, from anchor: CGRect, context: FolderMenuContext, actions: NoteActions, dialogs: FolderDialogState, menus: PhoneMenus, hooks: PhoneFolderMenuHooks) {
        var entries: [PhoneMenuEntry] = []
        for (i, group) in FolderMenuItem.groups(for: folder, in: context).enumerated() {
            if i > 0 { entries.append(PhoneMenuEntry(.separator(i))) }
            for item in group {
                // (Ask Foli AI wears the flower, as the web's AI items.)
                let row: WebMenuItem = item == .askAI ? .ai(item.title) : .item(item.title, icon: icon(item), danger: item == .delete, checked: item == .lock && context.isLocked(folder.id))
                if item == .color, PhoneNotesListScreen.nativeSearch {
                    // The native look: the colours as iOS's nested menu, each its dot.
                    let current = FolderColor.resolve(folder.color).id
                    entries.append(PhoneMenuEntry(row, children: FoleviTokens.folderColors.map { c in
                        PhoneMenuEntry(.item(c.name, checked: c.id == current, swatch: c.color.color, id: "color:\(c.id)")) {
                            Task { await actions.setFolderColor(folder.id, c.id == FolderColor.defaultId ? nil : c.id) }
                        }
                    }))
                    continue
                }
                entries.append(PhoneMenuEntry(row) {
                    run(item, folder: folder, anchor: anchor, context: context, actions: actions, dialogs: dialogs, menus: menus, hooks: hooks)
                })
            }
        }
        menus.show(entries, from: anchor, side: .bottom, align: .start)
    }

    private static func run(_ item: FolderMenuItem, folder: MenuFolder, anchor: CGRect, context: FolderMenuContext, actions: NoteActions, dialogs: FolderDialogState, menus: PhoneMenus, hooks: PhoneFolderMenuHooks) {
        switch item {
        case .newNote:
            Task { if let id = await actions.create(folderId: folder.id) { hooks.openNote(id) } }
        case .newFolderInside: hooks.newFolder(folder.id)
        case .rename: dialogs.open(.rename(folder))
        case .color:
            // The colours, a menu of their own out of the same place (after this one has gone).
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                let current = FolderColor.resolve(folder.color).id
                menus.show(FoleviTokens.folderColors.map { c in
                    PhoneMenuEntry(.item(c.name, checked: c.id == current)) {
                        Task { await actions.setFolderColor(folder.id, c.id == FolderColor.defaultId ? nil : c.id) }
                    }
                }, from: anchor, side: .bottom, align: .start)
            }
        case .move: dialogs.open(.move(folder))
        case .movePlaces: hooks.movePlaces([folder.id])
        case .moveToTop:
            Task { await actions.moveFolder(folder.id, to: FolderRules.Place(parentId: nil, afterId: context.links.filter { $0.parentId == nil }.last?.id), message: "Moved to the top level") }
        case .workspace: dialogs.open(.workspace(context.placeItems(folder), spaces: context.spaces))
        case .askAI: hooks.askAI(folder.id, folder.name)
        case .lock: dialogs.open(.lock(folder, locked: context.isLocked(folder.id), level: context.level))
        case .copyLink:
            UIPasteboard.general.string = FoleviLinks.folder(folder.id)
            hooks.toast("Link copied")
        // The workspace's Members (as the Mac's menu opens it).
        case .invite: hooks.open("/settings/members")
        case .share: hooks.share(folder.id, folder.name)
        case .delete: dialogs.open(.delete(folder, subfolders: context.subfolderCount(folder.id)))
        }
    }

    static func icon(_ item: FolderMenuItem) -> WebIcon? {
        switch item {
        case .newNote: .filePlusCorner
        case .newFolderInside: .folderPlus
        case .rename: .pencil
        case .color: .palette
        case .move: .folderInput
        case .movePlaces: .arrowRightLeft
        case .moveToTop: .arrowUpToLine
        case .workspace: .copyPlus
        case .askAI: nil
        case .lock: .lock
        case .share: .share2
        case .copyLink: .link
        case .invite: .userPlus
        case .delete: .trash
        }
    }
}
#endif
