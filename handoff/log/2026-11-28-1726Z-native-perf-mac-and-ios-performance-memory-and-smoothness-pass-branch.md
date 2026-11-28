# Mac and iOS performance, memory and smoothness pass (branch claude/native-perf)

- Date: 2026-11-28 17:26 UTC
- Area: mac
- Branch: claude/native-perf

What changed, what was checked (and how), and what is left.

What changed (behaviour kept, work cut), from three read-only audits:

- Mac energy: the menu bar note's quiet page keeps WebKit's hidden-page throttling and process suppression off
  only while it loads or a command runs, and goes 60 s after the panel closes; its `__foleviMenuNoteReady` and
  Quick Add's field focus arrive as script messages, not 100 ms and 20 ms polls. The unread poll runs every
  minute in front and every 3 minutes behind other apps. Bridge replies go to the page as the JSON text made for
  the size check (mac-bridge.js parses `json`).
- iPhone and iPad library on the device: vnode sources on its folders, the scan backing off 30 s, 2 min, 5 min;
  a local file's resource values looked up again only when its stat changes; files of 1 MB or more read mapped.
- Lists and the engine client: ListState keeps its rows; NotesListModel's slots are worked out when read
  (`NoteSlots`); the Mac grid and lists use note ids for identity and read the selection per cell; the launch
  snapshot encodes when its write fires and skips equal values, and reads its file on its own queue; the connect
  backoff goes to 10 s and waits in the background; window moves within 50 ms go as one; JSONValue tries strings
  and objects first; TaskDates keeps its formatters; the Mac's Tasks list sorts once per change and filters 150 ms
  after typing; the sidebar indexes folders once per drawing; Foli DNA works out matches once a frame and measures
  each label once.
- Smoothness: WebSpinner turns by an animation, not a per-frame timeline; pulses stop off screen; the iPhone's
  scroll offset is read only by the bar, the large title and a pinned header; Home follows a compact Bool and each
  recent card its own bookmark; the DNA dot grid is one path; covers cache missing themes and the Mac downsamples
  style images.
- Memory: 8 note page controllers kept (stills dropped off screen); tab pages and pictures about 20 MB each with
  `TabPictureStore.relieveAll()` on memory warnings; iOS bridge bodies 128 MB and 60 s; the menu bar note's toast
  handlers go with the toast; the iPad desk stops when its frame retires and the shared loaders hold the client
  weakly; PhoneModel keeps 64 notes' meta.

Checked: `swift build --build-tests` and the full `swift test` in apps/native-kit (every suite passed, snapshots
unchanged; new tests for the caches, backoff, window coalescing, JSONValue and the Tasks memo); the Mac Debug build
(not launched); the iOS app built for the Simulator. Not checked: the Mac app run (the owner's session), the Mac
XCTest suite (RouterTests was updated for the `json` envelope), real devices, a real library.

Left (follow-ups): the Mac AppScheme `BridgeBodies` cap and TTL and the Apple Notes import findings (PR 220's
files; PR 220 has since merged); card shadows' live hover path; `CardPicture`'s whole-environment read; a lazy
Tasks list (its divided card needs every row); `CardPictures.changes` eviction; the `AnyView` folder rows and the
drop highlight state.
