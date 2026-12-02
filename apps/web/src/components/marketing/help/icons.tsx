import type { LucideIcon } from "lucide-react";
import {
  AppWindow,
  ArrowLeftRight,
  BookOpen,
  Boxes,
  Bug,
  CalendarCheck,
  Cloud,
  Columns3,
  Database,
  FileInput,
  FolderInput,
  FolderOpen,
  FolderTree,
  Globe,
  HardDrive,
  KeyRound,
  Keyboard,
  LifeBuoy,
  Lock,
  LockKeyhole,
  Mail,
  MonitorSmartphone,
  PanelTop,
  Plug,
  Presentation,
  RefreshCw,
  ScanFace,
  Scissors,
  Server,
  ServerCog,
  Share2,
  ShieldCheck,
  Smartphone,
  SpellCheck,
  SquareSlash,
  TerminalSquare,
  UserRoundX,
  Users,
  Webhook,
  WifiOff,
} from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { SyncMark } from "../SyncMarks";
import type { HelpSectionId } from "./types";

/*
 * An icon for every Help Center section and article (owner, 2026-12-02: "use icons for all help items"), drawn as
 * the site's other row icons are (Lucide at 1.25 px). The three sync places use their own marks, and Foli AI its
 * flower, as everywhere else on the site.
 */

const SECTION_ICONS: Record<HelpSectionId, LucideIcon | "ai"> = {
  start: BookOpen,
  writing: SquareSlash,
  organize: FolderTree,
  data: Database,
  sync: RefreshCw,
  cloud: Cloud,
  server: Server,
  sharing: Share2,
  security: ShieldCheck,
  ai: "ai",
  apps: MonitorSmartphone,
  connect: Plug,
  trouble: LifeBuoy,
};

const ARTICLE_ICONS: Record<string, LucideIcon | "ai" | "icloud" | "dropbox" | "gdrive"> = {
  "getting-started": BookOpen,
  "apps-and-local-notes": MonitorSmartphone,
  "blocks-and-slash-commands": SquareSlash,
  "writing-settings": SpellCheck,
  "present-a-note": Presentation,
  "organize-notes": FolderTree,
  "split-view": Columns3,
  databases: Database,
  "tasks-and-calendar": CalendarCheck,
  "sync-with-icloud-drive": "icloud",
  "sync-with-dropbox": "dropbox",
  "sync-with-google-drive": "gdrive",
  "sync-with-a-folder": FolderOpen,
  "this-device-only": HardDrive,
  "move-a-library": ArrowLeftRight,
  "sync-and-offline": Cloud,
  "workspaces-and-plans": Users,
  "install-server-on-linux": TerminalSquare,
  "install-server-on-synology": ServerCog,
  "your-own-server": Server,
  "sharing-and-permissions": Share2,
  "publish-to-the-web": Globe,
  vault: LockKeyhole,
  "end-to-end-encryption": Lock,
  "account-security": KeyRound,
  "app-lock": ScanFace,
  "crash-reports": Bug,
  "ai-assistant": "ai",
  "foli-ai-own-key": KeyRound,
  "mac-menu-bar-note": PanelTop,
  "keyboard-shortcuts": Keyboard,
  "import-from-apple-notes": FileInput,
  "iphone-and-ipad": Smartphone,
  "import-and-export": FolderInput,
  "connected-apps": Plug,
  "rest-api": Boxes,
  webhooks: Webhook,
  "web-clipper": Scissors,
  "email-to-folevi": Mail,
  "sync-problems": WifiOff,
  "sign-in-problems": UserRoundX,
};

function Glyph({ icon, size }: { icon: LucideIcon | "ai" | "icloud" | "dropbox" | "gdrive"; size: number }) {
  if (icon === "ai") return <AiIcon size={size} />;
  if (icon === "icloud" || icon === "dropbox" || icon === "gdrive") return <SyncMark name={icon} size={size} />;
  const Lucide = icon;
  return <Lucide size={size} strokeWidth={1.25} aria-hidden="true" />;
}

/** A section's icon in a small tile (the section cards and the side navigation). */
export function HelpSectionIcon({ id, size = 18, tile = true }: { id: HelpSectionId; size?: number; tile?: boolean }) {
  const glyph = <Glyph icon={SECTION_ICONS[id]} size={size} />;
  return tile ? (
    <span aria-hidden="true" className="mk-tile flex-none text-(--color-heading)">
      {glyph}
    </span>
  ) : (
    <span aria-hidden="true" className="inline-flex flex-none text-muted">
      {glyph}
    </span>
  );
}

/** An article's icon, inline before its name. Falls back to a plain window for an article not in the map. */
export function HelpArticleIcon({ slug, size = 16, className }: { slug: string; size?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={["inline-flex flex-none items-center justify-center", className].filter(Boolean).join(" ")}>
      <Glyph icon={ARTICLE_ICONS[slug] ?? AppWindow} size={size} />
    </span>
  );
}
