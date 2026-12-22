import "fake-indexeddb/auto";
import Dexie from "dexie";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initialFolders } from "../src/core/library.ts";
import { parseWhatsApp } from "../src/core/parsers/whatsapp.ts";
import { db, loadMessages, setBookmark } from "../src/db/library.ts";
import { exportBackup } from "../src/db/backup.ts";
import { verifyBackup } from "../src/db/restore.ts";

test("v2 TXT pages survive migration, bookmarking and a portable restore",async()=>{
  const previous=new Dexie("PastChatsDB");
  previous.version(2).stores({
    folders:"id, parentId, platform",conversations:"id, parentId, platform, lastOpenedAt",
    messages:"[conversationId+sequence]",
  });
  const {messages,preview}=await parseWhatsApp(new Blob([await readFile("tests/fixtures/ios.txt")]));
  const {samples,needsChoice,...summary}=preview;
  await previous.folders.bulkAdd(initialFolders());
  await previous.conversations.add({id:"prior",parentId:"whatsapp",kind:"conversation",name:"Old TXT",
    platform:"whatsapp",createdAt:1,updatedAt:1,favorite:false,lastOpenedAt:0,summary});
  const rows=messages.map(m=>({...m,conversationId:"prior"}));
  await previous.messages.bulkAdd(rows);
  previous.close();
  assert.deepEqual(await loadMessages("prior",0,rows.length),rows);
  await setBookmark("prior",0,true);
  const signal=new AbortController().signal;
  const file=await exportBackup("prior",signal,()=>{});
  const checked=await verifyBackup(file,signal,()=>{});
  await checked.restore({});
  const restored=await db.conversations.filter(chat=>chat.id!=="prior").first();
  const copies=await loadMessages(restored.id,0,rows.length);
  assert.deepEqual(copies.map(({conversationId,...body})=>body),messages);
  assert.ok(await db.bookmarks.get([restored.id,0]));
  db.close();
});
