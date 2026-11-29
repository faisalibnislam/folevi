# iPhone and iPad: floating hide-keyboard button; tab bar keeper against the bar vanishing

- Date: 2026-11-29 00:45 UTC
- Area: ios
- Branch: claude/keyboard-hide-button

The owner, 2026-11-29, two TestFlight 1.9.88 screenshots: (1) the keyboard's "Done" sits on the keyboard and blends into it ("a little bit of spacing", "a keyboard hiding icon"); (2) "bottom floating main navigation still vanishes randomly", on Home scrolled down, right after typing in Home's composer.

What changed:
- `FoleviDesign/Phone/PhoneKeyboard.swift`: `keyboardDoneButton()` no longer adds iOS's keyboard toolbar "Done" (iOS 26 draws it as glass touching the keyboard). It shows Folevi's round glass button (`WebGlassCircle`, 44 pt) with the system hide-keyboard symbol `keyboard.chevron.compact.down`, 12 pt above the keyboard and 16 pt from the trailing edge, in a pass-through window of its own over the app, so it sits right above the keyboard on any screen or sheet. Accessibility label "Hide keyboard", identifier `keyboard-done` as before. Same API, so Home's composer, Calendar, Generate, Quick Add, Vault and comments all get it. (The web icon set has no keyboard icon, so this one is SF Symbols.)
- `FoleviPhone/PhoneFrameView.swift`: `TabBarKeeper`, a UIKit check of the tab bar controller after every frame change, after the keyboard hides and when the app becomes active (waiting out any running transition). It shows the bar unless the stack's top is a note, Foli AI or Select, puts back `isTabBarHidden`, `tabBar.isHidden` and alpha, and keeps the stack's bottom toolbar hidden (the iPhone uses none).

Diagnosis (code-backed, not reproduced): the frame's only hiding rules (note, Foli AI, Select) were sound, and Select clears itself on leaving the list. Two ways the bar could stay away: SwiftUI's per-screen `.toolbarVisibility` changing while a transition is running (a note's zoom closing by a swipe, a cancelled back swipe) and never being applied again; and the old Done, a `ToolbarItemGroup(placement: .keyboard)` added and removed with the focus, which iOS 26 hosts in the navigation stack's bottom toolbar area. The owner's report followed exactly that keyboard path. The first change removes the keyboard toolbar; the keeper corrects any leftover.

Checked: `swift build` (macOS) and `xcodebuild -scheme FoleviDesign/FoleviPhone -destination 'generic/platform=iOS Simulator'` build.

Not checked: nothing ran on iOS. A UI test (`RebuildTabBarUITests`, kept out of this change) signed in a scratch account on the local dev server, but the Debug build opened the older `PhoneFrameController` frame instead of the rebuilt one even with FOLEVI_REBUILD=1 and `-folevi.rebuild YES`, so it never reached the screens in question. Also found: `sync:dev` leaves `serviceUrl` at production; native-smoke needs `FOLEVI_SERVICE_URL=http://app.localhost:3002` too, and its onboarding step doesn't finish ("Open “Welcome to Folevi”" must be pressed). Next: try 1.9.89's TestFlight build on a phone: type in Home's composer, hide the keyboard by the button and by scrolling, open and close notes by swipe and Back, switch tabs, Search, background the app.
