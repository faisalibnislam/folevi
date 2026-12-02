# Designed DMG installer window for Folevi for Mac

- Date: 2026-12-02 14:34 UTC
- Area: mac
- Branch: claude/dmg-design

The Mac DMG was a bare `hdiutil` image. It now opens to a designed window in folevi.com's look, made by
`apps/mac/dmg/make-dmg.sh <Folevi.app> <out.dmg>`, which `publish.mjs` step 4 calls before signing and notarizing.

- `apps/mac/dmg/render.swift` draws the 640x480 background at 1x and 2x: the site's default theme cover (Irises,
  `art-03`) blurred under a light veil as on the site, the Folevi logo (`folevi-logo.svg`, the mark plus the
  letterforms from `FoleviMark.tsx`), a frosted tray, a doodled arrow in the theme accent (`#006e58` from
  `covers.json`) and "Drag Folevi to Applications" in Spectral with washi tape behind the name; "folevi.com" in
  Instrument Sans below. Fonts come from `apps/native-kit/.../Fonts`.
- `settings.py` is the dmgbuild layout (icons 128 pt at (180,196) and (460,196); keep in step with render.swift).
  dmgbuild 1.6.5 runs from a private venv (`~/Library/Caches/folevi-release/dmgbuild-venv`, created on first run,
  or `FOLEVI_DMGBUILD_VENV`), writes the `.DS_Store` itself, so no Finder scripting runs.
- The volume icon is `packages/design-tokens/brand/app-icon/Folevi.icns`.

Checked: built an unsigned DMG from the local 1.2.32 build, mounted it with `-nobrowse` and found the app, the
Applications link, `.background.tiff`, `.DS_Store` and `.VolumeIcon.icns`; rendered offscreen previews of the
window with the icons at the layout's positions. `node --check` on publish.mjs.

Not checked: the window as Finder draws it (opening it in Finder would take over the owner's screen), and a full
`publish.mjs` run (owner only). Check both at the next release: open the DMG and look before uploading.

Fix (PR manager review): `hide_extensions` is gone from settings.py. dmgbuild wrote com.apple.FinderInfo onto the bundle to hide ".app", which failed `codesign --verify --deep --strict` on the app inside the DMG. Rebuilt from a notarized Folevi.app: hdiutil verify passes, the app inside passes the deep strict check and spctl (Notarized Developer ID).
