import type { ReactNode } from "react";
import {
  AppWindow,
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Ellipsis,
  FileText,
  Folder,
  FolderOpen,
  GripVertical,
  HardDrive,
  History,
  House,
  Inbox,
  KeyRound,
  Lock,
  Pin,
  Plus,
  Search,
  Settings,
  SquareCheck,
  StickyNote,
  Trash2,
  X,
  type LucideIcon,
  Wifi,
} from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { SyncMark, type SyncMarkName } from "../SyncMarks";
import { cx } from "../ui";
import "./help.css";

/*
 * Drawn pieces of the app for Help Center articles: small React copies of the real UI, with the labels the app
 * shows (checked against apps/web/src/components and apps/native-kit). Pictures are hidden from assistive tech;
 * the caption, and the steps beside them, carry what they show. Text inside uses .mk-ui-11/12/13 only.
 */

const stroke = 1.25;

function Ico({ icon: I, size = 14, className }: { icon: LucideIcon; size?: number; className?: string }) {
  return <I size={size} strokeWidth={stroke} aria-hidden className={cx("flex-none", className)} />;
}

/** A picture with its caption. The picture itself is aria-hidden. */
export function Fig({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="help-fig">
      <div className="help-stage" aria-hidden="true">
        {children}
      </div>
      <figcaption className="mk-text-caption">{caption}</figcaption>
    </figure>
  );
}

export function Panel({ title, children, className, width = 300 }: { title?: ReactNode; children: ReactNode; className?: string; width?: number }) {
  return (
    <div className={cx("help-panel mk-ui-13", className)} style={{ width }}>
      {title ? <div className="border-b help-hair px-3.5 py-2.5 font-semibold text-(--color-heading)">{title}</div> : null}
      {children}
    </div>
  );
}

export function Switch({ on = false }: { on?: boolean }) {
  return <span className="help-switch" data-on={on} />;
}

export function Btn({ children, primary = false }: { children: ReactNode; primary?: boolean }) {
  return (
    <span className="help-btn mk-ui-12" data-primary={primary}>
      {children}
    </span>
  );
}

export function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex gap-1">
      {keys.map((k) => (
        <kbd key={k} className="mk-kbd mk-ui-12">
          {k}
        </kbd>
      ))}
    </span>
  );
}

export function Field({ label, value, placeholder }: { label?: string; value?: string; placeholder?: string }) {
  return (
    <div className="grid gap-1">
      {label ? <span className="mk-ui-12 font-medium text-muted">{label}</span> : null}
      <span className={cx("help-field mk-ui-13", !value && "text-muted")}>{value ?? placeholder ?? ""}</span>
    </div>
  );
}

/* Settings ------------------------------------------------------------------------------------------------------ */

export type SettingRow = { label: string; hint?: string; control?: ReactNode };

/** One settings card: a title, a line under it and its rows, as Settings draws them. */
export function SettingsCard({ path, title, description, rows, width = 360 }: { path?: string; title: string; description?: string; rows: SettingRow[]; width?: number }) {
  return (
    <Panel width={width}>
      {path ? (
        <div className="flex items-center gap-1 border-b help-hair px-3.5 py-2 mk-ui-11 text-muted">
          <Ico icon={Settings} size={12} /> {path}
        </div>
      ) : null}
      <div className="px-3.5 pb-1 pt-3">
        <p className="font-semibold text-(--color-heading)">{title}</p>
        {description ? <p className="mt-0.5 mk-ui-12 text-muted">{description}</p> : null}
      </div>
      <div className="px-1.5 pb-1.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-3 border-t help-hair px-2 py-2 first:border-t-0">
            <div className="min-w-0 flex-1">
              <p className="text-(--color-heading)">{r.label}</p>
              {r.hint ? <p className="mk-ui-11 text-muted">{r.hint}</p> : null}
            </div>
            {r.control}
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* Menus and the sidebar ------------------------------------------------------------------------------------------ */

export type MenuItem = { label: string; keys?: string; on?: boolean; icon?: LucideIcon } | "-";

export function MenuMock({ items, width = 230, title }: { items: MenuItem[]; width?: number; title?: string }) {
  return (
    <div className="help-panel p-1.5 mk-ui-13" style={{ width }}>
      {title ? <p className="px-2 pb-1 pt-0.5 mk-ui-11 font-semibold text-muted">{title}</p> : null}
      {items.map((item, i) =>
        item === "-" ? (
          <div key={`sep-${i}`} className="mx-2 my-1 border-t help-hair" />
        ) : (
          <div key={item.label} className={cx("flex items-center gap-2 rounded-small px-2 py-1.5", item.on && "help-row-on")}>
            {item.icon ? <Ico icon={item.icon} /> : null}
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.keys ? <span className="mk-ui-12 text-muted">{item.keys}</span> : null}
          </div>
        ),
      )}
    </div>
  );
}

const sidebarItems: Array<{ label: string; icon: LucideIcon }> = [
  { label: "Home", icon: House },
  { label: "Drafts", icon: StickyNote },
  { label: "Tasks", icon: SquareCheck },
  { label: "Calendar", icon: Calendar },
  { label: "Changes", icon: History },
  { label: "Vault", icon: Lock },
];

/** The web app's sidebar, with a few folders and Trash. */
export function SidebarMock({ active = "Home", folders = ["Projects", "Reading", "Recipes"], openFolder }: { active?: string; folders?: string[]; openFolder?: string }) {
  return (
    <div className="help-panel w-[200px] p-2 mk-ui-13">
      <div className="mb-1.5 flex items-center gap-2 rounded-small px-2 py-1.5 help-sunken text-muted">
        <Ico icon={Search} /> <span className="flex-1">Search</span> <span className="mk-ui-11">⌘K</span>
      </div>
      {sidebarItems.map((it) => (
        <div key={it.label} className={cx("flex items-center gap-2 rounded-small px-2 py-1.5", active === it.label && "help-row-on")}>
          <Ico icon={it.icon} /> {it.label}
        </div>
      ))}
      <p className="px-2 pb-1 pt-3 mk-ui-11 font-semibold text-muted">Folders</p>
      {folders.map((f) => (
        <div key={f} className={cx("flex items-center gap-2 rounded-small px-2 py-1.5", active === f && "help-row-on")}>
          <Ico icon={openFolder === f ? FolderOpen : Folder} /> {f}
        </div>
      ))}
      <div className={cx("mt-1 flex items-center gap-2 rounded-small px-2 py-1.5 text-muted", active === "Trash" && "help-row-on")}>
        <Ico icon={Trash2} /> Trash
      </div>
    </div>
  );
}

/* The free apps' library -------------------------------------------------------------------------------------------- */

export type PlaceId = SyncMarkName | "folder" | "device";

const places: Array<{ id: PlaceId; label: string; hint: string }> = [
  { id: "icloud", label: "Sync with iCloud", hint: "On all your iPhones, iPads and Macs." },
  { id: "dropbox", label: "Sync with Dropbox", hint: "Folevi uses only its own folder." },
  { id: "gdrive", label: "Sync with Google Drive", hint: "Folevi sees only the files it makes." },
  { id: "folder", label: "Choose a folder", hint: "Any folder, such as one OneDrive syncs." },
  { id: "device", label: "This device only", hint: "No sync. You can turn it on later." },
];

export function PlaceIcon({ id, size = 18 }: { id: PlaceId; size?: number }) {
  if (id === "folder") return <Ico icon={FolderOpen} size={size} />;
  if (id === "device") return <Ico icon={HardDrive} size={size} />;
  return <SyncMark name={id} size={size} />;
}

/** The library setup sheet: "Where should your library live?" with the five places. */
export function PlaceSheet({ selected }: { selected?: PlaceId }) {
  return (
    <div className="help-panel w-[340px] p-4 mk-ui-13">
      <p className="text-center font-semibold text-(--color-heading)">Where should your library live?</p>
      <p className="mt-0.5 text-center mk-ui-12 text-muted">If your library is already there, Folevi opens it.</p>
      <div className="mt-3 grid gap-1.5">
        {places.map((p) => (
          <div key={p.id} className={cx("flex items-center gap-3 rounded-small px-3 py-2", p.id === selected ? "help-chosen" : "help-sunken")}>
            <PlaceIcon id={p.id} />
            <div className="min-w-0">
              <p className="font-medium text-(--color-heading)">{p.label}</p>
              <p className="mk-ui-11 text-muted">{p.hint}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Settings → Library: where the library is, with Sync now and Move library…. */
export function LibraryCard({ place, value, status = "Synced just now" }: { place: PlaceId; value: string; status?: string }) {
  return (
    <SettingsCard
      path="Settings → Library"
      title="Where your library is"
      description="Folevi keeps your notes as files in one folder. Other devices that use the same place share the library."
      rows={[
        { label: "Syncs with", control: <span className="flex items-center gap-1.5 text-muted"><PlaceIcon id={place} size={14} />{value}</span> },
        { label: "Status", control: <span className="text-muted">{status}</span> },
        { label: "", control: <span className="flex w-full justify-end gap-1.5"><Btn>Sync now</Btn><Btn>Move library…</Btn></span> },
      ]}
    />
  );
}

/* Notes, panes and tabs ------------------------------------------------------------------------------------------------ */

function NoteLines({ count = 4 }: { count?: number }) {
  return (
    <div className="mt-2 grid gap-1.5">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="mk-mini-line" style={{ width: `${[92, 78, 86, 60, 70][i % 5]}%` }} />
      ))}
    </div>
  );
}

/** Joined notes: up to three side by side, with the gap you drag and the button that unjoins them. */
export function PanesMock({ titles }: { titles: string[] }) {
  return (
    <div className="help-panel flex w-[520px] items-stretch p-2">
      {titles.map((t, i) => (
        <div key={t} className="flex min-w-0 flex-1 items-stretch">
          {i > 0 ? (
            <div className="flex w-5 flex-none flex-col items-center justify-center gap-1 text-muted">
              <Ico icon={GripVertical} size={12} />
            </div>
          ) : null}
          <div className="min-w-0 flex-1 rounded-small help-sunken p-2.5 mk-ui-12">
            <p className="truncate font-semibold text-(--color-heading)">{t}</p>
            <NoteLines count={5} />
          </div>
        </div>
      ))}
      {titles.length < 3 ? (
        <div className="ml-2 flex w-7 flex-none items-start justify-center pt-1 text-muted" title="Join a note">
          <span className="grid size-6 place-items-center rounded-small help-sunken">
            <Ico icon={Plus} size={13} />
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function TabsMock({ tabs, active = 0, pinned }: { tabs: string[]; active?: number; pinned?: number }) {
  return (
    <div className="help-panel flex w-[480px] items-center gap-1 p-1.5 mk-ui-12">
      {tabs.map((t, i) => (
        <span key={t} className={cx("flex flex-none items-center gap-1.5 whitespace-nowrap rounded-small px-2.5 py-1.5", i === active ? "help-row-on" : "text-muted")}>
          {i === pinned ? <Ico icon={Pin} size={11} /> : <Ico icon={FileText} size={12} />}
          <span>{t}</span>
        </span>
      ))}
      <span className="ml-auto grid size-6 flex-none place-items-center rounded-small text-muted" title="Show all tabs">
        <Ico icon={AppWindow} size={13} />
      </span>
    </div>
  );
}

/* Databases --------------------------------------------------------------------------------------------------------------- */

export function BoardMock() {
  const cols: Array<[string, string[]]> = [
    ["Idea", ["Spring menu", "Pop-up stall"]],
    ["Doing", ["Supplier list"]],
    ["Done", ["New logo", "Price sheet"]],
  ];
  return (
    <div className="help-panel w-[460px] p-3 mk-ui-12">
      <div className="mb-2.5 flex items-center gap-1.5">
        <span className="rounded-small px-2 py-1 help-row-on">Board</span>
        <span className="px-2 py-1 text-muted">Table</span>
        <span className="px-2 py-1 text-muted">Calendar</span>
        <span className="px-2 py-1 text-muted">+ View</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {cols.map(([name, cards]) => (
          <div key={name} className="rounded-small help-sunken p-1.5">
            <p className="px-1 pb-1.5 font-semibold text-muted">{name}</p>
            <div className="grid gap-1.5">
              {cards.map((c) => (
                <div key={c} className="rounded-small bg-(--color-surface) px-2 py-1.5 text-(--color-heading) shadow-(--shadow-edge)">
                  {c}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* Tasks -------------------------------------------------------------------------------------------------------------------- */

export function TaskList({ title = "Today", tasks }: { title?: string; tasks: Array<{ text: string; due?: string; done?: boolean }> }) {
  return (
    <Panel title={title} width={300}>
      <div className="p-2">
        {tasks.map((t) => (
          <div key={t.text} className="flex items-center gap-2.5 rounded-small px-2 py-1.5">
            <span className={cx("grid size-[15px] flex-none place-items-center rounded-tiny", t.done ? "bg-(--color-heading) text-(--color-surface)" : "shadow-[inset_0_0_0_1.5px_var(--color-line-strong)]")}>
              {t.done ? <Check size={11} strokeWidth={3} aria-hidden /> : null}
            </span>
            <span className={cx("min-w-0 flex-1 truncate text-(--color-heading)", t.done && "text-muted line-through")}>{t.text}</span>
            {t.due ? <span className="rounded-tiny help-sunken px-1.5 py-0.5 mk-ui-11 text-muted">{t.due}</span> : null}
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* Sharing ------------------------------------------------------------------------------------------------------------------ */

export function ShareMock({ publicLink = true }: { publicLink?: boolean }) {
  return (
    <Panel title="Share “Trip plan”" width={340}>
      <div className="grid gap-2.5 p-3.5">
        <div className="flex gap-2">
          <span className="help-field mk-ui-13 flex-1 text-muted">Add people by email</span>
          <Btn>Can edit</Btn>
        </div>
        <div className="flex items-center gap-2.5 border-t help-hair pt-2.5">
          <span className="flex-1 font-medium text-(--color-heading)">Public link</span>
          <Switch on={publicLink} />
        </div>
        {publicLink ? (
          <>
            <div className="flex gap-2">
              <span className="help-field mk-ui-12 flex-1 truncate text-muted">folevi.com/p/trip-plan</span>
              <Btn>Copy</Btn>
            </div>
            <p className="mk-ui-11 text-muted">Expires in 30 days · Password · 12 views</p>
            <div className="grid grid-cols-4 gap-1 mk-ui-11">
              {["Note", "Article", "Docs", "Minimal"].map((l, i) => (
                <span key={l} className={cx("rounded-small px-1.5 py-1 text-center", i === 1 ? "help-chosen font-semibold text-(--color-heading)" : "help-sunken text-muted")}>
                  {l}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="mk-ui-12 text-muted">Off: only the people with access can open it.</p>
        )}
      </div>
    </Panel>
  );
}

/* Vault and security ----------------------------------------------------------------------------------------------------------- */

export function VaultMock() {
  const tabs = ["Files & Notes", "Passwords & Credentials", "Health", "Activity"];
  const items: Array<[string, string]> = [
    ["Bank login", "Login"],
    ["Home Wi-Fi", "Wi-Fi"],
    ["Stripe secret key", "API key"],
    ["Passport scan.pdf", "File"],
  ];
  return (
    <Panel width={400}>
      <div className="flex items-center gap-2 border-b help-hair px-3.5 py-2.5">
        <Ico icon={Lock} />
        <span className="flex-1 font-semibold text-(--color-heading)">Vault</span>
        <Btn>Lock now</Btn>
      </div>
      <div className="flex flex-wrap gap-1 px-2.5 pt-2 mk-ui-11">
        {tabs.map((t, i) => (
          <span key={t} className={cx("whitespace-nowrap rounded-small px-2 py-1", i === 1 ? "help-row-on" : "text-muted")}>
            {t}
          </span>
        ))}
      </div>
      <div className="p-2">
        {items.map(([name, kind]) => (
          <div key={name} className="flex items-center gap-2.5 rounded-small px-2 py-1.5">
            <Ico icon={kind === "File" ? FileText : KeyRound} />
            <span className="flex-1 text-(--color-heading)">{name}</span>
            <span className="mk-ui-11 text-muted">{kind}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function HealthMock() {
  const rows: Array<[string, number]> = [
    ["Found in a data breach", 1],
    ["Used more than once", 3],
    ["Weak", 2],
    ["Expires within 30 days", 0],
  ];
  return (
    <Panel title="Health" width={280}>
      <div className="p-2">
        {rows.map(([l, n]) => (
          <div key={l} className="flex items-center gap-2 rounded-small px-2 py-1.5">
            <span className="flex-1 text-(--color-heading)">{l}</span>
            <span className={cx("rounded-tiny px-1.5 mk-ui-11 font-semibold", n ? "bg-coral-soft text-coral-ink" : "help-sunken text-muted")}>{n}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* Folevi Server -------------------------------------------------------------------------------------------------------------- */

export function TerminalMock({ lines }: { lines: Array<{ cmd?: string; out?: string }> }) {
  return (
    <div className="help-terminal w-[480px] p-3.5 mk-ui-12">
      {lines.map((l, i) => (
        <p key={i} className="whitespace-pre-wrap break-all">
          {l.cmd ? (
            <>
              <span className="help-prompt">$ </span>
              {l.cmd}
            </>
          ) : (
            <span className="help-dim">{l.out}</span>
          )}
        </p>
      ))}
    </div>
  );
}

// A fixed pattern that reads as a QR code at a glance. It encodes nothing.
const finder = (r: number, c: number) => {
  const inCorner = (r0: number, c0: number) => r >= r0 && r < r0 + 3 && c >= c0 && c < c0 + 3;
  return inCorner(0, 0) || inCorner(0, 8) || inCorner(8, 0);
};
const qr = Array.from({ length: 121 }, (_, i) => {
  const r = Math.floor(i / 11);
  const c = i % 11;
  if (finder(r, c)) return "1";
  if (r === 3 || c === 3 || (r < 3 && c === 7) || (c < 3 && r === 7)) return "0";
  return (r * 7 + c * 3 + ((r * c) % 4)) % 3 === 0 ? "0" : "1";
});

export function ConnectAppsMock({ address = "https://home.folevi.app" }: { address?: string }) {
  return (
    <Panel title="Connect your apps" width={380}>
      <div className="flex gap-3.5 p-3.5">
        <div className="flex flex-none flex-col items-center gap-1">
          <div className="help-qr">
            {qr.slice(0, 121).map((b, i) => (
              <span key={i} data-off={b === "0"} />
            ))}
          </div>
          <span className="mk-ui-11 text-muted">Scan with the phone’s camera</span>
        </div>
        <div className="grid min-w-0 content-start gap-1.5 mk-ui-12">
          <p>1. Open Folevi on the device.</p>
          <p>2. On the sign-in screen, choose Your own server.</p>
          <p>3. Scan this code, or type the address below.</p>
          <span className="help-field mt-1 break-all">{address}</span>
          <span>
            <Btn>
              <Ico icon={Copy} size={12} /> Copy address
            </Btn>
          </span>
        </div>
      </div>
    </Panel>
  );
}

export function ServerSignInMock() {
  return (
    <div className="help-panel w-[300px] p-4 mk-ui-13">
      <p className="text-center font-semibold text-(--color-heading)">Your own server</p>
      <div className="mt-3 grid gap-2.5">
        <p className="mk-ui-11 font-semibold text-muted">On this network</p>
        <div className="-mt-1 flex items-center gap-2 rounded-small help-sunken px-2.5 py-2">
          <Wifi size={13} className="text-muted" />
          <span className="flex-1 text-(--color-heading)">Home NAS</span>
          <span className="mk-ui-11 text-muted">home-nas.local</span>
        </div>
        <Field label="Server address" placeholder="home.folevi.app" />
        <Btn primary>Continue</Btn>
        <Btn>Scan QR code</Btn>
        <p className="pt-1 mk-ui-11 font-semibold text-muted">Your servers</p>
        <div className="flex items-center gap-2 rounded-small help-sunken px-2.5 py-2">
          <span className="size-1.5 rounded-container bg-moss" />
          <span className="flex-1 text-(--color-heading)">Smith family</span>
          <span className="mk-ui-11 text-muted">Yours · Online</span>
        </div>
      </div>
    </div>
  );
}

/* Foli AI ------------------------------------------------------------------------------------------------------------------- */

export function AgentMock() {
  return (
    <Panel width={340}>
      <div className="flex items-center gap-1.5 border-b help-hair px-3.5 py-2.5 font-semibold text-(--color-heading)">
        <AiIcon size={14} /> Foli AI
      </div>
      <div className="grid gap-2 p-3.5">
        <p className="ml-auto max-w-[80%] rounded-small help-sunken px-2.5 py-1.5">Add a packing list to Trip plan</p>
        <div className="rounded-small border help-hair p-2.5">
          <p className="font-medium text-(--color-heading)">1 change to Trip plan</p>
          <p className="mt-1 mk-ui-12 text-moss-ink">+ Packing list: passport, charger, rain jacket</p>
          <p className="mt-2 mk-ui-11 text-muted">Nothing changes until you approve.</p>
          <div className="mt-2 flex gap-1.5">
            <Btn primary>Approve all</Btn>
            <Btn>Discard</Btn>
          </div>
        </div>
      </div>
    </Panel>
  );
}

/* Mac, iPhone and iPad -------------------------------------------------------------------------------------------------- */

export function MenuBarNoteMock() {
  return (
    <div className="grid w-[320px] gap-1.5">
      <div className="flex items-center justify-end gap-3 rounded-small help-sunken px-3 py-1 mk-ui-12 text-muted">
        <span className="grid size-5 place-items-center rounded-tiny bg-(--color-heading) text-(--color-surface)">
          <Ico icon={StickyNote} size={12} />
        </span>
        <span>Wed 9:41</span>
      </div>
      <div className="help-panel p-3 mk-ui-13">
        <div className="flex items-center gap-2 text-muted">
          <span className="mk-ui-12">Saves to</span>
          <span className="rounded-tiny help-sunken px-1.5 mk-ui-12 text-(--color-heading)">Personal › Drafts</span>
          <span className="ml-auto flex gap-2">
            <Ico icon={Camera} />
            <Ico icon={Pin} />
          </span>
        </div>
        <p className="mt-3 text-muted">What’s on your mind?</p>
        <div className="mt-6 flex items-center justify-between">
          <span className="mk-ui-11 text-muted">⌘Return saves</span>
          <Btn primary>Save</Btn>
        </div>
      </div>
    </div>
  );
}

export function PhoneWidgetsMock() {
  return (
    <div className="flex flex-wrap items-start justify-center gap-3">
      <div className="help-panel w-[150px] rounded-container p-3 mk-ui-12">
        <p className="font-semibold text-(--color-heading)">Today</p>
        {["Call the venue", "Send invoice", "Water plants"].map((t) => (
          <p key={t} className="mt-1.5 flex items-center gap-1.5 truncate">
            <span className="size-3 flex-none rounded-tiny shadow-[inset_0_0_0_1.2px_var(--color-line-strong)]" />
            {t}
          </p>
        ))}
      </div>
      <div className="help-panel grid w-[150px] place-items-center rounded-container p-3 mk-ui-12">
        <span className="grid size-9 place-items-center rounded-container bg-(--color-heading) text-(--color-surface)">
          <Ico icon={Plus} size={18} />
        </span>
        <p className="mt-2 font-semibold text-(--color-heading)">Quick add</p>
        <p className="mk-ui-11 text-muted">Save to Inbox</p>
      </div>
      <div className="help-panel w-[150px] rounded-container p-3 mk-ui-12">
        <p className="font-semibold text-(--color-heading)">Recent notes</p>
        {["Trip plan", "Book club", "Q1 goals"].map((t) => (
          <p key={t} className="mt-1.5 flex items-center gap-1.5 truncate">
            <Ico icon={FileText} size={12} /> {t}
          </p>
        ))}
      </div>
    </div>
  );
}

export function ShareSheetMock() {
  return (
    <div className="help-panel w-[300px] rounded-container p-3.5 mk-ui-13">
      <div className="flex items-center justify-between">
        <span className="text-muted">Cancel</span>
        <span className="font-semibold text-(--color-heading)">Save to Folevi</span>
        <span className="font-semibold text-(--color-heading)">Save</span>
      </div>
      <div className="mt-3 grid gap-2">
        <Field label="Title" value="How we ship" />
        <div className="flex items-center gap-2 rounded-small help-sunken px-2.5 py-2">
          <Ico icon={Inbox} />
          <span className="flex-1">Save to</span>
          <span className="text-muted">Inbox</span>
          <Ico icon={ChevronRight} size={12} className="text-muted" />
        </div>
      </div>
    </div>
  );
}

/* Small reusable bits ------------------------------------------------------------------------------------------------------- */

export function Toast({ children, action }: { children: ReactNode; action?: string }) {
  return (
    <div className="help-panel flex w-max max-w-full items-center gap-3 px-3.5 py-2.5 mk-ui-13">
      <Ico icon={Bell} className="text-muted" />
      <span className="text-(--color-heading)">{children}</span>
      {action ? <span className="font-semibold text-(--color-heading)">{action}</span> : null}
      <Ico icon={X} size={12} className="text-muted" />
    </div>
  );
}

export function NoteMenuMock({ items }: { items: MenuItem[] }) {
  return (
    <div className="flex items-start gap-2">
      <span className="help-panel grid size-7 place-items-center">
        <Ico icon={Ellipsis} />
      </span>
      <MenuMock items={items} />
    </div>
  );
}
