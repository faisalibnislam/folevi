// Centralized Apple-grade motion tokens & physics helpers for Folevi:
// - Follows Apple's Designing Fluid Interfaces & WWDC23 spring presets:
//   * Tap-driven UI (buttons, selection, disclosures, panels) uses critically damped .smooth (damping 1.0, zero wobble).
//   * Momentum-driven drag releases earn subtle bounce (.spring(duration: 0.30, bounce: 0.16)).
//   * Every animation has an explicit Reduce Motion substitute (short crossfade, never zero feedback).
//   * Apple's exact rubber-banding and exponential momentum-projection equations for continuous gestures.
import AppKit
import SwiftUI
import FoleviMac

/// Isolated observable scroll flag so crossing the top-hairline threshold redraws ONLY the 0.5 pt
/// divider line rather than invalidating the entire sidebar or inspector view hierarchy.
@MainActor
@Observable
final class EonScrollDividerState {
    var scrolled = false

    func update(_ next: Bool) {
        if scrolled != next { scrolled = next }
    }
}

@MainActor
struct EonScrollHairline: View {
    let state: EonScrollDividerState
    var alwaysVisible: Bool = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let visible = alwaysVisible || state.scrolled
        Rectangle()
            .fill(MacLook.Colors.separator)
            .frame(height: 0.5)
            .opacity(visible ? 0.6 : 0)
            .animation(EonMotion.subtle(reduceMotion: reduceMotion), value: visible)
    }
}

public enum EonMotion {
    /// Whether the user enabled Reduce Motion in System Settings.
    @MainActor
    public static var reduceMotion: Bool {
        NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
    }

    /// Tap-driven transitions (tabs, disclosures, selection states): critically damped, zero overshoot.
    public static func tap(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.12) : .smooth(duration: 0.24)
    }

    /// Immediate pointer-down press feedback: brisk and critically damped (no bounce on tap).
    public static func press(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.08) : .smooth(duration: 0.15)
    }

    /// Momentum-driven drag release (tab drag-reorder settle, sidebar boundary rebound).
    public static func dragRelease(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.14) : .spring(duration: 0.30, bounce: 0.16)
    }

    /// Subtle state crossfade (scroll hairlines, window active calmness, hover tint).
    public static func subtle(reduceMotion: Bool) -> Animation {
        .easeOut(duration: reduceMotion ? 0.10 : 0.15)
    }

    /// Apple's progressive rubber-band resistance past a boundary (Designing Fluid Interfaces).
    public static func rubberBand(overshoot: CGFloat, dimension: CGFloat, constant: CGFloat = 0.55) -> CGFloat {
        guard dimension > 0 else { return 0 }
        return (overshoot * dimension * constant) / (dimension + constant * abs(overshoot))
    }

    /// Apple's exponential-decay momentum projection (px/s -> resting offset in px).
    public static func project(initialVelocity: CGFloat, decelerationRate: CGFloat = 0.998) -> CGFloat {
        (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate)
    }
}

extension View {
    /// Applies macOS 26+ soft top scroll-edge effect while staying a clean no-op on older macOS releases.
    @ViewBuilder
    func eonSoftTopScrollEdge() -> some View {
        if #available(macOS 26.0, *) {
            self.scrollEdgeEffectStyle(.soft, for: .top)
        } else {
            self
        }
    }
}
