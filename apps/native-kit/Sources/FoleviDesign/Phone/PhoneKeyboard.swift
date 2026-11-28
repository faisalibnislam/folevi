// Ways to put the keyboard away on the iPhone and iPad (the owner, 28 November 2026: once Home's composer had the
// keyboard there was no way to hide it, as Return adds a line). A multi-line field gets a hide-keyboard button over the
// keyboard while it has the focus; screens also let a scroll or a tap on empty space hide it (PhoneScreen, Home).
// Hiding the keyboard never clears what was typed. On the Mac these do nothing.
//
// The button (owner, 29 November 2026): not iOS's keyboard toolbar "Done", which iOS 26 draws as glass touching the
// keyboard, but Folevi's round glass button with the hide-keyboard symbol, floating `gap` points above the keyboard at
// the trailing edge. It lives in a window of its own over the app (touches elsewhere pass through), so it sits right
// above the keyboard whatever screen or sheet holds the field.
import Observation
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

public enum PhoneKeyboard {
    /// Hides the keyboard, whichever field has it (iOS's resignFirstResponder); SwiftUI's focus follows.
    @MainActor public static func dismiss() {
        #if os(iOS)
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        #endif
    }

    /// Space between the keyboard's top and the button.
    public static let gap: CGFloat = 12
    /// Space from the screen's trailing edge.
    public static let edge: CGFloat = 16
}

#if os(iOS)
/// Whether the hide-keyboard button shows, and how high the keyboard is.
@MainActor
@Observable
final class KeyboardHideState {
    var keyboardHeight: CGFloat = 0
    var wanted = false
    var visible: Bool { wanted && keyboardHeight > 0 }
}

/// The floating hide-keyboard button: shown while a field that asked for it has the keyboard.
@MainActor
final class KeyboardHideButton {
    static let shared = KeyboardHideButton()
    let state = KeyboardHideState()
    private var claims: Set<UUID> = []
    private var window: KeyboardHideWindow?
    private var observers: [NSObjectProtocol] = []

    private init() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: UIResponder.keyboardWillChangeFrameNotification, object: nil, queue: .main) { note in
            let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
            let duration = note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
            MainActor.assumeIsolated { KeyboardHideButton.shared.keyboard(end: end, duration: duration) }
        })
        observers.append(center.addObserver(forName: UIResponder.keyboardWillHideNotification, object: nil, queue: .main) { note in
            let duration = note.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
            MainActor.assumeIsolated { KeyboardHideButton.shared.keyboard(end: nil, duration: duration) }
        })
    }

    func claim(_ id: UUID) {
        claims.insert(id)
        refresh()
    }

    func release(_ id: UUID) {
        claims.remove(id)
        refresh()
    }

    private func keyboard(end: CGRect?, duration: Double) {
        let screen = window?.windowScene?.screen.bounds ?? activeScene()?.screen.bounds ?? .zero
        let height = end.map { max(0, screen.maxY - $0.minY) } ?? 0
        withAnimation(.easeOut(duration: max(0.12, duration))) { state.keyboardHeight = height }
        refresh()
    }

    private func refresh() {
        state.wanted = !claims.isEmpty
        if state.visible, window == nil, let scene = activeScene() {
            let w = KeyboardHideWindow(windowScene: scene)
            w.windowLevel = .normal + 1
            w.backgroundColor = .clear
            let host = UIHostingController(rootView: KeyboardHideOverlay(state: state))
            host.view.backgroundColor = .clear
            host.sizingOptions = []
            w.rootViewController = host
            window = w
        }
        window?.isHidden = !state.visible
    }

    private func activeScene() -> UIWindowScene? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
    }
}

/// A window that only takes touches on its button.
final class KeyboardHideWindow: UIWindow {
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let hit = super.hitTest(point, with: event)
        return hit === rootViewController?.view || hit === self ? nil : hit
    }
}

/// The button, `gap` above the keyboard at the trailing edge.
struct KeyboardHideOverlay: View {
    let state: KeyboardHideState

    var body: some View {
        Color.clear
            .allowsHitTesting(false)
            .overlay(alignment: .bottomTrailing) {
                if state.visible {
                    KeyboardHideButtonLabel()
                        .padding(.trailing, PhoneKeyboard.edge)
                        .padding(.bottom, state.keyboardHeight + PhoneKeyboard.gap)
                        .transition(.opacity.combined(with: .scale(scale: 0.85)))
                }
            }
            .ignoresSafeArea()
    }
}
#endif

/// The round glass hide-keyboard button.
public struct KeyboardHideButtonLabel: View {
    public init() {}

    public var body: some View {
        WebGlassCircle("Hide keyboard", size: 44, action: { PhoneKeyboard.dismiss() }) {
            Image(systemName: "keyboard.chevron.compact.down")
                .font(.system(size: 17, weight: .medium))
        }
        .accessibilityIdentifier("keyboard-done")
    }
}

public extension View {
    /// The hide-keyboard button over the keyboard while `focused` is true. Bound to the field's own focus so two
    /// fields on one screen don't both ask for it.
    func keyboardDoneButton(_ focused: FocusState<Bool>.Binding) -> some View {
        modifier(KeyboardDoneButton(focused: focused))
    }

    /// The hide-keyboard button whenever a field in this view has the keyboard (a view with fields that keep no focus
    /// state of their own; put it once, on the view that holds them all).
    func keyboardDoneButton() -> some View {
        modifier(KeyboardDoneAny())
    }
}

private struct KeyboardDoneButton: ViewModifier {
    let focused: FocusState<Bool>.Binding
    @State private var id = UUID()

    func body(content: Content) -> some View {
        #if os(iOS)
        content
            .onChange(of: focused.wrappedValue, initial: true) { _, on in
                if on { KeyboardHideButton.shared.claim(id) } else { KeyboardHideButton.shared.release(id) }
            }
            .onDisappear { KeyboardHideButton.shared.release(id) }
        #else
        content
        #endif
    }
}

private struct KeyboardDoneAny: ViewModifier {
    @State private var id = UUID()

    func body(content: Content) -> some View {
        #if os(iOS)
        content
            .onAppear { KeyboardHideButton.shared.claim(id) }
            .onDisappear { KeyboardHideButton.shared.release(id) }
        #else
        content
        #endif
    }
}
