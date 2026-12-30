// A change made straight to the server (no queue behind it) that must end one way or the other. Convex sends a
// change again after a reconnect, but a connection that has gone quiet while still open is only noticed after a
// minute, and until then the promise just waits: a button would say "Uploading…" with nothing to explain it.

/** How long a change may wait for its answer. */
export const ANSWER_LIMIT_MS = 20_000;
export const NO_ANSWER = "Folevi didn't answer. Check your connection and try again.";

/** Given up waiting. `data.message` is what `errorMessage` (ui/Toast) shows. */
export class NoAnswerError extends Error {
  readonly data: { code: "no_answer"; message: string };
  constructor(message: string) {
    super(message);
    this.name = "NoAnswerError";
    this.data = { code: "no_answer", message };
  }
}

/**
 * `change`, or a NoAnswerError after `ms`. The change itself can't be taken back, so it may still go through later:
 * only for changes that are safe to make twice.
 */
export function answered<T>(change: Promise<T>, ms: number = ANSWER_LIMIT_MS, message: string = NO_ANSWER): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new NoAnswerError(message)), ms);
    change.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
