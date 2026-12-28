import type { Message } from "./parsers/whatsapp.ts";

export type Group = "Media" | "Audio" | "Documents" | "Links";
export type State = "available" | "unsupported" | "missing" | "ambiguous" | "corrupt";
export interface Asset {
  index: number;
  name: string;
  group: Group;
  kind: "image" | "sticker" | "video" | "audio" | "document" | "link" | "media";
  mime: string;
  size: number;
  state: State;
  references: number;
  // First source message, in the final conversation order. Absent on older imports.
  sourceSequence?: number;
}
export const styles = ["bold","italic","underline","strikethrough","code","pre","blockquote","text_link"] as const;
export type Span = {style:typeof styles[number]; start:number; end:number};
export type ArchiveMessage = Message & {
  attachments?: Asset[];
  reactions?: {actor:string; reaction:string}[];
  telegram?: {id?:number; replyTo?:number; quote?:string; spans?:Span[]; hasLink?:boolean};
};
export type Inventory = {
  assets: Asset[];
  transcript?: string;
  fileBytes: number;
  estimated: number;
  available?: number;
  elapsed?: number;
};
export type Report = Omit<Inventory, "assets"> & {
  counts: Record<State, number>;
  groups: Record<Group, number>;
  unlinked: number;
  storedBytes: number;
  storageDelta?: number;
};

export function report({ assets, ...info }: Inventory): Report {
  const result: Report = { ...info, counts: { available:0, unsupported:0, missing:0, ambiguous:0, corrupt:0 },
    groups: { Media:0, Audio:0, Documents:0, Links:0 }, unlinked:0, storedBytes:0 };
  for (const a of assets) {
    result.groups[a.group]++;
    if (a.kind === "link") continue;
    result.counts[a.state]++;
    if (!a.references) result.unlinked++;
    if (a.state === "available" || a.state === "unsupported") result.storedBytes += a.size;
  }
  return result;
}

export const bytes = (n: number) => n >= 1048576 ? (n / 1048576).toFixed(1) + " MiB" :
  n >= 1024 ? (n / 1024).toFixed(1) + " KiB" : n + " B";

export function storageCheck(required: number, estimate: StorageEstimate) {
  if (estimate.quota === undefined || estimate.usage === undefined) return;
  const available = Math.max(0, estimate.quota - estimate.usage);
  if (available < required) throw new ArchiveError("Insufficient browser storage. Allow at least " + bytes(required) + " for this import.");
  return available;
}

export class ArchiveError extends Error {}

const types: Record<string,string> = {
  jpeg:"image/jpeg", jpg:"image/jpeg", png:"image/png", webp:"image/webp", gif:"image/gif",
  mp4:"video/mp4", mov:"video/quicktime", webm:"video/webm", "3gp":"video/3gpp",
  mp3:"audio/mpeg", opus:"audio/ogg", ogg:"audio/ogg", wav:"audio/wav", m4a:"audio/mp4", aac:"audio/aac",
  txt:"text/plain", csv:"text/plain", md:"text/plain",
};
const omission = /^<?(media|image|video|audio|sticker|document|voice message) omitted>?$/i;

// An omitted marker contains no filename, even if a ZIP entry happens to
// have the same label. Retain the category supplied by WhatsApp.
export function omittedAsset(name: string, index: number): Asset | undefined {
  const label = omission.exec(name)?.[1].toLowerCase();
  if (!label) return;
  const asset = assetFor(name,index,0);
  asset.state = "missing";
  if (label === "voice message" || label === "audio") {
    asset.kind = "audio";
    asset.group = "Audio";
  } else if (label !== "document") {
    asset.group = "Media";
    asset.kind = label === "video" || label === "sticker" || label === "image" ? label : "media";
  }
  return asset;
}

export function assetFor(name: string, index: number, size: number): Asset {
  const ext = name.split(".").at(-1)!.toLowerCase();
  const mime = Object.hasOwn(types,ext) ? types[ext] : "application/octet-stream";
  const kind = mime.startsWith("image/") || /^(heic|heif|avif|bmp|tiff)$/.test(ext)
    ? ext === "webp" ? "sticker" : "image"
    : mime.startsWith("video/") || /^(avi|mkv|wmv|flv)$/.test(ext) ? "video"
    : mime.startsWith("audio/") || /^(amr|wma|flac)$/.test(ext) ? "audio" : "document";
  const group = kind === "document" ? "Documents" : kind === "audio" ? "Audio" : "Media";
  return { index, name, kind, group, size, mime, references:0, state: mime === "application/octet-stream" ? "unsupported" : "available" };
}

// Never derive a renderable type from ZIP metadata alone. No SVG, HTML or embedded viewers.
export function checkHeader(asset: Asset, data: Uint8Array) {
  if (!asset.size) return "unsupported";
  const magic = String.fromCharCode(...data.subarray(0, 32));
  let ok = false;
  switch (asset.mime) {
    case "image/jpeg": ok = magic.startsWith("\xff\xd8\xff"); break;
    case "image/png": ok = magic.startsWith("\x89PNG\r\n\x1a\n"); break;
    case "image/gif": ok = /^GIF8[79]a/.test(magic); break;
    case "image/webp": ok = magic.startsWith("RIFF") && magic.slice(8,12) === "WEBP"; break;
    case "audio/ogg": ok = magic.startsWith("OggS"); break;
    case "audio/wav": ok = magic.startsWith("RIFF") && magic.slice(8,12) === "WAVE"; break;
    case "audio/mpeg": case "audio/aac": ok = magic.startsWith("ID3") || (data[0] === 255 && data[1] >= 224); break;
    case "video/webm": ok = magic.startsWith("\x1a\x45\xdf\xa3"); break;
    case "video/mp4": case "video/3gpp": case "video/quicktime": case "audio/mp4": ok = magic.slice(4,8) === "ftyp"; break;
    case "text/plain": ok = !data.includes(0); break;
  }
  return ok ? "available" : "unsupported";
}

export const cleanPath = (s: string) => s.replace(/\\/g, "/").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,"").trim().normalize("NFC");
export const basename = (s: string) => s.split("/").at(-1)!;

const bareMediaName=/^(?:IMG|VID|PTT|AUD|STK|DOC)-\d+-WA\d+\.\w+$/i;
// Only standalone export markers can suppress text. Prose with a marker
// fragment (or a suffix without a plausible filename) stays in the caption.
function marker(line:string) {
  const value=cleanPath(line);
  if (omission.test(value) || bareMediaName.test(value)) return value;
  if (value.length>1050) return;
  const name=(/^<attached:\s*([^<>]+)>$/i.exec(value) ??
    /^([^<>]+?)\s*\(file attached\)$/i.exec(value))?.[1].trim();
  if (name && name.length<=1024 && !name.includes(":") && /[^/.\s]\.[\p{L}\p{N}]{1,16}$/u.test(name)) return name;
}

export function whatsappCaption(text:string) {
  return text.replace(/[^\r\n]+/g,line=>marker(line) ? "" : line).trim();
}

function* markers(text:string) {
  for (const [line] of text.matchAll(/[^\r\n]+/g)) {
    const name=marker(line);
    if (name) yield name;
  }
}

function trimLink(value:string) {
  const pairs:Record<string,string>={")":"(","]":"[","}":"{"};
  const balance:Record<string,number>={};
  for (const [close,open] of Object.entries(pairs)) {
    let count=0;
    for (const ch of value) count+=Number(ch===close)-Number(ch===open);
    balance[close]=count;
  }
  let end=value.length;
  while (end) {
    const ch=value[end-1];
    if (balance[ch]>0) balance[ch]--;
    else if (!/[.,!?;:]/.test(ch)) break;
    end--;
  }
  return value.slice(0,end);
}

export function* linkNames(text:string, checkLimit?:()=>void) {
  for (const link of text.matchAll(/https?:\/\/[^\s<>"']+/giu)) {
    checkLimit?.();
    if (link[0].length > 8192) continue;
    const value=trimLink(link[0]);
    if (/^https?:\/\/./i.test(value)) yield value;
  }
}

export function addLinks(text:string, assets:Asset[], checkLimit:()=>void, sourceSequence:number) {
  for (const name of linkNames(text,checkLimit)) {
    assets.push({ index: assets.length, kind: "link", group:"Links", references:1, sourceSequence,
      name, mime:"", state:"available", size:0 });
  }
}

export function matchAssets(messages: ArchiveMessage[], files: Asset[], transcript?: string) {
  const assets = [...files];
  const lookup = new Map<string, Asset[]>();
  function index(key: string, a: Asset) {
    const list = lookup.get(key) ?? [];
    list.push(a);
    lookup.set(key,list);
  }
  for (const a of files) {
    const path = cleanPath(a.name);
    index("path:" + path, a);
    index("fold:" + path.toLowerCase(), a);
    index("base:" + basename(path).toLowerCase(), a);
  }
  const dir = transcript?.slice(0, transcript.lastIndexOf("/") + 1) ?? "";
  let references = 0;
  function checkLimit() {
    if (++references > 250_000) throw new ArchiveError("More than 250,000 attachments and links. Choose a smaller export.");
  }
  for (const m of messages) {
    for (const name of markers(m.text)) {
      checkLimit();
      const found = lookup.get("path:" + dir + name) ?? lookup.get("path:" + name)
        ?? lookup.get("fold:" + (dir + name).toLowerCase()) ?? lookup.get("fold:" + name.toLowerCase())
        ?? (!name.includes("/") ? lookup.get("base:" + name.toLowerCase()) : undefined);
      let a = omittedAsset(name,assets.length);
      if (a) assets.push(a);
      else if (found?.length === 1) a = found[0];
      else {
        a = assetFor(name, assets.length, 0);
        a.state = found ? "ambiguous" : "missing";
        assets.push(a);
      }
      a.references++;
      (m.attachments ??= []).push(a);
    }
    addLinks(m.text,assets,checkLimit,m.sequence);
  }
  return assets;
}
