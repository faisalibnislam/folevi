import { ArrowRight, Globe, QrCode, Server, Wifi } from "lucide-react";
import { Kbd } from "../ui";

/*
 * Pictures for the newer feature pages, drawn like the others in MorePictures.tsx: replicas of the app's own
 * screens with its labels. Each is one image for assistive tech, with the details in its label.
 */

/** Spell check and prediction: a misspelled word with its suggestions, and a predicted word waiting for Tab. */
export function SpellingPicture() {
  return (
    <div
      role="img"
      aria-label="A note called Trip to Lisbon. The misspelled word recieve has a red wavy underline, and the menu under it suggests receive, relieve and reprieve, then Add to dictionary and Ignore. On the next line, after the caret, the predicted word Friday waits in gray with a Tab key beside it."
      className="mx-auto max-w-[560px] mk-ui-13"
    >
      <div aria-hidden="true" className="mk-app-pop relative rounded-panel px-6 pb-6 pt-5">
        <p className="mk-display mk-ui-13 text-(--color-heading)">Trip to Lisbon</p>
        <p className="mt-2 leading-relaxed text-ink">
          The hotel says we’ll{" "}
          <span className="underline decoration-[#e5484d] decoration-wavy decoration-[1.5px] underline-offset-[3px]">recieve</span> the keys at the front desk.
        </p>
        <div className="mt-1 w-[200px] translate-x-24 overflow-hidden rounded-panel bg-(--color-surface-raised) py-1.5 mk-ui-13 shadow-[0_0_0_1px_var(--color-line),var(--shadow-resting)] sm:translate-x-32">
          {["receive", "relieve", "reprieve"].map((word, i) => (
            <p key={word} className={i === 0 ? "mx-1.5 rounded-chip bg-(--color-accent-soft) px-2.5 py-1.5 font-semibold text-(--color-heading)" : "px-4 py-1.5 font-semibold text-(--color-heading)"}>
              {word}
            </p>
          ))}
          <div className="my-1.5 border-t border-(--color-line)" />
          <p className="px-4 py-1.5 text-ink">Add to dictionary</p>
          <p className="px-4 py-1.5 text-ink">Ignore</p>
        </div>
        <p className="mt-4 leading-relaxed text-ink">
          The tram to Belém runs every ten minutes until
          <span className="ml-px inline-block h-[1.05em] w-px translate-y-[0.15em] bg-(--color-heading)" />
          <span className="text-muted opacity-70"> Friday</span>
          <span className="ml-2 inline-flex translate-y-[-1px] align-middle">
            <Kbd>Tab</Kbd>
          </span>
        </p>
      </div>
    </div>
  );
}

/**
 * Your own server: the sign-in form as the Mac, iPhone and iPad apps draw it (components/server/OwnServerSignIn.tsx),
 * with On this network above the address field (the servers the app finds at home; the browser can't look).
 */
export function OwnServerPicture() {
  return (
    <div
      role="img"
      aria-label="The Your own server sign-in in the Folevi app. On this network lists Home NAS, found on the home network. Below it, a Server address field with notes.example.com typed in, a Continue button, and Scan QR code, which the iPhone and iPad app offers for the code on the server's Folevi page."
      className="mx-auto max-w-[440px] mk-ui-13"
    >
      <div aria-hidden="true" className="mk-app-pop rounded-panel px-5 pb-5 pt-5">
        <span className="mk-tile">
          <Server size={17} />
        </span>
        <p className="mt-3 mk-ui-13 font-semibold text-(--color-heading)">Your own server</p>
        <p className="mt-4 mk-ui-12 font-semibold text-(--color-heading)">On this network</p>
        <p className="mt-1.5 flex items-center gap-3 rounded-chip bg-(--color-accent-soft) px-2.5 py-2">
          <span className="grid size-8 flex-none place-items-center rounded-chip bg-(--color-surface) text-(--color-heading)">
            <Wifi size={15} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-(--color-heading)">Home NAS</span>
            <span className="block mk-ui-12 text-muted">home-nas.local:8460</span>
          </span>
          <ArrowRight size={15} className="flex-none text-muted" />
        </p>
        <p className="mt-4 mk-ui-12 font-medium text-(--color-heading)">Server address</p>
        <p className="mt-1.5 flex items-center gap-2 rounded-chip border border-(--color-line) bg-(--color-surface) px-3 py-2.5 text-(--color-heading)">
          <Globe size={15} className="text-muted" />
          notes.example.com
        </p>
        <p className="mt-1.5 mk-ui-12 text-muted">The address the person who runs it gave you, or the one on your NAS&rsquo;s Folevi page.</p>
        <p className="mt-4 flex items-center justify-center gap-2 rounded-chip bg-(--color-heading) py-2.5 mk-ui-13 font-medium text-(--color-surface)">
          <ArrowRight size={15} />
          Continue
        </p>
        <p className="mt-2 flex items-center justify-center gap-2 rounded-chip py-2.5 mk-ui-13 font-medium text-(--color-heading)">
          <QrCode size={15} />
          Scan QR code
        </p>
      </div>
    </div>
  );
}
