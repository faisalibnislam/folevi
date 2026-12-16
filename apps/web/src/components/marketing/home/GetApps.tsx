import { APP_STORE_URL, COMING_SOON_NOTE, IOS_REQUIREMENT, MAC_DOWNLOAD_URL, MAC_REQUIREMENT, WEB_APP_URL } from "../site";
import { artById, artVars, CheckMark } from "../product/Replica";
import { ButtonLink, cx } from "../ui";
import { DeviceShowcase } from "./DeviceShowcase";
import { FreeSyncPlaces } from "./SyncPlaces";
import { Mark } from "../fun";

/*
 * The apps, right under the hero: the Mac, iPhone and iPad apps (free forever, with every feature and no account)
 * and the web app (with an account). Android, Windows and Linux are paused and coming soon (owner, 2026-11-28). The Mac picture is drawn from the site's own note pieces, not a screenshot, so it follows the
 * theme like everything else on the page (the iPad and iPhone: product/TouchDevices.tsx).
 */

type MiniNote = { art: string; title: string; lines: string[]; todos?: Array<{ text: string; done?: boolean }> };

const MAC_NOTE: MiniNote = {
  art: "art-03",
  title: "Seed library",
  lines: ["Swap day is the first Saturday in April."],
  todos: [{ text: "Print seed labels", done: true }, { text: "Ask Ines about the tables" }],
};

/** A note as the apps draw it: the cover with its title, then a line or two and a few to-dos. */
function Note({ note }: { note: MiniNote }) {
  const art = artById(note.art);
  return (
    <div className="mk-note flex h-full flex-col overflow-hidden" style={artVars(art)}>
      <div className="mk-note-cover flex min-h-[84px] items-end px-4 pb-2.5 pt-8" data-tone={art.tone}>
        <p className="mk-note-title mk-text-h4">{note.title}</p>
      </div>
      <div className="mk-ui-13 flex-1 space-y-1.5 px-4 pt-3" style={{ fontFamily: "var(--font-serif)" }}>
        {note.lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
        {note.todos?.map((t) => (
          <p key={t.text} className="flex items-center gap-2">
            <span className="mk-check" data-checked={t.done ? "true" : undefined}>
              {t.done ? <CheckMark size={9} /> : null}
            </span>
            <span className={cx("min-w-0 flex-1", t.done && "mk-note-muted line-through")}>{t.text}</span>
          </p>
        ))}
      </div>
    </div>
  );
}

/** A Mac window: traffic lights over a note. */
export function MacPicture() {
  return (
    <div className="mk-card mx-auto flex h-[228px] w-full max-w-[300px] flex-col overflow-hidden">
      <div className="flex h-7 flex-none items-center gap-1.5 px-3">
        <span className="size-2.5 rounded-chip bg-[#ff5f57]" />
        <span className="size-2.5 rounded-chip bg-[#febc2e]" />
        <span className="size-2.5 rounded-chip bg-[#28c840]" />
      </div>
      <div className="min-h-0 flex-1 px-2 pb-2">
        <Note note={MAC_NOTE} />
      </div>
    </div>
  );
}

/** The apps, inside the hero note under its text: the note and the apps are one card. */
export function HeroApps() {
  return (
    <section id="apps" aria-labelledby="apps-title" className="mk-hero-apps scroll-mt-20">
      <div className="mk-hero-overlap">
        <DeviceShowcase />
      </div>
      <div className="mt-12">
        <h2 id="apps-title" className="mk-text-h2">
          Free on Mac, iPhone and iPad.
          <br />
          Synced through <Mark kind="circle">your</Mark> cloud.
        </h2>
        <p className="mk-text-lead mt-4 max-w-[54ch]">The apps have every feature and need no account. Your notes sync through a drive you already use.</p>
        <FreeSyncPlaces className="mt-6" />
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-2.5">
        <ButtonLink href={MAC_DOWNLOAD_URL} lead="mac" size="lg">
          Download for Mac
        </ButtonLink>
        <ButtonLink href={APP_STORE_URL} lead="app-store" size="lg">
          Get it on the App Store
        </ButtonLink>
        <ButtonLink href={WEB_APP_URL} variant="secondary" size="lg">
          Open the web app
        </ButtonLink>
      </div>
      <p className="mk-text-caption mt-4 text-muted">
        Mac: {MAC_REQUIREMENT}. iPhone and iPad: {IOS_REQUIREMENT}. {COMING_SOON_NOTE}
      </p>
    </section>
  );
}
