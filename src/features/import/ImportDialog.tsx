import { useEffect, useRef, useState } from "react";
import { FileText, LockKeyhole, TriangleAlert, Upload, X } from "lucide-react";
import { pathTo, type Item } from "@/core/library";
import { displayDate, type Preview, type DateChoice } from "@/core/parsers/whatsapp";
import { ChatPicker } from "./ChatPicker";
import type { ChatChoice, ImportRequest, ImportResponse } from "@/core/import";
import type { MergePlan } from "@/core/merge";
import { bytes, type Report } from "@/core/archive";

type Props = { items: Item[]; destination: string; close: () => void; done: (id: string) => void };
const orders = { auto: "Detect automatically", DMY: "Day / Month / Year", MDY: "Month / Day / Year", YMD: "Year / Month / Day" };

function PreviewDetails({ preview: p }: { preview: Preview }) {
  const [limit,setLimit]=useState(100);
  return <div className="import-results grid gap-3">
    <div className="stats">
      <div><span>Messages</span><strong>{p.count.toLocaleString()}</strong></div>
      <div><span>Participants</span><strong>{p.participants.length}</strong></div>
      <div><span>Date range</span><strong>{p.start !== null && p.end !== null
        ? displayDate.formatRange(p.start, p.end) : "Unavailable"}</strong></div>
    </div>
    {p.warnings.length > 0 && <div className="import-warnings" role="status">
      {p.warnings.map(w => <p key={w}><TriangleAlert/>{w}</p>)}
    </div>}
    <details><summary>{p.samples.length?"Preview messages and participants":"Participants and import details"}</summary>
    <p>{p.system} system · {p.unknown} unrecognized · {orders[p.order]}</p>
    {!!p.participants.length && <details><summary>Participants · {p.participants.slice(0, 4).join(", ")}{p.participants.length > 4 && "…"}</summary>
      <div className="max-h-28 overflow-auto py-2">{p.participants.slice(0,limit).map(name => <div key={name} dir="auto">{name}</div>)}
        {p.participants.length>limit && <button type="button" className="btn" onClick={()=>setLimit(limit+100)}>Show more</button>}
      </div>
    </details>}
    {!!p.samples.length && <div className="samples">
      {p.samples.map((m,i) => <div key={i}>
        <span>{m.timestamp === null ? "Unrecognized" : m.originalTimestamp}</span>
        <p dir="auto"><strong>{m.sender || (m.timestamp === null ? "" : "System")} </strong>{m.text}</p>
      </div>)}
    </div>}
    </details>
  </div>;
}

export function ImportDialog({ items, destination, close, done }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [file, setFile] = useState<File>();
  const [order, setOrder] = useState<DateChoice>("auto");
  const [title, setTitle] = useState("");
  const [catalog,setCatalog]=useState<ChatChoice[]>();
  const [selection,setSelection]=useState(new Set<number>());
  const [telegramCount,setTelegramCount]=useState(0);
  const [mixed,setMixed]=useState(false);
  const [format,setFormat]=useState<"whatsapp"|"telegram">();
  const telegram=!!catalog || telegramCount>0;
  const platform=telegram?"telegram":"whatsapp";
  const folders=items.filter(i=>i.kind!=="conversation" && i.platform===platform);
  const [location,setFolder]=useState(destination);
  const folder=folders.some(f=>f.id===location)?location:platform;
  const [preview, setPreview] = useState<Preview>();
  const [target,setTarget]=useState("");
  const [merge,setMerge]=useState<MergePlan>();
  const [skip,setSkip]=useState(false);
  const [recover,setRecover]=useState(false);
  const chats=items.filter(i=>i.kind==="conversation" && i.platform==="whatsapp");
  const [report, setReport] = useState<Report>();
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState<"idle" | "reading" | "saving" | "cancelling">("idle");
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState("");
  const saving = status === "saving" || status === "cancelling";

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => { worker.current?.terminate(); el.close(); };
  }, []);

  function fail(reason: string) {
    setCatalog(undefined);
    setError(reason);
    setStatus("idle");
    setPreview(undefined);
    setReport(undefined);
    worker.current?.terminate();
    worker.current = null;
  }

  function read(input: File, choice: DateChoice, id:string, selectedFormat?:"telegram"|"whatsapp") {
    worker.current?.terminate();
    setMixed(false);
    setFormat(selectedFormat);
    setTelegramCount(0);
    setCatalog(undefined);
    setSelection(new Set());
    setMerge(undefined);
    setSkip(false);
    setRecover(false);
    setOrder(choice);
    setFile(input);
    setPreview(undefined);
    setReport(undefined);
    setError("");
    setPercent(0);
    setStage("Opening file");
    if (!/\.(txt|zip|json)$/i.test(input.name) || !input.size) return fail("Choose a WhatsApp TXT, Telegram result.json or ZIP export.");
    setStatus("reading");
    const unavailable = () => fail("Import worker unavailable. Reopen the library and try again.");
    try {
      const w = new Worker("/app/import-worker.js");
      worker.current = w;
      w.onerror = w.onmessageerror = unavailable;
      w.onmessage = ({ data }: MessageEvent<ImportResponse>) => {
        if (worker.current !== w) return;
        switch (data.type) {
          case "progress": setStage(data.stage); return setPercent(data.percent);
          case "mixed": setMixed(true); setStatus("idle"); return;
          case "catalog": setCatalog(data.chats); setStatus("idle"); return;
          case "preview":
            if (data.telegram) {
              setTelegramCount(data.telegram.count);
              setTitle(data.telegram.name);
              setTarget("");
            }
            setReport(data.report); setPreview(data.preview); setMerge(data.merge); setStatus("idle"); return;
          case "cancelled": return close();
          case "failed":
            if (data.retrySelection) { setError(data.reason); setStatus("idle"); return; }
            return fail(data.reason);
          case "saved": return done(data.id);
        }
      };
      w.postMessage({ type: "read", file: input, order: choice, target:id, format:selectedFormat } satisfies ImportRequest);
    } catch { unavailable(); }
  }

  function cancel() {
    if (!saving) return close();
    setStatus("cancelling");
    worker.current?.postMessage({ type: "cancel" } satisfies ImportRequest);
  }
  const picking=catalog && !preview;
  const ready = preview && !preview.needsChoice && preview.start !== null &&
    (target ? merge?.id===target && chats.some(c=>c.id===target) : title.trim() && folders.some(f => f.id === folder)) && !saving;

  return <dialog className="import-dialog" ref={dialog} aria-labelledby="import-title" onCancel={e => { e.preventDefault(); cancel(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (picking && selection.size && status==="idle") {
        setError("");
        setStatus("reading");
        setStage("Preparing preview");
        setPercent(0);
        worker.current?.postMessage({type:"select",selection:[...selection].sort((a,b)=>a-b)} satisfies ImportRequest);
        return;
      }
      if (!ready) return;
      setStatus("saving");
      setStage("Checking storage");
      setPercent(0);
      worker.current?.postMessage({ type: "save", name: title.trim(), parentId: folder, skip, recover } satisfies ImportRequest);
    }}>
      <div className="flex items-center justify-between">
        <h2 id="import-title">{telegram?(telegramCount===1?"Import Telegram chat":"Import Telegram chats"):preview?"Import WhatsApp chat":"Import chat"}</h2>
        <button type="button" title="Close" onClick={cancel}><X/></button>
      </div>
      <div className="import-body grid gap-3">
        <label className={"file-picker"+(file?" picked":"")}>
          {file ? <FileText/> : <Upload/>}
          <strong>{file?.name ?? "Choose a chat export"}</strong>
          <p>{file ? bytes(file.size)+" · Choose a different file" : "WhatsApp TXT · Telegram result.json · ZIP"}</p>
          <input aria-label="WhatsApp TXT, Telegram JSON or ZIP file" type="file" accept=".txt,.json,.zip,text/plain,application/json,application/zip" disabled={saving}
            onChange={e => {
              const selected = e.target.files?.[0];
              if (!selected) return;
              e.target.value = "";
              setTitle(selected.name.replace(/\.(txt|zip)$/i, "").replace(/^WhatsApp Chat with /i, "").slice(0,200));
              setTarget("");
              setFolder(destination);
              read(selected, "auto", "");
            }}/>
        </label>
        {!file && <p>UTF-8 TXT or JSON up to 32 MiB · ZIP up to 1 GiB.</p>}
        {(!file || file.size>=16*1024**2 || (report?.fileBytes ?? 0)>=128*1024**2 || error) &&
          <p className="memory-warning">Large files can exhaust memory. A 1 GiB test used about 1.8 GiB of browser memory. On phones, try exporting without media.</p>}
        {(!file || error || (file && file.size>=16*1024**2)) && <details className="import-limits">
          <summary>File limits and supported formats</summary>
          <p>ZIP up to 1 GiB on disk and expanded, 10,000 entries and 128 MiB per attachment. UTF-8 transcripts up to 32 MiB and 250,000 messages. For Telegram media, ZIP the original folders with result.json. HTML and Messenger imports are unavailable.</p>
        </details>}
        {error && <p role="alert">{error}</p>}
        {mixed && file && <div className="grid gap-2">
          <strong>Which app created this ZIP?</strong>
          <p>It contains both result.json and a possible WhatsApp transcript. Choose WhatsApp only for a WhatsApp export. It keeps all other files in the ZIP, including unrelated data.</p>
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={()=>read(file,"auto","","telegram")}>Telegram</button>
            <button type="button" className="btn" onClick={()=>read(file,"auto","","whatsapp")}>WhatsApp</button>
          </div>
        </div>}
        {preview && <PreviewDetails preview={preview}/>}
        {picking && <ChatPicker chats={catalog} selected={selection} change={setSelection} disabled={status!=="idle"}/>}
        {catalog && preview && <div className="flex items-center justify-between">
          <strong>{telegramCount} selected</strong>
          <button type="button" className="btn" disabled={saving} onClick={()=>{setPreview(undefined);setReport(undefined);}}>Change selection</button>
        </div>}
        {file && preview && <>
          {!telegram && chats.length>0 && <label>Import into<select value={target} disabled={saving} onChange={e=>{
            setTarget(e.target.value); read(file,order,e.target.value,format);
          }}>
            <option value="">New conversation</option>
            {chats.map(c=><option value={c.id} key={c.id}>{pathTo(items,c).map(p=>p.name).join(" / ")} · {c.kind==="conversation" && (c.summary?.count ?? 0)} messages</option>)}
          </select></label>}
          {!target && telegramCount<=1 && <label>Conversation name<input value={title} dir="auto" autoComplete="off" spellCheck={false} maxLength={200} required disabled={saving} onChange={e => setTitle(e.target.value)}/></label>}
          {!target && <label>Destination folder<select value={folder} disabled={saving} onChange={e => setFolder(e.target.value)}>
              {folders.map(f => <option key={f.id} value={f.id}>{pathTo(items,f).map(n => n.name).join(" / ")}</option>)}
            </select></label>}
          {!telegram && <details className="date-options" key={preview?.needsChoice?"required":"optional"}
            open={!!preview?.needsChoice || preview?.start===null}>
            <summary>{preview?.needsChoice?"Choose date order": "Date order · "+(preview?.order ?? orders[order])}</summary>
            <label><span className="sr-only">Date order</span><select disabled={saving} value={order} onChange={e => read(file, e.target.value as DateChoice,target,format)}>
              {Object.entries(orders).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
          </details>}
          {preview && merge && <div className="import-summary grid gap-2">
            <strong>Merge preview</strong>
            <p>{merge.count} existing · {merge.overlap} possible duplicates · {preview.count-(skip?merge.overlap:0)} to append</p>
            {!!merge.overlap && <>
              <p>Repeats can be genuine. Skip only messages you know are duplicates.</p>
              <details><summary>Review overlap</summary>
                <p>Last match · {merge.last}</p>
                {merge.next && <p>Next · {merge.next}</p>}
              </details>
              <label className="check"><input type="checkbox" disabled={saving} checked={skip} onChange={e=>setSkip(e.target.checked)}/>Skip the first {merge.overlap} matching messages</label>
            </>}
            {!!merge.recover && <label className="check"><input type="checkbox" disabled={saving} checked={recover} onChange={e=>setRecover(e.target.checked)}/>Recover up to {merge.recover} missing attachments by unique filename</label>}
            {!!report?.fileBytes && <p>Skipping messages keeps their files and may duplicate media.</p>}
            <p>If the chat would exceed backup limits, the merge stops without saving.</p>
          </div>}
          {preview && report && <div className="import-summary">
            {(report.transcript || report.counts.missing>0 || report.groups.Links>0) && <p>{report.transcript && <bdi>{report.transcript} · </bdi>}{report.counts.available + report.counts.unsupported} files · {report.counts.missing} missing · {report.counts.ambiguous} ambiguous · {report.groups.Links} links</p>}
            <p>Estimated space {bytes(report.estimated)} · {report.available === undefined ? "Storage estimate unavailable" : bytes(report.available) + " available"}</p>
          </div>}
        </>}
        <p className="flex gap-2"><LockKeyhole/>Keep the original file. Browser storage can be erased.{target?" Merging cannot be undone.":""}</p>
      </div>
      {file && <div className="import-footer flex items-center gap-2">
        {status !== "idle" && <span role="status">{status === "cancelling" ? "Cancelling…" : stage + " " + percent + "%"}<progress max={100} value={percent}/></span>}
        <button className="btn ml-auto" type="button" onClick={cancel} disabled={status === "cancelling"}>Cancel</button>
        <button className="btn primary" disabled={picking?!selection.size || status!=="idle":!ready}>{picking?"Preview":target?"Confirm merge":telegramCount>1?"Import "+telegramCount+" chats":"Import chat"}</button>
      </div>}
    </form>
  </dialog>;
}
