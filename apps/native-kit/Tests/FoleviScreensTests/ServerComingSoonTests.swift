// Folevi Server is paused (owner, 2026-12-15): the sign-in screen offers no way to sign in to your own server and
// shows the same note as the web (apps/web/src/lib/platforms.ts SERVER_COMING_SOON_NOTE).
import Testing
@testable import FoleviScreens

@Suite struct ServerComingSoonTests {
    @Test func selfHostingIsPausedWithTheWebsNote() {
        #expect(FoleviProduct.selfHostingAvailable == false)
        #expect(FoleviProduct.serverComingSoonNote == "Folevi Server is coming soon.")
    }
}
