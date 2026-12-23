import { useEffect, useRef, useState } from "react";
import { FileText, LockKeyhole, TriangleAlert, Upload, X } from "lucide-react";
import { pathTo, type Item } from "@/core/library";
import { displayDate, type Preview, type DateChoice } from "@/core/parsers/whatsapp";
import type { ImportRequest, ImportResponse } from "@/core/import";
import type { MergePlan } from "@/core/merge";
import { bytes, type Report } from "@/core/archive";

type Props = { items: Item[]; destination: string; close: () => void; done: (id: string) => void };
const orders = { auto: "Detect automatically", DMY: "Day / Month / Year", MDY: "Month / Day / Year", YMD: "Year / Month / Day" };

function PreviewDetails({ preview: p }: { preview: Preview }) {
  return <div className="import-results grid gap-3">
    <div className="stats">
      <div><span>Messages</span><strong>{p.count.toLocaleString()}</strong></div>
      <div><span>Participants</span><strong>{p.participants.length}</strong></div>
      <div><span>Date range</span><strong>{p.start !== null && p.end !== null
        ? displayDate.formatRange(p.start, p.end) : "Unavailable"}</strong></div>
    </div>
    <p>{p.system} system · {p.unknown} unrecognized · {orders[p.order]}</p>
    {!!p.participants.length && <details><summary>Participants · {p.participants.slice(0, 4).join(", ")}{p.participants.length > 4 && "…"}</summary>
      <div className="max-h-28 overflow-auto py-2">{p.participants.map(name => <div key={name} dir="auto">{name}</div>)}</div>
    </details>}
    {p.warnings.length > 0 && <div className="import-warnings">
      {p.warnings.map(w => <p key={w}><TriangleAlert/>{w}</p>)}
    </div>}
    {!!p.samples.length && <div className="samples">
      {p.samples.map((m,i) => <div key={i}>
        <span>{m.timestamp === null ? "Unrecognized" : m.originalTimestamp}</span>
        <p dir="auto"><strong>{m.sender || (m.timestamp === null ? "" : "System")} </strong>{m.text}</p>
      </div>)}
    </div>}
  </div>;
}

export function ImportDialog({ items, destination, close, done }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [file, setFile] = useState<File>();
  const [order, setOrder] = useState<DateChoice>("auto");
  const [title, setTitle] = useState("");
  const folders = items.filter(i => i.kind !== "conversation" && i.platform === "whatsapp");
  const [folder, setFolder] = useState(folders.some(f => f.id === destination) ? destination : "whatsapp");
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
    setError(reason);
    setStatus("idle");
    setPreview(undefined);
    worker.current?.terminate();
    worker.current = null;
  }

  function read(input: File, choice: DateChoice, id=target) {
    worker.current?.terminate();
    setMerge(undefined);
    setSkip(false);
    setRecover(false);
    setOrder(choice);
    setFile(input);
    setPreview(undefined);
    setError("");
    setPercent(0);
    setStage("Opening file");
    if (!/\.(txt|zip)$/i.test(input.name) || !input.size) return fail("Select a non-empty TXT or ZIP file exported from WhatsApp.");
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
          case "preview": setReport(data.report); setPreview(data.preview); setMerge(data.merge); setStatus("idle"); return;
          case "cancelled": return close();
          case "failed": return fail(data.reason);
          case "saved": return done(data.id);
        }
      };
      w.postMessage({ type: "read", file: input, order: choice, target:id } satisfies ImportRequest);
    } catch { unavailable(); }
  }

  function cancel() {
    if (!saving) return close();
    setStatus("cancelling");
    worker.current?.postMessage({ type: "cancel" } satisfies ImportRequest);
  }
  const ready = preview && !preview.needsChoice && preview.start !== null &&
    (target ? merge?.id===target && chats.some(c=>c.id===target) : title.trim() && folders.some(f => f.id === folder)) && !saving;

  return <dialog className="import-dialog" ref={dialog} aria-labelledby="import-title" onCancel={e => { e.preventDefault(); cancel(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (!ready) return;
      setStatus("saving");
      setStage("Checking storage");
      setPercent(0);
      worker.current?.postMessage({ type: "save", name: title.trim(), parentId: folder, skip, recover } satisfies ImportRequest);
    }}>
      <div className="flex items-center justify-between">
        <h2 id="import-title">Import WhatsApp chat</h2>
        <button type="button" title="Close" onClick={cancel}><X/></button>
      </div>
      <div className="import-body grid gap-3">
        <label className="file-picker">
          {file ? <FileText/> : <Upload/>}
          <strong>{file?.name ?? "Choose a WhatsApp TXT or ZIP file"}</strong>
          <p>{file ? bytes(file.size)+" · Choose a different file" : "Android or iPhone · With or without media"}</p>
          <input aria-label="WhatsApp TXT or ZIP file" type="file" accept=".txt,.zip,text/plain,application/zip" disabled={saving}
            onChange={e => {
              const selected = e.target.files?.[0];
              if (!selected) return;
              e.target.value = "";
              setTitle(selected.name.replace(/\.(txt|zip)$/i, "").replace(/^WhatsApp Chat with /i, "").slice(0,200));
              read(selected, "auto");
            }}/>
        </label>
        {!file && <p>WhatsApp only. Telegram, Messenger, JSON and HTML imports are unsupported.</p>}
        {(!file || file.size>=16*1024**2 || error) && <div className="import-summary grid gap-2">
          <p>ZIP up to 1 GiB both on disk and expanded, 10,000 entries and 128 MiB per attachment. UTF-8 transcripts up to 32 MiB and 250,000 messages.</p>
          <p>Memory use can exceed file size. A 1 GiB test used about 1.8 GiB of browser memory on desktop. Phones may run out much sooner. Try exporting without media.</p>
        </div>}
        {file && <>
          {chats.length>0 && <label>Import into<select value={target} disabled={saving} onChange={e=>{
            setTarget(e.target.value); read(file,order,e.target.value);
          }}>
            <option value="">New conversation</option>
            {chats.map(c=><option value={c.id} key={c.id}>{pathTo(items,c).map(p=>p.name).join(" / ")} · {c.kind==="conversation" && (c.summary?.count ?? 0)} messages</option>)}
          </select></label>}
          {!target && <label>Conversation name<input value={title} dir="auto" autoComplete="off" spellCheck={false} maxLength={200} required disabled={saving} onChange={e => setTitle(e.target.value)}/></label>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!target && <label>Destination folder<select value={folder} disabled={saving} onChange={e => setFolder(e.target.value)}>
              {folders.map(f => <option key={f.id} value={f.id}>{pathTo(items,f).map(n => n.name).join(" / ")}</option>)}
            </select></label>}
            <label>Date order<select disabled={saving} value={order} onChange={e => read(file, e.target.value as DateChoice)}>
              {Object.entries(orders).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
          </div>
          {preview && merge && <div className="import-summary grid gap-2">
            <strong>Merge preview</strong>
            <p>{merge.count} existing · {merge.overlap} possible duplicates · {preview.count-(skip?merge.overlap:0)} to append</p>
            <p>Only an exact match between the old ending and new beginning is flagged. Repeats can be genuine. Messages stay in import order.</p>
            {!!merge.overlap && <>
              <p>Last matching message · {merge.last}</p>
              {merge.next && <p>First after overlap · {merge.next}</p>}
              <label className="check"><input type="checkbox" disabled={saving} checked={skip} onChange={e=>setSkip(e.target.checked)}/>Skip the first {merge.overlap} matching messages</label>
            </>}
            {!!merge.recover && <label className="check"><input type="checkbox" disabled={saving} checked={recover} onChange={e=>setRecover(e.target.checked)}/>Recover up to {merge.recover} missing attachments by unique filename</label>}
            <p>Incoming files are retained even when you skip messages. This can add duplicate media.</p>
            <p>If the combined chat cannot fit a portable backup, the merge will stop without changing the original. You can import it separately.</p>
          </div>}
          {preview && report && <div className="import-summary">
            {report.transcript && <p><strong>Transcript</strong> · {report.transcript}</p>}
            <p>{report.counts.available + report.counts.unsupported} files · {report.counts.missing} missing · {report.counts.ambiguous} ambiguous · {report.groups.Links} links</p>
            <p>Estimated space {bytes(report.estimated)} · {report.available === undefined ? "Storage estimate unavailable" : bytes(report.available) + " available"}</p>
          </div>}
          {preview && <PreviewDetails preview={preview}/>}
        </>}
        {error && <p role="alert">{error}</p>}
        <p className="flex gap-2"><LockKeyhole/>Keep the original file as a separate backup. {target?"Merging cannot be undone.":"Creates a new conversation on this device."}</p>
      </div>
      <div className="import-footer flex items-center gap-2">
        {status !== "idle" && <span role="status">{status === "cancelling" ? "Cancelling…" : stage + " " + percent + "%"}<progress max={100} value={percent}/></span>}
        <button className="btn ml-auto" type="button" onClick={cancel} disabled={status === "cancelling"}>Cancel</button>
        <button className="btn primary" disabled={!ready}>{target?"Confirm merge":"Import chat"}</button>
      </div>
    </form>
  </dialog>;
}
