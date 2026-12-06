// Subtle macOS Force Touch trackpad haptics for tactile micro-interactions in Folevi.
import AppKit

@MainActor
enum EonHaptics {
    /// Crisp alignment detent (snapping sidebar across 238 pt default, swapping a tab during drag).
    static func alignment() {
        NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
    }

    /// Subtle state confirmation (drag-to-collapse sidebar, toggling Focus Mode).
    static func tap() {
        NSHapticFeedbackManager.defaultPerformer.perform(.generic, performanceTime: .now)
    }
}
