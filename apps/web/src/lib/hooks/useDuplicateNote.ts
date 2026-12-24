"use client";

import { useCallback } from "react";
import { useMutation } from "convex/react";
import { api } from "@/lib/convex/api";
import { useAppState } from "@/lib/app/state";

/** Duplicates a note. The server copies what it has, so the last words typed here go to it first. */
export function useDuplicateNote() {
  const { engine } = useAppState();
  const duplicate = useMutation(api.documents.duplicate);
  return useCallback(
    async (args: { documentId: string; asTemplate?: boolean }) => {
      await engine?.whenSent([args.documentId]);
      return await duplicate(args);
    },
    [engine, duplicate],
  );
}
