"use client";
// The Vault's Activity (its log), People (team Vault) and Settings (docs/VAULT_PLAN.md §7, §9).
import { useConvex, useMutation } from "convex/react";
import { useQuery } from "@/lib/convex/queries";
import { useId, useState } from "react";
import { CheckCircle2, Download, KeyRound, LifeBuoy, Lock, Search, ShieldAlert, ShieldCheck, Timer, UserPlus, Users, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { api } from "@/lib/convex/api";
import { useAppState } from "@/lib/app/state";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { useToast, errorMessage } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/format";
import { vaultSessions } from "@/lib/vault/keys";
import { logFile, logVerdict } from "@/lib/vault/transfer";
import { eventLabel } from "./events";
import { ImportExport } from "./ImportExport";
import { bindNow, useVaultBinding } from "./useVault";
import { vaultDevice, VaultEncryptionStep } from "./VaultEncryptionStep";
import { copy } from "@/lib/e2ee/copy";
import { NewPasscode, PasscodeField } from "./PasscodeFields";
import { ROW_TILE, SettingsGroup, SettingsRow } from "./SettingsRows";

type Info = { id: string; personal: boolean; role: string; autoLockMinutes: number; custodiansNameCustodians: boolean };

function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Finding someone in the log: type a name or email, pick one of the Vault's people from the suggestions, and the
 * log shows only what they did (with the other filters). The chosen person shows in the box until it's cleared.
 */
function PersonSearch({ vaultId, value, onChange }: { vaultId: string; value: { id: string; name: string } | null; onChange: (p: { id: string; name: string } | null) => void }) {
  const people = useQuery(api.vaultPeople.list, { vaultId });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useId();
  const needle = q.trim().toLocaleLowerCase();
  const matches = (people?.people ?? []).filter((p) => !needle || p.name.toLocaleLowerCase().includes(needle) || (p.email ?? "").toLocaleLowerCase().includes(needle)).slice(0, 8);
  const pick = (p: { profileId: string; name: string }) => {
    onChange({ id: p.profileId, name: p.name });
    setQ("");
    setOpen(false);
  };
  if (value) {
    return (
      <span className="inline-flex h-control items-center gap-1.5 ui-input pl-3 pr-0 text-callout">
        <span className="max-w-48 truncate text-ink">{value.name}</span>
        <button type="button" aria-label={`Show everyone, not just ${value.name}`} title="Clear" onClick={() => onChange(null)} className="grid h-6 w-6 place-items-center rounded-tiny text-muted hover:bg-[var(--glass-hover)] hover:text-heading">
          <X size={13} aria-hidden />
        </button>
      </span>
    );
  }
  return (
    <div className="relative w-64 max-w-full">
      <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
      <input
        role="combobox"
        aria-label="Search people"
        aria-expanded={open && matches.length > 0}
        aria-controls={list}
        aria-activedescendant={open && matches[active] ? `${list}-${active}` : undefined}
        aria-autocomplete="list"
        value={q}
        placeholder="Search people"
        onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(0))}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(i + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter" && open && matches[active]) {
            e.preventDefault();
            pick(matches[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        className="h-control w-full ui-input pl-9 pr-3 text-callout"
      />
      {open && matches.length ? (
        <ul id={list} role="listbox" aria-label="People" className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-control ui-pop py-1">
          {matches.map((p, i) => (
            <li
              key={p.profileId}
              id={`${list}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-default items-center gap-2.5 px-3 py-2 ${i === active ? "bg-[var(--glass-active)]" : ""}`}
            >
              <Avatar name={p.name} url={p.avatarUrl} size={22} />
              <span className="min-w-0">
                <span className="block truncate text-subheadline font-medium text-ink">{p.name}</span>
                {p.email ? <span className="block truncate text-footnote text-muted">{p.email}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Activity({ info }: { info: Info }) {
  const [event, setEvent] = useState("");
  const [failedOnly, setFailedOnly] = useState(false);
  const [person, setPerson] = useState<{ id: string; name: string } | null>(null);
  const data = useQuery(api.vaultLog.list, { vaultId: info.id, ...(event ? { event } : {}), ...(failedOnly ? { failedOnly } : {}), ...(person ? { personId: person.id } : {}) });
  const exportPage = useMutation(api.vaultLog.exportPage);
  const [check, setCheck] = useState(false);
  const verify = useQuery(api.vaultLog.verify, check ? { vaultId: info.id } : "skip");
  const toast = useToast();

  const doExport = async (format: "csv" | "json") => {
    try {
      const file = await logFile(exportPage, info.id, format);
      save(file.name, file.text, file.mime);
    } catch (e) {
      toast.show(errorMessage(e), { tone: "error" });
    }
  };

  return (
    <section aria-label="Activity">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select aria-label="What" value={event} onChange={(e) => setEvent(e.target.value)} className="h-control ui-input px-3 text-callout">
          <option value="">Everything</option>
          <option value="vault.">Unlocking and locking</option>
          <option value="item.">Items</option>
          <option value="file.">Files</option>
          <option value="note.">Notes</option>
          <option value="person.">People</option>
          <option value="link.">Links</option>
          <option value="share.">Sharing</option>
        </Select>
        {/* Only the owner and custodians see everyone's activity, so only they can look someone up. */}
        {data?.everything && !info.personal ? <PersonSearch vaultId={info.id} value={person} onChange={setPerson} /> : null}
        <label className="flex items-center gap-2 text-subheadline text-muted">
          <Switch checked={failedOnly} onChange={setFailedOnly} label="Failures only" /> Failures only
        </label>
        <span className="mr-auto" />
        {data?.everything ? (
          <>
            <Button variant="secondary" onClick={() => setCheck(true)}>
              <CheckCircle2 size={14} aria-hidden /> Check the log
            </Button>
            <Button variant="secondary" onClick={() => void doExport("csv")}>
              <Download size={14} aria-hidden /> CSV
            </Button>
            <Button variant="secondary" onClick={() => void doExport("json")}>
              <Download size={14} aria-hidden /> Signed JSON
            </Button>
          </>
        ) : null}
      </div>
      {verify ? (
        <p className={`mb-3 rounded-chip border p-3 text-subheadline ${verify.ok ? "border-line text-success" : "border-danger/40 text-danger"}`}>
          {logVerdict(verify)}
        </p>
      ) : null}
      {!data?.everything ? <p className="mb-3 text-footnote text-muted">You see your own activity. The owner and custodians see everyone's.</p> : null}
      <ul className="divide-y divide-line overflow-hidden ui-card rounded-control">
        {(data?.entries ?? []).map((e) => (
          <li key={e.seq} className="px-4 py-2.5">
            <div className="flex flex-wrap items-baseline gap-x-2 text-subheadline">
              <span className="font-medium text-ink">{e.actorName}</span>
              <span className={e.outcome === "failed" ? "text-danger" : "text-ink"}>
                {eventLabel(e.event)}
                {e.outcome === "failed" ? ` (failed${e.reason ? `: ${e.reason.replace(/_/g, " ")}` : ""})` : ""}
              </span>
              <span className="ml-auto text-footnote text-faint">{formatDateTime(e.at)}</span>
            </div>
            <div className="text-footnote text-muted">{[e.actorRole, e.itemKind, e.device?.label, e.ip, e.source === "device" ? "reported by the device" : null].filter(Boolean).join(" · ")}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function People({ info }: { info: Info }) {
  const { workspace } = useAppState();
  const data = useQuery(api.vaultPeople.list, { vaultId: info.id });
  const members = useQuery(api.workspaces.members, workspace ? { workspaceId: workspace.id } : "skip");
  const add = useMutation(api.vaultPeople.add);
  const remove = useMutation(api.vaultPeople.remove);
  const setRole = useMutation(api.vaultPeople.setRole);
  const reviewed = useMutation(api.vaultPeople.reviewed);
  const toast = useToast();
  const [pick, setPick] = useState("");
  const run = (p: Promise<unknown>, ok: string) => void p.then(() => toast.show(ok), (e) => toast.show(errorMessage(e), { tone: "error" }));
  const inVault = new Set((data?.people ?? []).map((p) => p.profileId));
  const candidates = ((members as { members?: { profileId: string; displayName: string; role: string }[] } | undefined)?.members ?? []).filter((m) => !inVault.has(m.profileId));

  return (
    <section aria-label="People" className="space-y-4">
      {data?.onlyOneCustodian ? (
        <p className="flex items-start gap-2 rounded-chip border border-warning/40 p-3 text-subheadline text-warning">
          <ShieldAlert size={16} aria-hidden className="mt-0.5 flex-none" /> Only one person can manage this Vault. If they lose their recovery key, nobody can open it. Make someone else a custodian too.
        </p>
      ) : null}
      {data?.canAdd ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Workspace member" value={pick} onChange={(e) => setPick(e.target.value)} className="h-control min-w-[14rem] ui-input px-3 text-callout">
            <option value="">Choose a workspace member</option>
            {candidates.map((m) => (
              <option key={m.profileId} value={m.profileId}>
                {m.displayName}
              </option>
            ))}
          </Select>
          <Button variant="primary" disabled={!pick} onClick={() => (run(add({ vaultId: info.id, profileId: pick, role: "member" }), "Added. Their key arrives when you next open the Vault."), setPick(""))}>
            <UserPlus size={14} aria-hidden /> Add
          </Button>
          <Button variant="secondary" onClick={() => run(reviewed({ vaultId: info.id }), "Access reviewed")}>
            Everyone here should have access
          </Button>
        </div>
      ) : null}
      <ul className="divide-y divide-line overflow-hidden ui-card rounded-control">
        {(data?.people ?? []).map((p) => (
          <li key={p.profileId} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
            <Avatar name={p.name} url={p.avatarUrl} size={32} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-subheadline font-medium text-ink">
                {p.name}
                {p.isYou ? <span className="ml-1.5 text-footnote font-normal text-muted">(you)</span> : null}
              </span>
              <span className="block truncate text-footnote text-muted">{[p.email, p.ready ? "Can open it" : p.waiting ? "Waiting for the key" : "Hasn't set a passcode yet"].filter(Boolean).join(" · ")}</span>
            </span>
            {p.role === "owner" ? (
              <span className="text-footnote text-muted">Owner</span>
            ) : data?.canNameCustodians ? (
              <Select aria-label={`Role for ${p.name}`} value={p.role} onChange={(e) => run(setRole({ vaultId: info.id, profileId: p.profileId, role: e.target.value as "custodian" | "member" }), "Role changed")} className="h-control ui-input px-2.5 text-callout">
                <option value="custodian">Custodian</option>
                <option value="member">Member</option>
              </Select>
            ) : (
              <span className="text-footnote text-muted">{p.role === "custodian" ? "Custodian" : "Member"}</span>
            )}
            {p.role !== "owner" && (data?.canAdd || p.isYou) ? (
              <Button variant="quiet" className="text-danger" onClick={() => run(remove({ vaultId: info.id, profileId: p.profileId }), p.isYou ? "You left the Vault" : "Removed. The Vault's key changes when a custodian next opens it.")}>
                {p.isYou ? "Leave" : "Remove"}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function VaultSettings({ info }: { info: Info }) {
  const update = useMutation(api.vault.updateSettings);
  const toast = useToast();
  const run = (p: Promise<unknown>, ok: string) => void p.then(() => toast.show(ok), (e) => toast.show(errorMessage(e), { tone: "error" }));
  const manage = info.role !== "member";
  const [changing, setChanging] = useState(false);
  // Opened with the passcode alone: a new passcode or recovery key is sealed to the account's keys, so those come first.
  const convex = useConvex();
  const { profile } = useAppState();
  const encryption = useVaultBinding();
  const needsKeys = encryption === "locked" || encryption === "unlocking";
  const [keysFor, setKeysFor] = useState<"passcode" | "recovery" | null>(null);
  const newRecovery = () => void vaultSessions().newRecoveryKey(info.id).catch((e) => toast.show(errorMessage(e), { tone: "error" }));
  return (
    <section aria-label="Vault settings" className="max-w-3xl space-y-6 text-subheadline">
      {/* Where the Vault stands, and the one thing you might want right now: lock it. */}
      <div className="flex items-center gap-3 ui-card rounded-panel px-4 py-3.5">
        <span aria-hidden className={ROW_TILE}>
          <ShieldCheck size={16} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-subheadline font-semibold text-heading">
            <span aria-hidden className="size-2 flex-none rounded-tiny bg-success" />
            Open on this device
          </span>
          <span className="block text-footnote text-muted text-pretty">
            It locks itself after {info.autoLockMinutes} idle {info.autoLockMinutes === 1 ? "minute" : "minutes"}. Everything in it is encrypted on this device before it leaves it.
          </span>
        </span>
        <Button variant="primary" className="flex-none" onClick={() => void vaultSessions().lock(info.id, "manual")}>
          <Lock size={13} aria-hidden /> Lock now
        </Button>
      </div>
      {manage ? (
        <SettingsGroup title="Locking">
          <SettingsRow icon={Timer} name="Lock after" hint="How long the Vault stays open on a device when nobody is using it.">
            <Select aria-label="Lock after" value={String(info.autoLockMinutes)} onChange={(e) => run(update({ vaultId: info.id, autoLockMinutes: Number(e.target.value), client: vaultSessions().info(info.id) }), "Saved")} className="h-control ui-input px-3">
              {[1, 2, 5, 10, 15, 30].map((m) => (
                <option key={m} value={m}>
                  {m} {m === 1 ? "minute" : "minutes"}
                </option>
              ))}
            </Select>
          </SettingsRow>
        </SettingsGroup>
      ) : null}
      <SettingsGroup title="Passcode and recovery">
        <SettingsRow icon={KeyRound} name="Passcode" hint="What you type to open the Vault.">
          <Button onClick={() => (needsKeys ? setKeysFor("passcode") : setChanging(true))}>
            Change passcode…
          </Button>
        </SettingsRow>
        <SettingsRow icon={LifeBuoy} name="Recovery key" hint="Opens the Vault if you forget the passcode. A new key replaces the old one.">
          <Button onClick={() => (needsKeys ? setKeysFor("recovery") : newRecovery())}>
            Make a new key
          </Button>
        </SettingsRow>
      </SettingsGroup>
      {info.role === "owner" && !info.personal ? (
        <SettingsGroup title="People">
          <SettingsRow icon={Users} name="Custodians can name custodians" hint="Otherwise only you do. Custodians always add and remove members.">
            <Switch checked={info.custodiansNameCustodians} label="Custodians can name custodians" onChange={(on) => run(update({ vaultId: info.id, custodiansNameCustodians: on, client: vaultSessions().info(info.id) }), "Saved")} />
          </SettingsRow>
        </SettingsGroup>
      ) : null}
      <ImportExport vaultId={info.id} canExport={info.role !== "member"} />
      {changing ? <ChangePasscodeDialog vaultId={info.id} onClose={() => setChanging(false)} /> : null}
      {keysFor ? (
        <Dialog open onClose={() => setKeysFor(null)} title={copy.vaultUnlock.keysTitle(vaultDevice())}>
          <div className="space-y-4 pb-2 text-subheadline text-muted">
            <p>{copy.vaultUnlock.keysBody}</p>
            <VaultEncryptionStep
              onStart={() => undefined}
              onDone={() => {
                const what = keysFor;
                setKeysFor(null);
                bindNow(convex, profile.id);
                if (what === "passcode") setChanging(true);
                else newRecovery();
              }}
            />
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

/** Your own passcode for this Vault: the current one, then a new PIN of 6, 8 or 12 digits. */
function ChangePasscodeDialog({ vaultId, onClose }: { vaultId: string; onClose: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (!current || !next || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await vaultSessions().changePasscode(vaultId, { passcode: current }, next);
      if (r.status === "ok") {
        toast.show("Passcode changed", { tone: "success" });
        onClose();
      } else if (r.status === "locked") setError(`Too many wrong tries. Try again at ${new Date(r.until).toLocaleTimeString()}.`);
      else setError("Your current passcode isn't right.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Change passcode"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!current || !next || busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Change passcode"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <PasscodeField label="Current passcode" value={current} onChange={setCurrent} autoFocus />
        <NewPasscode onChange={setNext} label="New passcode" />
        {error ? (
          <p role="alert" className="text-footnote text-danger">
            {error}
          </p>
        ) : null}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
