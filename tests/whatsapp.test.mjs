import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseWhatsApp } from "../src/core/parsers/whatsapp.ts";

const parse = (text, order) => parseWhatsApp(new Blob([text]), order);
const fixture = name => readFile(new URL("./fixtures/" + name + ".txt", import.meta.url), "utf8");
const original = rows => rows.map(m => m.prefix + m.text + m.ending).join("");

test("Android 12-hour, narrow spaces, notifications, Malayalam and emoji", async () => {
  const text = (await fixture("android")).replace(/\r?\n/g,"\r\n");
  const { messages, preview } = await parse(text);
  assert.equal(preview.order, "DMY");
  assert.deepEqual(preview.participants, ["മീര","Alex"]);
  assert.equal(preview.count, 6);
  assert.equal(preview.system, 1);
  assert.equal(messages[1].text,"നമസ്കാരം 🌻\r\nഇന്ന് വൈകുന്നേരം കാണാമോ?");
  assert.equal(messages[1].originalTimestamp, "18/06/2025, 9:16 am");
  assert.equal(messages[4].timestamp, Date.UTC(2025,5,19,12,1));
  assert.deepEqual(messages.map(m=>m.startsDay),[true,false,false,false,true,false]);
  assert.equal(original(messages), text);
});

test("iOS 24-hour bracketed headers, direction controls, seconds and line endings", async () => {
  const text = "\ufeff" + await fixture("ios");
  const { messages, preview } = await parse(text);
  assert.equal(preview.order, "MDY");
  assert.equal(preview.needsChoice,false);
  assert.equal(preview.system,1);
  assert.equal(preview.start, Date.UTC(2024,11,30,23,57,12));
  assert.equal(messages.at(-1).sender,"نور");
  assert.equal(original(messages), text);
});

test("ambiguous dates require a choice and both overrides change the range", async () => {
  const text = await fixture("ambiguous");
  const {preview} = await parse(text);
  assert.equal(preview.needsChoice,true);
  const {preview:dmy} = await parse(text,"DMY");
  const {preview:mdy} = await parse(text,"MDY");
  assert.equal(dmy.needsChoice,false);
  assert.equal(dmy.start,Date.UTC(2025,3,3,0,0,3));
  assert.equal(mdy.end,Date.UTC(2025,3,5,13));
});

test("malformed records remain visible and reconstruct exactly", async () => {
  const text = await fixture("malformed");
  const {messages,preview} = await parse(text);
  assert.deepEqual(messages.filter(m=>m.type==="unknown").map(m=>m.line),[1,3,4]);
  assert.equal(preview.unknown,3);
  assert.ok(preview.warnings.length);
  assert.equal(original(messages),text);
  assert.equal((await parse(await fixture("invalid"))).preview.start,null);
  assert.equal((await parse("")).preview.count,0);
  await assert.rejects(parse(new Uint8Array([255])));
  await assert.rejects(parse("a\0binary file"));
});

test("wall times, year-first headers and localized digits are independent of timezone", async () => {
  const text = "2024-02-29, 03:00 - Zoë:  🌍  \n\n2024-02-29, 25:01 - Bo: Bad clock";
  const {messages,preview} = await parse(text);
  assert.equal(preview.order,"YMD");
  assert.equal(messages[0].text," 🌍  \n");
  assert.equal(messages[1].type,"unknown");
  assert.equal(original(messages),text);
  const digits = await parse("٣١/١٢/٢٠٢٤، ١٢:٠٥ - نور: أهلا");
  assert.equal(digits.preview.start,Date.UTC(2024,11,31,12,5));
});

test("UTF-8 bytes and CRLF split between file slices remain intact", async () => {
  for (const middle of ["🌼", "\r\n"]) {
    const text = "14/04/2024, 18:00 - An: ".padEnd(512*1024-1,"a") + middle + "tail\r\n";
    const result = await parse(text);
    assert.equal(original(result.messages),text);
  }
});
