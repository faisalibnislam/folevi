import type { ReactNode } from "react";
import { Checks } from "@/components/marketing/Checks";
import { Icon } from "@/components/marketing/icons";
import { Play } from "@/components/marketing/Play";
import { pageMetadata, JsonLd, breadcrumbLd } from "@/components/marketing/seo";
import { SECURITY_EMAIL } from "@/components/marketing/site";
import { Eyebrow, KeepHyphens, container, cx } from "@/components/marketing/ui";
import { SyncPlacesRow } from "@/components/marketing/SyncMarks";
import Link from "next/link";
import { HeaderCard, PageFrame } from "@/components/marketing/cards";
import { Float, Mark, Sticker } from "@/components/marketing/fun";
import { SyncPiece } from "@/components/marketing/pieces";
import {
  AppLockPicture,
  CrashReportsPicture,
  EncryptionPicture,
  ExportPicture,
  OwnServerFormPicture,
  PeoplePicture,
  ReportPicture,
  SiteHeadersPicture,
  TransitPicture,
  VaultHealthPicture,
} from "@/components/marketing/security/pictures";

export const metadata = pageMetadata({
  title: "Folevi security: encryption, Vault and privacy",
  description:
    "How Folevi protects your notes: end-to-end encryption, an encrypted Vault, passkeys, Face ID and Touch ID app lock, and private crash reports.",
  path: "/security",
});

const subprocessors = [
  {
    name: "Convex",
    role: "Database and backend",
    data: "Your account, workspaces, pages, tasks, uploaded files and sync operations for Folevi Cloud.",
  },
  {
    name: "Vercel",
    role: "Web hosting",
    data: "Serves folevi.com and the web app: requests, IP addresses and standard request logs.",
  },
  {
    name: "Sentry",
    role: "Crash and error reports",
    data: "Crash and error reports from the web, Mac, iPhone and iPad apps: stack traces, app and system versions and timings. Never note text, titles, file names or searches. Off with Send crash reports in Settings.",
  },
  {
    name: "Fly.io",
    role: "Hosting for Folevi Connect",
    data: "Only for Folevi Server, which is coming soon: relays a self-hosted server's email, push notifications and Foli AI requests, and the folevi.app addresses that reach it. Your notes stay on your server.",
  },
  {
    name: "Cloudflare",
    role: "DNS and network for folevi.app",
    data: "Only for Folevi Server, which is coming soon: resolves and carries traffic to a server's folevi.app address, including IP addresses and request metadata.",
  },
  {
    name: "Resend",
    role: "Email (sending and the support inbox)",
    data: "Your email address and the emails we send you (verification, security notices, invitations), and what you send to support. No open or click tracking.",
  },
  {
    name: "Google (Gemini API)",
    role: "Foli AI (AI assistant), search across your notes and speech to text",
    data: "Only when you use Foli AI or search: your request, the notes it needs, and recordings you ask to transcribe. Never while Foli AI is off.",
  },
  {
    name: "OpenAI (OpenAI API)",
    role: "Foli AI (AI assistant), for the features we route to it",
    data: "Only when you use those features: your request and the notes it needs. Never while Foli AI is off. Not used for training.",
  },
  {
    name: "Anthropic (Claude API)",
    role: "Foli AI (AI assistant), for the features we route to it",
    data: "Only when you use those features: your request and the notes it needs. Never while Foli AI is off. Not used for training.",
  },
  {
    name: "Polar",
    role: "Payments (merchant of record)",
    data: "For paid plans and credit packs: your email, billing details, what you bought and an account id. Never your notes. Card numbers go to Polar only.",
  },
];

/** One card of the page: its title, one lead line, then checkmark lines (the ids keep old /security#… links working). */
function Section({
  id,
  title,
  lead,
  items = [],
  className,
  children,
}: {
  id: string;
  title: ReactNode;
  lead: ReactNode;
  items?: ReactNode[];
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cx("mk-box scroll-mt-8 px-5 py-8 sm:p-8 lg:p-10", className)}>
      <div className="min-w-0">
        <h2 id={`${id}-title`} className="mk-text-h3">
          {title}
        </h2>
        <p className="mt-3 max-w-[60ch] mk-text-body text-muted">{lead}</p>
        <Checks items={items} className="mt-5" />
      </div>
      {children}
    </section>
  );
}

/** A two-step code arriving digit by digit, as on the sign-in screen. */
function CodePicture() {
  return (
    <Play className="mt-7">
      <div role="img" aria-label="Signing in asks for the 6-digit code from your authenticator app." className="mk-panel rounded-panel p-4 sm:p-5">
        <p className="mk-ui-13 font-medium text-muted">6-digit code</p>
        <div className="mt-2 flex gap-1.5">
          {["4", "8", "1", "9", "2", "7"].map((digit, i) => (
            <span
              key={i}
              data-step
              className="grid h-11 w-9 place-items-center rounded-control border border-(--color-line) bg-(--color-surface) font-mono mk-ui-13 text-(--color-heading)"
            >
              {digit}
            </span>
          ))}
        </div>
      </div>
    </Play>
  );
}

/** A public link as the Share dialog lists it: expiry, password, and Revoke. A sticker sits on its corner. */
function LinkPicture() {
  return (
    <Play className="relative">
      <div
        role="img"
        aria-label="A public link in the Share dialog: it expires on a set date, is password protected, and has a Revoke button."
        className="mk-panel rounded-panel p-4 sm:p-6"
      >
        <div className="mk-app-pop rounded-panel p-4 mk-ui-13">
          <p data-step className="flex items-center gap-2 font-semibold text-(--color-heading)">
            <Icon name="link" size={15} /> Public link
          </p>
          <p data-step className="mt-3 truncate rounded-chip border border-(--color-line) px-3 py-2 font-mono mk-ui-12 text-ink">
            …/s/k3Jd••••••••
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span data-step className="mk-chip gap-1.5">
              <Icon name="clock" size={13} /> Expires 12 Oct
            </span>
            <span data-step className="mk-chip gap-1.5">
              <Icon name="lock" size={13} /> Password protected
            </span>
            <span data-step className="ml-auto mk-ui-13 font-medium text-coral-ink">
              Revoke
            </span>
          </div>
        </div>
      </div>
      {/* After the picture, so the tilted picture never paints over it. */}
      <span aria-hidden="true" className="pointer-events-none absolute -top-4 right-4 z-10 sm:right-8">
        <Sticker tone="violet" rotate={6}>
          Private by default
        </Sticker>
      </span>
    </Play>
  );
}

/** A small piece of the sign-in settings, floating in the header. */
function TwoStepPiece() {
  return (
    <div className="mk-app-pop flex w-max items-center gap-2.5 rounded-panel px-3 py-2.5 mk-ui-13 text-ink">
      <Icon name="key" size={14} />
      <span className="font-medium text-(--color-heading)">Two-step verification</span>
      <span className="rounded-chip bg-(--mk-violet-soft) px-1.5 py-0.5 mk-ui-11 font-semibold text-(--mk-violet-ink)">On</span>
    </div>
  );
}

export default function SecurityPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Security", path: "/security" }])} />
      <PageFrame>
        <HeaderCard>
          <Float depth={0.14} className="right-[18%] top-[7%] max-xl:hidden [--tilt:3deg]">
            <TwoStepPiece />
          </Float>
          <Float depth={0.08} delay={800} className="right-[5%] top-[56%] max-xl:hidden [--tilt:-2deg]">
            <SyncPiece label="Encrypted on the way" />
          </Float>
          <div aria-hidden="true" className="pointer-events-none absolute right-10 top-10 z-10 hidden lg:block xl:bottom-8 xl:right-[9%] xl:top-auto">
            <Sticker tone="ink" rotate={-6}>
              No trackers here
            </Sticker>
          </div>
          <Eyebrow>Security</Eyebrow>
          <h1 className="mk-text-h1 mt-5 max-w-[15ch]">
            <Mark>Private</Mark> by default.
          </h1>
          <p className="mk-text-lead mt-5 max-w-[52ch]">What protects your account and notes today.</p>
        </HeaderCard>
        <div className={cx(container, "grid grid-cols-1 gap-(--mk-stack-gap) lg:grid-cols-2")}>
          <Section
            id="free-apps"
            title="The free apps don’t use our servers"
            lead="With no account, the Mac, iPhone and iPad apps keep your notes in your own cloud or folder. Folevi never sees them."
            items={[<>Add a passphrase to encrypt a library on your devices</>]}
          >
            <SyncPlacesRow className="mt-6" />
          </Section>
          <Section
            id="account"
            title={
              <>
                Your <Mark>account</Mark>
              </>
            }
            lead="A verified email, passkeys and an optional second step."
            items={[
              <>Passwords from known breaches are refused</>,
              <>Passkeys and authenticator codes (TOTP)</>,
              <>One-time recovery codes</>,
            ]}
          >
            <CodePicture />
          </Section>

          <Section
            id="e2ee"
            title={<KeepHyphens text="End-to-end encryption" />}
            lead="Turn it on in Settings → Privacy, on every plan. Your notes are encrypted on your device, so Folevi can’t read them."
            items={[<>Choose which features may still read your notes, or go fully encrypted</>, <>Mark any folder or note as always fully encrypted</>]}
          >
            <EncryptionPicture />
          </Section>
          <Section
            id="vault"
            title="Vault"
            lead="End-to-end encrypted passwords, files and notes."
            items={[
              <>Health flags weak, reused and breached passwords</>,
              <>Import from 1Password, Bitwarden, LastPass, Chrome, Safari or Firefox</>,
              <>Encrypted backups, an activity log and a team Vault</>,
            ]}
          >
            <VaultHealthPicture />
          </Section>

          <Section
            id="sharing"
            title={
              <>
                <Mark kind="squiggle">Sharing</Mark>
              </>
            }
            lead="Nothing is public until you make a link."
            items={[
              <>End-to-end encrypted links: the key stays in the link and never reaches us</>,
              <>Add an expiry date or a password</>,
              <>Revoke a link and it stops working at once</>,
            ]}
            className="grid items-center gap-8 lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
          >
            <LinkPicture />
          </Section>

          <Section
            id="app-lock"
            title="App lock"
            lead="Ask for Face ID or Touch ID before Folevi opens on iPhone, iPad and Mac."
            items={[<>The lock is kept on the device, never on our servers</>]}
          >
            <AppLockPicture />
          </Section>
          <Section
            id="crash-reports"
            title="Crash reports"
            lead="Sent to Sentry so we can fix what breaks."
            items={[<>Never note text, titles, file names or searches</>, <>Turn them off with Send crash reports in Settings</>]}
          >
            <CrashReportsPicture />
          </Section>

          <Section
            id="encryption"
            title="Encryption in transit and at rest"
            lead="TLS with HSTS on every connection, and encrypted storage at our hosting providers."
          >
            <TransitPicture />
          </Section>
          <Section
            id="self-hosting"
            title="Folevi Server"
            lead={
              <>
                Folevi Server, for keeping your notes on a Linux machine or Synology NAS you own, is{" "}
                <Link href="/server" className="mk-link">
                  coming soon
                </Link>
                .
              </>
            }
          >
            <OwnServerFormPicture />
          </Section>

          <Section
            id="access"
            title={
              <>
                Who can see your <Mark>notes</Mark>
              </>
            }
            lead="You, and the people you share with."
            items={[<>Admin tools have no content viewer</>, <>Sync logs never hold your text, titles or files</>]}
          >
            <PeoplePicture />
          </Section>
          <Section
            id="export"
            title="Export and deletion"
            lead="Your writing is never locked in."
            items={[<>Any page as Markdown, HTML or PDF, or everything as a ZIP</>, <>Account deletion waits 7 days, then it’s permanent</>]}
          >
            <ExportPicture />
          </Section>
          <Section
            id="web"
            title="This website"
            lead="No third-party scripts, trackers, ad pixels or remote fonts."
            items={[<>A strict Content Security Policy</>, <>Pages can’t be embedded in other sites</>]}
          >
            <SiteHeadersPicture />
          </Section>
          <Section
            id="disclosure"
            title="Reporting a vulnerability"
            lead={
              <>
                Email{" "}
                <a href={`mailto:${SECURITY_EMAIL}`} className="mk-link">
                  {SECURITY_EMAIL}
                </a>{" "}
                with what you found and how to reproduce it.
              </>
            }
            items={[<>Test only accounts you own</>, <>Don’t touch other people’s data, load-test or spam</>, <>Give us time to fix it before going public</>]}
          >
            <ReportPicture />
          </Section>

          <Section id="subprocessors" title="Subprocessors" lead="Companies that process data for us to run Folevi Cloud." className="lg:col-span-2">
            <div className="mk-prose mt-6 max-w-none">
              <div className="mk-table-card overflow-x-auto" role="region" aria-label="Subprocessors table" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Provider</th>
                      <th scope="col">Purpose</th>
                      <th scope="col">What it processes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subprocessors.map((s) => (
                      <tr key={s.name}>
                        <th scope="row" className="whitespace-nowrap font-semibold text-ink">
                          {s.name}
                        </th>
                        <td className="whitespace-nowrap">{s.role}</td>
                        <td>{s.data}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Section>
        </div>
      </PageFrame>
    </>
  );
}
