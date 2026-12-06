import {
  AudioLines,
  Blocks,
  CalendarDays,
  CheckSquare,
  Cloud,
  Columns3,
  Database,
  FileDown,
  Folder,
  Globe,
  GraduationCap,
  History,
  KeyRound,
  Laptop,
  LayoutTemplate,
  Link2,
  Lock,
  type LucideIcon,
  Mail,
  MessageSquare,
  Mic,
  MousePointer2,
  Network,
  Paintbrush,
  PenTool,
  Plug,
  Presentation,
  Repeat,
  Search,
  Server,
  Share2,
  ShieldCheck,
  Smartphone,
  SpellCheck,
  SquareSlash,
  Users,
  Waypoints,
  WifiOff,
} from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";

const ICONS: Record<string, LucideIcon> = {
  "audio-recordings": Mic,
  "audio-transcription": AudioLines,
  blocks: SquareSlash,
  "rich-blocks": Blocks,
  search: Search,
  calendar: CalendarDays,
  comments: MessageSquare,
  "version-history": History,
  "offline-notes": WifiOff,
  "notes-on-your-devices": Cloud,
  tasks: CheckSquare,
  "recurring-tasks": Repeat,
  databases: Database,
  "linked-notes": Link2,
  "foli-dna": Waypoints,
  folders: Folder,
  flowcharts: Network,
  whiteboard: PenTool,
  "note-themes": Paintbrush,
  sharing: Share2,
  "publish-to-the-web": Globe,
  "live-collaboration": MousePointer2,
  "team-workspaces": Users,
  templates: LayoutTemplate,
  "import-and-export": FileDown,
  "security-and-privacy": ShieldCheck,
  vault: KeyRound,
  "app-lock": Lock,
  "spell-check": SpellCheck,
  "self-hosting": Server,
  "split-view-and-tabs": Columns3,
  presentations: Presentation,
  "study-mode": GraduationCap,
  "connected-apps": Plug,
  "email-and-web-clipper": Mail,
  "iphone-and-ipad": Smartphone,
  mac: Laptop,
};

/** The feature's icon on its own (the site's sidebar lists a few features with it). */
export function FeatureGlyph({ slug, size = 17, className }: { slug: string; size?: number; className?: string }) {
  const Glyph = ICONS[slug];
  return slug === "ai-notes" ? <AiIcon size={size} className={className} /> : Glyph ? <Glyph size={size} aria-hidden="true" className={className} /> : null;
}

/** The feature's icon on the site's tile (the rounded square beside section titles). */
export function FeatureIcon({ slug }: { slug: string }) {
  return (
    <span className="mk-tile">
      <FeatureGlyph slug={slug} />
    </span>
  );
}
