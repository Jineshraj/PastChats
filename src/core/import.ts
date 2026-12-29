import type { StructuredPlatform } from "./parsers/structured.ts";
import type { Platform } from "./platforms.ts";
import type { DateChoice, Preview, TranscriptNotes } from "./parsers/whatsapp.ts";
import type { ArchiveMessage, Report } from "./archive.ts";
import type { MergePlan, UnlinkedFile } from "./merge.ts";

export type SavedMessage = ArchiveMessage & { conversationId: string };
export type ImportPreview = Preview & { notes?: TranscriptNotes };
export type ImportSummary = Omit<Preview, "samples" | "needsChoice"> & { report?: Report; roster?:string[] };
export type ChatChoice = {name:string; count:number};
export type ChatReview=ChatChoice & {warnings:string[]};
export type ImportRequest =
  | { type:"select"; selection:number[]; repair?:boolean }
  | { type: "read"; file: File; parts?:File[]; order: DateChoice; target?:string; format?:Platform }
  | { type: "save"; parentId: string; name: string; emptyId?:string; skip?:boolean; recover?:boolean;
      confirmMismatch?:boolean; unlinked?:"keep"|"exclude" }
  | { type: "cancel" };

export type ImportResponse =
  | { type:"mixed"; formats:Platform[] }
  | { type:"catalog"; platform:StructuredPlatform; chats:ChatChoice[] }
  | { type: "preview"; preview: ImportPreview; report: Report; merge?:MergePlan; files?:UnlinkedFile[]; batch?:{platform:StructuredPlatform; count:number; name:string; reviews?:ChatReview[]; legacy:boolean} }
  | { type: "progress"; percent: number; stage: string }
  | { type: "failed"; reason: string; retrySelection?:boolean }
  | { type: "cancelled" }
  | { type: "saved"; id: string; completed?:{chats:number; messages:number; files:number; warnings:number} };
