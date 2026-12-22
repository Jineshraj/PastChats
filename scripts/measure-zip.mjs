import { openAsBlob } from "node:fs";
import { openZip } from "../src/core/zip.ts";
import { matchAssets } from "../src/core/archive.ts";

const file = await openAsBlob("tests/fixtures/large.zip");
const start = performance.now();
const before = process.memoryUsage();
let peak = before.rss, heap = before.heapUsed, stored = 0;
function sample() {
  const value = process.memoryUsage();
  peak = Math.max(peak,value.rss);
  heap = Math.max(heap,value.heapUsed);
}
const zip = await openZip(file,"auto",new AbortController().signal,sample);
matchAssets(zip.messages,zip.assets,zip.transcript);
for (const a of zip.assets) {
  const blob = await zip.read(a,sample);
  if (!blob) throw Error("Unexpected corrupt attachment");
  stored += blob.size;
  sample();
}
await zip.close();
console.log({messages:zip.messages.length,files:zip.assets.length,stored,ms:Math.round(performance.now()-start),
  initialRSS:before.rss, peakRSS:peak, initialHeap:before.heapUsed, peakHeap:heap});
