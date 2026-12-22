import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { parseWhatsApp } from "../src/core/parsers/whatsapp.ts";

for (const count of [10000, 50000, 100000]) {
  test("parse " + count + " synthetic WhatsApp messages", async t => {
    const text = Array.from({ length: count }, (_, i) =>
      "23/09/2025, 14:20 - " + (i % 2 ? "Alex" : "മീര") + ": Synthetic message " + (i+1) + " 🌻\n"
    ).join("");
    if (process.env.WRITE_FIXTURES) await writeFile("tests/fixtures/perf-" + count + ".txt",text);
    const file = new Blob([text]);
    const start = performance.now();
    const { messages, preview } = await parseWhatsApp(file);
    t.diagnostic(count + " rows, " + file.size + " bytes, " + Math.round(performance.now() - start) + " ms");
    assert.equal(preview.count, count);
    assert.equal(preview.unknown, 0);
    assert.equal(preview.warnings.length, 0);
    assert.equal(messages.at(-1).sequence,count - 1);
    assert.equal(messages.at(-1).text, "Synthetic message " + count + " 🌻");
  });
}
