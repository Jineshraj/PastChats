import { DateSelector, FileLimits, ImportDetails, ImportOverview } from "./ImportPreview";
import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Import, LockKeyhole, TriangleAlert, X } from "lucide-react";
import type { Conversation, Item } from "@/core/library";
import { chatDates, type LibraryInfo } from "@/core/libraryInfo";
import { dateWarning, type DateChoice } from "@/core/parsers/whatsapp";
import { platforms, type Platform } from "@/core/platforms";
import { ChatPicker } from "./ChatPicker";
import type { ChatReview, ChatChoice, ImportPreview, ImportRequest, ImportResponse } from "@/core/import";
import { spaceWithout, unlinkedFiles, type MergePlan, type UnlinkedFile } from "@/core/merge";
import { FileReview, MergeWarning } from "./ImportSafety";
import { bytes, type Report } from "@/core/archive";

type Props = { items: Item[]; info:LibraryInfo; destination: string; here: boolean; currentChat?:Conversation; pinnedChat?: Conversation; newChat: () => void; close: () => void; done: (id: string,message?:string) => void };

function BatchReview({reviews}:{reviews:ChatReview[]}) {
  const [limit,setLimit]=useState(25);
  return <details className="batch-review">
    <summary>{reviews.length.toLocaleString()} selected<span className="sr-only"> conversations</span></summary>
    <ul>{reviews.slice(0,limit).map(({name,count,warnings},i)=><li key={i}>
      <bdi>{name}</bdi> · {count.toLocaleString()} {count===1?"message":"messages"}
      {warnings.map((w,n)=><p key={n}><TriangleAlert/>{w}</p>)}
    </li>)}</ul>
    {limit<reviews.length && <button type="button" className="btn" onClick={()=>setLimit(limit+25)}>Show more</button>}
  </details>;
}

export function ImportDialog({ items, info, destination, here, currentChat, pinnedChat, newChat, close, done }: Props) {
  const emptyChat=pinnedChat?.summary ? undefined : pinnedChat;
  const mergeId=pinnedChat?.summary ? pinnedChat.id : "";
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [file, setFile] = useState<File>();
  const [order, setOrder] = useState<DateChoice>("auto");
  const [title, setTitle] = useState("");
  const customTitle=useRef(false);
  const [catalog,setCatalog]=useState<ChatChoice[]>();
  const [selection,setSelection]=useState(new Set<number>());
  const [batchCount,setBatchCount]=useState(0);
  const [reviews,setReviews]=useState<ChatReview[]>([]);
  const [platform,setPlatform]=useState<Platform>("whatsapp");
  const [mixed,setMixed]=useState<Platform[]>([]);
  const [format,setFormat]=useState<Platform>();
  const [parts,setParts]=useState<File[]>([]);
  const [legacy,setLegacy]=useState(false);
  const [repair,setRepair]=useState(true);
  const bytesChosen=(file?.size??0)+parts.reduce((n,f)=>n+f.size,0);
  const folders=items.filter(i=>i.kind!=="conversation" && i.platform===platform);
  const [location,setFolder]=useState<string>();
  const folderSelect=useRef<HTMLSelectElement>(null);
  const targetSelect=useRef<HTMLSelectElement>(null);
  const openedFolder=here ? info.byId.get(destination) : undefined;
  // An explicit "Import here" must never silently fall back to another platform.
  const preferred=location ?? destination;
  const folder=folders.some(f=>f.id===preferred) ? preferred : here || location ? "" : platform;
  const [preview, setPreview] = useState<ImportPreview>();
  const [target,setTarget]=useState(mergeId);
  const [merge,setMerge]=useState<MergePlan>();
  const [confirmed,setConfirmed]=useState(false);
  const [files,setFiles]=useState<UnlinkedFile[]>([]);
  const [unlinked,setUnlinked]=useState<"keep"|"exclude">();
  const [skip,setSkip]=useState(false);
  const [recover,setRecover]=useState(false);
  const chats=items.filter((i):i is Conversation=>i.kind==="conversation" && i.platform==="whatsapp");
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
    setMerge(undefined);
    setFiles([]);
    setCatalog(undefined);
    setError(reason);
    setStatus("idle");
    setPreview(undefined);
    setReport(undefined);
    worker.current?.terminate();
    worker.current = null;
  }

  function read(input: File, choice: DateChoice, id:string, selectedFormat?:Platform, extra:File[]=[]) {
    worker.current?.terminate();
    setMixed([]);
    customTitle.current=false;
    setPlatform("whatsapp");
    setLegacy(false);
    setRepair(true);
    setParts(extra);
    setFormat(selectedFormat);
    setBatchCount(0);
    setReviews([]);
    setCatalog(undefined);
    setSelection(new Set());
    setMerge(undefined);
    setSkip(false);
    setRecover(false);
    setConfirmed(false);
    setFiles([]);
    setUnlinked(undefined);
    setOrder(choice);
    setFile(input);
    setPreview(undefined);
    setReport(undefined);
    setError("");
    setPercent(0);
    setStage("Opening file");
    if (!/\.(txt|zip|json)$/i.test(input.name) || !input.size) return fail("Choose a WhatsApp TXT, Telegram, Messenger or Instagram JSON, or one ZIP. HTML is unsupported.");
    setStatus("reading");
    const unavailable = () => fail("Import worker unavailable. Reopen the library and try again.");
    try {
      const w = new Worker("/app/import-worker.js");
      worker.current = w;
      w.onerror = w.onmessageerror = unavailable;
      w.onmessage = ({ data }: MessageEvent<ImportResponse>) => {
        if (worker.current !== w) return;
        if (pinnedChat) {
          const detected:Platform[]|undefined=data.type==="catalog" ? [data.platform] : data.type==="preview" ? [data.batch?.platform ?? "whatsapp"] :
            data.type==="mixed" ? data.formats : undefined;
          if (detected && !detected.includes(pinnedChat.platform))
            return fail("This conversation requires a matching export from "+platforms[pinnedChat.platform]+".");
        }
        switch (data.type) {
          case "progress": setStage(data.stage); return setPercent(data.percent);
          case "mixed": setMixed(data.formats); setStatus("idle"); return;
          case "catalog": setPlatform(data.platform); setCatalog(data.chats); setStatus("idle"); return;
          case "preview":
            if (data.batch) {
              setPlatform(data.batch.platform);
              setBatchCount(data.batch.count);
              setReviews(data.batch.reviews ?? []);
              setLegacy(data.batch.legacy);
              if (!customTitle.current) setTitle(data.batch.name);
              setTarget("");
            }
            setFiles(data.files ?? []);
            setReport(data.report); setPreview(data.preview); setMerge(data.merge); setStatus("idle"); return;
          case "cancelled": return close();
          case "failed":
            if (data.retrySelection) { setPreview(undefined); setReport(undefined); setError(data.reason); setStatus("idle"); return; }
            return fail(data.reason);
          case "saved": {
            const batch=data.completed;
            if (!batch) return done(data.id);
            const {chats,messages,files,warnings}=batch;
            return done(data.id,"Imported "+chats.toLocaleString()+" chats · "+messages.toLocaleString()+
              " messages · "+files.toLocaleString()+" files saved"+(warnings?" · "+warnings+" warning"+(warnings===1?"":"s")+". Check archive health.":""));
          }
        }
      };
      w.postMessage({ type: "read", file: input, parts:extra, order: choice, target:id, format:selectedFormat } satisfies ImportRequest);
    } catch { unavailable(); }
  }

  function prepare(fixText:boolean) {
    setError("");
    setStatus("reading");
    setStage("Preparing preview");
    setPercent(0);
    worker.current?.postMessage({type:"select",selection:catalog?[...selection].sort((a,b)=>a-b):[0],repair:fixText} satisfies ImportRequest);
  }

  function cancel() {
    if (!saving) return close();
    setStatus("cancelling");
    worker.current?.postMessage({ type: "cancel" } satisfies ImportRequest);
  }
  const picking=catalog && !preview;
  const loose=useMemo(()=>unlinkedFiles(files,skip,recover),[files,skip,recover]);
  const excluding=unlinked==="exclude";
  const fileCount=report ? report.counts.available+report.counts.unsupported-(excluding?loose.length:0) : 0;
  const estimated=report && excluding ? spaceWithout(report.estimated,loose) : report?.estimated ?? 0;
  const insufficient=report?.available!==undefined && estimated>report.available;
  const review=merge?.review?.reasons.length ? merge.review : undefined;
  const dateRequired=platform==="whatsapp" && preview && (preview.needsChoice || preview.start===null);
  const pending=review && !confirmed ? "merge" : loose.length && !unlinked ? "file" : undefined;
  function revealReview() {
    const section=dialog.current?.querySelector<HTMLElement>("#"+pending+"-review");
    section?.querySelector("input")?.focus({preventScroll:true});
    section?.scrollIntoView({block:"center"});
  }
  useEffect(()=>{
    if (dateRequired) {
      const select=dialog.current?.querySelector<HTMLSelectElement>(".date-options select");
      const warning=dialog.current?.querySelector<HTMLElement>(".import-warnings");
      if (preview?.start===null && warning) {
        warning.tabIndex=-1;
        warning.focus({preventScroll:true});
        warning.scrollTop=0;
        warning.scrollIntoView({block:"start"});
      } else {
        select?.focus({preventScroll:true});
        select?.scrollIntoView({block:"nearest"});
      }
    }
  },[dateRequired,preview]);
  const pinned=pinnedChat ?? (!preview ? openedFolder : undefined);
  // A filename and size match is only a hint. Never skip messages based on it.
  const possibleRepeat=preview && !emptyChat && !target && file && items.some(item=>
    item.kind==="conversation" && item.platform===platform &&
    item.imports?.some(record=>record.file===file.name && record.bytes===bytesChosen));
  const existing=emptyChat?.id || target;
  const selected=info.byId.get(existing || folder);
  const dateReview=dateRequired || preview?.warnings.includes(dateWarning);
  const dateSelector=preview && platform==="whatsapp" && file ?
    <DateSelector preview={preview} order={order} disabled={saving} change={choice=>read(file,choice,target,format)}/> : null;
  const large=bytesChosen>=128*1024**2 || (report?.fileBytes ?? 0)>=128*1024**2 ||
    (!!file && !/\.zip$/i.test(file.name) && bytesChosen>=16*1024**2);
  const changed=!!pinnedChat && (!selected || selected.name!==pinnedChat.name ||
    selected.parentId!==pinnedChat.parentId || (emptyChat && selected.kind==="conversation" && !!selected.summary));
  const conflicts=useMemo(()=>preview && !existing && folder ?
    info.conflicts(folder,batchCount>1 ? reviews.map(r=>r.name) : [title]) : 0,
    [preview,existing,folder,info,batchCount,reviews,title]);
  const destinationReady=!changed && selected && (emptyChat ? platform===emptyChat.platform && batchCount<=1 :
    target ? merge?.id===target && chats.some(c=>c.id===target) : title.trim() && selected.kind!=="conversation");
  const ready = preview && !preview.needsChoice && preview.start !== null && destinationReady && !pending && !insufficient && status==="idle";
  const changeSelection=catalog && preview && <button type="button" className="accent change-selection"
    disabled={status!=="idle"} onClick={()=>{customTitle.current=false;setPreview(undefined);setReport(undefined);}}>
    Change selection
  </button>;
  function changeDestination() {
    const select=target ? targetSelect.current : folderSelect.current;
    select?.focus({preventScroll:true});
    select?.scrollIntoView({block:"center"});
  }

  return <dialog className="import-dialog" ref={dialog} aria-labelledby="import-title" onCancel={e => { e.preventDefault(); cancel(); }}>
    <form onSubmit={event => {
      event.preventDefault();
      if (picking && selection.size && status==="idle") {
        prepare(repair);
        return;
      }
      if (!ready) return;
      setStatus("saving");
      setStage("Checking storage");
      setPercent(0);
      worker.current?.postMessage({ type: "save", name: emptyChat?.name ?? title.trim(), parentId: emptyChat?.parentId ?? folder,
        emptyId:emptyChat?.id, skip, recover, confirmMismatch:confirmed, unlinked } satisfies ImportRequest);
    }}>
      <div className="flex items-center justify-between">
        <h2 id="import-title">{catalog || preview ? "Import "+platforms[platform]+(catalog && batchCount!==1?" chats":" chat") : "Import chat"}</h2>
        <button type="button" title="Close" onClick={cancel}><X/></button>
      </div>
      <div className="import-body grid gap-3">
        {!pinnedChat && currentChat?.summary && !target && (!file || preview && platform==="whatsapp") &&
          <p>Creates a separate conversation.{currentChat.platform==="whatsapp" && " To add messages here, choose this chat under Import into after selecting a WhatsApp export."}</p>}
        {pinned && <p>Import into <strong><bdi>{info.path(pinned)}</bdi></strong></p>}
        {pinnedChat && (!file || error) &&
          <button type="button" className="accent justify-self-start" onClick={newChat}>Import as a new conversation</button>}
        <label className={"file-picker"+(file?" picked":"")}>
          {file ? <FileText/> : <Import/>}
          {file ? <>
            <span className="picked-name">
              <strong className="truncate block" dir="auto" title={file.name}>{parts.length?(parts.length+1)+" JSON parts":file.name}</strong>
              <span>{bytes(bytesChosen)}</span>
            </span>
            <span className="accent">Change</span>
          </> : <>
            <strong>Choose a chat export</strong>
            <p>{pinnedChat ? platforms[pinnedChat.platform]+" · "+(pinnedChat.platform==="whatsapp"?"TXT":"JSON")+" or ZIP" : "WhatsApp · Telegram · Messenger · Instagram"}</p>
          </>}
          <input aria-label={file?"Change chat export":"Chat export or numbered JSON parts"} multiple type="file" accept=".txt,.json,.zip,text/plain,application/json,application/zip" disabled={saving}
            onChange={e => {
              const [selected,...extra]=Array.from(e.target.files??[]);
              if (!selected) return;
              e.target.value = "";
              setTitle(selected.name.replace(/\.(txt|zip)$/i, "").replace(/^WhatsApp Chat with /i, "").slice(0,200));
              setTarget(mergeId);
              setFolder(undefined);
              read(selected, "auto", mergeId,undefined,extra);
            }}/>
        </label>
        {!file && <p>TXT or JSON up to 32 MiB total · One ZIP up to 1 GiB.</p>}
        {(!file || large) && <p className="memory-warning">Large imports can run out of memory. On phones, try a smaller export or omit media.</p>}
        {!preview && !picking && <details className="import-limits">
          <summary>File limits and supported formats</summary><FileLimits/>
        </details>}
        {error && <p role="alert">{error}</p>}
        {mixed.length>0 && file && <div className="grid gap-2">
          <strong>{pinnedChat?"Confirm the export platform":"Which app created this export?"}</strong>
          {mixed.includes("whatsapp")?<p>For WhatsApp, review any unlinked files before importing.</p>:
            <p>These apps can use the same file names and message format.</p>}
          <div className="flex gap-2 flex-wrap">
            {mixed.filter(kind=>!pinnedChat || kind===pinnedChat.platform).map(kind=><button key={kind} type="button" className="btn" onClick={()=>read(file,"auto",mergeId,kind,parts)}>{platforms[kind]}</button>)}
          </div>
        </div>}
        {preview && report && <ImportOverview preview={preview} platform={platform} report={report} fileCount={fileCount}>
          {dateReview && dateSelector}
        </ImportOverview>}
        {picking && <ChatPicker platform={platform} chats={catalog} single={!!emptyChat} selected={selection} change={setSelection} disabled={status!=="idle"}/>}
        {legacy && preview && <label className="check"><input type="checkbox" checked={repair} disabled={status!=="idle"}
          onChange={e=>{setRepair(e.target.checked);prepare(e.target.checked);}}/>Repair legacy text encoding</label>}
        {catalog && preview && (emptyChat || reviews.length>1) && <div className="selection-review">
          {emptyChat ? <strong><bdi>{title}</bdi></strong> : <BatchReview reviews={reviews}/>}
          {changeSelection}
        </div>}
        {file && preview && <>
          {!pinnedChat && platform==="whatsapp" && chats.length>0 && <label>Import into<select ref={targetSelect} value={target} disabled={saving} onChange={e=>{
            setTarget(e.target.value); read(file,order,e.target.value,format);
          }}>
            <option value="">New conversation</option>
            {chats.map(c=><option value={c.id} key={c.id}>{[info.path(c),info.count(c),info.numbers.has(c.id) && chatDates(c)].filter(Boolean).join(" · ")}</option>)}
          </select></label>}
          {!emptyChat && !target && batchCount<=1 && <div>
            <div className="selection-review"><label htmlFor="import-name">Conversation name</label>{changeSelection}</div>
            <input id="import-name" value={title} dir="auto" autoComplete="off" spellCheck={false} maxLength={200} required disabled={saving} onChange={e => {customTitle.current=true;setTitle(e.target.value);}}/>
          </div>}
          {!emptyChat && !target && <label>Destination folder<select ref={folderSelect} required value={folder} disabled={saving} onChange={e => setFolder(e.target.value)}>
              {!folder && <option value="" disabled>Choose a folder</option>}
              {folders.map(f => <option key={f.id} value={f.id}>{info.path(f)}</option>)}
            </select></label>}
          {review && !dateRequired && <MergeWarning review={review} preview={preview} confirmed={confirmed} change={setConfirmed} disabled={saving}/>}
          {preview && merge && <div className="import-summary grid gap-2">
            <strong>Merge preview</strong>
            <p>{merge.count} existing · {merge.overlap} possible duplicates · {preview.count-(skip?merge.overlap:0)} to append</p>
            {!!merge.overlap && <>
              <p>Repeats can be genuine. Skip only messages you know are duplicates.</p>
              <details><summary>Review overlap</summary>
                <p>Last match · {merge.last}</p>
                {merge.next && <p>Next · {merge.next}</p>}
              </details>
              <label className="check"><input type="checkbox" disabled={saving} checked={skip} onChange={e=>{setSkip(e.target.checked);setUnlinked(undefined);}}/>Skip the first {merge.overlap} matching messages</label>
            </>}
            {!!merge.recover && <label className="check"><input type="checkbox" disabled={saving} checked={recover} onChange={e=>{setRecover(e.target.checked);setUnlinked(undefined);}}/>Recover up to {merge.recover} missing attachments by unique filename</label>}
            {!!report?.fileBytes && <p>Keeping repeated files may duplicate media.</p>}
            <p>If the chat would exceed backup limits, the merge stops without saving.</p>
          </div>}
          {!!loose.length && !dateRequired && <FileReview files={loose} value={unlinked} change={setUnlinked} disabled={saving}/>}
          {report && <ImportDetails preview={preview} platform={platform} report={report} estimated={estimated}
            names={[file.name,...parts.map(part=>part.name)]}>
            {!dateReview && dateSelector}
          </ImportDetails>}
        </>}
        <p className="import-privacy flex gap-2"><LockKeyhole/>Browser storage can be erased. Keep your original export.</p>
      </div>
      {file && <div className="import-footer flex items-center gap-2">
        {preview && status==="idle" && <>
          {changed ? <p role="alert" className="basis-full">This conversation changed. Close and reopen the import.</p>
            : !pinnedChat && !selected && <button type="button" className="destination accent" onClick={changeDestination}>
              {target ? "Choose another conversation" : "Choose a "+platforms[platform]+" folder"}
            </button>}
          {(possibleRepeat || conflicts>0) && <p className="basis-full" role="status">
            {possibleRepeat && "Same file name and size as a previous import. "}
            {conflicts>0 ? batchCount>1 ? "Some names repeat. All chats will be kept separately." :
              "A chat here has the same name. Both will be kept." : "This may create duplicate chats."}
          </p>}
        </>}
        {merge && status==="idle" && <p className="basis-full" role="status">{merge.overlap && !skip ? merge.overlap+" possible duplicates will be kept. " : ""}Merging cannot be undone.</p>}
        {status !== "idle" && <span role="status">{status === "cancelling" ? "Cancelling…" : stage + " " + percent + "%"}<progress max={100} value={percent}/></span>}
        {dateRequired && status==="idle" && <p className="basis-full" role="alert">{preview.start===null ?
          "No valid timestamps. Check the date order or choose another export." : "Choose the date order to continue."}</p>}
        {picking && !selection.size && status==="idle" && <p className="basis-full">Select a conversation to preview.</p>}
        {preview && !existing && batchCount<=1 && !title.trim() && <p className="basis-full" role="alert">Enter a conversation name.</p>}
        {insufficient && !pending && <p className="basis-full" role="alert">Not enough browser storage for these files.</p>}
        <button className="btn ml-auto" type="button" onClick={cancel} disabled={status === "cancelling"}>Cancel</button>
        {pending && !dateRequired && status==="idle" ?
          <button type="button" className="btn primary" onClick={revealReview}>{pending==="merge"?"Review merge":"Review files"}</button> :
          <button className="btn primary" disabled={picking?!selection.size || status!=="idle":!ready}>{picking?"Preview":target?"Confirm merge":batchCount>1?"Import "+batchCount+" chats":conflicts?"Keep both":"Import chat"}</button>}
      </div>}
    </form>
  </dialog>;
}
