// "Move or copy notes…" from the account menu (the web's MovePlaces.tsx, revision 8's places.move.preview and
// places.move): pick another place (or a space in it), move or copy, see what goes and whether it fits, run it.
// The move's progress shows as the placeMove gate (the page's own screen, full window); a move that has to run
// in the other place answers `switched` and the window goes there.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

struct PlaceMoveSheet: View {
    /// The dialog's rules, shared with the iPhone's sheet: where to, what, copy or move, version history.
    @State var model: MovePlacesModel
    let close: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            title
            if model.loaded, model.destinations.isEmpty {
                note(MovePlacesModel.noOtherPlace, danger: false)
            } else if model.loaded {
                Form {
                    Picker("To", selection: Binding(get: { model.destination ?? "" }, set: { v in Task { await model.choose(destination: v) } })) {
                        ForEach(model.destinations, id: \.value) { d in Text(d.label).tag(d.value) }
                    }
                    .accessibilityIdentifier("move.destination")
                    // (A folder's menu picks the folder; from the account menu it's everything here.)
                    if model.hasPick {
                        Picker("What", selection: Binding(get: { model.everything }, set: { v in Task { await model.setEverything(v) } })) {
                            Text("Everything in \(model.here)").tag(true)
                            Text("Folders and notes I pick").tag(false)
                        }
                        .accessibilityIdentifier("move.what")
                    }
                    Picker("How", selection: $model.copy) {
                        Text(MovePlacesModel.howLabel(copy: true)).tag(true)
                        Text(MovePlacesModel.howLabel(copy: false)).tag(false)
                    }
                    .accessibilityIdentifier("move.how")
                    Toggle("Bring version history", isOn: $model.versions)
                }
                note(model.summary, danger: false)
                if let s = model.switchNote { note(s, danger: false) }
                if model.preview?.fits == false {
                    note("It doesn't fit in that account's storage.", danger: true)
                }
            } else if model.error == nil {
                ProgressView().controlSize(.small)
            }
            if let e = model.error { note(e, danger: true) }
            HStack {
                Spacer()
                Button("Cancel", action: close).keyboardShortcut(.cancelAction)
                Button(model.actionTitle) { Task { if await model.run() { close() } } }
                    .keyboardShortcut(.defaultAction)
                    .disabled(!model.canRun)
                    .accessibilityIdentifier("move.run")
            }
        }
        .padding(24)
        .frame(width: 420)
        .task { await model.load() }
    }

    /// The sheet's title: the system's 13 pt bold on the Mac (a sheet, 2026-11-18), the display face on the iPad.
    @ViewBuilder private var title: some View {
        #if os(macOS)
        Text("Move or copy notes").font(MacLook.Text.headline).foregroundStyle(MacLook.Colors.label)
        #else
        Text("Move or copy notes").font(FoleviFonts.font(.display, size: 22, weight: .semibold)).foregroundStyle(Folevi.color.heading)
        #endif
    }

    /// What will happen, or a problem (red).
    @ViewBuilder private func note(_ text: String, danger: Bool) -> some View {
        #if os(macOS)
        Text(text).font(MacLook.Text.body).foregroundStyle(danger ? MacLook.Colors.red : MacLook.Colors.secondary).fixedSize(horizontal: false, vertical: true)
        #else
        Text(text).foleviFont(.callout).foregroundStyle(danger ? Folevi.color.coralInk : Folevi.color.inkMuted).fixedSize(horizontal: false, vertical: true)
        #endif
    }
}

extension FrameModel {
    /// The shared screens' messages as this window's toasts.
    var screenFeedback: ScreenFeedback {
        ScreenFeedback(toast: { [weak self] t in
            self?.toast(t.message, tone: t.tone == .error ? .error : t.tone == .success ? .success : .info, actionTitle: t.actionTitle, action: t.action)
        })
    }
}

@MainActor
public enum PlaceMove {
#if os(macOS)
    /// Shows the sheet over a window's frame.
    public static func present(from controller: NSViewController, model frame: FrameModel, request: MovePlacesRequest = MovePlacesRequest()) {
        var host: NSHostingController<PlaceMoveSheet>?
        let sheet = PlaceMoveSheet(model: MovePlacesModel(client: frame.client, request: request, feedback: frame.screenFeedback)) { [weak controller] in
            if let h = host { controller?.dismiss(h) }
        }
        let h = NSHostingController(rootView: sheet)
        host = h
        controller.presentAsSheet(h)
    }
#else
    /// Shows the sheet over a window's frame.
    public static func present(from controller: UIViewController, model frame: FrameModel, request: MovePlacesRequest = MovePlacesRequest()) {
        var host: UIHostingController<PlaceMoveSheet>?
        let sheet = PlaceMoveSheet(model: MovePlacesModel(client: frame.client, request: request, feedback: frame.screenFeedback)) {
            host?.dismiss(animated: true)
        }
        let h = UIHostingController(rootView: sheet)
        host = h
        h.modalPresentationStyle = .formSheet
        controller.present(h, animated: true)
    }
#endif
}
#endif
