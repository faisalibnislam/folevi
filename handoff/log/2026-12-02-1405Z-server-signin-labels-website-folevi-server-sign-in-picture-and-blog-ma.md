# Website: Folevi Server sign-in picture and blog match the real form

- Date: 2026-12-02 14:05 UTC
- Area: web
- Branch: claude/server-signin-labels

The Folevi Server feature picture (`OwnServerPicture` in `components/marketing/features/WritingPictures.tsx`) drew three
choices the app doesn't have ("Enter an address", "Scan a QR code", "On this network"). It now draws the real form
from `components/server/OwnServerSignIn.tsx`: "Your own server", the Server address field, Continue and Scan QR code.
The self-hosting blog post (`components/marketing/blog/server.tsx`) said the same in two places and now says to type
the address, or scan the admin panel's QR code on iPhone and iPad (only the iOS shell implements `scanCode`).

Checked: tsc, eslint, the type scale, radius and copy tests. Not checked in the browser.

Left: the iPhone app can list Folevi servers on the home network (`LocalServers`, Bonjour `_folevi._tcp`, exposed as
`listLocalServers` in `lib/shell/types.ts`), but no sign-in screen calls it yet, so the site doesn't mention it.
