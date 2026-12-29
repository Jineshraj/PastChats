import { openMeta, isMeta, metaFormats } from "@/core/parsers/meta";
import { jsonReader, type StructuredChat, type StructuredSource } from "@/core/parsers/structured";
import type { Platform } from "@/core/platforms";
import { openTelegram, telegramEntries } from "@/core/parsers/telegram";
import { parseWhatsApp } from "@/core/parsers/whatsapp";
import { previewMerge, recordMeasurements, saveImport, saveCollection } from "@/db/library";
import { reviewFiles, spaceWithout, unlinkedFiles, type MergePlan, type UnlinkedFile } from "@/core/merge";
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
let source:StructuredSource|undefined;
let inputBytes=0;
let chosen:StructuredChat[]|undefined;
let required=0;

async function choose(selection:number[],repair=true) {
  chosen=undefined;
  if (!source) throw new ArchiveError("Choose the export again.");
  const chats=source.prepare(selection,progress,repair);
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
  const samples=chats.length===1 ? first.preview.samples :
    chats.filter(c=>c.legacy).slice(0,3).flatMap(c=>c.preview.samples.slice(0,1));
  const preview={...first.preview,count,system,unknown,start,end,participants:[...participants],warnings:[...warnings],samples};
  const info=report({assets:chats.flatMap(c=>c.inventory.assets),fileBytes,estimated:required,available,
    transcript:chats.length===1?first.inventory.transcript:chats.length+" conversations"});
  chosen=chats;
  send({type:"preview",preview,report:info,batch:{platform:source.platform,count:chats.length,name:first.name,
    reviews:chats.length>1 ? chats.map(({name,preview,inventory})=>{
      const warnings=[...preview.warnings];
      const {missing,ambiguous}=report(inventory).counts;
      if (missing) warnings.push(missing+" missing attachments");
      if (ambiguous) warnings.push(ambiguous+" ambiguous filenames");
      return {name,count:preview.count,warnings};
    }) : undefined,legacy:chats.some(c=>c.legacy)}});
}
let inventory: Inventory;
let parseTime = 0;
let merge:MergePlan | undefined;
let files:UnlinkedFile[]=[];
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
      source=undefined;
      chosen=undefined;
      archive=undefined;
      zip=undefined;
      file=data.file;
      const parts=[file,...(data.parts??[])];
      inputBytes=parts.reduce((n,f)=>n+f.size,0);
      if (parts.length>1 && parts.some(f=>!/^message_[1-9]\d*\.json$/i.test(f.name)))
        throw new ArchiveError("Only Messenger or Instagram JSON parts can be selected together. Choose one ZIP, TXT or Telegram JSON at a time.");
      if (/\.pastchats\.zip$/i.test(file.name)) throw new ArchiveError("Choose Backup & storage to restore a PastChats backup.");
      if (/\.zip$/i.test(data.file.name)) {
        progress(0, "Checking ZIP");
        archive=await inspectZip(file,controller.signal);
      }
      if (archive) {
        const formats:Platform[]=metaFormats(archive);
        if (telegramEntries(archive).length) formats.push("telegram");
        if (archive.entries.some(entry=>/(?:^|\/)(?:_?chat|whatsapp[^/]*)\.txt$/i.test(cleanPath(entry.filename)))) formats.push("whatsapp");
        if (formats.length>1 && !data.format) return send({type:"mixed",formats});
        const format=data.format ?? formats[0];
        if (format==="messenger" || format==="instagram") source=await openMeta(parts,controller.signal,format,archive,undefined,progress);
        else if (format==="telegram") source=await openTelegram(file,controller.signal,archive);
        else if (!format && archive.entries.some(e=>/(?:^|\/)(?:message_\d+\.html?|messages\/)/i.test(cleanPath(e.filename))))
          throw new ArchiveError("No supported Messenger or Instagram message_1.json found. HTML, media-only ZIPs and encrypted storage downloads are unsupported.");
      } else if (/\.json$/i.test(file.name)) {
        progress(0,"Reading JSON");
        if (inputBytes>transcriptLimit) throw new ArchiveError("JSON exceeds 32 MiB in total. Choose fewer messages.");
        const selected=data.format==="instagram" || data.format==="messenger"?data.format:undefined;
        if (parts.length>1 || /^message_\d+\.json$/i.test(file.name))
          source=await openMeta(parts,controller.signal,selected,undefined,undefined,progress);
        else {
          const data=await jsonReader()(file).catch(error=>{
            if (error instanceof ArchiveError) throw error;
            throw new ArchiveError("Invalid UTF-8 JSON. Choose Telegram result.json or Messenger or Instagram message_1.json.");
          });
          if (isMeta(data)) source=await openMeta(parts,controller.signal,selected,undefined,data,progress);
          else if (/^result\.json$/i.test(file.name) || (data && typeof data==="object" &&
            ("chats" in data || "left_chats" in data || ("name" in data && "messages" in data))))
            source=await openTelegram(file,controller.signal,undefined,data);
          else throw new ArchiveError("Unsupported JSON. Choose Telegram result.json or standard Messenger or Instagram message_1.json.");
        }
        if (!source) return send({type:"mixed",formats:["messenger","instagram"]});
      }
      if (source) {
        if (source.catalog.length>1) send({type:"catalog",platform:source.platform,chats:source.catalog});
        else await choose([0]);
        parseTime=performance.now()-started;
        return;
      }
      if (archive) {
        zip=await readWhatsAppZip(archive,data.order,controller.signal,progress);
      } else {
        if (!/\.txt$/i.test(file.name)) throw new ArchiveError("Choose WhatsApp TXT, Telegram, Messenger or Instagram JSON or a ZIP export.");
        if (file.size>transcriptLimit) throw new ArchiveError("TXT exceeds 32 MiB. Choose a smaller transcript.");
      }
      parsed = zip ?? await parseWhatsApp(data.file, data.order, progress,messageLimit);
      const assets = matchAssets(parsed.messages,zip?.assets ?? [],zip?.transcript);
      const fileBytes = zip?.assets.reduce((sum, a) => sum + a.size,0) ?? 0;
      const estimated = Math.ceil(fileBytes * 1.1 + (zip?.textSize ?? data.file.size)*4 +
        512 * parsed.messages.length + assets.length*2048 + 1024*1024);
      inventory = { transcript:zip?.transcript, assets, fileBytes, estimated };
      merge=data.target ? await previewMerge(data.target,parsed.messages,inventory,controller.signal,progress,parsed.preview,file.name) : undefined;
      files=reviewFiles(zip?.assets ?? [],parsed.messages,merge);
      // Let the user remove unlinked files before the final quota check.
      inventory.available=storageCheck(spaceWithout(estimated,files),await estimate());
      parseTime = performance.now()-started;
      send({ type:"preview", preview:{...parsed.preview,notes:parsed.notes}, report:report(inventory),merge,files });
    } else if (data.type==="select") {
      await choose(data.selection,data.repair);
      parseTime+=performance.now()-started;
    } else if (chosen && source) {
      const before=await estimate();
      storageCheck(required,before);
      const ids=await saveCollection(source.platform,chosen,data.name,data.parentId,{name:file.name,size:inputBytes},controller.signal,progress,data.emptyId);
      if (ids.length===1) {
        const after=await estimate();
        const delta=before.usage===undefined || after.usage===undefined ? undefined : after.usage-before.usage;
        await recordMeasurements(ids[0],Math.round(performance.now()-started+parseTime),delta).catch(()=>{});
        return send({type:"saved",id:ids[0]});
      }
      // Extraction can change a file's state. Count it only after the
      // entire collection transaction has committed.
      const completed={chats:ids.length,messages:0,files:0,warnings:0};
      for (const chat of chosen) {
        const {available,unsupported,missing,ambiguous,corrupt}=report(chat.inventory).counts;
        completed.messages+=chat.messages.length;
        completed.files+=available+unsupported;
        completed.warnings+=chat.preview.warnings.length+missing+ambiguous+corrupt+unsupported;
      }
      send({type:"saved",id:data.parentId,completed});
    } else if (parsed) {
      if (merge?.review?.reasons.length && !data.confirmMismatch)
        throw new ArchiveError("Review the conversations before merging.");
      const unlinked=unlinkedFiles(files,!!data.skip,!!data.recover);
      if (unlinked.length && data.unlinked!=="keep" && data.unlinked!=="exclude")
        throw new ArchiveError("Choose whether to include unlinked files.");
      if (data.unlinked==="exclude") inventory.estimated=spaceWithout(inventory.estimated,unlinked);
      const before = await estimate();
      storageCheck(inventory.estimated,before);
      const id = await saveImport(data.name, data.parentId, parsed.preview, parsed.messages,
        controller.signal, progress, inventory, zip?.read, {
          file:file.name, bytes:file.size, at:Date.now(), order:parsed.preview.order, ...(zip ? {transcript:zip.transcript} : {}),
          start:merge?.count ?? 0,received:parsed.messages.length,skipped:data.skip && merge?merge.overlap:0,recovered:0,
        },merge,data.recover,"whatsapp",data.emptyId,data.unlinked==="exclude");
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
        : data.type === "read" ? "Could not read this file. Choose WhatsApp TXT, Telegram, Messenger or Instagram JSON or a supported ZIP."
        : "Could not save this conversation. Check the destination folder and available browser storage.";
    send({ type:"failed", reason, retrySelection:data.type==="select" });
  } finally {
    if (data.type === "save") await archive?.close();
  }
};
