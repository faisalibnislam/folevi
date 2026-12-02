import type { HelpSectionId } from "./types";

/** The Help Center's sections, in the order the index and the navigation show them. */
export const HELP_SECTIONS: ReadonlyArray<{ id: HelpSectionId; title: string; blurb: string }> = [
  { id: "start", title: "Get started", blurb: "Your first note, and choosing between the free apps and an account." },
  { id: "writing", title: "Writing and blocks", blurb: "The / menu, spell check, prediction and presenting a note." },
  { id: "organize", title: "Organize, tabs and split view", blurb: "Folders, tags, Home, search, tabs and notes side by side." },
  { id: "data", title: "Databases, tasks and calendar", blurb: "Collections with views, tasks with dates, and the Calendar." },
  { id: "sync", title: "Sync and the free apps", blurb: "Keep a library in iCloud Drive, Dropbox, Google Drive or a folder." },
  { id: "cloud", title: "Folevi Cloud and plans", blurb: "How an account syncs, works offline, and what each plan includes." },
  { id: "server", title: "Folevi Server", blurb: "Run Folevi on Linux or a Synology NAS and connect the apps." },
  { id: "sharing", title: "Sharing and publishing", blurb: "Share with people, work together, and publish a page to the web." },
  { id: "security", title: "Vault and security", blurb: "The Vault, encryption, passkeys, app lock and crash reports." },
  { id: "ai", title: "Foli AI", blurb: "Ask your notes, edit with AI, credits, your own key and turning it off." },
  { id: "apps", title: "Mac, iPhone and iPad", blurb: "The menu bar note, shortcuts, Apple Notes import, widgets and Siri." },
  { id: "connect", title: "Import, export and connected apps", blurb: "Bring notes in, take them out, and connect other apps." },
  { id: "trouble", title: "Troubleshooting", blurb: "When sync stalls or you can't sign in." },
];

/** The section's anchor on the index. Prefixed, so it never matches an old /docs#anchor that LegacyAnchor forwards. */
export const helpSectionAnchor = (id: HelpSectionId) => `section-${id}`;
export const helpSectionPath = (id: HelpSectionId) => `/help-center#${helpSectionAnchor(id)}`;

export function helpSection(id: HelpSectionId) {
  return HELP_SECTIONS.find((s) => s.id === id)!;
}
