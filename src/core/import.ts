import type { DateChoice, Preview } from "./parsers/whatsapp.ts";
import type { ArchiveMessage, Report } from "./archive.ts";
import type { MergePlan } from "./merge.ts";

export type SavedMessage = ArchiveMessage & { conversationId: string };
export type ImportSummary = Omit<Preview, "samples" | "needsChoice"> & { report?: Report };
export type ImportRequest =
  | { type: "read"; file: File; order: DateChoice; target?:string }
  | { type: "save"; parentId: string; name: string; skip?:boolean; recover?:boolean }
  | { type: "cancel" };

export type ImportResponse =
  | { type: "preview"; preview: Preview; report: Report; merge?:MergePlan }
  | { type: "progress"; percent: number; stage: string }
  | { type: "failed"; reason: string }
  | { type: "cancelled" }
  | { type: "saved"; id: string };
