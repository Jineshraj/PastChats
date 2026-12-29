import { useState, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { bytes, type Report } from "@/core/archive";
import type { ImportPreview } from "@/core/import";
import { dateWarning, displayDate, type DateChoice } from "@/core/parsers/whatsapp";
import type { Platform } from "@/core/platforms";
import { messageStamp } from "@/core/selection";
import { localDate, localZone } from "@/core/time";

const orders = {auto:"Detect automatically", DMY:"Day / Month / Year", MDY:"Month / Day / Year", YMD:"Year / Month / Day"};
const count = (n:number, noun:string) => n.toLocaleString()+" "+noun+(n===1?"":"s");

export function FileLimits() {
  return <div className="file-limits">
    <p>Use WhatsApp TXT, Telegram result.json or all numbered message JSON parts from one Messenger or Instagram chat. For media, use one ZIP with the original folders.</p>
    <p>UTF-8 text or JSON up to 32 MiB total and 250,000 messages. ZIP up to 1 GiB on disk and expanded, 10,000 entries and 128 MiB per file. HTML and separate encrypted storage downloads are unsupported.</p>
    <p>A 1 GiB test used about 1.8 GiB of browser memory. Smaller files can also exhaust memory. On phones, try fewer dates or omit media.</p>
  </div>;
}

export function DateSelector({preview,order,change,disabled}:{
  preview:ImportPreview; order:DateChoice; change:(value:DateChoice)=>void; disabled:boolean;
}) {
  return <label className="date-selector">Date order
    <select disabled={disabled} value={order} onChange={e=>change(e.target.value as DateChoice)}>
      {Object.entries(orders).map(([id,name])=><option key={id} value={id}>
        {id==="auto" && !preview.needsChoice && preview.start!==null ? name+" · "+preview.order : name}
      </option>)}
    </select>
  </label>;
}

function AttachmentNotice({counts:c}:{counts:Report["counts"]}) {
  if(!c.missing && !c.ambiguous && !c.corrupt && !c.unsupported) return null;
  return <details className="attachment-notice">
    <summary><TriangleAlert/>{c.missing ? count(c.missing,"attachment")+" missing" : "Check attachments"}
      <span>Details</span></summary>
    {c.missing>0 && <p>These references have no matching file. For media, choose a ZIP with the original folders. You can still import the messages.</p>}
    {c.ambiguous>0 && <p>{count(c.ambiguous,"reference")} with multiple matches. No file was chosen automatically.</p>}
    {c.corrupt>0 && <p>{count(c.corrupt,"unreadable file")} cannot be saved.</p>}
    {c.unsupported>0 && <p>{count(c.unsupported,"file")} without a supported preview. Originals are kept for download.</p>}
  </details>;
}

type PreviewProps = {preview:ImportPreview; platform:Platform; report:Report; children?:ReactNode};

export function ImportOverview({preview:p,platform,report,fileCount,children}:PreviewProps & {fileCount:number}) {
  const required=p.needsChoice || p.start===null;
  const reverse=p.warnings.includes(dateWarning);
  const warnings=reverse && !required ? p.warnings.filter(w=>w!==dateWarning) : p.warnings;
  return <div className="import-results">
    <div className="stats">
      <div><strong>{p.count.toLocaleString()}</strong><span>Messages</span></div>
      <div><strong>{p.participants.length.toLocaleString()}</strong><span>Participants</span></div>
      <div><strong>{fileCount.toLocaleString()}</strong><span>Files</span></div>
    </div>
    <p className="import-range"><span className="sr-only">Date range </span>
      {p.start!==null && p.end!==null ? (platform==="instagram"?localDate:displayDate).formatRange(p.start,p.end) : "Dates unavailable"}
      {platform==="messenger" && " · UTC"}{platform==="instagram" && " · "+localZone}
    </p>
    {warnings.length>0 && <div className="import-warnings" role="status">
      {warnings.slice(0,10).map(w=><p key={w}><TriangleAlert/>{w}</p>)}
      {warnings.length>10 && <p>Review selected conversations for all warnings.</p>}
    </div>}
    {children && (required ? <div className="date-options">{children}</div> :
      <details className="date-options">
        <summary><TriangleAlert/>{dateWarning}<span>Review</span></summary>
        <p>Check the exported date order. Messages stay in their original order.</p>
        {children}
      </details>)}
    <AttachmentNotice counts={report.counts}/>
  </div>;
}

export function ImportDetails({preview:p,platform,report,estimated,names,children}:PreviewProps & {estimated:number; names:string[]}) {
  const [limit,setLimit]=useState(100);
  return <div className="import-disclosures">
    <details className="preview-messages"><summary>{p.samples.length?"Preview messages and participants":"Participants"}</summary>
      {!!p.participants.length && <details><summary>Participants · {p.participants.slice(0,4).join(", ")}{p.participants.length>4 && "…"}</summary>
        <div className="max-h-28 overflow-auto py-2">{p.participants.slice(0,limit).map(name=><div key={name} dir="auto">{name}</div>)}
          {p.participants.length>limit && <button type="button" className="btn" onClick={()=>setLimit(limit+100)}>Show more</button>}
        </div>
      </details>}
      {!p.participants.length && <p>No named participants.</p>}
      {!!p.samples.length && <div className="samples">{p.samples.map((m,i)=><div key={i}>
        <span>{messageStamp({...m,platform}) || "Unrecognized"}</span>
        <p dir="auto"><strong>{m.sender || (m.timestamp===null?"":"System")} </strong>{m.text}</p>
      </div>)}</div>}
    </details>
    <details className="import-details"><summary>Import details</summary>
      {children}
      <p>{p.system.toLocaleString()} system · {p.unknown.toLocaleString()} unrecognized · {count(report.groups.Links,"link")}</p>
      {!!p.notes?.continued && <p>{count(p.notes.continued,"continuation line")} preserved with the preceding entries.</p>}
      {p.notes?.systemDates && <p>Some system notices are out of order. The original order is preserved.</p>}
      {platform!=="whatsapp" && <p>Reimporting creates separate conversations.</p>}
      <p>Source · {names.map((name,i)=><bdi key={i}>{i>0 && ", "}{name}</bdi>)}</p>
      {report.transcript && !names.includes(report.transcript) && <p>Contents · <bdi>{report.transcript}</bdi></p>}
      <p>Estimated space {bytes(estimated)} · {report.available===undefined ? "Storage estimate unavailable" : bytes(report.available)+" estimated available. Device space may be lower."}</p>
      <details><summary>File limits and supported formats</summary><FileLimits/></details>
    </details>
  </div>;
}
