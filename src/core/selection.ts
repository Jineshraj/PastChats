import type { Message } from "./parsers/whatsapp.ts";
import type { Platform } from "./platforms.ts";
import { localStamp } from "./time.ts";

export type Selected = Pick<Message,"sequence"|"text"|"sender"|"originalTimestamp"|"timestamp"> & { platform:Platform };

// WhatsApp and Telegram calendar fields are stored as UTC components to
// preserve the exported wall clock. Only label a zone when one is known.
const wallTime=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"medium",timeZone:"UTC"});
const minutes=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"});
export function messageStamp({timestamp,platform,originalTimestamp}:Pick<Selected,"timestamp"|"platform"|"originalTimestamp">) {
  if (timestamp===null || !Number.isFinite(timestamp) || Math.abs(timestamp)>8.64e15) return "";
  if (platform==="instagram") return localStamp(timestamp);
  if (platform==="whatsapp") return (timestamp%60000 ? wallTime : minutes).format(timestamp);
  const stamp=wallTime.format(timestamp);
  if (platform==="messenger") return stamp+" UTC";
  // Telegram may fall back to Unix seconds even when a malformed date
  // survives in the original field. Trust a suffix only for a matching clock.
  if (!originalTimestamp.startsWith(new Date(timestamp).toISOString().slice(0,19))) return stamp+" UTC";
  const zone=originalTimestamp.slice(19,29).match(/^(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)$/)?.[1];
  return zone ? stamp+" UTC"+(zone==="Z"?"":zone) : stamp;
}

export function selectedText(messages: Iterable<Selected>, names:boolean, times:boolean) {
  return Array.from(messages).sort((a,b)=>a.sequence-b.sequence).map(m=>{
    const stamp = times && messageStamp(m);
    const time = stamp ? "["+stamp+"] " : "";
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
