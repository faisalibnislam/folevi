import type { SVGProps } from "react";

/**
 * The marks of the places the free apps can keep a library: iCloud Drive, Dropbox and Google Drive, in each brand's
 * own colours, used only to say Folevi works with them (owner, 2026-12-02). Shapes from Simple Icons 13.21.0 (CC0,
 * simpleicons.org); Google Drive's single shape is split into its three panels so it can wear its three colours.
 */
export type SyncMarkName = "icloud" | "dropbox" | "gdrive";

export const SYNC_PLACES: ReadonlyArray<{ name: SyncMarkName; label: string }> = [
  { name: "icloud", label: "iCloud Drive" },
  { name: "dropbox", label: "Dropbox" },
  { name: "gdrive", label: "Google Drive" },
];

const ICLOUD =
  "M13.762 4.29a6.51 6.51 0 0 0-5.669 3.332 3.571 3.571 0 0 0-1.558-.36 3.571 3.571 0 0 0-3.516 3A4.918 4.918 0 0 0 0 14.796a4.918 4.918 0 0 0 4.92 4.914 4.93 4.93 0 0 0 .617-.045h14.42c2.305-.272 4.041-2.258 4.043-4.589v-.009a4.594 4.594 0 0 0-3.727-4.508 6.51 6.51 0 0 0-6.511-6.27z";
const DROPBOX =
  "M6 1.807L0 5.629l6 3.822 6.001-3.822L6 1.807zM18 1.807l-6 3.822 6 3.822 6-3.822-6-3.822zM0 13.274l6 3.822 6.001-3.822L6 9.452l-6 3.822zM18 9.452l-6 3.822 6 3.822 6-3.822-6-3.822zM6 18.371l6.001 3.822 6-3.822-6-3.822L6 18.371z";
const GDRIVE_RIGHT =
  "M12.01 1.485c-2.082 0-3.754.02-3.743.047.01.02 1.708 3.001 3.774 6.62l3.76 6.574h3.76c2.081 0 3.753-.02 3.742-.047-.005-.02-1.708-3.001-3.775-6.62l-3.76-6.574z";
const GDRIVE_LEFT =
  "M7.25 3.215a789.828 789.861 0 0 0-3.63 6.319L0 15.868l1.89 3.298 1.885 3.297 3.62-6.335 3.618-6.33-1.88-3.287C8.1 4.704 7.255 3.22 7.25 3.214z";
const GDRIVE_BOTTOM =
  "M9.509 15.868l-.203.348c-.114.198-.96 1.672-1.88 3.287a423.93 423.948 0 0 1-1.698 2.97c-.01.026 3.24.042 7.222.042h7.244l1.796-3.157c.992-1.734 1.85-3.23 1.906-3.323l.104-.167h-7.249z";

export function SyncMark({
  name,
  size = 24,
  mono = false,
  title,
  ...rest
}: { name: SyncMarkName; size?: number; /** In the text colour instead of the brand's. */ mono?: boolean; title?: string } & SVGProps<SVGSVGElement>) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    role: title ? "img" : undefined,
    "aria-hidden": title ? undefined : true,
    "aria-label": title,
    focusable: false,
    ...rest,
  } as const;
  if (name === "gdrive")
    return (
      <svg {...common}>
        <path d={GDRIVE_RIGHT} fill={mono ? "currentColor" : "#FFBA00"} />
        <path d={GDRIVE_LEFT} fill={mono ? "currentColor" : "#00AC47"} />
        <path d={GDRIVE_BOTTOM} fill={mono ? "currentColor" : "#4285F4"} />
      </svg>
    );
  return (
    <svg {...common}>
      <path d={name === "icloud" ? ICLOUD : DROPBOX} fill={mono ? "currentColor" : name === "icloud" ? "#3693F3" : "#0061FF"} />
    </svg>
  );
}

/** The three marks in a row with their names, the way a page says "syncs through your own cloud". */
export function SyncPlacesRow({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <ul className={["flex flex-wrap items-center gap-x-5 gap-y-2", className].filter(Boolean).join(" ")}>
      {SYNC_PLACES.map((p) => (
        <li key={p.name} className="inline-flex items-center gap-2 mk-text-small font-medium text-(--color-heading)">
          <SyncMark name={p.name} size={size} />
          {p.label}
        </li>
      ))}
    </ul>
  );
}
