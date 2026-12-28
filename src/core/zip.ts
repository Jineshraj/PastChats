import { BlobReader, ZipReader, WARNING_DUPLICATE_FILENAME, WARNING_UNSORTED_CENTRAL_DIRECTORY,
  type FileEntry } from "@zip.js/zip.js/lib/zip-core.js";
import { ArchiveError, assetFor, basename, checkHeader, cleanPath, type Asset } from "./archive.ts";
import { parseWhatsApp, type DateChoice } from "./parsers/whatsapp.ts";

const MiB = 1024 ** 2;
export const transcriptLimit=32*MiB, messageLimit=250_000;
const limits = { entries: 10000, directory: 8*MiB, transcript: transcriptLimit, file: 128*MiB, total: 1024*MiB, ratio: 250 };
const unsafe = () => new ArchiveError("ZIP exceeds safety limits or has an invalid directory. Choose a smaller standard export.");

// Bound metadata before zip.js allocates the central directory. Reject multipart and ZIP64.
export async function preflight(file: Blob, bounds?:{bytes:number; entries:number}) {
  if (file.size > (bounds?.bytes ?? limits.total)) throw new ArchiveError(bounds
    ? "Backup exceeds 2 GiB. Choose a smaller PastChats backup."
    : "ZIP exceeds the 1 GiB limit. Choose a smaller archive.");
  if (file.size < 22) throw unsafe();
  const tail = new DataView(await file.slice(-65557).arrayBuffer());
  for (let p = tail.byteLength - 22; p >= 0; p--) {
    if (tail.getUint32(p,true) !== 0x06054b50 || p + 22 + tail.getUint16(p+20,true) !== tail.byteLength) continue;
    const count = tail.getUint16(p+10,true);
    const size = tail.getUint32(p+12,true);
    if (tail.getUint32(p+4,true) || count > (bounds?.entries ?? limits.entries) || size > limits.directory ||
        count !== tail.getUint16(p+8,true) || tail.getUint32(p+16,true) + size !== file.size - tail.byteLength + p) throw unsafe();
    return count;
  }
  throw new ArchiveError("Could not read the ZIP directory. The archive may be truncated.");
}

export async function extract(entry: FileEntry, signal: AbortSignal, onBytes?: (n: number) => void) {
  const parts: BlobPart[] = [];
  let size = 0;
  const stream = new WritableStream<Uint8Array>({
    write(chunk) {
      signal.throwIfAborted();
      size += chunk.byteLength;
      if (size > entry.uncompressedSize || size > limits.file) throw unsafe();
      parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]));
      onBytes?.(size);
    }
  });
  await entry.getData(stream, { checkCrc32:true, signal, useWebWorkers:false, useCompressionStream:true });
  if (size !== entry.uncompressedSize) throw unsafe();
  return new Blob(parts);
}

export async function inspectZip(file:Blob, signal:AbortSignal) {
  const count = await preflight(file);
  // zip.js strict mode rejects duplicate paths before we can preserve both
  // entries. Allow only the two harmless directory warnings below.
  const reader = new ZipReader(new BlobReader(file), {
    useWebWorkers:false, strictness:"balanced", filenameValidation:"strict",
    checkLocalDirectory:true, checkLocalFilename:true, checkOverlappingEntry:true, maxAppendedDataSize:0,
  });
  try {
    const entries: FileEntry[] = [];
    let total = 0, compressed = 0, seen = 0, firstOffset = Infinity;
    for await (const e of reader.getEntriesGenerator()) {
      signal.throwIfAborted();
      firstOffset = Math.min(firstOffset,e.offset);
      const path = cleanPath(e.filename);
      if (++seen > count || path.length > 1024 || !path || /^(?:\/|[a-z]:)|[\0-\x1f]/i.test(path) ||
        path.split("/").includes("..") || e.symlink || e.encrypted) throw unsafe();
      total += e.uncompressedSize;
      compressed += e.compressedSize;
      if (!Number.isSafeInteger(compressed) || compressed > file.size ||
          !Number.isSafeInteger(total) || total > limits.total || e.uncompressedSize > limits.file ||
          e.uncompressedSize > limits.ratio * Math.max(1,e.compressedSize)) throw unsafe();
      if (e.directory || /(^|\/)(__MACOSX\/|\.DS_Store$|\._)/.test(path)) continue;
      entries.push(e);
    }
    const warnings = reader.warnings ?? [];
    if (seen !== count || firstOffset !== 0 || warnings.some(w =>
      w.reason !== WARNING_DUPLICATE_FILENAME && w.reason !== WARNING_UNSORTED_CENTRAL_DIRECTORY)) throw unsafe();
    return {entries, warnings, close:()=>reader.close()};
  } catch (err) {
    await reader.close();
    signal.throwIfAborted();
    if (err instanceof ArchiveError || isStorageError(err)) throw err;
    throw new ArchiveError("ZIP verification failed. Check the archive and transcript for damage.");
  }
}

// A failed source read or a storage failure is not evidence of a bad member.
// Propagate it so that the importer rolls back the entire transaction.
function isStorageError(error: unknown) {
  return error instanceof Error && ["QuotaExceededError", "NotReadableError", "NotFoundError"].includes(error.name);
}

export type ChatZip = Awaited<ReturnType<typeof inspectZip>>;

// Both importers validate the actual bytes before advertising playback.
export async function readAsset(entry:FileEntry, a:Asset, signal:AbortSignal, onBytes:(n:number)=>void) {
  try {
    const blob = await extract(entry, signal, onBytes);
    a.state = checkHeader(a, new Uint8Array(await blob.slice(0,512).arrayBuffer()));
    return blob;
  } catch (err) {
    signal.throwIfAborted();
    if (err instanceof ArchiveError || isStorageError(err)) throw err;
    a.state = "corrupt";
    return null;
  }
}

export async function openZip(file: Blob, order: DateChoice, signal: AbortSignal, progress: (n:number)=>void) {
  return readWhatsAppZip(await inspectZip(file,signal),order,signal,progress);
}

export async function readWhatsAppZip(archive:ChatZip, order:DateChoice, signal:AbortSignal, progress:(n:number)=>void) {
  const {entries,warnings,close}=archive;
  try {
    const rank = (e: FileEntry) => /^_?chat\.txt$/i.test(basename(cleanPath(e.filename))) ? 2 :
      /whatsapp/i.test(basename(e.filename)) ? 1 : 0;
    const candidates = entries.filter(e => /\.txt$/i.test(e.filename) && e.uncompressedSize <= limits.transcript)
      .sort((a,b) => rank(b)-rank(a) || b.uncompressedSize-a.uncompressedSize);
    let tried = 0;
    for (const candidate of candidates.slice(0,32)) {
      signal.throwIfAborted();
      if ((tried += candidate.uncompressedSize) > 64*MiB) break;
      let blob;
      try {
        blob = await extract(candidate,signal);
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof ArchiveError || isStorageError(error)) throw error;
        // A damaged text attachment must not mask a valid transcript.
        // It will be checked again and reported as corrupt during save.
        continue;
      }
      let parsed;
      try {
        parsed = await parseWhatsApp(blob, order, progress, messageLimit);
      } catch (err) {
        if (err instanceof TypeError) continue;
        throw err;
      }
      if (parsed.preview.start === null && order === "auto") continue;
      if (parsed.preview.start === null && (await parseWhatsApp(blob,"auto",progress,messageLimit)).preview.start === null) continue;
      const files = entries.filter(e => e !== candidate);
      const assets = files.map((e,index) => assetFor(cleanPath(e.filename),index,e.uncompressedSize));
      const transcript = cleanPath(candidate.filename);
      if (warnings.some(w => w.reason === WARNING_DUPLICATE_FILENAME)) {
        parsed.preview.warnings.push("Duplicate file paths found. Files are kept separately and ambiguous references stay unlinked.");
      }
      if (candidates.length > 1) parsed.preview.warnings.push("Multiple text files found. Using " + transcript + ". Review the remaining files before importing.");
      return {
        ...parsed, assets, transcript, textSize: blob.size,
        close,
        read:(a:Asset,onBytes:(n:number)=>void)=>readAsset(files[a.index],a,signal,onBytes),
      };
    }
    throw new ArchiveError("No readable WhatsApp transcript found. Include a UTF-8 TXT transcript up to 32 MiB.");
  } catch (err) {
    await close();
    signal.throwIfAborted();
    if (err instanceof RangeError) throw new ArchiveError("ZIP transcript exceeds the 250,000 message limit.");
    if (err instanceof ArchiveError || isStorageError(err)) throw err;
    throw new ArchiveError("ZIP verification failed. Check the archive and transcript for damage.");
  }
}
