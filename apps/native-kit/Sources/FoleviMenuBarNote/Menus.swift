// The panel's two AppKit menus: "…" (the panel's actions, then Folevi's menu bar items from the host) and the
// destination picker (each space, its Drafts and its folders, indented under their parents).
import AppKit

/// A menu item that runs a closure.
final class ActionMenuItem: NSMenuItem {
    private let run: () -> Void

    init(_ title: String, key: String = "", modifiers: NSEvent.ModifierFlags = .command, state: NSControl.StateValue = .off, enabled: Bool = true, _ run: @escaping () -> Void) {
        self.run = run
        super.init(title: title, action: #selector(fire(_:)), keyEquivalent: key)
        target = self
        keyEquivalentModifierMask = modifiers
        self.state = state
        isEnabled = enabled
    }

    @available(*, unavailable)
    required init(coder: NSCoder) { fatalError("not from a nib") }

    @objc private func fire(_ sender: Any?) { run() }
}

extension MenuBarNoteModel {
    /// A screenshot thumbnail's right-click menu.
    func imageMenu(_ id: UUID) -> NSMenu {
        let menu = NSMenu(title: "Screenshot")
        menu.autoenablesItems = false
        menu.addItem(ActionMenuItem("Copy") { [weak self] in self?.copyImage(id) })
        menu.addItem(ActionMenuItem("Save to…") { [weak self] in self?.saveImageAs(id) })
        menu.addItem(ActionMenuItem("Show Larger") { [weak self] in self?.quickLook(id) })
        menu.addItem(.separator())
        menu.addItem(ActionMenuItem("Remove") { [weak self] in self?.removeImage(id) })
        return menu
    }

    func panelMenu() -> NSMenu {
        let menu = NSMenu(title: "Note")
        menu.autoenablesItems = false
        menu.addItem(ActionMenuItem("Save Note", key: "\r", enabled: canSave) { [weak self] in self?.save() })
        menu.addItem(ActionMenuItem("Add as a Task", key: "\r", modifiers: [.command, .shift], enabled: canAddTask) { [weak self] in self?.addTask() })
        // One screenshot command (owner, 2026-11-29): click a window, drag an area or press Return for the screen.
        menu.addItem(ActionMenuItem("Take Screenshot…", key: "5", modifiers: [.command, .shift]) { [weak self] in self?.capture() })
        menu.addItem(.separator())
        if !settings.isDetached {
            menu.addItem(ActionMenuItem(settings.isPinned ? "Unpin" : "Pin on Top", key: "p", modifiers: [.command, .shift]) { [weak self] in self?.panel?.togglePin() })
        }
        menu.addItem(ActionMenuItem(settings.isDetached ? "Back to the Menu Bar" : "Open as a Window", key: "d", modifiers: [.command, .option]) { [weak self] in self?.panel?.toggleDetach() })
        let sizes = NSMenu(title: "Size")
        for preset in MenuBarNoteSettings.PanelSize.allCases {
            sizes.addItem(ActionMenuItem(preset.title) { [weak self] in self?.panel?.setSize(preset) })
        }
        let sizeItem = NSMenuItem(title: "Size", action: nil, keyEquivalent: "")
        sizeItem.submenu = sizes
        menu.addItem(sizeItem)
        let app = host?.appMenuItems() ?? []
        if !app.isEmpty {
            menu.addItem(.separator())
            for item in app { menu.addItem(item) }
        }
        return menu
    }
}
