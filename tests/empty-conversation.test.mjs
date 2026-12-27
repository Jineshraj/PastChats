import "fake-indexeddb/auto";
import { db } from "../src/db/library.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { telegramZip,single } from "./telegram-fixture.mjs";

test("empty imports preserve identity and refuse changed, filled or multiple destinations", {skip:!existsSync("public/app/import-worker.js")}, async () => {
  globalThis.self=globalThis;
  const sent=[];
  globalThis.postMessage=response=>sent.push(response);
  runInThisContext(await readFile("public/app/import-worker.js","utf8"));
  const request=async data=>{await self.onmessage({data});return sent.at(-1);};
  await db.open();
  // Simulate an entry opened in another tab while the import dialog stays open.
  const empty={kind:"conversation",id:crypto.randomUUID(),platform:"telegram",parentId:"telegram",
    name:"Saved name",favorite:true,lastOpenedAt:20,createdAt:10,updatedAt:10};
  const pinned={type:"save",emptyId:empty.id,name:empty.name,parentId:empty.parentId};
  const conversations=db.table("conversations");
  await conversations.add(empty);
  const readChat={type:"read",file:new File([JSON.stringify(single)],"result.json"),order:"auto"};
  for (const change of [{name:"Renamed"},{parentId:"moved"},{platform:"instagram"},null]) {
    assert.equal((await request(readChat)).type,"preview");
    if (change) await conversations.put({...empty,...change});
    else await conversations.delete(empty.id);
    assert.match((await request(pinned)).reason,/conversation changed/);
    assert.deepEqual(await conversations.get(empty.id),change?{...empty,...change}:undefined);
  }
  await conversations.add(empty);
  assert.equal((await request({type:"read",file:await telegramZip(),order:"auto"})).type,"catalog");
  assert.equal((await request({type:"select",selection:[0,1]})).type,"preview");
  assert.match((await request(pinned)).reason,/Choose one chat/);
  assert.deepEqual(await conversations.get(empty.id),empty);
  await request(readChat);
  assert.deepEqual(await request(pinned),{type:"saved",id:empty.id});
  const filled=await conversations.get(empty.id);
  assert.equal(filled.favorite,true);
  assert.equal(filled.createdAt,empty.createdAt);
  assert.equal(filled.imports[0].file,"result.json");
  assert.equal(filled.summary.count,single.messages.length);
  await request(readChat);
  assert.match((await request(pinned)).reason,/no longer empty/);
  assert.deepEqual(await conversations.get(empty.id),filled);
  assert.equal(await conversations.count(),1);
  assert.equal(await db.table("messages").count(),single.messages.length);
  db.close();
});
