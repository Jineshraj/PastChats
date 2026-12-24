import test from "node:test";
import assert from "node:assert/strict";
import { deletionSnapshot, initialFolders, pathTo, planChange } from "../src/core/library.ts";

function fixture() {
  const rows = initialFolders();
  const create = (name, parentId, kind = "folder") => {
    const { save } = planChange(rows, { type: "create", kind, name, parentId });
    rows.push(save);
    return save;
  };
  const folder = create("കുടുംബം 👨‍👩‍👧‍👦", "whatsapp");
  const nested = create("旅行", folder.id);
  const chat = create("ഓർമ്മകൾ 🌻 مرحبا", nested.id, "conversation");
  return { rows, folder, nested, chat, create };
}

test("empty library starts with four protected platform folders", () => {
  const rows = initialFolders();
  assert.deepEqual(rows.map(r => r.name), ["WhatsApp", "Telegram", "Messenger", "Instagram"]);
  for (const type of ["delete","rename","move"]) {
    assert.throws(() => planChange(rows, { type, id:"whatsapp" }), /protected/);
  }
});

test("nested breadcrumbs preserve Unicode, emoji sequences and Malayalam", () => {
  const { rows, chat } = fixture();
  assert.deepEqual(pathTo(rows, chat).map(i => i.name),
    ["WhatsApp", "കുടുംബം 👨‍👩‍👧‍👦", "旅行", "ഓർമ്മകൾ 🌻 مرحبا"]);
  assert.equal(planChange(rows, {type:"rename", id:chat.id, name:"  അമ്മ 🌼  "}).save.name,"അമ്മ 🌼");
});

test("rejects cycles, cross-platform moves and invalid parents", () => {
  const { rows, folder, nested, chat } = fixture();
  for (const parentId of [folder.id, nested.id, chat.id, "telegram", "root", "unknown"]) {
    assert.throws(() => planChange(rows, { type:"move", id:folder.id, parentId }));
  }
  const move = planChange(rows, { type:"move", id:chat.id, parentId:"whatsapp" });
  assert.equal(move.save.parentId, "whatsapp");
  assert.equal(move.save.id, chat.id);
});

test("folder names must be nonblank and unique within the same parent", () => {
  const { create } = fixture();
  create("Café","whatsapp");
  assert.throws(() => create("  CAFE\u0301 ", "whatsapp"), /already exists/);
  assert.throws(() => create(" ", "telegram"));
  create("Café","telegram");
});

test("delete checks confirmed count and includes the entire subtree only", () => {
  const { rows, folder, nested, chat } = fixture();
  const action = { type:"delete", id:folder.id, count:3 };
  assert.deepEqual(planChange(rows, action).remove,[folder.id,nested.id,chat.id]);
  assert.throws(() => planChange(rows, { ...action, count:1 }), /changed/);
});

test("favorite and recency updates preserve conversation identity", () => {
  const { rows, chat } = fixture();
  const id = chat.id;
  assert.ok(planChange(rows, { type:"open", id }).save.lastOpenedAt);
  assert.deepEqual(planChange(rows, { type:"favorite", id }).save, { ...chat, favorite:true });
});

test("a reviewed delete rejects a same-count swap or merge from another tab",()=>{
  const {rows,folder,chat}=fixture();
  const action={type:"delete",id:folder.id,count:3,reviewed:deletionSnapshot(rows,folder.id)};
  assert.equal(planChange([...rows].reverse(),action).remove.length,3);
  for(const patch of [{id:"replaced"},{imports:[{}]},{name:"Changed"}])
    assert.throws(()=>planChange(rows.map(i=>i===chat?{...i,...patch}:i),action),/changed/);
});
