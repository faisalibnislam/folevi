// Debug builds only: the Mac chrome from scripts (scripts/mac.mjs cmd <name> [json]), so menus, windows, Quick Add,
// Settings and the title bar can be checked and photographed without clicks.
//
//   menu        { action: "list" } every menu as the app would show it now (titles, shortcuts, on/off, checked)
//               { action: "run", item } runs an item as a click would ("item": "id" is the request's own)
//               { action: "open", item, x?, y?, seconds? } opens a menu ("file", "status", "dock", ...) at a point
//               for `seconds` (a screenshot can be taken meanwhile), then closes it
//   quickAdd    { action: "show" | "hide" | "toggle" | "state" | "text" | "insert" | "command" | "pageEditor" }
//   evalIn      { target: "quickAdd", script }   like eval, in that window's page
//   titleBar    { window? }   the window buttons' frames, the page's spot and drag areas, the window's title
//   hitTest     { window?, x, y }   what a click at (x, y) from the window's top left would reach
//   key         { key?: "down" | "return" | ..., text?, modifiers?: ["cmd", ...], times?, window?: number }   key presses
//               through the app's own queue, to its key window (the search palette) or the window with that number
//   chrome      the Dock badge, recent notes, save state, the front page's menu state, the settings
//   restore     { action: "save" | "read" }   windows.json now
//   notifyAction { action, kind, notification, path?, place?, text?, thread? }   a notification's click or action
#if DEBUG
import AppKit
import WebKit
import FoleviMac
import FoleviMenuBarNote

@MainActor
enum ChromeEval {
    /// The menu bar note's saving without the panel (`cmd menuNote {"action": "save", "side": 2000}`): a note of a
    /// made-up screenshot (random pixels, `side` points square) in Personal's Drafts, timed; "destinations" lists the
    /// places; "eval" runs `script` in the quiet page.
    static func menuNote(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        let host = MacMenuBarNote.shared
        let t0 = Date()
        let ms = { Int(Date().timeIntervalSince(t0) * 1000) }
        Task { @MainActor in
            do {
                switch req["action"] as? String ?? "save" {
                case "destinations":
                    let spaces = try await host.destinations()
                    done(["value": ["spaces": spaces.map(\.name), "ms": ms()] as [String: Any]])
                case "ask":
                    let answer = await Capabilities.ask(req["command"] as? [String: Any] ?? [:], to: host.debugPage, timeout: 15)
                    done(["value": ["answer": answer ?? NSNull(), "ms": ms()] as [String: Any]])
                case "eval":
                    let page = host.debugPage
                    let value = try await page.callAsyncJavaScript(req["script"] as? String ?? "return 1", contentWorld: .page)
                    done(["value": value ?? NSNull()])
                default:
                    let side = req["side"] as? Int ?? 1200
                    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
                    if let p = rep.bitmapData { for i in 0..<(rep.bytesPerRow * side) { p[i] = (i % 4 == 3) ? 255 : UInt8.random(in: 0...255) } }
                    let png = rep.representation(using: .png, properties: [:]) ?? Data()
                    let image = MenuNoteImage(mime: "image/png", name: "Screenshot", data: png)
                    let id = try await host.save(MenuNotePayload(destination: .personalDrafts, text: req["text"] as? String ?? "", images: [image]))
                    done(["value": ["noteId": id, "ms": ms(), "bytes": png.count] as [String: Any]])
                }
            } catch {
                done(["error": error.localizedDescription, "ms": ms()])
            }
        }
    }

    static func install() {
        MacEval.commands["menu"] = menu
        MacEval.commands["quickAdd"] = quickAdd
        // The Quick Add panel as drawn (`cmd quickAddShot {"out"}`): its content at 2x, the web page's own snapshot
        // in the web frame; the screens diff compares the two frames' panels.
        MacEval.commands["quickAddShot"] = { req, done in
            let q = QuickAddPanel.shared
            guard let content = q.panel?.contentView, let view = q.view, let path = req["out"] as? String else { return done(["error": "no panel or no out"]) }
            MacEval.windowShot(content: content, page: view, path: path, done: done)
        }
        MacEval.commands["menuNote"] = menuNote
        MacEval.commands["evalIn"] = evalIn
        MacEval.commands["titleBar"] = titleBar
        MacEval.commands["hitTest"] = hitTest
        MacEval.commands["click"] = click
        MacEval.commands["key"] = key
        MacEval.commands["chrome"] = { _, done in
            let front = WindowManager.shared.frontMain?.view
            let s = front.flatMap { Chrome.states[ObjectIdentifier($0)] }
            done(["value": [
                "badge": NSApp.dockTile.badgeLabel ?? "",
                "recent": Chrome.recent.map { ["id": $0.id, "title": $0.title, "place": $0.place ?? NSNull()] as [String: Any] },
                "status": Chrome.status,
                "settings": DesktopSettings.current.page,
                "shortcut": HotKey.shared.registered ?? NSNull(),
                "shortcutError": Chrome.shortcutError ?? NSNull(),
                "statusItem": StatusItem.shared.item != nil,
                "menuState": s.map { ["disabled": Array($0.disabled).sorted(), "checked": Array($0.checked).sorted(), "ai": $0.ai ?? NSNull(), "sidebar": $0.sidebar ?? NSNull(), "route": $0.route ?? NSNull(), "reported": $0.reported] as [String: Any] } ?? NSNull(),
                "zoom": Zoom.level,
                "active": NSApp.isActive,
            ] as [String: Any]])
        }
        // A notification's action as if it had been clicked (no notification is shown: that would ask the owner).
        MacEval.commands["notifyAction"] = { req, done in
            Notifications.shared.respond(action: req["action"] as? String ?? "open", kind: req["kind"] as? String ?? "comment", id: req["notification"] as? String ?? "",
                                         path: req["path"] as? String, place: req["place"] as? String, text: req["text"] as? String ?? "", commentThread: req["thread"] as? String ?? "")
            done(["value": true])
        }
        MacEval.commands["restore"] = { req, done in
            if req["action"] as? String == "save" { WindowRestore.save() }
            let text = (try? String(contentsOf: WindowRestore.file, encoding: .utf8)) ?? ""
            done(["value": ["file": WindowRestore.file.path, "json": text]])
        }
    }

    // MARK: menus

    private static func describe(_ menu: NSMenu) -> [[String: Any]] {
        menu.update()
        return menu.items.map { item in
            if item.isSeparatorItem { return ["separator": true] }
            if let target = item.target as? NSMenuItemValidation, let action = item.action, target.responds(to: action) {
                item.isEnabled = target.validateMenuItem(item)
            }
            var d: [String: Any] = ["title": item.title, "enabled": item.isEnabled, "hidden": item.isHidden, "checked": item.state == .on]
            if let id = item.representedObject as? String { d["id"] = id }
            if !item.keyEquivalent.isEmpty { d["key"] = keyLabel(item) }
            if let sub = item.submenu { d["items"] = describe(sub) }
            return d
        }
    }

    private static func keyLabel(_ item: NSMenuItem) -> String {
        var mods: MenuMods = []
        let m = item.keyEquivalentModifierMask
        if m.contains(.command) { mods.insert(.cmd) }
        if m.contains(.shift) { mods.insert(.shift) }
        if m.contains(.option) { mods.insert(.opt) }
        if m.contains(.control) { mods.insert(.ctrl) }
        return MenuKey(key: item.keyEquivalent, mods: mods).label
    }

    private static func namedMenu(_ id: String) -> NSMenu? {
        switch id {
        case "status":
            let m = NSMenu(title: "Folevi")
            StatusItem.shared.build(into: m)
            return m
        case "dock": return DockMenu.build()
        default: return MainMenu.shared.menusById[id]
        }
    }

    private static func menu(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        switch req["action"] as? String ?? "list" {
        case "run":
            guard let id = req["item"] as? String else { return done(["error": "item?"]) }
            MainMenu.shared.run(id)
            done(["value": true])
        case "open":
            guard let id = req["item"] as? String, let menu = namedMenu(id) else { return done(["error": "no such menu"]) }
            let seconds = req["seconds"] as? Double ?? 3
            let screen = NSScreen.main?.frame ?? .zero
            let p = NSPoint(x: req["x"] as? Double ?? Double(screen.minX + 120), y: req["y"] as? Double ?? Double(screen.maxY - 40))
            done(["value": ["opened": id, "seconds": seconds]])
            // Closed by a timer that runs while the menu tracks the mouse (the common modes).
            let timer = Timer(timeInterval: seconds, repeats: false) { [menu] _ in MainActor.assumeIsolated { menu.cancelTracking() } }
            RunLoop.main.add(timer, forMode: .common)
            DispatchQueue.main.async { menu.popUp(positioning: nil, at: p, in: nil) }
        default:
            let menus: [[String: Any]] = (NSApp.mainMenu?.items ?? []).map { ["title": $0.title, "items": $0.submenu.map(describe) ?? []] }
            done(["value": ["menus": menus, "status": namedMenu("status").map(describe) ?? [], "dock": describe(DockMenu.build())]])
        }
    }

    // MARK: Quick Add and Settings

    private static func frame(_ w: NSWindow?) -> [Double] {
        guard let f = w?.frame else { return [] }
        return [f.origin.x, f.origin.y, f.width, f.height]
    }

    private static func quickAdd(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        let q = QuickAddPanel.shared
        switch req["action"] as? String ?? "state" {
        case "show": q.show()
        case "hide": q.hide()
        case "toggle": q.toggle()
        default: break
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            done(["value": [
                "visible": q.panel?.isVisible ?? false, "key": q.panel?.isKeyWindow ?? false, "frame": frame(q.panel),
                "appActive": NSApp.isActive, "frontApp": NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "",
                "place": q.view?.place ?? NSNull(), "url": q.view?.url?.absoluteString ?? "", "loaded": q.view?.loaded ?? false,
                "windowNumber": q.panel?.windowNumber ?? 0, "onActiveSpace": q.panel?.isOnActiveSpace ?? false,
                "firstResponder": q.panel?.firstResponder.map { String(describing: type(of: $0)) } ?? "",
            ] as [String: Any]])
        }
    }

    private static func evalIn(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        let view: FoleviWebView? = req["target"] as? String == "quickAdd" ? QuickAddPanel.shared.view : nil
        guard let view, let script = req["script"] as? String else { return done(["error": "no such window or no script"]) }
        view.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let value): done(["value": JSONSerialization.isValidJSONObject(["v": value]) ? value : String(describing: value)])
            case .failure(let error): done(["error": (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? error.localizedDescription])
            }
        }
    }

    // MARK: the title bar

    private static func window(_ req: [String: Any]) -> MainWindowController? {
        let mains = WindowManager.shared.mains
        if let i = req["window"] as? Int, mains.indices.contains(i) { return mains[i] }
        return WindowManager.shared.frontMain
    }

    private static func titleBar(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        guard let c = window(req), let w = c.window else { return done(["error": "no window"]) }
        let buttons: [[String: Any]] = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].compactMap { type in
            guard let b = w.standardWindowButton(type), let sup = b.superview else { return nil }
            // In the window's terms, from its top left (as the page measures).
            let r = sup.convert(b.frame, to: nil)
            return ["x": r.minX, "y": w.frame.height - r.maxY, "width": r.width, "height": r.height, "midY": w.frame.height - r.midY, "hidden": b.isHidden]
        }
        let spot = TitleBar.spots[ObjectIdentifier(w)]
        let regions = TitleBar.regions[ObjectIdentifier(c.view)]
        done(["value": [
            "title": w.title, "buttons": buttons,
            "spot": spot.map { ["x": $0.x, "y": $0.y, "height": $0.height] } ?? NSNull(),
            "drag": regions?.drag.map { [$0.minX, $0.minY, $0.width, $0.height] } ?? [],
            "noDragCount": regions?.noDrag.count ?? 0,
            "fullScreen": w.styleMask.contains(.fullScreen), "key": w.isKeyWindow,
            "material": w.contentView?.subviews.contains { $0 is TitleBar.SidebarMaterial } ?? false,
        ] as [String: Any]])
    }

    /// Real mouse events through the app's queue at (x, y) from the window's top left: a click ("left" or
    /// "middle"), or with `toX` a left press dragged there in steps (a tab's drag). What a person's mouse would do.
    private static func click(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        // `windowNumber`: any of the app's windows by its number (Settings, a sheet), else a main window.
        let numbered = (req["windowNumber"] as? Int).flatMap { NSApp.window(withWindowNumber: $0) }
        guard let w = numbered ?? window(req)?.window, let x = req["x"] as? Double, let y = req["y"] as? Double else { return done(["error": "no window or point"]) }
        let middle = req["button"] as? String == "middle"
        let at = { (px: Double) in NSPoint(x: px, y: w.frame.height - y) }
        var events: [(NSEvent.EventType, NSPoint)] = []
        if let toX = req["toX"] as? Double {
            events.append((.leftMouseDown, at(x)))
            for i in 1...12 { events.append((.leftMouseDragged, at(x + (toX - x) * Double(i) / 12))) }
            events.append((.leftMouseUp, at(toX)))
        } else {
            events = [(middle ? .otherMouseDown : .leftMouseDown, at(x)), (middle ? .otherMouseUp : .leftMouseUp, at(x))]
        }
        var delay = 0.0
        for (type, p) in events {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                if let e = NSEvent.mouseEvent(with: type, location: p, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: type == .leftMouseUp || type == .otherMouseUp ? 0 : 1),
                   let sent = middle ? NSEvent.otherMouse(e) : e {
                    NSApp.postEvent(sent, atStart: false)
                }
            }
            // (A system control tracks the mouse in a loop of its own, where the main queue waits: its release has to be in
            // the queue already.)
            if numbered == nil { delay += 0.03 }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + delay + 0.5) { done(["value": true]) }
    }

    /// Real key presses through the app's queue, to the app's own window: never the Mac's keyboard. Typed text goes in a
    /// letter at a time, as a person's would.
    private static func key(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        let number = req["window"] as? Int
        guard let w = number.flatMap({ n in NSApp.windows.first { $0.windowNumber == n } }) ?? NSApp.keyWindow ?? EonCommandPalette.shared.panel ?? WindowManager.shared.frontMain?.window else {
            return done(["error": "no window"])
        }
        let named: [String: (UInt16, String)] = [
            "up": (126, "\u{F700}"), "down": (125, "\u{F701}"), "left": (123, "\u{F702}"), "right": (124, "\u{F703}"),
            "return": (36, "\r"), "esc": (53, "\u{1b}"), "tab": (48, "\t"), "delete": (51, "\u{7f}"),
        ]
        var flags: NSEvent.ModifierFlags = []
        for m in req["modifiers"] as? [String] ?? [] {
            switch m {
            case "cmd": flags.insert(.command)
            case "opt": flags.insert(.option)
            case "ctrl": flags.insert(.control)
            case "shift": flags.insert(.shift)
            default: return done(["error": "unknown modifier \(m)"])
            }
        }
        var presses: [(UInt16, String)] = (req["text"] as? String ?? "").map { (0, String($0)) }
        if let name = req["key"] as? String {
            guard let k = named[name] else { return done(["error": "unknown key \(name)"]) }
            presses += Array(repeating: k, count: req["times"] as? Int ?? 1)
        }
        guard !presses.isEmpty else { return done(["error": "no key or text"]) }
        for (i, press) in presses.enumerated() {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(i) * 0.03) {
                for type in [NSEvent.EventType.keyDown, .keyUp] {
                    if let e = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber, context: nil,
                                                characters: press.1, charactersIgnoringModifiers: press.1, isARepeat: false, keyCode: press.0) {
                        NSApp.postEvent(e, atStart: false)
                    }
                }
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + Double(presses.count) * 0.03 + 0.3) {
            done(["value": ["window": w.windowNumber, "responder": w.firstResponder.map { String(describing: type(of: $0)) } ?? ""] as [String: Any]])
        }
    }

    private static func hitTest(_ req: [String: Any], _ done: @escaping ([String: Any]) -> Void) {
        guard let c = window(req), let w = c.window, let x = req["x"] as? Double, let y = req["y"] as? Double, let frame = w.contentView?.superview else { return done(["error": "no window or point"]) }
        let p = NSPoint(x: x, y: w.frame.height - y)
        let hit = frame.hitTest(frame.convert(p, from: nil))
        var chain: [String] = []
        var v: NSView? = hit
        while let view = v, chain.count < 8 {
            chain.append(String(describing: type(of: view)))
            v = view.superview
        }
        let local = c.view.convert(p, from: nil)
        let yy = c.view.isFlipped ? local.y : c.view.bounds.height - local.y
        let css = CGPoint(x: local.x / c.view.pageZoom, y: yy / c.view.pageZoom)
        let r = TitleBar.regions[ObjectIdentifier(c.view)]
        done(["value": [
            "hit": chain, "reachesWebView": hit?.isDescendant(of: c.view) == true || hit === c.view,
            "drag": r.map { TitleBar.isDrag(css, drag: $0.drag, noDrag: $0.noDrag) } ?? false,
        ] as [String: Any]])
    }
}

extension NSEvent {
    /// The same press or release as the middle button (button number 2): `mouseEvent(with:)` makes button 0.
    static func otherMouse(_ e: NSEvent) -> NSEvent? {
        guard let cg = e.cgEvent?.copy() else { return nil }
        cg.setIntegerValueField(.mouseEventButtonNumber, value: 2)
        return NSEvent(cgEvent: cg)
    }
}
#endif
