// Synthetic Messenger exports, generated locally. No account data or originals.
import { BlobReader,BlobWriter,ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
import { png } from "./telegram-fixture.mjs";

export const oldText=text=>Buffer.from(text,"utf8").toString("latin1");
export const base="your_facebook_activity/messages/";
export const thread="inbox/synthetic_42";
const folder=base+thread+"/";
const start=1714950000000;
const header={thread_path:thread,title:oldText("Café 🌻"),participants:[{name:oldText("മീര")},{name:"Alex"},{name:"Silent"}]};
export const recent={...header,messages:[
  {sender_name:"Alex",timestamp_ms:start+6000,type:"Unsubscribe",users:[{name:"Robin"}]},
  {sender_name:"Alex",timestamp_ms:start+5000,sticker:{uri:base+"stickers_used/123.png"}},
  {sender_name:"Alex",timestamp_ms:start+4000,share:{link:"https://example.invalid/clip"},files:[{uri:"files/info.txt"}]},
  {sender_name:"Alex",timestamp_ms:start+3000,audio_files:[{uri:"messages/"+thread+"/audio/voice.ogg"}]},
  {sender_name:oldText("മീര"),timestamp_ms:start+2000,photos:[{uri:folder+"photos/pic.png"}],
    content:"Hello മലയാളം",reactions:[{actor:oldText("Zoë"),reaction:oldText("❤️")}]}
]};
export const older={...header,messages:[
  {sender_name:"Alex",timestamp_ms:start+1000,content:"repeat"},
  {sender_name:"Alex",timestamp_ms:start+1000,content:"repeat"},
  {sender_name:oldText("മീര"),timestamp_ms:String(start),content:oldText("മലയാളം 🎉 café")+" 東京"}
]};
export const file=(data,n=1)=>new File([JSON.stringify(data)],"message_"+n+".json");
export async function messengerZip(extra={}) {
  const z=new ZipWriter(new BlobWriter(),{useWebWorkers:false});
  const files={
    [folder+"message_2.json"]:JSON.stringify(older),[folder+"message_1.json"]:JSON.stringify(recent),
    [folder+"photos/pic.png"]:png,[folder+"audio/voice.ogg"]:"OggS synthetic",
    [folder+"files/info.txt"]:"local note",[base+"stickers_used/123.png"]:png,
    [base+"archived_threads/second_13/message_1.json"]:JSON.stringify({title:"Archive",participants:[{name:"Kim"}],
      messages:[{sender_name:"Kim",timestamp_ms:start,content:"Second chat"}]}),
    [base+"inbox/private_11/message_1.json"]:JSON.stringify({title:"Skip me",participants:[{name:"Other"}],
      messages:[{sender_name:"Other",timestamp_ms:start,content:"UNSELECTED_PRIVATE",photos:[{uri:"photos/pic.png"}]}]}),
    [base+"inbox/private_11/photos/pic.png"]:"UNSELECTED_PRIVATE",
    "personal_information/profile.json":"ACCOUNT_PRIVATE",
    "account/message_1.json":"ACCOUNT_PRIVATE",
    "other_data/irrelevant.json":"broken account JSON",
    "your_facebook_activity/posts/message_1.json":"ACCOUNT_PRIVATE",
    ...extra
  };
  for(const [path,data] of Object.entries(files)) await z.add("Download/"+path,new BlobReader(new Blob([data])));
  return new File([await z.close()],"facebook.zip");
}
