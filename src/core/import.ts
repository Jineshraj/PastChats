import type { DateChoice, Preview } from "./parsers/whatsapp.ts";
import type { ArchiveMessage, Report } from "./archive.ts";
import type { MergePlan } from "./merge.ts";

export type SavedMessage = ArchiveMessage & { conversationId: string };
export type ImportSummary = Omit<Preview, "samples" | "needsChoice"> & { report?: Report };
export type ChatChoice = {name:string; count:number};
export type ImportRequest =
  | { type:"select"; selection:number[] }
  | { type: "read"; file: File; order: DateChoice; target?:string; format?:"whatsapp"|"telegram" }
  | { type: "save"; parentId: string; name: string; skip?:boolean; recover?:boolean }
  | { type: "cancel" };

export type ImportResponse =
  | { type:"mixed" }
  | { type:"catalog"; chats:ChatChoice[] }
  | { type: "preview"; preview: Preview; report: Report; merge?:MergePlan; telegram?:{count:number; name:string} }
  | { type: "progress"; percent: number; stage: string }
  | { type: "failed"; reason: string; retrySelection?:boolean }
  | { type: "cancelled" }
  | { type: "saved"; id: string };
