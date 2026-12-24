// Generated in memory. All names, dates, account fields and media are synthetic.
import { BlobReader, BlobWriter, ZipWriter } from "@zip.js/zip.js/lib/zip-core.js";
export const single={
  name:"Notes 🌻", type:"personal_chat", id:6001, messages:[
    {id:101,type:"message",date:"2025-04-05T09:02:03",date_unixtime:"1743832923",from:"Alex",
      text:["Hello ",{type:"bold",text:"മലയാളം"}," 🌻 ",{type:"text_link",text:"guide",href:"https://example.invalid/page"}]},
    {id:102,type:"message",date:"2025-04-05T09:03:00",from:"മീര",reply_to_message_id:101,
      text:"<img src='https://example.invalid/x'>",photo:"chats/chat_01/photos/a.png"},
    {id:103,type:"service",date:"2025-04-06T00:01:05",actor:"Alex",action:"invite_members",members:["Kim"],text:""},
    {id:104,type:"message",date_unixtime:"1743948000",from:"Kim",media_type:"voice_message",file:"chats/chat_01/voice_messages/1.ogg",text:""},
    {id:105,type:"message",date:"2025-04-07T08:01:02",from:"Kim",file:"chats/chat_01/files/info.txt",
      text:"Line one\nLine two",text_entities:[{type:"italic",text:"Line one\nLine two"}]},
    {id:106,type:"message",date:"bad",from:"Alex",text:"Unrecognized date",reply_to_message_id:999},
    {id:107,type:"message",date:"2025-04-07T09:03:00",from:"Kim",text:"",photo:"(File not included. Change data exporting settings to download.)"},
  ]
};
export const multi={
  personal_information:{first_name:"ACCOUNT_PRIVATE"},sessions:{list:[{ip:"SESSION_PRIVATE"}]},
  contacts:{list:[{first_name:"CONTACT_PRIVATE"}]},profile_pictures:[{photo:"profile_pictures/private.png"}],
  chats:{list:[single,{id:6002,name:"Skip me",type:"private_group",messages:[
    {id:101,type:"message",date:"2025-04-05T09:02:03",from:"Other",text:"UNSELECTED_PRIVATE",photo:"chats/chat_02/photos/a.png"}
  ]},{id:6003,name:"Empty",type:"personal_chat",messages:[]}]},
  left_chats:{list:[{name:"Old group",type:"private_group",messages:[
    {id:101,type:"message",date:"2025-04-04T12:00:00",from:"Sam",text:"Other selected chat",file:"chats/chat_03/files/readme.txt"}
  ]}]}
};
export const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
export async function telegramZip(data=multi,extra={}) {
  const writer=new ZipWriter(new BlobWriter(),{useWebWorkers:false});
  const files={"result.json":JSON.stringify(data),"chats/chat_01/photos/a.png":png,
    "chats/chat_01/voice_messages/1.ogg":"OggS synthetic","chats/chat_01/files/info.txt":"Local note",
    "chats/chat_02/photos/a.png":"UNSELECTED_PRIVATE","chats/chat_03/files/readme.txt":"Local group note",
    "profile_pictures/private.png":"ACCOUNT_PRIVATE","lists/other_data.json":"SESSION_PRIVATE",
    "unrelated.txt":"15/04/2025, 10:00 - Me: unrelated account text",...extra};
  for (const [path,content] of Object.entries(files))
    await writer.add("Export/"+path,new BlobReader(new Blob([content])));
  return new File([await writer.close()],"Telegram.zip");
}
