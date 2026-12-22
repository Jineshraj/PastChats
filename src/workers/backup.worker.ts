import { ArchiveError } from "@/core/archive";
import type { BackupRequest, BackupResponse } from "@/core/backup";
import { exportBackup } from "@/db/backup";
import { verifyBackup } from "@/db/restore";

const send=(message:BackupResponse)=>self.postMessage(message);
const controller=new AbortController();
let verified:Awaited<ReturnType<typeof verifyBackup>> | undefined;
let last="";
function progress(percent:number,stage:string) {
  if (last!==stage+percent) send({type:"progress",stage,percent});
  last=stage+percent;
}

self.onmessage=async ({data}:MessageEvent<BackupRequest>)=>{
  if (data.type==="cancel") return controller.abort();
  try {
    if (data.type==="export") {
      const blob=await exportBackup(data.scope,controller.signal,progress,data.handle);
      send({type:"exported",blob});
    } else if (data.type==="verify") {
      verified=await verifyBackup(data.file,controller.signal,progress);
      send({type:"verified",summary:verified.summary});
    } else if (verified) {
      const estimate=await navigator.storage?.estimate().catch(()=>({}));
      await verified.restore(estimate ?? {});
      send({type:"restored"});
    }
  } catch (error) {
    if (controller.signal.aborted) return send({type:"cancelled"});
    const reason=error instanceof ArchiveError ? error.message :
      error instanceof Error && error.name==="QuotaExceededError" ? "Not enough space. Free some storage and try again." :
      data.type==="export" ? "Could not complete the backup. Check disk space and access to the destination." :
      data.type==="verify" ? "Backup verification failed. Choose an intact .pastchats.zip file." :
      "Restore failed. No records were added.";
    send({type:"error",reason});
  }
};
