# What was tested for the mobile editing pass, December 24, 2026

| Where | What | Result |
| --- | --- | --- |
| iPhone 18 Pro simulator, iOS 27.2, the shipping note screen, a library on the device | New note and type; title to body; bullets and to-dos; select a word, Bold; Select All with a to-do first, then a highlight; Delete; Format open, color, close; link refused and asked again; a table's cell; first tap and later taps by a word's end | Works, with the two notes in REMAINING-ISSUES |
| Safari's engine, headless, iPhone identity | The editor's text changes with and without key presses, 60 or so cases | Works |
| Safari's engine and Chromium, phone size, stand-in keyboard | `e2e/phone-web-editing.spec.ts`, 3 tests on each | Pass. All 3 fail on the version before |
| Chromium, phone size | `iphone-editor`, `iphone-chrome`, `touch-long-press` specs | Pass, but 2 that also fail on the version before (`iphone-chrome.spec.ts:132`, `iphone-editor.spec.ts:296`) |
| Unit tests, web | 2,670 | Pass. 2 that measure time failed on a busy Mac and pass alone |
| iPad app | Compiles | **Not run** |
| A real iPhone or iPad, Mobile Safari, Chrome on Android | | **Not run** |

## Speed on a long note

`e2e/editor-long-note.spec.ts` against the web build in TestFlight 1.13.96: a note of 2,000 blocks at iPhone size, in
Chromium with the processor slowed four times. The Mac was busy with other builds, so the times are on the high side.

| What | Median | 95th percentile |
| --- | --- | --- |
| A letter typed at the start, middle and end, until the screen shows it | 17 to 18 ms | 28 to 30 ms |
| Return, then a letter | 44 ms | 69 ms |
| Delete | 45 ms | 157 ms |
| A frame while scrolling | 17 ms | 17 ms |

The note opens in 0.9 s. Nothing runs while nobody types. No change was needed.
