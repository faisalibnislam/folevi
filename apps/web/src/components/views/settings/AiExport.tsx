"use client";

import { useState } from "react";
import { useConvex } from "convex/react";
import { Download, Loader2 } from "lucide-react";
import { api } from "@/lib/convex/api";
import { allConversations, conversationsZip, exportName } from "@/lib/ai/exportAll";
import { Button } from "@/components/ui/Button";
import { errorMessage, useToast } from "@/components/ui/Toast";
import { download } from "@/components/ai/chat/ConversationActions";
import { Card } from "./Card";
import { useIphoneLook } from "@/lib/iphone";
import { ActionRow, IosSection } from "@/components/iphone/SettingsKit";

// Settings > Foli AI "Export all conversations": every conversation you keep, as Markdown files in a .zip, one
// folder per place (Personal, each workspace). The server hands them over a page at a time
// (aiChat.exportAll, which leaves out history-off conversations); the zip is made here with fflate, the
// way a note's export is (components/doc/export.ts).

export { zipEntries } from "@/lib/ai/exportAll";

export function AiExportCard() {
  const convex = useConvex();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const iphone = useIphoneLook();
  const run = async () => {
    setBusy(true);
    try {
      const files = await allConversations((cursor) => convex.query(api.aiChat.exportAll, { paginationOpts: { numItems: 10, cursor } }));
      if (!files.length) {
        toast.show("You don't have any saved conversations yet.");
        return;
      }
      download(conversationsZip(files), exportName(), "application/zip");
      toast.show(`Exported ${files.length} ${files.length === 1 ? "conversation" : "conversations"}`, { tone: "success" });
    } catch (e) {
      toast.show(errorMessage(e), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  if (iphone)
    return (
      <IosSection footer="Every conversation you keep, as Markdown files in a .zip, in a folder for Personal and each workspace. Conversations aren't kept while history is off, so those aren't included.">
        <ActionRow label="Export all conversations" busy={busy ? "Exporting…" : null} onClick={() => void run()} />
      </IosSection>
    );
  return (
    <Card title="Export" description="Download every conversation you keep as Markdown files in a .zip, in a folder for Personal and each workspace. Conversations aren't kept while history is off, so those aren't included.">
      <Button onClick={() => void run()} disabled={busy}>
        {busy ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Download size={14} aria-hidden />}
        {busy ? "Exporting…" : "Export all conversations"}
      </Button>
    </Card>
  );
}
