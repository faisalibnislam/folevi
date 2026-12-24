import type { ReactNode } from "react";
import {
  ArrowRight,
  Code2,
  FileCode,
  FileText,
  HeartPulse,
  KeyRound,
  Lock,
  LockKeyhole,
  Mail,
  Printer,
  QrCode,
  ScrollText,
  ShieldCheck,
  Smartphone,
  Trash2,
  Wifi,
} from "lucide-react";
import { FoleviLogo, FoleviMark } from "@/components/brand/FoleviMark";
import { Play } from "../Play";
import { SECURITY_EMAIL } from "../site";
import { cx } from "../ui";

/*
 * Pictures for the /security cards (2026-12-02). Each is a drawn copy of the real screen the card talks about, with
 * the app's own labels (named in each comment), on the same tinted panel as the page's other pictures. Each is one
 * image for assistive tech, described in its label. Text inside uses the app's sizes only (.mk-ui-11/12/13). The
 * parts marked data-step appear in turn as the picture scrolls in (Play), and simply show with reduced motion.
 */

/** The tinted panel every picture on the page sits on, with the app window inside it. */
function Panel({ label, children, className, inner }: { label: string; children: ReactNode; className?: string; inner?: string }) {
  return (
    <Play className={cx("mt-7", className)}>
      <div role="img" aria-label={label} className="mk-panel rounded-panel p-4 sm:p-5">
        <div aria-hidden="true" className={cx("mk-app-pop mx-auto w-full overflow-hidden rounded-panel mk-ui-13 text-ink", inner)}>
          {children}
        </div>
      </div>
    </Play>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span className={cx("relative inline-block h-[18px] w-8 flex-none rounded-container", on ? "bg-(--color-heading)" : "bg-(--color-line)")}>
      <span className={cx("absolute top-[2px] size-[14px] rounded-container bg-(--color-surface)", on ? "left-[16px]" : "left-[2px]")} />
    </span>
  );
}

/** A dialog's title and line, as the app's Dialog draws them. */
function DialogHead({ title, line }: { title: string; line?: string }) {
  return (
    <div className="px-4 pt-4">
      <p className="truncate font-semibold text-(--color-heading)">{title}</p>
      {line ? <p className="mt-0.5 mk-ui-12 text-muted">{line}</p> : null}
    </div>
  );
}

/* End-to-end encryption: Settings › Privacy (PrivacyPanel, lib/e2ee/copy.ts) ------------------------------------ */

export function EncryptionPicture() {
  const levels = [
    { icon: <ShieldCheck size={15} />, title: "Standard" },
    { icon: <LockKeyhole size={15} />, title: "Encrypted, with the features you pick", current: true },
    { icon: <LockKeyhole size={15} strokeWidth={2.4} />, title: "Fully encrypted" },
  ];
  const methods = [
    { icon: <ScrollText size={14} />, title: "Recovery key", detail: "Added 3 days ago" },
    { icon: <KeyRound size={14} />, title: "Passkey", detail: "Added 3 days ago" },
    { icon: <Smartphone size={14} />, title: "Another device", detail: "2 trusted devices" },
  ];
  return (
    <Panel
      inner="max-w-[460px]"
      label="Settings, Privacy. How private your notes are: Standard, Encrypted with the features you pick (chosen and current), or Fully encrypted. Below, the ways to unlock: a recovery key, a passkey and two trusted devices."
    >
      <div className="px-4 pb-4 pt-4">
        <p className="font-semibold text-(--color-heading)">How private your notes are</p>
        <ul className="mt-3 space-y-1.5">
          {levels.map((l) => (
            <li
              key={l.title}
              data-step
              className={cx(
                "flex items-center gap-2.5 rounded-control border px-3 py-2",
                l.current ? "border-(--color-heading) bg-(--color-accent-soft)" : "border-(--color-line)",
              )}
            >
              <span className={cx("grid size-3.5 flex-none place-items-center rounded-container border", l.current ? "border-(--color-heading) bg-(--color-heading)" : "border-(--color-line)")}>
                {l.current ? <span className="size-1.5 rounded-tiny bg-(--color-surface)" /> : null}
              </span>
              <span className="flex-none text-muted">{l.icon}</span>
              <span className="min-w-0 flex-1 font-medium text-(--color-heading)">{l.title}</span>
              {l.current ? <span className="flex-none rounded-chip bg-(--color-surface-sunken) px-1.5 py-0.5 mk-ui-11 font-medium">Current</span> : null}
            </li>
          ))}
        </ul>
      </div>
      <div className="border-t border-(--color-line) px-4 pb-4 pt-3">
        <p className="font-semibold text-(--color-heading)">Ways to unlock</p>
        <p className="mt-0.5 mk-ui-12 text-muted">If this device is lost, these are how you get back in. Keep at least two.</p>
        <ul className="mt-2.5 divide-y divide-(--mk-hair) overflow-hidden rounded-control border border-(--color-line)">
          {methods.map((m) => (
            <li key={m.title} data-step className="flex items-center gap-3 px-3 py-2">
              <span className="grid size-7 flex-none place-items-center rounded-control bg-(--color-surface-sunken) text-(--color-heading)">{m.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-(--color-heading)">{m.title}</span>
                <span className="block truncate mk-ui-12 text-muted">{m.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

/* Vault: the Health tab (vault/VaultView.tsx, vault/Health.tsx) ------------------------------------------------- */

export function VaultHealthPicture() {
  const groups = [
    { title: "Found in a data breach", body: "This password is in Pwned Passwords. Change it wherever it's used.", tone: "text-coral-ink", item: "Old forum", detail: "Login · maya@example.com" },
    { title: "Used more than once", body: "The same password is on other items. If one leaks, the others go too.", tone: "text-warning", item: "Bank", detail: "Login · maya@example.com" },
  ];
  return (
    <Panel
      inner="max-w-[460px]"
      label="The Vault's Health tab, open on this device. Two items need a look: one password found in a data breach and one used more than once. Checked on this device: only the first 5 characters of a password's SHA-1 ever leave it."
    >
      <div className="flex items-center gap-2.5 border-b border-(--color-line) px-4 py-3">
        <ShieldCheck size={15} className="flex-none text-(--color-heading)" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-(--color-heading)">Vault</span>
          <span className="block mk-ui-11 text-muted">Open on this device · locks after 5 idle minutes</span>
        </span>
        <span className="mk-btn mk-btn-primary h-7 flex-none gap-1 px-2.5 mk-ui-12">
          <Lock size={12} /> Lock
        </span>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-(--color-line) px-3 py-2 mk-ui-12">
        <span className="whitespace-nowrap rounded-chip px-2 py-1 text-muted">Files &amp; Notes</span>
        <span className="whitespace-nowrap rounded-chip px-2 py-1 text-muted">Passwords &amp; Credentials</span>
        <span className="flex flex-none items-center gap-1 rounded-chip bg-(--color-surface-sunken) px-2 py-1 font-medium text-(--color-heading)">
          <HeartPulse size={12} /> Health
        </span>
      </div>
      <div className="space-y-3 px-4 pb-4 pt-3">
        <p className="mk-ui-12 text-muted">2 items need a look. Checked on this device: only the first 5 characters of a password&apos;s SHA-1 ever leave it.</p>
        {groups.map((g) => (
          <div key={g.title} data-step>
            <p className={cx("font-semibold", g.tone)}>
              {g.title} <span className="font-normal text-muted">(1)</span>
            </p>
            <p className="mb-1.5 mk-ui-12 text-muted">{g.body}</p>
            <div className="rounded-control border border-(--color-line) px-3 py-2">
              <span className="block truncate font-medium text-(--color-heading)">{g.item}</span>
              <span className="block truncate mk-ui-12 text-muted">{g.detail}</span>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* App lock: the Mac's lock cover (WebLockCover) and the iPhone's (AppLock.swift) -------------------------------- */

export function AppLockPicture() {
  return (
    <Play className="mt-7">
      <div
        role="img"
        aria-label="Folevi locked on a Mac and an iPhone. The Mac window shows Folevi is locked, Your notes stay covered until Touch ID says it's you, and an Unlock with Touch ID button. The iPhone shows Folevi is locked and Unlock with Face ID."
        className="mk-panel rounded-panel p-4 sm:p-5"
      >
        <div aria-hidden="true" className="flex items-end justify-center gap-3 mk-ui-13 text-ink">
          <div data-step className="mk-app-pop flex min-w-0 max-w-[340px] flex-1 flex-col overflow-hidden rounded-panel">
            <div className="flex h-7 flex-none items-center gap-1.5 px-3">
              <span className="size-2.5 rounded-chip bg-[#ff5f57]" />
              <span className="size-2.5 rounded-chip bg-[#febc2e]" />
              <span className="size-2.5 rounded-chip bg-[#28c840]" />
            </div>
            <div className="flex flex-col items-center px-4 pb-6 pt-3 text-center">
              <FoleviLogo height={16} title={null} className="text-(--color-heading)" />
              <span className="mt-4 grid size-10 place-items-center rounded-control bg-(--color-surface-sunken) text-(--color-heading)">
                <Lock size={18} />
              </span>
              <p className="mt-3 font-semibold text-(--color-heading)">Folevi is locked</p>
              <p className="mt-1 max-w-[30ch] mk-ui-12 text-muted">Your notes stay covered until Touch ID says it&apos;s you.</p>
              <span className="mk-btn mk-btn-primary mt-4 h-8 w-full max-w-[220px] px-3 mk-ui-12">Unlock with Touch ID</span>
            </div>
          </div>
          <div data-step className="mk-app-pop w-[112px] flex-none rounded-container p-1.5 max-sm:hidden">
            <div className="flex aspect-[9/17] flex-col items-center justify-center rounded-container bg-(--color-surface-sunken) px-2 text-center">
              <FoleviMark size={26} />
              <p className="mt-2 mk-ui-11 font-semibold text-(--color-heading)">Folevi is locked</p>
              <span className="mt-4 rounded-chip bg-(--color-heading) px-2 py-1 mk-ui-11 font-medium text-(--color-surface)">Unlock with Face ID</span>
            </div>
          </div>
        </div>
      </div>
    </Play>
  );
}

/* Crash reports: Settings › Privacy's "Crash reports" card (PrivacySection.tsx) --------------------------------- */

export function CrashReportsPicture() {
  return (
    <Panel
      inner="max-w-[460px]"
      label="The Crash reports card in Settings, Privacy, with the Send crash reports switch on. It says reports never include your notes, titles or file names."
    >
      <div className="px-4 pb-4 pt-4">
        <p className="font-semibold text-(--color-heading)">Crash reports</p>
        <p className="mt-0.5 mk-ui-12 text-muted">Kept on this device. The Mac, iPhone and iPad apps have their own switch.</p>
        <div data-step className="mt-3 flex items-center justify-between gap-4 rounded-control border border-(--color-line) px-3 py-2.5">
          <span className="min-w-0">
            <span className="block font-medium text-(--color-heading)">Send crash reports</span>
            <span className="mt-0.5 block mk-ui-12 text-muted">
              When something goes wrong, Folevi sends what broke and where, so we can fix it. Never your notes, titles or file names.
            </span>
          </span>
          <Toggle on />
        </div>
      </div>
    </Panel>
  );
}

/* Encryption in transit: the site's response headers (next.config.ts) ------------------------------------------- */

function HeaderRows({ rows }: { rows: [string, string][] }) {
  return (
    <ul className="divide-y divide-(--mk-hair) font-mono mk-ui-11">
      {rows.map(([k, v]) => (
        <li key={k + v} data-step className="px-4 py-2">
          <span className="block font-semibold text-(--color-heading)">{k}</span>
          <span className="block break-words text-muted">{v}</span>
        </li>
      ))}
    </ul>
  );
}

export function TransitPicture() {
  return (
    <Panel
      inner="max-w-[460px]"
      label="A request to folevi.com over HTTPS. Its response headers include Strict-Transport-Security with a two-year max-age, subdomains and preload, and a content policy that upgrades insecure requests."
    >
      <div className="flex items-center gap-2 border-b border-(--color-line) px-4 py-2.5">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 rounded-chip bg-(--color-surface-sunken) px-2.5 py-1.5 mk-ui-12">
          <Lock size={12} className="flex-none text-(--color-heading)" />
          <span className="truncate">https://folevi.com</span>
        </span>
      </div>
      <p className="px-4 pt-2.5 mk-ui-11 font-medium text-muted">Response headers</p>
      <HeaderRows
        rows={[
          ["strict-transport-security", "max-age=63072000; includeSubDomains; preload"],
          ["content-security-policy", "… upgrade-insecure-requests"],
        ]}
      />
    </Panel>
  );
}

/* Folevi Server: "Your own server" on the sign-in screen (server/OwnServerSignIn.tsx) ------------------------- */

export function OwnServerFormPicture() {
  return (
    <Panel
      inner="max-w-[400px]"
      label="A preview of signing in to your own server, which is coming soon. On this network lists Home NAS, found on the home network. The Server address field below holds notes.example.com, with a Continue button and Scan QR code."
    >
      <div className="px-4 pb-4 pt-4">
        <p className="font-semibold text-(--color-heading)">Your own server</p>
        <p className="mt-3 mk-ui-12 font-semibold text-(--color-heading)">On this network</p>
        <p className="mt-1.5 flex items-center gap-2.5 rounded-control bg-(--color-accent-soft) px-2.5 py-2">
          <Wifi size={14} className="flex-none text-(--color-heading)" />
          <span className="min-w-0 flex-1 font-medium text-(--color-heading)">Home NAS</span>
          <span className="mk-ui-12 text-muted">home-nas.local</span>
        </p>
        <p className="mt-3 mk-ui-12 font-medium text-(--color-heading)">Server address</p>
        <p data-step className="mt-1.5 rounded-control border border-(--color-line) bg-(--color-surface) px-3 py-2">
          notes.example.com
        </p>
        <p className="mt-1.5 mk-ui-12 text-muted">The address the person who runs it gave you, or the one on your NAS&apos;s Folevi page.</p>
        <span data-step className="mt-3 flex h-8 items-center justify-center gap-1.5 rounded-control border border-(--color-line) font-medium text-(--color-heading)">
          <ArrowRight size={14} /> Continue
        </span>
        <span className="mt-1.5 flex h-8 items-center justify-center gap-1.5 text-muted">
          <QrCode size={14} /> Scan QR code
        </span>
      </div>
    </Panel>
  );
}

/* Who can see your notes: the Share dialog's people (doc/ShareDialog.tsx) --------------------------------------- */

export function PeoplePicture() {
  const people = [
    { name: "Maya Chen", you: true, email: "maya@example.com", role: "Can edit" },
    { name: "Sam Rivera", email: "sam@example.com", role: "Can comment" },
  ];
  return (
    <Panel
      inner="max-w-[460px]"
      label="The Share dialog for a note called Trip plan. An email field with Can view and Share. People with access: Maya Chen (you), who can edit, and Sam Rivera, who can comment."
    >
      <DialogHead title="Share “Trip plan”" />
      <div className="px-4 pb-4 pt-3">
        <div className="flex flex-wrap gap-1.5">
          <span className="min-w-0 flex-1 basis-full rounded-control border border-(--color-line) px-2.5 py-1.5 text-faint sm:basis-0">name@example.com</span>
          <span className="flex-none rounded-control border border-(--color-line) px-2.5 py-1.5">Can view</span>
          <span className="mk-btn mk-btn-primary h-auto flex-none px-3 py-1.5 mk-ui-13">Share</span>
        </div>
        <p className="mt-1.5 mk-ui-12 text-muted">Anyone with an email address.</p>
        <ul className="mt-3 space-y-0.5">
          {people.map((p) => (
            <li key={p.name} data-step className="flex items-center gap-3 rounded-chip py-1.5">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate font-medium text-(--color-heading)">
                  <span className="truncate">{p.name}</span>
                  {p.you ? <span className="mk-ui-12 font-normal text-muted">(you)</span> : null}
                </span>
                <span className="block truncate mk-ui-12 text-muted">{p.email}</span>
              </span>
              <span className="flex-none mk-ui-12 text-muted">{p.role}</span>
              {p.you ? <span className="w-3.5 flex-none" /> : <Trash2 size={14} className="flex-none text-faint" />}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

/* Export: a note's Export dialog (doc/ExportDialog.tsx) ---------------------------------------------------------- */

export function ExportPicture() {
  const formats = [
    { icon: <FileText size={15} />, label: "Markdown", ext: ".md", on: true },
    { icon: <FileCode size={15} />, label: "Web page", ext: ".html" },
    { icon: <Printer size={15} />, label: "PDF", ext: ".pdf" },
  ];
  return (
    <Panel
      inner="max-w-[460px]"
      label="The Export dialog for a note called Trip plan: download a copy as Markdown, a web page or a PDF. Markdown is chosen, with Cancel and Export Markdown buttons."
    >
      <DialogHead title="Export “Trip plan”" line="Download a copy of this note. The note itself doesn't change." />
      <div className="grid grid-cols-3 gap-1.5 px-4 pt-3 sm:gap-2">
        {formats.map((f) => (
          <span
            key={f.label}
            data-step
            className={cx("flex min-w-0 flex-col items-start gap-2 rounded-control border p-2 sm:p-2.5", f.on ? "border-(--color-heading) bg-(--color-accent-soft)" : "border-(--color-line)")}
          >
            <span className={cx("grid size-7 place-items-center rounded-control", f.on ? "bg-(--color-surface) text-(--color-heading)" : "bg-(--color-surface-sunken) text-muted")}>
              {f.icon}
            </span>
            <span className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1">
              <span className="font-medium text-(--color-heading)">{f.label}</span>
              <span className="mk-ui-11 text-faint">{f.ext}</span>
            </span>
          </span>
        ))}
      </div>
      <div className="flex justify-end gap-2 px-4 pb-4 pt-4">
        <span className="mk-btn h-7 px-3 mk-ui-12">Cancel</span>
        <span className="mk-btn mk-btn-primary h-7 px-3 mk-ui-12">Export Markdown</span>
      </div>
    </Panel>
  );
}

/* This website: the content policy and framing headers (next.config.ts) ------------------------------------------ */

export function SiteHeadersPicture() {
  return (
    <Panel
      inner="max-w-[460px]"
      label="Part of folevi.com's Content Security Policy: default-src self, font-src self, object-src none and frame-ancestors none, with X-Frame-Options DENY."
    >
      <div className="flex items-center gap-2 border-b border-(--color-line) px-4 py-2.5">
        <Code2 size={14} className="flex-none text-muted" />
        <span className="truncate font-medium text-(--color-heading)">folevi.com · Response headers</span>
      </div>
      <HeaderRows
        rows={[
          ["content-security-policy", "default-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none' …"],
          ["x-frame-options", "DENY"],
          ["x-content-type-options", "nosniff"],
        ]}
      />
    </Panel>
  );
}

/* Reporting a vulnerability: a report on its way to the security address ---------------------------------------- */

export function ReportPicture() {
  return (
    <Panel inner="max-w-[460px]" label={`A new email to ${SECURITY_EMAIL}: what you found and the steps to reproduce it.`}>
      <div className="divide-y divide-(--mk-hair)">
        <p className="flex items-center gap-2 px-4 py-2.5">
          <Mail size={14} className="flex-none text-muted" />
          <span className="text-muted">To</span>
          <span className="truncate rounded-chip bg-(--color-surface-sunken) px-2 py-0.5 font-medium text-(--color-heading)">{SECURITY_EMAIL}</span>
        </p>
        <div className="space-y-2.5 px-4 pb-4 pt-3">
          {[
            ["What I found", ["92%", "70%"]],
            ["Steps to reproduce", ["84%", "88%", "52%"]],
          ].map(([title, widths]) => (
            <div key={title as string} data-step>
              <p className="font-medium text-(--color-heading)">{title as string}</p>
              <div className="mt-1.5 space-y-1.5">
                {(widths as string[]).map((w, i) => (
                  <span key={i} className="block h-1.5 rounded-tiny bg-(--color-line)" style={{ width: w }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}
