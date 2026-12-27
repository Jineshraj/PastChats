import { test } from "node:test";
import assert from "node:assert/strict";
import { initialFolders } from "../src/core/library.ts";
import { libraryInfo, chatDates } from "../src/core/libraryInfo.ts";

const folder={kind:"folder",id:"f",platform:"telegram",name:"Family",parentId:"telegram"};
const chat={kind:"conversation",id:"a",name:"Café 🌿",platform:"telegram",parentId:"f",createdAt:2};
const other={...chat,id:"b",name:"CAFE\u0301 🌿",createdAt:1,parentId:"telegram",summary:{count:1,start:0,end:86400000}};
const items=[...initialFolders(),folder,chat,other,{...chat,id:"c",platform:"whatsapp",parentId:"whatsapp"}];

test("Same-platform copies have stable display labels independent of list order",()=>{
  for (const entries of [items,[...items].reverse()]) {
    const info=libraryInfo(entries);
    assert.equal(info.path(chat),"Telegram / Family / Café 🌿 · 2 of 2");
    assert.equal(info.numbers.get("b"),"1 of 2");
    assert.equal(info.numbers.has("c"),false);
    assert.equal(info.count(folder),"1 item");
    assert.equal(info.count(chat),"0 messages");
    assert.equal(info.count(other),"1 message");
    assert.equal(info.count(info.byId.get("telegram")),"2 items");
    assert.equal(chatDates(chat),"");
    assert.match(chatDates(other),/1970/);
  }
});

test("Name conflicts include normalized siblings and repeated imports but exclude self and other folders",()=>{
  const info=libraryInfo(items);
  assert.equal(info.conflicts("f",[" café 🌿 "]),1);
  assert.equal(info.conflicts("f",[chat.name],"a"),0);
  assert.equal(info.conflicts("instagram",[chat.name]),0);
  assert.equal(info.conflicts("f",["മലയാളം","മലയാളം","മലയാളം",chat.name]),2);
  assert.equal(info.conflicts("f",["🌿","🌻"]),0);
});
