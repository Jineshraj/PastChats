import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { linkNames, matchAssets } from "../src/core/archive.ts";
import { parseWhatsApp } from "../src/core/parsers/whatsapp.ts";
import { buildPage, emptyFilters, highlights, PAGE, searchIndex } from "../src/core/search.ts";
import { selectedText, sendText } from "../src/core/selection.ts";
import { whatsappCaption as caption } from "../src/core/archive.ts";

const find = (index,filter,saved)=>searchIndex(index,{...emptyFilters,...filter},saved);

test("Unicode substring matches map back to complete source graphemes",()=>{
  const entries = [
    ["നമസ്കാരം മലയാളം","മലയാളം","മലയാളം"],
    ["Cafe\u0301 and CAFÉ","fé","fe\u0301"],
    ["a 👩‍💻 project","👩","👩‍💻"],
    ["İstanbul 🏡","STAN","stan"],
    ["مرحبا بالعالم","العالم","العالم"],
    ["a+b <b> [x]","[x]","[x]"],
  ];
  for (const [text,query,expected] of entries) {
    assert.deepEqual(find(buildPage([{text,sequence:0,type:"text"}]),{query}),[0]);
    const [first] = highlights(text,query);
    assert.equal(text.slice(...first),expected);
  }
  assert.deepEqual(highlights("Cafe\u0301 CAFÉ","fé"),[[2,5],[8,10]]);
  assert.deepEqual(highlights("abc",""),[]);
});

test("Telegram destinations respect message filters and don't duplicate text hits",()=>{
  const rows=["Guide","guide.example","Other"].map((text,i)=>({
    sequence:PAGE+i,sender:i===2?"Bo":"Ana",timestamp:Date.UTC(2026,1,14),text,type:"text",telegram:{hasLink:true}
  }));
  const page=buildPage(rows);
  const links=new Map(rows.map((r,i)=>[r.sequence,i]));
  const run=(filters,saved)=>searchIndex(page,{...emptyFilters,query:"guide.example",...filters},saved,false,links);
  assert.deepEqual(run({kind:"link"}),[PAGE,PAGE+1,PAGE+2]);
  assert.deepEqual(run({sender:"Ana"}),[PAGE,PAGE+1]);
  assert.deepEqual(run({from:"2026-02-15"}),[]);
  assert.deepEqual(run({kind:"audio"}),[]);
  assert.deepEqual(run({},new Set([PAGE+2])),[PAGE+2]);
  assert.deepEqual(find(page,{query:"guide.example"}),[PAGE+1]);
});

test("inclusive UTC calendar bounds, sender, bookmarks and system filters intersect", async ()=>{
  const {messages} = await parseWhatsApp(new Blob([await readFile("tests/fixtures/android.txt")]));
  const page = buildPage(messages);
  assert.deepEqual(find(page,{kind:"system"}),[0]);
  assert.deepEqual(find(page,{sender:"Alex",query:"MEET"}),[2,4]);
  assert.deepEqual(find(page,{sender:"മീര",from:"2025-06-18",to:"2025-06-18"}),[1,3]);
  assert.deepEqual(find(page,{query:"meet"},new Set([0,4])),[4]);
  assert.deepEqual(find(page,{from:"2025-06-19",to:"2025-06-18"}),[]);
  const unknown = buildPage([{type:"unknown",text:"raw line",timestamp:null,sequence:0}]);
  assert.deepEqual(find(unknown,{kind:"unknown"}),[0]);
  assert.deepEqual(find(unknown,{to:"2025-06-19"}),[]);
});

test("attachment, link and plain text filters include missing media and original captions",()=>{
  const rows = ["photo.png (file attached)\ncaption","<attached: movie.webm>","<attached: note.opus>",
    "https://example.invalid/","<attached: notes.pdf>","<attached: hi.webp>","plain","<Media omitted>"]
    .map((text,sequence)=>({text,type:"text",sequence}));
  matchAssets(rows,[]);
  const page = buildPage(rows);
  for (const [kind,n] of Object.entries({image:0,video:1,audio:2,link:3,document:4,sticker:5,media:7})) {
    assert.deepEqual(find(page,{kind}),[n]);
  }
  assert.deepEqual(find(page,{kind:"image",query:"CAPTION"}),[0]);
  const structured=buildPage(["caption","","<attached: book.pdf>"].map((text,sequence)=>({
    text,sequence,type:"text",attachments:[{kind:"image"}],
  })),false);
  assert.deepEqual(find(structured,{kind:"text"}),[0,2]);
  assert.deepEqual(find(structured,{kind:"image"}),[0,1,2]);
  assert.deepEqual(find(page,{kind:"text"}),[0,3,6]);
});

test("block postings agree with full scan across 105,000 messages", t=>{
  const rows = Array.from({length:105000},(_,sequence)=>({
    sequence,text:"Synthetic message "+sequence+" 🌻 "+(sequence%7===0?"കോഴി":"test"),type:"text",
  }));
  const pages = [];
  const start = performance.now();
  for (let i=0;i<rows.length;i+=PAGE) pages.push(buildPage(rows.slice(i,i+PAGE)));
  t.diagnostic("Index only "+Math.round(performance.now()-start)+" ms");
  for (const query of ["2047","2048","കോഴി","🌻","message 104999","e","no-match"]) {
    const start = performance.now();
    const results = pages.flatMap(page=>find(page,{query}));
    t.diagnostic(query+" "+Math.round(performance.now()-start)+" ms");
    assert.deepEqual(results,rows.filter(row=>row.text.includes(query)).map(row=>row.sequence));
  }
});

test("standalone WhatsApp filenames are separated from ordinary prose in messages and shares",()=>{
  const texts=["Please call if you like (file attached)","The reference is <attached: notes> and the cost is $55.",
    "Here is <attached: photo.jpg> in a sentence","<attached: notes>","https://example.invalid/page.pdf (file attached)"];
  const rows=texts.map((text,sequence)=>({text,sequence,sender:"Alex",platform:"whatsapp"}));
  assert.equal(matchAssets(rows,[]).filter(a=>a.kind!=="link").length,0);
  for (const row of rows) {
    assert.equal(caption(row.text),row.text);
    assert.equal(selectedText([row],false,false),row.text);
  }
  const real="\u200e<attached: files/മലയാളം 🌻.jpg>\r\nCaption";
  assert.equal(caption(real),"Caption");
  assert.equal(matchAssets([{sequence:0,text:real}],[]).length,1);
});

test("link extraction keeps balanced URL punctuation and trims surrounding prose",()=>{
  for(const url of ["https://example.invalid/Article_(2025)","https://example.invalid/(a(b))",
    "https://[::1]","https://example.invalid/x?q=[a]","https://example.invalid/മലയാളം"]) {
    assert.deepEqual([...linkNames("("+url+"). "+url+"!")],[url,url]);
  }
});

test("attachment markers are excluded and blank shares never touch the clipboard",async ()=>{
  assert.equal(caption("photo.jpg (file attached)"),"");
  assert.equal(caption("Report #3.pdf(file attached)"),"");
  assert.equal(caption("<Media omitted>"),"");
  assert.equal(caption("IMG-20260401-WA0001.jpg"),"");
  assert.equal(caption("\u200e<attached: photo.jpg>\nമീര 🌻"),"മീര 🌻");
  assert.equal(caption("photo.jpg (file attached)\nFamily photo"),"Family photo");
  const sent=[];
  const device={share:p=>sent.push(p),clipboard:{writeText:t=>sent.push(t)}};
  for(const share of [true,false]) await assert.rejects(sendText("  \n",share,device),/No text/);
  assert.deepEqual(sent,[]);
});

test("shared times follow each reader's clock without changing source data",()=>{
  const row={sequence:0,text:"Hello",sender:null,timestamp:1743948000000,platform:"telegram",originalTimestamp:"1743948000"};
  const preview=overrides=>selectedText([{...row,...overrides}],false,true);
  assert.equal(selectedText([row],false,true),"[6 Apr 2025, 14:00:00 UTC] Hello");
  assert.equal(row.originalTimestamp,"1743948000");
  assert.equal(preview({originalTimestamp:"2025-04-06T14:00:00"}),"[6 Apr 2025, 14:00:00] Hello");
  assert.equal(preview({originalTimestamp:"2025-04-06T14:00:00+02:00"}),"[6 Apr 2025, 14:00:00 UTC+02:00] Hello");
  assert.equal(preview({originalTimestamp:"2025-04-06T14:00:00.550Z"}),"[6 Apr 2025, 14:00:00 UTC] Hello");
  assert.equal(preview({originalTimestamp:"bad date +04:00"}),"[6 Apr 2025, 14:00:00 UTC] Hello");
  assert.equal(preview({platform:"messenger",originalTimestamp:"2025-04-06T14:00:00.000Z"}),"[6 Apr 2025, 14:00:00 UTC] Hello");
  assert.equal(preview({timestamp:null}),"Hello");
  assert.equal(preview({timestamp:NaN}),"Hello");
  assert.equal(preview({timestamp:0}),"[1 Jan 1970, 00:00:00 UTC] Hello");
});

test("share is text only, preserves order, handles fallback and respects cancellation",async ()=>{
  const rows = [
    {text:"hello\n🌻",sender:"A",platform:"whatsapp",timestamp:Date.UTC(2026,0,31,12,30,1),originalTimestamp:"31/01/2026, 12:30:01 PM",sequence:5},
    {text:"മീര",sender:"B",platform:"whatsapp",timestamp:Date.UTC(2026,0,31,12,30),originalTimestamp:"31/01/2026, 12:30 PM",sequence:1}
  ];
  assert.equal(selectedText(rows,false,false),"മീര\n\nhello\n🌻");
  assert.equal(selectedText(rows,true,true),"[31 Jan 2026, 12:30] B: മീര\n\n[31 Jan 2026, 12:30:01] A: hello\n🌻");
  assert.equal(selectedText(rows,false,true),"[31 Jan 2026, 12:30] മീര\n\n[31 Jan 2026, 12:30:01] hello\n🌻");
  const text = selectedText(rows,true,false);
  const copied = [];
  const device = {clipboard:{writeText:t=>copied.push(t)}};
  await sendText(text,true,device);
  assert.deepEqual(copied,[text]);
  device.share = payload=>assert.deepEqual(payload,{text});
  assert.equal(await sendText(text,true,device),"Shared");
  device.share = ()=>{throw new DOMException("cancel","AbortError");};
  assert.equal(await sendText(text,true,device),"Cancelled");
  assert.deepEqual(copied,[text]);
  device.canShare = ()=>false;
  await sendText(text,true,device);
  assert.deepEqual(copied,[text,text]);
  await assert.rejects(sendText(text,false,{}));
});

test("a failed share can copy, cancellation never copies and denied clipboard stays explicit", async()=>{
  const calls=[];
  const device={share:async()=>{throw new DOMException("denied","NotAllowedError");},
    clipboard:{writeText:async value=>calls.push(value)}};
  const value="മീര 🌻\nsecond";
  assert.match(await sendText(value,true,device),/Copied/);
  device.share=async()=>{throw {name:"AbortError"};};
  assert.equal(await sendText(value,true,device),"Cancelled");
  assert.deepEqual(calls,[value]);
  device.canShare=()=>{throw new TypeError("unavailable");};
  assert.match(await sendText(value,true,device),/Copied/);
  assert.deepEqual(calls,[value,value]);
  device.clipboard.writeText=async()=>{throw new Error("denied");};
  await assert.rejects(sendText(value,true,device),/denied/);
});
