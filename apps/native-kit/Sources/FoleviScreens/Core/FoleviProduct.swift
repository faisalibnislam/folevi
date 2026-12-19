// What Folevi offers today, shared by the Mac, iPhone and iPad apps. Mirrors apps/web/src/lib/platforms.ts.

public enum FoleviProduct {
    /// Folevi Server (self-hosted) is paused (owner, 2026-12-15): only the web, Mac and iPhone and iPad apps are
    /// offered. The server's code stays, but no app lets a person sign in to or add their own server; the sign-in
    /// screen shows `serverComingSoonNote` where "Sign in to your own server" was. Set this back to true to resume.
    public static let selfHostingAvailable = false

    /// The one line shown where the "Your own server" entry used to be (SERVER_COMING_SOON_NOTE on the web).
    public static let serverComingSoonNote = "Folevi Server is coming soon."
}
