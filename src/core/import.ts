import type { DateChoice, Preview } from "./parsers/whatsapp.ts";
import type { ArchiveMessage, Report } from "./archive.ts";

export type SavedMessage = ArchiveMessage & { conversationId: string };
export type ImportSummary = Omit<Preview, "samples" | "needsChoice"> & { report?: Report };
export type ImportRequest =
  | { type: "read"; file: File; order: DateChoice }
  | { type: "save"; parentId: string; name: string }
  | { type: "cancel" };

export type ImportResponse =
  | { type: "preview"; preview: Preview; report: Report }
  | { type: "progress"; percent: number; stage: string }
  | { type: "failed"; reason: string }
  | { type: "cancelled" }
  | { type: "saved"; id: string };
