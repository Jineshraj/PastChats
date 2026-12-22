import { parseWhatsApp } from "@/core/parsers/whatsapp";
import { previewMerge, recordMeasurements, saveImport } from "@/db/library";
import type { MergePlan } from "@/core/merge";
import { openZip, transcriptLimit, messageLimit } from "@/core/zip";
import { ArchiveError, matchAssets, report, storageCheck, type Inventory } from "@/core/archive";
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
let zip: Awaited<ReturnType<typeof openZip>> | undefined;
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
      zip=undefined;
      file=data.file;
      if (/\.pastchats\.zip$/i.test(file.name)) throw new ArchiveError("Choose Backup & storage to restore a PastChats backup.");
      if (/\.zip$/i.test(data.file.name)) {
        progress(0, "Checking ZIP");
        zip = await openZip(data.file, data.order, controller.signal, progress);
      } else {
        if (!/\.txt$/i.test(file.name)) throw new ArchiveError("Only WhatsApp TXT and ZIP exports are supported.");
        if (file.size>transcriptLimit) throw new ArchiveError("TXT exceeds 32 MiB. Choose a smaller transcript.");
      }
      parsed = zip ?? await parseWhatsApp(data.file, data.order, progress,messageLimit);
      const assets = matchAssets(parsed.messages,zip?.assets ?? [],zip?.transcript);
      const fileBytes = zip?.assets.reduce((sum, a) => sum + a.size,0) ?? 0;
      if (fileBytes>=900*1024**2 || (zip?.assets.length ?? 0)>=9000)
        parsed.preview.warnings.push("This chat may exceed the 1 GiB or 10,000-entry backup limit. Keep the original export.");
      const estimated = Math.ceil(fileBytes * 1.1 + (zip?.textSize ?? data.file.size)*4 +
        512 * parsed.messages.length + assets.length*2048 + 1024*1024);
      inventory = { transcript:zip?.transcript, assets, fileBytes, estimated, available:storageCheck(estimated,await estimate()) };
      merge=data.target ? await previewMerge(data.target,parsed.messages,inventory,controller.signal,progress) : undefined;
      parseTime = performance.now()-started;
      send({ type:"preview", preview:parsed.preview, report:report(inventory),merge });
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
        : data.type === "read" ? "Could not read this file. Choose a UTF-8 transcript or a WhatsApp ZIP."
        : "Could not save this conversation. Check the destination folder and available browser storage.";
    send({ type:"failed", reason });
  } finally {
    if (data.type === "save") await zip?.close();
  }
};
