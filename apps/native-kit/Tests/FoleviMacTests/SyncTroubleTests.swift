// What the sync status says when changes don't get through (Adapters.swift): the engine's own reason, never "kept
// on this Mac" about something this Mac couldn't store.
#if os(macOS)
import Testing
import FoleviEngine
@testable import FoleviMac

@MainActor
@Suite("Sync trouble")
struct SyncTroubleTests {
    private func status(_ state: SyncState, trouble: String? = nil, authRequired: Bool = false) -> SyncStatusValue {
        SyncStatusValue(state: state, label: "Not saved", pending: 2, conflicts: 0, online: true, authRequired: authRequired, trouble: trouble, spaces: [])
    }

    @Test func theEnginesReasonIsShown() {
        let reason = "Your latest changes couldn't be stored on this device. Keep Folevi open until they sync."
        #expect(status(.error, trouble: reason).detail == reason)
        #expect(status(.saving, trouble: reason).detail == reason)
        #expect(status(.saved, trouble: reason).detail != reason)
        #expect(status(.error).detail.contains("kept on this"))
        #expect(status(.error, trouble: reason, authRequired: true).detail.hasPrefix("Sign in again"))
    }
}
#endif
