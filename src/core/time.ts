// Instagram exports supply an instant. Keep it unchanged in IndexedDB and
// backups. All calendar calculations use the viewing device's local zone.
export const localDate=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric"});
export const localZone=localDate.resolvedOptions().timeZone || "local time";
export const localClock=new Intl.DateTimeFormat("en-GB",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
const withOffset=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"long"});
export const localStamp=(ms:number)=>withOffset.format(ms);

export function localDay(ms:number) {
  const date=new Date(ms);
  return [String(date.getFullYear()).padStart(4,"0"),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}

// A local calendar day can span 23 or 25 hours. Construct each midnight
// independently, including the exclusive boundary after the final date.
export function midnight(ymd:string,local:boolean,next=false) {
  if (!local) return Date.parse(ymd)+(next?86400000:0);
  const [year,month,date]=ymd.split("-").map(Number);
  return new Date(year,month-1,date+(next?1:0)).getTime();
}
