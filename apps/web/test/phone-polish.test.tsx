// The phone layout's small rules (docs/audit, December 24, 2026): what a snippet, a setting and a menu say.
import { afterEach, describe, expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { snippetFromWord } from "@/components/app/CommandPalette";

afterEach(() => {
  delete document.documentElement.dataset.native;
  vi.resetModules();
});

describe("a search result's text", () => {
  test("starts at a word", () => {
    expect(snippetFromWord("...ast, leaving on Friday. Book the ferry", "ferry")).toBe("...leaving on Friday. Book the ferry");
    expect(snippetFromWord("…ast, leaving on Friday", "friday")).toBe("…leaving on Friday");
  });
  test("keeps the word that was searched for, text from the note's start, and text with no spaces", () => {
    expect(snippetFromWord("...coast, leaving on Friday", "coast")).toBe("...coast, leaving on Friday");
    expect(snippetFromWord("A long weekend on the coast", "coast")).toBe("A long weekend on the coast");
    expect(snippetFromWord("...在海边度过的漫长周末在海边度过的漫长周末在海边度过的漫长周末", "周末")).toBe("...在海边度过的漫长周末在海边度过的漫长周末在海边度过的漫长周末");
    expect(snippetFromWord("...", "x")).toBe("...");
  });
});

describe("Settings > Appearance on a phone", () => {
  const open = async () => {
    vi.doMock("convex/react", () => ({ useMutation: () => () => Promise.resolve() }));
    vi.doMock("@/lib/app/state", () => ({ useAppState: () => ({ appearance: "system", setAppearance: () => undefined }) }));
    vi.doMock("@/lib/iphone", async (real) => ({ ...(await real<object>()), useIphoneLook: () => true }));
    vi.doMock("@/lib/app/useNoteColumns", () => ({ useNoteColumnsPref: () => [false, () => undefined] }));
    const { AppearanceSection } = await import("@/components/views/settings/AppearanceSection");
    return renderToStaticMarkup(<AppearanceSection />).replace(/&#x27;/g, "'");
  };
  test("says nothing of iOS's text size in a browser", async () => {
    const html = await open();
    expect(html).toContain("The size of a note's text in the editor, on this device.");
    expect(html).not.toContain("iOS's own text size");
  });
  test("says it in the iOS app, where it's true", async () => {
    document.documentElement.dataset.native = "ios";
    expect(await open()).toContain("iOS's own text size changes everything else.");
  });
});
