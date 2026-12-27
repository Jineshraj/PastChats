import type { Message } from "./parsers/whatsapp.ts";

export type Selected = Pick<Message,"sequence"|"text"|"sender"|"originalTimestamp">;

export function selectedText(messages: Iterable<Selected>, names:boolean, times:boolean) {
  return Array.from(messages).sort((a,b)=>a.sequence-b.sequence).map(m=>{
    const time = times && m.originalTimestamp ? "["+m.originalTimestamp+"] " : "";
    const author = names && m.sender ? m.sender+": " : "";
    return time+author+m.text;
  }).join("\n\n");
}

// Pass only text to the native picker. Cancelling is never consent to copy.
export async function sendText(text:string, share:boolean, device:Navigator = navigator) {
  if (!text.trim()) throw new Error("No text to copy or share.");
  if (share) {
    try {
      const payload={text};
      if (typeof device.share==="function" && (!device.canShare || device.canShare(payload))) {
        // Keep the native call in the original click's user activation.
        await device.share(payload);
        return "Shared";
      }
    } catch (error) {
      // Some browsers return a plain error or a cross-realm DOMException.
      if ((error as {name?:string} | null)?.name==="AbortError") return "Cancelled";
      // A policy, unavailable target or size limit can still reject a supported payload.
    }
  }
  if (!device.clipboard?.writeText) throw new Error("Clipboard unavailable");
  await device.clipboard.writeText(text);
  return share ? "Sharing unavailable. Copied to clipboard." : "Copied to clipboard";
}
