import { localDate, localZone } from "@/core/time";
import { useRef } from "react";
import { ClipboardCheck, X } from "lucide-react";
import { bytes } from "@/core/archive";
import type { ImportSummary } from "@/core/import";
import type { ImportRecord } from "@/core/library";
import { displayDate } from "@/core/parsers/whatsapp";

export function Health({summary:s,imports,local}:{summary:ImportSummary;local:boolean;imports?:ImportRecord[]}) {
  const ref = useRef<HTMLDialogElement>(null);
  const r = s.report;
  return <>
    <button className="health-button" title="Archive health" onClick={()=>ref.current?.showModal()}>
      <ClipboardCheck/>Health{r && (r.counts.corrupt+r.counts.missing+r.counts.ambiguous+r.counts.unsupported>0) && <span/>}
    </button>
    <dialog ref={ref} className="health" aria-label="Archive health report">
      <div className="flex justify-between items-center"><h2>Archive health report</h2><button title="Close" onClick={()=>ref.current?.close()}><X/></button></div>
      <p>{r?.transcript ?? "WhatsApp TXT"}</p>
      {s.roster && <p>{local?"Instagram · "+localZone:"Messenger · Timestamps in UTC"}</p>}
      <dl>
        <dt>Messages</dt><dd>{s.count.toLocaleString()}</dd>
        <dt>Participants</dt><dd>{s.participants.length}</dd>
        <dt>Date range</dt><dd>{(local?localDate:displayDate).formatRange(s.start!,s.end!)}</dd>
        <dt>Unrecognized entries</dt><dd>{s.unknown}</dd>
        {r && <>
          <dt>Original files saved</dt><dd>{r.counts.available+r.counts.unsupported}</dd>
          <dt>Links</dt><dd>{r.groups.Links}</dd>
          <dt>Missing attachments</dt><dd>{r.counts.missing}</dd>
          <dt>Ambiguous references</dt><dd>{r.counts.ambiguous}</dd>
          <dt>Corrupt ZIP entries</dt><dd>{r.counts.corrupt}</dd>
          <dt>Flagged previews</dt><dd>{r.counts.unsupported}</dd>
          <dt>Unlinked files</dt><dd>{r.unlinked}</dd>
          <dt>Attachment data</dt><dd>{bytes(r.storedBytes)}</dd>
          {r.storageDelta !== undefined && <><dt>Storage change (estimated)</dt><dd>{bytes(r.storageDelta)}</dd></>}
          {r.elapsed !== undefined && <><dt>Import time</dt><dd>{(r.elapsed/1000).toFixed(2)} s</dd></>}
        </>}
      </dl>
      <p>{r ? "Flags reflect the saved archive. Playback depends on this device. Keep the original export as a backup." : "This earlier import has no attachment index. Reimport the original file to build galleries."}</p>
      {s.warnings.map(w=><p key={w}>{w}</p>)}
      {!!imports?.length && <details className="mt-3">
        <summary>Import history · {imports.length}</summary>
        {imports.map((r,i)=><p key={i}><strong>{r.file}</strong> · {bytes(r.bytes)} · {new Date(r.at).toLocaleString()}<br/>
          {r.transcript && <>{r.transcript} · </>}{r.order} · {r.received-r.skipped} added · {r.skipped} skipped · {r.recovered} files recovered</p>)}
      </details>}
    </dialog>
  </>;
}
