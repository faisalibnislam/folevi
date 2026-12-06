import { Folder, HardDrive } from "lucide-react";
import { SYNC_PLACES, SyncMark } from "../SyncMarks";
import { cx } from "../ui";

/*
 * Where the free Mac, iPhone and iPad apps keep a library with no account (components/app/LibrarySetup.tsx
 * placeOptions): iCloud Drive, Dropbox and Google Drive by their own marks, then any folder and this device.
 */
export function FreeSyncPlaces({ className, size = 22, center = false }: { className?: string; size?: number; center?: boolean }) {
  const item = "inline-flex min-h-8 items-center gap-2 mk-text-small font-medium text-(--color-heading)";
  return (
    <ul
      aria-label="Where the free apps keep your notes"
      className={cx("flex flex-wrap items-center gap-x-5 gap-y-2", center && "justify-center", className)}
    >
      {SYNC_PLACES.map((p) => (
        <li key={p.name} className={item}>
          <SyncMark name={p.name} size={size} />
          {p.label}
        </li>
      ))}
      <li className={item}>
        <Folder size={size - 2} strokeWidth={1.25} aria-hidden="true" className="text-muted" />
        Any folder
      </li>
      <li className={item}>
        <HardDrive size={size - 2} strokeWidth={1.25} aria-hidden="true" className="text-muted" />
        This device
      </li>
    </ul>
  );
}
