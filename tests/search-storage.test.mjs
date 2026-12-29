import "fake-indexeddb/auto";
import Dexie from "dexie";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initialFolders } from "../src/core/library.ts";
import { parseWhatsApp } from "../src/core/parsers/whatsapp.ts";
import { emptyFilters, searchIndex } from "../src/core/search.ts";
import { applyAction, searchPage, setBookmark, loadMessages } from "../src/db/library.ts";

test("v3 imports upgrade in place, backfill pages, and delete marks and index with the folder",async ()=>{
  const legacy = new Dexie("PastChatsDB");
  legacy.version(3).stores({
    folders:"id, parentId, platform",conversations:"id, parentId, platform, lastOpenedAt",
    messages:"[conversationId+sequence]",assets:"[conversationId+index], [conversationId+group+index]",
    files:"[conversationId+index]",
  });
  const {messages,preview} = await parseWhatsApp(new Blob([await readFile("tests/fixtures/android.txt")]));
  const id = "previous";
  const rows = messages.map(m=>({...m,conversationId:id}));
  await legacy.folders.bulkAdd([...initialFolders(),{id:"group",parentId:"whatsapp",kind:"folder",name:"Group",platform:"whatsapp"}]);
  await legacy.conversations.add({id,kind:"conversation",summary:preview,name:"Earlier",platform:"whatsapp",parentId:"group"});
  await legacy.messages.bulkAdd(rows);
  legacy.close();

  const page = await searchPage(id,0,rows.length);
  assert.deepEqual(searchIndex(page,{...emptyFilters,query:"നമസ്കാരം"}),[1]);
  assert.deepEqual(await loadMessages(id,0,rows.length),rows);
  const check = new Dexie("PastChatsDB");
  await check.open();
  assert.equal(check.verno,4);
  assert.equal(await check.table("searchPages").count(),1);
  // Older pages can omit the Text bit from captions. Ignore their cached masks.
  await check.table("searchPages").put({conversationId:id,start:0,packed:"[]"});
  const stored = await searchPage(id,0,rows.length);
  assert.equal((await check.table("searchPages").get([id,0])).captions,true);
  assert.deepEqual(stored,page);
  await setBookmark(id,1,true);
  await setBookmark(id,1,true);
  assert.equal(await check.table("bookmarks").count(),1);
  await setBookmark(id,1,false);
  assert.equal(await check.table("bookmarks").count(),0);
  await setBookmark(id,2,true);
  await applyAction({type:"delete",id:"group",count:2});
  for (const table of ["messages","searchPages","bookmarks","conversations"]) assert.equal(await check.table(table).count(),0);
  await assert.rejects(setBookmark(id,2,true));
  await assert.rejects(searchPage(id,0,rows.length));
  check.close();
});
