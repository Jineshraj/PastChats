import { midnight } from "./time.ts";
import { whatsappCaption, type ArchiveMessage } from "./archive.ts";

export const kinds = {
  text:"Text", image:"Images", video:"Videos", sticker:"Stickers", audio:"Audio",
  document:"Documents", media:"Other media", link:"Links", system:"System", unknown:"Unrecognized",
};
export type Filters = {
  query: string; sender: string; from: string; to: string; kind: keyof typeof kinds | "";
};
export const emptyFilters: Filters = { query:"", sender:"", from:"", to:"", kind:"" };
export type SearchRequest = {
  token: number;
  chats: { id: string; count: number; local?: boolean; telegramLinks?:boolean; saved?: number[] }[];
  filters: Filters;
  jump: boolean;
};
export type Hits = { id: string; sequences: Uint32Array; links?:Map<number,number> };
export type Response = { token: number; hits?: Hits[]; error?: boolean; progress?: number };

export const fold = (text: string) => text.normalize("NFC").toLowerCase();
export const day = (time: number) => new Date(time).toISOString().slice(0,10);

const bits = Object.fromEntries(Object.keys(kinds).map((kind,i) => [kind,1 << i]));
function classify(row: ArchiveMessage, whatsapp:boolean) {
  let mask=bits[row.type];
  if (row.type==="text" && row.attachments?.length) {
    const caption=whatsapp ? whatsappCaption(row.text) : row.text.trim();
    if (!caption) mask=0;
  }
  for (const a of row.attachments ?? []) mask |= bits[a.kind];
  if (row.telegram?.hasLink || /https?:\/\/[^\s<>"']/i.test(row.text)) mask |= bits.link;
  return mask;
}

// One 32-bit posting per trigram bucket. Each bit selects a block of 64
// messages. Collisions only increase candidates, never the final result set.
export const PAGE = 2048;
function bucket(s: string, i: number) {
  return (s.charCodeAt(i-2) * 961 + s.charCodeAt(i-1) * 31 + s.charCodeAt(i)) & 4095;
}
export function buildPage(messages: ArchiveMessage[],whatsapp=true) {
  return indexRows(messages.map(m=>({
    text:fold(m.text), time:m.timestamp, sender:m.sender, sequence:m.sequence, mask:classify(m,whatsapp),
  })));
}

type Row = {text:string; time:number|null; sender:string|null; sequence:number; mask:number};
function indexRows(rows:Row[]) {
  const postings = new Uint32Array(4096);
  let units = 0;
  rows.forEach(({text,sender},index) => {
    units += text.length + (sender?.length ?? 0);
    const bit = 1 << (index >>> 6);
    for (let i=2; i<text.length; i++) postings[bucket(text,i)] |= bit;
  });
  return { rows, units, postings };
}

// Store a single compact record per page. Sequence is implicit in its offset.
// Rebuild trigram buckets in memory so the stored representation stays small.
export function packPage(page:ReturnType<typeof buildPage>) {
  if (page.units>1_000_000) return;
  return JSON.stringify(page.rows.map(r=>[r.text,r.time,r.sender,r.mask]));
}
export function unpackPage(start:number,packed:string) {
  const rows: [string,number|null,string|null,number][] = JSON.parse(packed);
  return indexRows(rows.map(([text,time,sender,mask],i)=>({text,time,sender,mask,sequence:start+i})));
}

export function searchIndex(page: ReturnType<typeof buildPage>, filters: Filters, saved?: Set<number>, local=false, links?:ReadonlyMap<number,number>) {
  const { query, sender, kind, from, to } = filters;
  const start = from ? midnight(from,local) : -Infinity;
  const end = to ? midnight(to,local,true) : Infinity;
  const needle = fold(query);
  const hits: number[] = [];
  let blocks = -1;
  for (let i=2; i<needle.length && blocks; i++) blocks &= page.postings[bucket(needle,i)];
  // A Telegram text link's destination may be absent from the visible body.
  if (links?.size) blocks=-1;
  for (let base=0; blocks; blocks >>>= 1, base+=64) {
    if (!(blocks & 1)) continue;
    for (let i=base; i<Math.min(page.rows.length,base+64); i++) {
      const row = page.rows[i];
      if (saved && !saved.has(row.sequence)) continue;
      if (kind && !(row.mask & bits[kind])) continue;
      if (sender && row.sender !== sender) continue;
      if ((from || to) && (row.time === null || row.time < start || row.time >= end)) continue;
      if (!needle || row.text.includes(needle) || links?.has(row.sequence)) hits.push(row.sequence);
    }
  }
  return hits;
}

// Return original UTF-16 offsets, including for decomposed text and case
// mappings that expand. Keep combining marks and emoji families together.
export function highlights(text: string, query: string, limit = 200) {
  const value = fold(text), needle = fold(query);
  const ranges: [number,number][] = [];
  if (!needle) return ranges;
  for (let i=value.indexOf(needle); i>=0 && ranges.length<limit; i=value.indexOf(needle,i+needle.length)) {
    ranges.push([i, i+needle.length]);
  }
  if (!ranges.length || /^[\x00-\x7f]*$/.test(text)) return ranges;
  const mapped: [number,number][] = [];
  let offset = 0, current = 0, start = 0;
  const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter().segment(text) : undefined;
  if (graphemes && text===text.normalize("NFC") && text.length===value.length) {
    for (const [left,right] of ranges) {
      const first = graphemes.containing(left)!;
      const last = graphemes.containing(right-1)!;
      const end = last.index+last.segment.length;
      const previous = mapped.at(-1);
      if (previous && previous[1]>first.index) previous[1] = end;
      else mapped.push([first.index,end]);
    }
    return mapped;
  }
  const segments = graphemes ?? codePoints(text);
  for (const { index,segment } of segments) {
    const next = offset + fold(segment).length;
    while (current < ranges.length && ranges[current][0] < next) {
      if (ranges[current][0] >= offset) start = index;
      if (ranges[current][1] > next) break;
      const last = mapped.at(-1);
      if (last && last[1] > start) last[1] = index + segment.length;
      else mapped.push([start,index+segment.length]);
      current++;
    }
    if (current === ranges.length) break;
    offset = next;
  }
  return mapped;
}

function* codePoints(text: string) {
  let index = 0;
  for (const segment of text) {
    yield { index,segment };
    index += segment.length;
  }
}
