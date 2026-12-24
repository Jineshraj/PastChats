import { PAGE, searchIndex, type Hits, type Response, type SearchRequest } from "@/core/search";
import { searchPage } from "@/db/library";

// Conversation IDs are immutable import IDs. Cache only complete pages and
// bound both the number of short messages and the size of long transcripts.
const cache = new Map<string,Awaited<ReturnType<typeof searchPage>>>();
let units = 0;
let latest = 0;

async function read(id: string, start: number, end: number) {
  const key = id + "/" + start;
  const page = cache.get(key);
  if (page) {
    cache.delete(key);
    cache.set(key,page);
    return page;
  }
  const index = await searchPage(id,start,end);
  if (index.rows.length !== end-start) throw Error("Archive changed");
  if (cache.has(key)) return index;
  cache.set(key,index);
  units += index.units;
  while (cache.size > 96 || units > 16_000_000) {
    const first = cache.keys().next().value!;
    units -= cache.get(first)!.units;
    cache.delete(first);
  }
  return index;
}

self.onmessage = async ({ data }: MessageEvent<SearchRequest>) => {
  const { token, chats, filters, jump } = data;
  latest = token;
  const hits: Hits[] = [];
  const send = (message:Response) => self.postMessage(message);
  try {
    const total = chats.reduce((sum,c) => sum+c.count,0);
    let scanned = 0, last = performance.now();
    for (const { id, count, saved, local } of chats) {
      const matches: number[] = [];
      const marked = saved && new Set(saved);
      const pages = saved && new Set(saved.map(seq => Math.floor(seq/PAGE)));
      let earliest = Infinity;
      for (let start=0; start<count; start+=PAGE) {
        const end = Math.min(count,start+PAGE);
        scanned += end-start;
        if (pages && !pages.has(start/PAGE)) continue;
        const page = await read(id,start,end);
        if (latest !== token) return;
        for (const n of searchIndex(page,filters,marked,local)) {
          if (!jump) matches.push(n);
          else if (page.rows[n-start].time! < earliest) {
            earliest = page.rows[n-start].time!;
            matches[0] = n;
          }
        }
        if (performance.now()-last > 100) {
          send({ token, progress:Math.floor(scanned*100/total) });
          await new Promise(resolve => setTimeout(resolve,0));
          if (latest !== token) return;
          last = performance.now();
        }
      }
      if (matches.length) hits.push({ id, sequences:Uint32Array.from(matches) });
    }
    if (latest === token) send({ token,hits });
  } catch {
    if (latest === token) send({ token,error:true });
  }
};
