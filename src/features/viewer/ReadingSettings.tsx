import { localZone } from "@/core/time";
import type { Platform } from "@/core/platforms";
import { useRef, useState } from "react";
import { Minus, Plus, SlidersHorizontal, X } from "lucide-react";
import { changePerspective } from "@/db/library";

type SizeProps={size:number;resize:(size:number)=>void};

export function TextSize({size,resize}:SizeProps) {
  return <div className="size-controls ml-auto" role="group" aria-label="Message text size">
    <button title="Decrease text size" disabled={size<=13} onClick={()=>resize(size-1)}><Minus/></button>
    <button title="Reset text size" onClick={()=>resize(15)} aria-label={"Reset text size, currently "+size+" pixels"}>Aa</button>
    <button title="Increase text size" disabled={size>=24} onClick={()=>resize(size+1)}><Plus/></button>
  </div>;
}

export function ReadingSettings({id,platform,perspective,participants,size,resize}:SizeProps & {
  id:string;platform:Platform;perspective?:string;participants:string[];
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [error,setError]=useState(false);
  async function choose(value:string) {
    setError(false);
    try {
      await changePerspective(id,value);
    } catch { setError(true); }
  }
  return <>
    <button className="reading-settings ml-auto" title="Reading settings" aria-label="Reading settings"
      aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}>
      <SlidersHorizontal/><span>Reading</span>
    </button>
    <dialog ref={dialog} className="reading-dialog" aria-labelledby="reading-title">
      <div className="flex items-center justify-between">
        <h2 id="reading-title">Reading settings</h2>
        <button title="Close" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <label className="perspective">My Perspective
        <select value={perspective ?? ""} aria-describedby="perspective-help" onChange={e=>choose(e.target.value)}>
          <option value="">Neutral</option>
          {participants.map(name=><option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <p id="perspective-help">Choose whose messages appear on the right in this chat. Neutral keeps everyone on the left.</p>
      {error && <p role="alert">Couldn’t save this perspective. Please try again.</p>}
      <div className="reading-size flex items-center gap-2">
        <div>Text size <output>{size} px</output></div>
        <TextSize size={size} resize={resize}/>
      </div>
      <p>Times shown {platform==="instagram" ? "in "+localZone+" (device time)" :
        platform==="messenger" ? "in UTC" : "as exported, without timezone conversion"}.</p>
      <p className="size-preview" style={{fontSize:size}}>Message preview</p>
    </dialog>
  </>;
}
