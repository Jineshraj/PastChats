// Prepare small synthetic inputs outside the static build for physical testing.
import { mkdir, mkdtemp, writeFile, copyFile } from "node:fs/promises";
import { telegramZip, single } from "./telegram-fixture.mjs";
import { messengerZip, recent, older } from "./messenger-fixture.mjs";
import { instagramZip, first, second } from "./instagram-fixture.mjs";

await mkdir(".cache",{recursive:true});
const dir=await mkdtemp(".cache/phone-fixtures-");
for (const file of ["android.txt","ios.txt","ambiguous.txt","malformed.txt","invalid.txt","Android.zip","Family.zip"]) {
  await copyFile("tests/fixtures/"+file,dir+"/"+file);
}
for (const file of [await telegramZip(),await messengerZip(),await instagramZip()]) {
  await writeFile(dir+"/"+file.name,new Uint8Array(await file.arrayBuffer()));
}
await writeFile(dir+"/result.json",JSON.stringify(single));
for (const [app,newer,earlier] of [["Messenger",recent,older],["Instagram",first,second]]) {
  await mkdir(dir+"/"+app);
  await writeFile(dir+"/"+app+"/message_1.json",JSON.stringify(newer));
  await writeFile(dir+"/"+app+"/message_2.json",JSON.stringify(earlier));
}
console.log("Synthetic phone inputs ready in",dir);
