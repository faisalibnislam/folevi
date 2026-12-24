"use client";

import { ulid } from "@folevi/editor-schema";

// The tabs of one account share its database, and each saves the whole queue as it knows it: the last to save won, and
// a crash lost what the others had waiting. They also loaded each other's waiting changes, and went on typing into
// one the other had sent. So a tab that opens says so before it reads the queue. The ones already open stop adding to
// what's saved, keep a journal of their own from then on (engine.ts), and answer.

/** How long an opening tab waits for the others (a tab the browser froze doesn't answer). */
const ANSWER_MS = 400;

type Message = { kind: "hello" | "here"; from: string; to?: string };

export interface AccountTabs {
  /** Another tab of this account is open. */
  others: boolean;
  /** Every one of them answered: their queues are saved, and in their journals. */
  answered: boolean;
  leave(): void;
}

/** Joins the account's tabs. `onHello` runs when another opens, and is answered once it's done. */
export async function joinAccountTabs(accountKey: string, onHello: () => Promise<void>): Promise<AccountTabs> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks || typeof BroadcastChannel === "undefined") return { others: false, answered: true, leave: () => undefined };
  const me = ulid();
  const prefix = `folevi:account:${accountKey}:`;
  const channel = new BroadcastChannel(`folevi-tabs:${accountKey}`);
  const here = new Set<string>();
  let heard = () => undefined as void;
  channel.onmessage = (e: MessageEvent<Message>) => {
    const m = e.data;
    if (m.kind === "here" && m.to === me) {
      here.add(m.from);
      heard();
    } else if (m.kind === "hello" && m.from !== me) {
      void onHello()
        .catch(() => undefined)
        .then(() => {
          try {
            channel.postMessage({ kind: "here", from: me, to: m.from } satisfies Message);
          } catch {
            /* closed meanwhile */
          }
        });
    }
  };
  // Held while this tab has the account open, so the others are counted, not guessed.
  let release = () => undefined as void;
  await new Promise<void>((held) => {
    locks
      .request(prefix + me, () => {
        held();
        return new Promise<void>((done) => (release = done));
      })
      .catch(() => held());
  });
  const open = await locks.query().then(
    (q) => (q.held ?? []).filter((l) => l.name?.startsWith(prefix) && l.name !== prefix + me).length,
    () => 0,
  );
  if (open) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ANSWER_MS);
      heard = () => {
        if (here.size < open) return;
        clearTimeout(timer);
        resolve();
      };
      channel.postMessage({ kind: "hello", from: me } satisfies Message);
    });
  }
  return {
    others: open > 0,
    answered: here.size >= open,
    leave: () => {
      release();
      channel.close();
    },
  };
}
