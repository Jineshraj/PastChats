import { openTelegram, telegramEntries, type TelegramChat } from "@/core/parsers/telegram";
import { parseWhatsApp } from "@/core/parsers/whatsapp";
import { previewMerge, recordMeasurements, saveImport, saveTelegram } from "@/db/library";
import type { MergePlan } from "@/core/merge";
import { inspectZip, readWhatsAppZip, type ChatZip, transcriptLimit, messageLimit } from "@/core/zip";
import { ArchiveError, cleanPath, matchAssets, report, storageCheck, type Inventory } from "@/core/archive";
import type { ImportRequest, ImportResponse } from "@/core/import";

const send = (event: ImportResponse) => self.postMessage(event);
let last = "";
function progress(percent: number, stage = "Reading transcript") {
  if (stage + percent !== last) send({ type:"progress", percent, stage });
  last = stage + percent;
}
const controller = new AbortController();
const estimate = async (): Promise<StorageEstimate> => {
  try { return await navigator.storage.estimate(); } catch { return {}; }
};
let parsed: Awaited<ReturnType<typeof parseWhatsApp>> | undefined;
let archive:ChatZip|undefined;
let zip:Awaited<ReturnType<typeof readWhatsAppZip>>|undefined;
let telegram:Awaited<ReturnType<typeof openTelegram>>|undefined;
let chosen:TelegramChat[]|undefined;
let required=0;

async function choose(selection:number[]) {
  chosen=undefined;
  const chats=telegram!.prepare(selection,progress);
  const first=chats[0];
  const participants=new Set<string>(),warnings=new Set<string>();
  let count=0,system=0,unknown=0,start=Infinity,end=-Infinity,fileBytes=0;
  required=1024**2;
  for (const {preview:p,inventory:inv,name} of chats) {
    for (const participant of p.participants) participants.add(participant);
    for (const warning of p.warnings) warnings.add(chats.length===1?warning:name+" · "+warning);
    count+=p.count;
    system+=p.system;
    unknown+=p.unknown;
    start=Math.min(start,p.start!);
    end=Math.max(end,p.end!);
    fileBytes+=inv.fileBytes;
    required+=inv.estimated;
  }
  const available=storageCheck(required,await estimate());
  const preview={...first.preview,count,system,unknown,start,end,participants:[...participants],warnings:[...warnings],
    samples:chats.length===1?first.preview.samples:[]};
  const info=report({assets:chats.flatMap(c=>c.inventory.assets),fileBytes,estimated:required,available,transcript:first.inventory.transcript});
  chosen=chats;
  send({type:"preview",preview,report:info,telegram:{count:chats.length,name:first.name}});
}
let inventory: Inventory;
let parseTime = 0;
let merge:MergePlan | undefined;
let file:File;

self.onmessage = async ({ data }: MessageEvent<ImportRequest>) => {
  if (data.type === "cancel") {
    controller.abort();
    return;
  }
  const started = performance.now();
  try {
    if (data.type === "read") {
      parsed=undefined;
      telegram=undefined;
      chosen=undefined;
      archive=undefined;
      zip=undefined;
      file=data.file;
      if (/\.pastchats\.zip$/i.test(file.name)) throw new ArchiveError("Choose Backup & storage to restore a PastChats backup.");
      if (/\.zip$/i.test(data.file.name)) {
        progress(0, "Checking ZIP");
        archive=await inspectZip(file,controller.signal);
      }
      const results=archive ? telegramEntries(archive) : [];
      // A WhatsApp chat can itself contain a document called result.json.
      // Never fall back to saving the entire ZIP without an explicit choice.
      if (archive && !data.format && results.length && archive.entries.some(entry=>
        /(?:^|\/)(?:_?chat|whatsapp[^/]*)\.txt$/i.test(cleanPath(entry.filename)))) {
        send({type:"mixed"});
        return;
      }
      if (archive ? results.length && data.format!=="whatsapp" : /\.json$/i.test(file.name)) {
        progress(0,"Reading Telegram export");
        telegram=await openTelegram(file,controller.signal,archive);
        if (telegram.catalog.length>1) send({type:"catalog",chats:telegram.catalog});
        else await choose([0]);
        parseTime=performance.now()-started;
        return;
      }
      if (archive) {
        zip=await readWhatsAppZip(archive,data.order,controller.signal,progress);
      } else {
        if (!/\.txt$/i.test(file.name)) throw new ArchiveError("Choose a WhatsApp TXT, Telegram result.json or ZIP export.");
        if (file.size>transcriptLimit) throw new ArchiveError("TXT exceeds 32 MiB. Choose a smaller transcript.");
      }
      parsed = zip ?? await parseWhatsApp(data.file, data.order, progress,messageLimit);
      const assets = matchAssets(parsed.messages,zip?.assets ?? [],zip?.transcript);
      const fileBytes = zip?.assets.reduce((sum, a) => sum + a.size,0) ?? 0;
      const estimated = Math.ceil(fileBytes * 1.1 + (zip?.textSize ?? data.file.size)*4 +
        512 * parsed.messages.length + assets.length*2048 + 1024*1024);
      inventory = { transcript:zip?.transcript, assets, fileBytes, estimated, available:storageCheck(estimated,await estimate()) };
      merge=data.target ? await previewMerge(data.target,parsed.messages,inventory,controller.signal,progress) : undefined;
      parseTime = performance.now()-started;
      send({ type:"preview", preview:parsed.preview, report:report(inventory),merge });
    } else if (data.type==="select") {
      if (!telegram) throw new ArchiveError("Choose a Telegram export again.");
      await choose(data.selection);
      parseTime+=performance.now()-started;
    } else if (chosen) {
      const before=await estimate();
      storageCheck(required,before);
      const ids=await saveTelegram(chosen,data.name,data.parentId,file,controller.signal,progress);
      if (ids.length===1) {
        const after=await estimate();
        const delta=before.usage===undefined || after.usage===undefined ? undefined : after.usage-before.usage;
        await recordMeasurements(ids[0],Math.round(performance.now()-started+parseTime),delta).catch(()=>{});
      }
      send({type:"saved",id:ids.length===1?ids[0]:data.parentId});
    } else if (parsed) {
      const before = await estimate();
      storageCheck(inventory.estimated,before);
      const id = await saveImport(data.name, data.parentId, parsed.preview, parsed.messages,
        controller.signal, progress, inventory, zip?.read, {
          file:file.name, bytes:file.size, at:Date.now(), order:parsed.preview.order, ...(zip ? {transcript:zip.transcript} : {}),
          start:merge?.count ?? 0,received:parsed.messages.length,skipped:data.skip && merge?merge.overlap:0,recovered:0,
        },merge,data.recover);
      // Measurement is best effort. The archive is already committed at this point.
      const elapsed = Math.round(performance.now()-started+parseTime);
      const after = await estimate();
      const delta = before.usage === undefined || after.usage === undefined ? undefined : after.usage-before.usage;
      await recordMeasurements(id,elapsed,delta).catch(() => {});
      send({ type:"saved", id });
    }
  } catch (err) {
    if (controller.signal.aborted) return send({ type:"cancelled" });
    const reason = err instanceof ArchiveError ? err.message :
      data.type==="read" && err instanceof RangeError ? "Transcript exceeds the 250,000 message limit. Choose a smaller export." :
      err instanceof Error && err.name === "QuotaExceededError"
        ? "Not enough browser storage. Free some space and try again."
        : data.type === "read" ? "Could not read this file. Choose a WhatsApp TXT, Telegram result.json or a supported ZIP."
        : "Could not save this conversation. Check the destination folder and available browser storage.";
    send({ type:"failed", reason, retrySelection:data.type==="select" });
  } finally {
    if (data.type === "save") await archive?.close();
  }
};
