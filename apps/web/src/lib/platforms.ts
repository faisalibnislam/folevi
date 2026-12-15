// The Folevi apps people can get today (owner, 2026-11-28): the Mac app, the iPhone and iPad app (iPhone Duo too),
// Folevi Server and the web app. The Android, Windows and Linux apps are paused: the code stays, but nothing in the
// product offers them or links to their downloads. Every in-app list of apps says so with the note below.

/** The one line a list of apps shows about the paused ones. */
export const COMING_SOON_APPS_NOTE = "Android, Windows and Linux are coming soon.";

// Folevi Server (self-hosted) is paused (owner, 2026-12-15): only the web, Mac and iPhone and iPad apps are offered.
// The server's code stays, but no app lets a person sign in to or add their own server, and every place that used to
// offer it shows the note below. Set this back to true to resume. The server edition itself (isServerEdition()) is
// never gated by it.
export const SELF_HOSTING_AVAILABLE = false;

/** The one line shown where the "Your own server" entry used to be. */
export const SERVER_COMING_SOON_NOTE = "Folevi Server is coming soon.";
