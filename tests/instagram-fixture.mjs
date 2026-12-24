// Synthetic data only. Keep original exports and account data out of the repo.
import { BlobReader, BlobWriter, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { png } from "./telegram-fixture.mjs";
import { oldText } from "./messenger-fixture.mjs";

export const root="your_instagram_activity/messages/";
export const thread="inbox/studio_453/";
const header={title:"Studio 🌿",participants:[{name:"Noor"},{name:"Mina"},{name:"Quiet"}],
  thread_path:thread.slice(0,-1),is_still_participant:true};
const t=Date.parse("2024-03-10T04:59:59.500Z");
export const first={...header,messages:[
  {sender_name:"Noor",timestamp_ms:t+7201000,share:{link:"https://example.invalid/reel/42",share_text:"Studio share"}},
  {sender_name:"Mina",timestamp_ms:t+2000,audio_files:[{uri:"audio/voice.m4a"}]},
  {sender_name:"Noor",timestamp_ms:t+1000,content:oldText("മലയാളം 🌻"),reactions:[{actor:"Mina",reaction:"💚"}],
    photos:[{uri:root+thread+"photos/1.png"}]}
]};
export const second={...header,messages:[
  {sender_name:"Mina",timestamp_ms:t,content:"Good night"},
  {sender_name:"Mina",timestamp_ms:t,content:"Good night"}
]};
export const part=(data,n=1)=>new File([JSON.stringify(data)],"message_"+n+".json");
export async function instagramZip(extra={}) {
  const z=new ZipWriter(new BlobWriter(),{useWebWorkers:false});
  const items={
    [root+thread+"message_2.json"]:JSON.stringify(second),
    [root+thread+"message_1.json"]:JSON.stringify(first),
    [root+thread+"photos/1.png"]:png,
    [root+thread+"audio/voice.m4a"]:"synthetic unsupported audio",
    [root+"message_requests/another_44/message_1.json"]:JSON.stringify({title:"Another",participants:[{name:"Sam"}],
      messages:[{sender_name:"Sam",timestamp_ms:t,content:"PRIVATE_UNSELECTED",photos:[{uri:"photos/1.png"}]}]}),
    [root+"message_requests/another_44/photos/1.png"]:"PRIVATE_MEDIA",
    "your_instagram_activity/posts/message_1.json":"PRIVATE_OTHER",
    "personal_information/profile.json":"PRIVATE_ACCOUNT",
    ...extra
  };
  for (const [path,value] of Object.entries(items))
    await z.add("Download/"+path,new BlobReader(new Blob([value])));
  return new File([await z.close()],"instagram.zip");
}
