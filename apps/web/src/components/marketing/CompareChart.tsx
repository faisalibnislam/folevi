import Link from "next/link";
import { Check, Minus, X } from "lucide-react";
import { PRICES, formatPrice } from "@/lib/plans";
import { COMPARE_CHECKED, COMPARE_LAST_CHECKED, COMPETITORS, comparePath } from "./content/compare";
import { SYNC_PLACES, SyncMark } from "./SyncMarks";
import { CompetitorLogo } from "./CompetitorLogos";
import { FoleviLogo } from "@/components/brand/FoleviMark";
import { formatDay } from "./site";
import { cx } from "./ui";
import { Sticker } from "./fun";

// Every product side by side (the /compare page), short: a tick, a cross or a dash and a few words per cell.
// Each cell condenses a sourced fact on that product's own page (content/compare.tsx), where the full
// sentence and its source are; "Not listed" means the maker's website doesn't say. Folevi's column comes from
// the plan catalog and what the apps do today.

type Mark = "yes" | "no" | "some" | "none";
type Cell = { mark: Mark; text: string; /** Show the iCloud Drive, Dropbox and Google Drive marks first. */ places?: boolean };
type Row = { label: string; folevi: Cell; them: Record<string, Cell> };

const notListed: Cell = { mark: "none", text: "Not listed" };

const ROWS: Row[] = [
  {
    label: "Free to use",
    folevi: { mark: "yes", text: "Mac, iPhone and iPad apps, every feature" },
    them: {
      notion: { mark: "yes", text: "Free plan, 5 MB uploads" },
      obsidian: { mark: "yes", text: "Free app, even for work" },
      "apple-notes": { mark: "yes", text: "Built into Apple devices" },
      evernote: { mark: "some", text: "50 notes, 1 device" },
      bear: { mark: "some", text: "Free, no sync" },
      craft: { mark: "some", text: "1,500 blocks, 1 GB" },
      anytype: { mark: "yes", text: "Free, 100 MB remote storage" },
      joplin: { mark: "yes", text: "Free, open-source app" },
    },
  },
  {
    label: "No account needed",
    folevi: { mark: "yes", text: "In the Mac, iPhone and iPad apps" },
    them: {
      notion: { mark: "no", text: "Notion account" },
      obsidian: { mark: "yes", text: "No sign-up" },
      "apple-notes": { mark: "yes", text: "On My iPhone notes" },
      bear: { mark: "yes", text: "Uses your iCloud" },
      craft: { mark: "no", text: "Craft account" },
      anytype: { mark: "yes", text: "A key, no email" },
    },
  },
  {
    label: "Sync through your own cloud",
    folevi: { mark: "yes", text: "Free, in the apps", places: true },
    them: {
      obsidian: { mark: "some", text: "iCloud, Syncthing or Git" },
      "apple-notes": { mark: "some", text: "iCloud" },
      evernote: { mark: "no", text: "Evernote’s servers" },
      bear: { mark: "some", text: "iCloud, with Pro" },
      craft: { mark: "some", text: "External Locations, no sharing" },
      anytype: { mark: "no", text: "Its network, or self-host" },
      joplin: { mark: "yes", text: "Dropbox, OneDrive, Nextcloud, WebDAV" },
    },
  },
  {
    label: "Self-host",
    folevi: { mark: "yes", text: "Folevi Server, free (Early Beta)" },
    them: {
      anytype: { mark: "yes", text: "any-sync" },
      joplin: { mark: "some", text: "Server Business, paid" },
    },
  },
  {
    label: "Paid plans from",
    folevi: { mark: "yes", text: `${formatPrice(PRICES.core.month)} a month` },
    them: {
      notion: { mark: "some", text: "$10 per member a month, yearly" },
      obsidian: { mark: "some", text: "Sync from $5 a month" },
      "apple-notes": { mark: "some", text: "iCloud+ from $0.99 a month" },
      evernote: { mark: "some", text: "$14.99 a month" },
      bear: { mark: "some", text: "$3.99 a month" },
      craft: { mark: "some", text: "Plus from $4.8 a month" },
      anytype: { mark: "some", text: "$4 a month" },
      joplin: { mark: "some", text: "Cloud from €2.99 a month" },
    },
  },
  {
    label: "Apps",
    folevi: { mark: "yes", text: "Native Mac, iPhone and iPad, and web" },
    them: {
      notion: { mark: "yes", text: "Web, Mac, Windows, iOS, Android" },
      obsidian: { mark: "yes", text: "Mac, Windows, Linux, iOS, Android" },
      "apple-notes": { mark: "yes", text: "iPhone, iPad, Mac, iCloud.com" },
      evernote: { mark: "yes", text: "Mac, Windows, iOS, Android, web" },
      bear: { mark: "yes", text: "Mac, iPhone, iPad, web with Pro" },
      craft: { mark: "yes", text: "Mac, iOS, Windows, Android, web" },
      anytype: { mark: "yes", text: "Mac, Windows, Linux, iOS, Android" },
      joplin: { mark: "yes", text: "Mac, Windows, Linux, iOS, Android, web" },
    },
  },
  {
    label: "Databases",
    folevi: { mark: "yes", text: "Table, board, gallery, calendar" },
    them: {
      notion: { mark: "yes", text: "Seven view types" },
      obsidian: { mark: "yes", text: "Bases core plugin" },
      "apple-notes": { mark: "some", text: "Tables" },
      bear: { mark: "some", text: "Markdown tables" },
      craft: { mark: "yes", text: "Collections" },
      anytype: { mark: "yes", text: "Queries and collections" },
    },
  },
  {
    label: "AI with your own key",
    folevi: { mark: "yes", text: "OpenAI, Anthropic or Google key, or on-device" },
    them: {
      notion: { mark: "some", text: "Notion AI, full on Business" },
      obsidian: { mark: "some", text: "Web Clipper only" },
      "apple-notes": { mark: "some", text: "Apple Intelligence" },
      evernote: { mark: "some", text: "AI Assistant built in" },
      bear: { mark: "no", text: "None built in, MCP server" },
      craft: { mark: "yes", text: "OpenAI or Anthropic key" },
      anytype: { mark: "no", text: "None built in, MCP server" },
      joplin: { mark: "yes", text: "AI chat on desktop" },
    },
  },
  {
    label: "End-to-end encryption",
    folevi: { mark: "yes", text: "Opt-in, every plan" },
    them: {
      notion: { mark: "no", text: "At rest and in transit" },
      obsidian: { mark: "yes", text: "Sync, by default" },
      "apple-notes": { mark: "yes", text: "With Advanced Data Protection" },
      evernote: { mark: "some", text: "In-note encryption" },
      bear: { mark: "some", text: "Locked notes, Pro" },
      craft: { mark: "no", text: "At rest and in transit" },
      anytype: { mark: "yes", text: "By default" },
      joplin: { mark: "yes", text: "Opt-in" },
    },
  },
  {
    label: "Publish to the web",
    folevi: { mark: "yes", text: "Four themes, password, expiry" },
    them: {
      notion: { mark: "yes", text: "Notion Sites" },
      obsidian: { mark: "some", text: "Publish, $10 a month" },
      craft: { mark: "yes", text: "Unlimited pages" },
      anytype: { mark: "some", text: "Single pages, in development" },
      joplin: { mark: "some", text: "With Joplin Cloud" },
    },
  },
  {
    label: "Password vault",
    folevi: { mark: "yes", text: "Vault, end-to-end encrypted" },
    them: {},
  },
];

const MARK_LABEL: Record<Mark, string> = { yes: "Yes", no: "No", some: "Partly", none: "Not listed" };

function Value({ cell }: { cell: Cell }) {
  return (
    <span className="flex items-start gap-2">
      <span
        className={cx(
          "mt-0.5 grid size-[18px] flex-none place-items-center rounded-chip",
          cell.mark === "yes" && "bg-(--mk-violet-strong) text-white",
          cell.mark === "no" && "bg-(--color-surface-sunken) text-muted",
          cell.mark === "some" && "bg-[#fdf0d8] text-[#9a6412]",
          cell.mark === "none" && "text-faint",
        )}
      >
        {cell.mark === "yes" ? <Check size={11} strokeWidth={3} aria-hidden="true" /> : cell.mark === "no" ? <X size={11} strokeWidth={3} aria-hidden="true" /> : <Minus size={11} strokeWidth={3} aria-hidden="true" />}
        <span className="sr-only">{MARK_LABEL[cell.mark]}: </span>
      </span>
      <span className={cell.mark === "none" ? "text-faint" : "text-ink"}>
        {cell.places ? (
          <span className="mb-1 flex items-center gap-1.5">
            {SYNC_PLACES.map((place) => (
              <SyncMark key={place.name} name={place.name} size={16} />
            ))}
            <span className="sr-only">{SYNC_PLACES.map((place) => place.label).join(", ")}. </span>
          </span>
        ) : null}
        {cell.text}
      </span>
    </span>
  );
}

const cell = "border-b mk-hair px-4 py-3 align-top mk-text-small";
// Folevi's column: a light wash of the accent, so the eye finds it first.
const us = "bg-[color-mix(in_oklab,var(--mk-violet)_9%,var(--color-surface))]";

export function CompareChart() {
  return (
    <div className="mk-card overflow-x-auto" role="region" aria-label="Folevi and other apps, side by side" tabIndex={0}>
      <table className="w-full min-w-[1640px] border-collapse text-left">
        <caption className="sr-only">
          Folevi next to {COMPETITORS.map((x) => x.name).join(", ")}, one topic per row. Other products’ details are from their websites, checked between {formatDay(COMPARE_CHECKED)} and {formatDay(COMPARE_LAST_CHECKED)}; each product’s page has the full details and sources.
        </caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 w-[170px] bg-(--color-surface) px-4 py-3.5">
              <span className="sr-only">Topic</span>
            </th>
            <th scope="col" className={cx("w-[200px] px-4 pb-3.5 pt-5 mk-text-label text-(--color-heading)", us)}>
              <span className="flex items-center gap-2.5">
                <FoleviLogo height={24} className="flex-none text-(--color-heading)" />
                <span aria-hidden="true">
                  <Sticker tone="violet" rotate={-6} className="px-2.5 py-1 mk-text-label">
                    That’s us
                  </Sticker>
                </span>
              </span>
            </th>
            {COMPETITORS.map((x) => (
              <th key={x.slug} scope="col" className="min-w-[150px] px-4 pb-3.5 pt-5 align-middle">
                <Link href={comparePath(x.slug)} className="inline-flex rounded-chip hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--color-focus)">
                  <CompetitorLogo slug={x.slug} height={22} textClassName="mk-text-small" />
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.label}>
              <th scope="row" className={cx(cell, "sticky left-0 z-10 bg-(--color-surface) font-semibold text-(--color-heading)")}>
                {row.label}
              </th>
              <td className={cx(cell, us)}>
                <Value cell={row.folevi} />
              </td>
              {COMPETITORS.map((x) => (
                <td key={x.slug} className={cell}>
                  <Value cell={row.them[x.slug] ?? notListed} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
