// Ways to put the keyboard away on the iPhone and iPad (the owner, 28 November 2026: once Home's composer had the
// keyboard there was no way to hide it, as Return adds a line). A multi-line field gets a Done button over the
// keyboard while it has the focus; screens also let a scroll or a tap on empty space hide it (PhoneScreen, Home).
// Hiding the keyboard never clears what was typed. On the Mac these do nothing.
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
}

public extension View {
    /// A Done button over the keyboard while `focused` is true, which takes the focus away. Bound to the field's own
    /// focus so two fields on one screen don't both add a Done.
    func keyboardDoneButton(_ focused: FocusState<Bool>.Binding) -> some View {
        modifier(KeyboardDoneButton(focused: focused))
    }

    /// A Done button over the keyboard whenever a field in this view has it (a view with fields that keep no focus
    /// state of their own; put it once, on the view that holds them all).
    func keyboardDoneButton() -> some View {
        modifier(KeyboardDoneAny())
    }
}

private struct KeyboardDoneButton: ViewModifier {
    let focused: FocusState<Bool>.Binding

    func body(content: Content) -> some View {
        #if os(iOS)
        content.toolbar {
            if focused.wrappedValue {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") { focused.wrappedValue = false }
                        .fontWeight(.semibold)
                        .accessibilityLabel("Hide keyboard")
                        .accessibilityIdentifier("keyboard-done")
                }
            }
        }
        #else
        content
        #endif
    }
}

private struct KeyboardDoneAny: ViewModifier {
    func body(content: Content) -> some View {
        #if os(iOS)
        content.toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") { PhoneKeyboard.dismiss() }
                    .fontWeight(.semibold)
                    .accessibilityLabel("Hide keyboard")
                    .accessibilityIdentifier("keyboard-done")
            }
        }
        #else
        content
        #endif
    }
}
