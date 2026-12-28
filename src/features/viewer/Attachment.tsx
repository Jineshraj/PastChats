import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Expand, FileText, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { assetFor, basename, bytes, checkHeader, type Asset } from "@/core/archive";
import { originalFile } from "@/db/library";

type Props = { id:string; asset:Asset };

async function validOriginal(file:Blob,asset:Asset) {
  const expected=assetFor(asset.name,asset.index,file.size);
  const header=new Uint8Array(await file.slice(0,512).arrayBuffer());
  return file.size===asset.size && expected.mime===asset.mime && expected.kind===asset.kind &&
    checkHeader(expected,header)==="available";
}

// Old archives use one flag for both rejected headers and decoder failures.
// Only inspect visible candidates. Never make a preview URL during this check.
function LegacyPreview({id,asset,retry}:Props & {retry:()=>void}) {
  const ref=useRef<HTMLSpanElement>(null);
  const [status,setStatus]=useState<"checking"|"invalid"|"retry"|"unavailable">("checking");
  useEffect(()=>{
    let active=true;
    const observer=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return;
      observer.disconnect();
      originalFile(id,asset.index).then(file=>validOriginal(file,asset))
        .then(ok=>{if (active) setStatus(ok?"retry":"invalid");})
        .catch(()=>{if (active) setStatus("unavailable");});
    });
    observer.observe(ref.current!);
    return ()=>{active=false;observer.disconnect();};
  },[id,asset]);
  return <>
    <span ref={ref} role="status">{{checking:"Checking file…",invalid:"File does not match its format",
      retry:"Preview previously failed",unavailable:"Original unavailable"}[status]}</span>
    {status==="retry" && <button className="btn" onClick={retry}>Retry preview</button>}
  </>;
}

async function thumbnail(blob: Blob) {
  const image = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 480 / Math.max(image.width,image.height));
    canvas.width = Math.max(1,Math.round(image.width*scale));
    canvas.height = Math.max(1,Math.round(image.height*scale));
    const context = canvas.getContext("2d");
    if (!context) return blob;
    context.drawImage(image,0,0,canvas.width,canvas.height);
    return await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b ?? blob), "image/webp", .82));
  } finally { image.close(); }
}

function LocalPreview({ id, asset, full, failed }: Props & { full:boolean; failed:(blocked?:boolean,code?:number)=>void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url,setUrl] = useState("");
  const [text,setText] = useState<string>();
  const [visible,setVisible] = useState(full);
  const image = asset.kind === "image" || asset.kind === "sticker";
  useEffect(() => {
    if (full) return;
    const observer = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin:"180px" });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [full]);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    let src = "";
    async function load() {
      const file = await originalFile(id,asset.index);
      if (!active) return;
      // Old versions saved decoder errors as "unsupported". The same flag
      // covers unsafe headers, so a retry must pass the import checks again.
      if (asset.state === "unsupported") {
        const valid=await validOriginal(file,asset);
        if (!active) return;
        if (!valid) return failed(true);
      }
      if (asset.kind === "document") {
        const snippet = await file.slice(0, 32768).text();
        if (active) setText(snippet + (file.size > 32768 ? "\n… Preview limited to 32 KiB" : ""));
        return;
      }
      const typed = file.slice(0,file.size,asset.mime);
      const source = image && !full && typeof createImageBitmap !== "undefined"
        ? await thumbnail(typed).catch(() => typed) : typed;
      if (active) {
        src = URL.createObjectURL(source);
        setUrl(src);
      }
    }
    load().catch(() => { if (active) failed(); });
    return () => {
      active = false;
      if (src) URL.revokeObjectURL(src);
      setUrl("");
      setText(undefined);
    };
  }, [visible,id,asset.kind,asset.index,asset.mime,asset.name,asset.size,asset.state,full,image,failed]);

  return <div className={"local-preview " + asset.kind} ref={ref}>
    {text !== undefined ? <pre dir="auto">{text}</pre> : !url ?
      (image && !full ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin"/> : <span>Loading…</span>) :
      image ? <img loading="lazy" decoding="async" src={url} alt={basename(asset.name)} onError={() => failed()}/> :
      asset.kind === "video" ? <video controls playsInline preload="metadata" src={url} onError={e => failed(false,e.currentTarget.error?.code)}/> :
      <audio controls preload="metadata" src={url} onError={e => failed(false,e.currentTarget.error?.code)}/>}
  </div>;
}

function LinkRow({ name }: { name:string }) {
  const [label,setLabel] = useState("Copy link");
  return <div className="link-row"><bdi>{name}</bdi><button className="btn" onClick={async () => {
    try { await navigator.clipboard.writeText(name); setLabel("Copied"); } catch { setLabel("Select the link to copy"); }
  }}><Copy/>{label}</button></div>;
}

export function Attachment({id,asset}:Props) {
  const [preview,setPreview] = useState<"initial" | "failed" | "retry" | "blocked" | "codec">("initial");
  const [downloadError,setDownloadError] = useState(false);
  const [full,setFull] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const unsupported = useCallback((blocked=false,code?:number) =>
    setPreview(blocked ? "blocked" : code===4 ? "codec" : "failed"),[]);
  const failed = preview === "failed" || preview === "blocked" || preview==="codec";
  const state = failed ? "unsupported" : preview === "retry" ? "available" : asset.state;
  const downloadable = state === "available" || state === "unsupported";
  if (asset.kind === "link") return <LinkRow name={asset.name}/>;
  const name = basename(asset.name);
  async function download() {
    try {
      const data = await originalFile(id,asset.index);
      const url = URL.createObjectURL(data.slice(0,data.size,"application/octet-stream"));
      const a = document.createElement("a");
      a.href = url;
      const cleaned=name.replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,"_").trim().replace(/[. ]+$/,"");
      const passive=/\.(?:jpe?g|png|gif|webp|avif|heic|heif|mp4|mov|webm|3gp|mp3|ogg|opus|wav|m4a|aac|avi|mkv|flac|txt|pdf)$/i;
      a.download = passive.test(cleaned) ? cleaned : (cleaned || "attachment")+".download";
      try { a.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1500); }
    } catch { setDownloadError(true); }
  }
  const label = { missing:"Missing attachment", ambiguous:"Ambiguous filename", corrupt:"Corrupt ZIP entry",
    unsupported:preview==="failed" ? "Preview failed" : preview==="codec" ? "Playback unsupported in this browser" :
      preview==="blocked" ? "File does not match its format" : !asset.size ? "Empty file" : "No preview for this format", available:"" }[state];
  const inspect = preview === "initial" && asset.state === "unsupported" &&
    asset.size > 0 && asset.mime !== "application/octet-stream" && asset.kind !== "document";
  const retry=()=>setPreview("retry");
  const warning = label && <div className="file-warning">
    <TriangleAlert/>{inspect ? <LegacyPreview id={id} asset={asset} retry={retry}/> : <span role="status">{label}</span>}
    {preview==="failed" && <button className="btn" onClick={retry}>Retry preview</button>}
  </div>;
  const save = downloadable && <button title="Download original" aria-label={"Download " + name} onClick={download}><Download/></button>;
  const expand = () => { setFull(true); modal.current?.showModal(); };
  return <div className="attachment">
    {state === "available" && !full && (asset.kind === "image" || asset.kind === "sticker"
      ? <button className="image-open" aria-label={"View " + name} onClick={expand}><LocalPreview id={id} asset={asset} full={false} failed={unsupported}/></button>
      : <LocalPreview id={id} asset={asset} full={false} failed={unsupported}/>)}
    <div className="attachment-meta">
      {asset.kind === "document" && <FileText/>}
      <div className="min-w-0 grow"><bdi title={asset.name}>{name}</bdi>
        {downloadable && <small>{bytes(asset.size)}</small>}
      </div>
      {state === "available" && <button title="Full screen" onClick={expand}><Expand/></button>}{save}
    </div>
    {!full && warning}
    {downloadError && <div role="alert">File unavailable</div>}
    <dialog ref={modal} aria-label={name} className="media-modal" onClose={()=>setFull(false)}>
      {full && <>
        <div className="attachment-meta"><bdi className="grow">{name}</bdi>{save}
          <button title="Close viewer" onClick={()=>modal.current?.close()}><X/></button>
        </div>
        {failed ? warning : <LocalPreview id={id} asset={asset} full failed={unsupported}/>}
      </>}
    </dialog>
  </div>;
}
