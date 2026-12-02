# Sign-in: servers on this network (iPhone, iPad, Mac)

- Date: 2026-12-02 14:16 UTC
- Area: ios
- Branch: claude/nearby-servers

Why it was missing: Folevi Server advertises itself over Bonjour (`_folevi._tcp`, CONTRACT §6.1) and both apps could
already browse for it (`LocalServers` in ShellServer.swift, `placesLocalServers`, `places.listLocalServers` in the
shared shell-bridge.js), but no sign-in screen ever called it. The owner asked for it to be wired (2026-12-02).

- iPhone and iPad: `RebuildOwnServerSheet` (apps/ios/ios/App/Native/Rebuild/RebuildOwnServer.swift) shows "On this
  network" above Server address while the sheet is open, asking `LocalServers.shared.list()` every 4 s. Picking one
  fills the address and checks it like a typed one (ShellServer.lookUp), then the usual "Sign in to <name>".
- Mac (and the web form inside the apps): `OwnServerSignIn.tsx` `AddressForm` lists the same, from
  `places.listLocalServers` every 4 s; picking one runs `go(origin)`. A browser has no shell, so the website never
  shows the list. Test: `apps/web/test/nearby-servers.test.tsx`.

Checked: web tsc, eslint, all 2550 unit tests; the iOS app builds for the Simulator (Debug, after `pnpm shell` and
`pnpm sync`).

Not checked: the iPhone sheet on screen. The sheet is reached from first-launch sign-in, and a Debug build's account
mode needs the local dev backend, so it stayed on the splash. Next: check it with a real Folevi Server on the home
network (or `dns-sd -R "Home NAS" _folevi._tcp local 8443 url=https://...`) once a build with this is installed.
The website and Help Center still don't mention it; add a line to `install-server-*` and `your-own-server` after it
ships in a release.
