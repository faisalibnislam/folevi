"use client";

import { useMutation } from "convex/react";
import { useQuery } from "@/lib/convex/queries";
import { useEffect, useRef, useState } from "react";
import { Copy, KeyRound, Plus } from "lucide-react";
import { api } from "@/lib/convex/api";
import { useAppState } from "@/lib/app/state";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { formatRelative } from "@/lib/format";
import { Card } from "./Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useNativeDevice } from "@/lib/nativeDevice";
import { useIphoneLook } from "@/lib/iphone";
import { ActionRow, ChoiceRow, DestructiveRow, IosRow, IosSection, IosText, Subscreen, TextRow, useSettingsScreens } from "@/components/iphone/SettingsKit";
import { RowIcon } from "@/components/iphone/Grouped";
import { GlassTextButton } from "@/components/iphone/Glass";

const MAX_TOKENS = 20;

export const SCOPE_LABELS: { scope: string; label: string }[] = [
  { scope: "notes:read", label: "Search and read notes" },
  { scope: "notes:write", label: "Create notes and add to them" },
  { scope: "notes:edit", label: "Edit, organize and delete notes, and add files" },
  { scope: "notes:share", label: "Publish notes and invite people (each one waits for you)" },
  { scope: "tasks:read", label: "See tasks" },
  { scope: "tasks:write", label: "Add, change and complete tasks" },
];

const EXPIRY: { value: string; label: string }[] = [
  { value: "30", label: "In 30 days" },
  { value: "90", label: "In 90 days" },
  { value: "365", label: "In a year" },
  { value: "never", label: "Never" },
];

function describeScopes(scopes: string[]): string {
  const has = (s: string) => scopes.includes(s);
  const doesNotes = [has("notes:read") ? "reads" : null, has("notes:edit") ? "edits" : null, has("notes:write") ? (has("notes:read") || has("notes:edit") ? "adds to" : "adds") : null, has("notes:share") ? "shares" : null].filter((x) => x !== null);
  const notes = doesNotes.length ? `${doesNotes.length > 1 ? `${doesNotes.slice(0, -1).join(", ")} and ${doesNotes[doesNotes.length - 1]}` : doesNotes[0]} notes` : null;
  const tasks = has("tasks:read") ? (has("tasks:write") ? "reads and changes tasks" : "reads tasks") : has("tasks:write") ? "adds and changes tasks" : null;
  const text = [notes, tasks].filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Settings → Connected apps: personal access tokens for the REST API (convex/apiTokens.ts). */
export function ApiTokensCard() {
  const all = useQuery(api.apiTokens.list, {});
  const here = useNativeDevice();
  // The 20-token limit counts the tokens you made; the iPhone and iPad app's own (one per device) are extra.
  const tokens = all?.filter((t) => !t.deviceId);
  const revoke = useMutation(api.apiTokens.revoke);
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const now = Date.now();
  const iphone = useIphoneLook();
  const revokeToken = (t: { id: (typeof all & object)[number]["id"]; name: string }) =>
    void revoke({ tokenId: t.id }).then(
      () => {
        setConfirming(null);
        toast.show(`“${t.name}” was revoked`);
      },
      (e) => toast.show(errorMessage(e), { tone: "error" }),
    );
  if (iphone) {
    const full = tokens !== undefined && tokens.length >= MAX_TOKENS;
    return (
      <>
        <IosSection
          header="Personal access tokens"
          footer="For your own scripts and automation tools (Zapier, n8n, Make) through Folevi's REST API at /api/v1. A token works as you, only in the places and for the things you choose. Treat it like a password."
        >
          <IosRow icon={<RowIcon><KeyRound /></RowIcon>} label="Tokens" value={all === undefined ? "" : String(all.length)} screen="tokens" />
          <IosRow label="How to use the API" chevron onClick={() => window.open("https://folevi.com/help-center/rest-api", "_blank", "noopener")} />
        </IosSection>
        <Subscreen id="tokens" title="Tokens">
          <IosSection label="Your tokens">
            {all === undefined ? <IosText muted>Loading…</IosText> : null}
            {all?.length === 0 ? <IosText muted>No tokens yet</IosText> : null}
            {all?.map((t) => {
              const expired = t.expiresAt !== null && t.expiresAt <= now;
              return <IosRow key={t.id} label={t.name} description={`${t.hint}…${t.deviceId && t.deviceId === here?.id ? " · This device" : ""}${expired ? " · expired" : ""}`} screen={`tokens.${t.id}`} />;
            })}
          </IosSection>
          <IosSection footer={full ? `You can have up to ${MAX_TOKENS} tokens.` : undefined}>
            <IosRow label="New token" disabled={tokens === undefined || full} screen="tokens.new" />
          </IosSection>
        </Subscreen>
        {all?.map((t) => {
          const expired = t.expiresAt !== null && t.expiresAt <= now;
          return (
            <Subscreen key={t.id} id={`tokens.${t.id}`} title={t.name}>
              <IosSection footer={t.deviceId ? "The app's widgets, share sheet, Shortcuts and Spotlight use this one." : undefined}>
                <IosRow label="Starts with" value={<span className="font-mono">{t.hint}…</span>} />
                <IosRow label="Can" description={`${describeScopes(t.scopes)} in ${t.places.join(", ") || "no places"}`} />
                <IosRow label="Made" value={formatRelative(t.createdAt)} />
                <IosRow label="Last used" value={t.lastUsedAt ? formatRelative(t.lastUsedAt) : "Not yet"} />
                <IosRow label="Expires" value={expired ? "Expired" : t.expiresAt ? new Date(t.expiresAt).toLocaleDateString() : "Never"} />
              </IosSection>
              <IosSection>
                <DestructiveRow label="Revoke token" confirm="Revoke" message="Anything using it stops working at once." onConfirm={() => {
                  revokeToken(t);
                  history.back();
                }} />
              </IosSection>
            </Subscreen>
          );
        })}
        <IphoneNewToken />
      </>
    );
  }

  return (
    <Card
      title="Personal access tokens"
      description={
        <>
          For your own scripts and automation tools (Zapier, n8n, Make) through Folevi’s REST API at <span className="font-mono text-subheadline">/api/v1</span>. A token works as you, only in the places
          and for the things you choose. Treat it like a password.{" "}
          <a className="underline underline-offset-2" href="https://folevi.com/help-center/rest-api" target="_blank" rel="noreferrer">
            How to use the API
          </a>
        </>
      }
    >
      {all === undefined ? (
        <p className="text-subheadline text-muted">Loading…</p>
      ) : all.length === 0 ? (
        <EmptyState size="inline" icon={KeyRound} title="No tokens yet" />
      ) : (
        <ul className="divide-y divide-line/70">
          {all.map((t) => {
            const expired = t.expiresAt !== null && t.expiresAt <= now;
            return (
              <li key={t.id} aria-label={t.name} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="text-body font-semibold text-heading">
                    {t.name} <span className="ml-1 font-mono text-footnote font-normal text-muted">{t.hint}…</span>
                    {t.deviceId && t.deviceId === here?.id ? <span className="ml-2 rounded-chip bg-sunken px-1.5 py-0.5 text-footnote font-medium text-muted">This device</span> : null}
                  </p>
                  <p className="mt-0.5 text-subheadline text-ink">
                    {t.deviceId ? "The app’s widgets, share sheet, Shortcuts and Spotlight: " : ""}
                    {t.deviceId ? describeScopes(t.scopes).toLowerCase() : describeScopes(t.scopes)} in {t.places.join(", ") || "no places"}
                  </p>
                  <p className="mt-0.5 text-subheadline text-muted">
                    Made {formatRelative(t.createdAt)} · {t.lastUsedAt ? `last used ${formatRelative(t.lastUsedAt)}` : "not used yet"} ·{" "}
                    {expired ? <span className="text-danger">expired</span> : t.expiresAt ? `expires ${new Date(t.expiresAt).toLocaleDateString()}` : "never expires"}
                  </p>
                </div>
                {confirming === t.id ? (
                  <div className="flex flex-none items-center gap-2">
                    <Button onClick={() => setConfirming(null)}>
                      Keep
                    </Button>
                    <Button
                      variant="primary"
                      className="bg-danger"
                      onClick={() => revokeToken(t)}
                    >
                      Revoke
                    </Button>
                  </div>
                ) : (
                  <Button variant="quiet" className="flex-none text-danger" onClick={() => setConfirming(t.id)}>
                    Revoke…
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4">
        <Button onClick={() => setCreating(true)} disabled={tokens === undefined || tokens.length >= MAX_TOKENS} title={tokens && tokens.length >= MAX_TOKENS ? `You can have up to ${MAX_TOKENS} tokens.` : undefined}>
          <Plus size={14} aria-hidden /> New token
        </Button>
      </div>
      {creating ? <NewTokenDialog onClose={() => setCreating(false)} /> : null}
    </Card>
  );
}

function NewTokenDialog({ onClose }: { onClose: () => void }) {
  const { workspaces } = useAppState();
  const create = useMutation(api.apiTokens.create);
  const toast = useToast();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Set<string>>(new Set(["notes:read"]));
  const [personal, setPersonal] = useState(true);
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);
  const [includeShared, setIncludeShared] = useState(false);
  const [expiry, setExpiry] = useState("90");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await create({ name, scopes: [...scopes], personal, workspaceIds, includeShared, expiresInDays: expiry === "never" ? null : Number(expiry) });
      setToken(r.token);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (token) {
    return (
      <Dialog
        open
        onClose={onClose}
        title="Copy your new token"
        description="This is the only time it’s shown. Folevi keeps only a fingerprint of it, so if you lose it, revoke it and make another."
        footer={
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        }
      >
        <div className="flex gap-2">
          <input readOnly value={token} aria-label="Your new token" onFocus={(e) => e.target.select()} className="h-9 min-w-0 flex-1 ui-well rounded-chip px-3 font-mono text-subheadline" />
          <Button onClick={() => void navigator.clipboard.writeText(token).then(() => toast.show("Token copied"))}>
            <Copy size={13} aria-hidden /> Copy
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="New personal access token"
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !name.trim() || !scopes.size || (!personal && !workspaceIds.length)} onClick={() => void submit()}>
            Create token
          </Button>
        </>
      }
    >
      <label htmlFor="token-name" className="ui-caps mb-1.5 block">
        Name
      </label>
      <input id="token-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Zapier, my backup script…" className="h-control w-full ui-input px-3 text-callout outline-none" />
      <fieldset className="mt-5">
        <legend className="ui-caps mb-2">What it can do</legend>
        <div className="space-y-2">
          {SCOPE_LABELS.map((s) => (
            <Checkbox
              key={s.scope}
              checked={scopes.has(s.scope)}
              onChange={(on) => {
                const next = new Set(scopes);
                if (on) next.add(s.scope);
                else next.delete(s.scope);
                setScopes(next);
              }}
            >
              <span className="text-body text-ink">{s.label}</span>
            </Checkbox>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-5">
        <legend className="ui-caps mb-2">Where</legend>
        <div className="space-y-2">
          <Checkbox checked={personal} onChange={setPersonal}>
            <span className="text-body text-ink">Personal</span>
          </Checkbox>
          {workspaces.map((w) => (
            <Checkbox key={w.id} checked={workspaceIds.includes(w.id)} onChange={(on) => setWorkspaceIds(on ? [...workspaceIds, w.id] : workspaceIds.filter((x) => x !== w.id))}>
              <span className="text-body text-ink">{w.name}</span>
            </Checkbox>
          ))}
          <Checkbox checked={includeShared} onChange={setIncludeShared}>
            <span className="text-body text-ink">Pages other people shared with you</span>
          </Checkbox>
        </div>
      </fieldset>
      <label id="token-expiry-label" className="ui-caps mt-5 mb-1.5 block">
        Expires
      </label>
      <Select value={expiry} onChange={(e) => setExpiry(e.target.value)} aria-labelledby="token-expiry-label" className="h-control w-full ui-input px-3">
        {EXPIRY.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
      {error ? (
        <p role="alert" className="mt-3 text-subheadline text-danger">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}

/**
 * A new token in the iPhone app: a screen of its own (Name, what it can do, where, when it expires) with
 * Create in its bar; then the token itself, shown once, with Copy.
 */
function IphoneNewToken() {
  const { workspaces } = useAppState();
  const create = useMutation(api.apiTokens.create);
  const toast = useToast();
  const screens = useSettingsScreens();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Set<string>>(new Set(["notes:read"]));
  const [personal, setPersonal] = useState(true);
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);
  const [includeShared, setIncludeShared] = useState(false);
  const [expiry, setExpiry] = useState("90");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  // Leaving the screen (Back, or Done) starts the next token afresh.
  const open = Boolean(screens?.screen?.startsWith("tokens.new"));
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) {
      setName("");
      setScopes(new Set(["notes:read"]));
      setPersonal(true);
      setWorkspaceIds([]);
      setIncludeShared(false);
      setExpiry("90");
      setError(null);
      setToken(null);
    }
    wasOpen.current = open;
  }, [open]);
  const ready = !busy && name.trim() && scopes.size && (personal || workspaceIds.length);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await create({ name, scopes: [...scopes], personal, workspaceIds, includeShared, expiresInDays: expiry === "never" ? null : Number(expiry) });
      setToken(r.token);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Subscreen
      id="tokens.new"
      title={token ? "Your new token" : "New token"}
      trailing={
        token ? (
          <GlassTextButton strong onClick={() => screens?.back()}>
            Done
          </GlassTextButton>
        ) : (
          <GlassTextButton strong disabled={!ready} onClick={() => void submit()}>
            {busy ? "Creating…" : "Create"}
          </GlassTextButton>
        )
      }
    >
      {token ? (
        <IosSection footer="This is the only time it's shown. Folevi keeps only a fingerprint of it, so if you lose it, revoke it and make another.">
          <IosRow label="Token" description={<span className="select-all font-mono">{token}</span>} />
          <ActionRow label="Copy token" onClick={() => void navigator.clipboard.writeText(token).then(() => toast.show("Token copied"))} />
        </IosSection>
      ) : (
        <>
          {error ? <IosSection><IosText><span role="alert" className="text-danger">{error}</span></IosText></IosSection> : null}
          <IosSection>
            <TextRow label="Name" value={name} onChange={setName} maxLength={60} placeholder="Zapier, my backup script" />
          </IosSection>
          <IosSection header="What it can do" role="group" label="What it can do">
            {SCOPE_LABELS.map((sc) => (
              <IosRow
                key={sc.scope}
                label={sc.label}
                checked={scopes.has(sc.scope)}
                onClick={() => {
                  const next = new Set(scopes);
                  if (next.has(sc.scope)) next.delete(sc.scope);
                  else next.add(sc.scope);
                  setScopes(next);
                }}
              />
            ))}
          </IosSection>
          <IosSection header="Where" role="group" label="Where">
            <IosRow label="Personal" checked={personal} onClick={() => setPersonal(!personal)} />
            {workspaces.map((w) => (
              <IosRow key={w.id} label={w.name} checked={workspaceIds.includes(w.id)} onClick={() => setWorkspaceIds(workspaceIds.includes(w.id) ? workspaceIds.filter((x) => x !== w.id) : [...workspaceIds, w.id])} />
            ))}
            <IosRow label="Pages other people shared with you" checked={includeShared} onClick={() => setIncludeShared(!includeShared)} />
          </IosSection>
          <IosSection>
            <ChoiceRow screen="tokens.new.expiry" label="Expires" value={expiry} choices={EXPIRY} onChange={setExpiry} />
          </IosSection>
        </>
      )}
    </Subscreen>
  );
}
