import { platforms, type Platform } from "@/core/platforms";
import { guides } from "./guides";

export function GuideInstructions({platform}:{platform:Platform}) {
  const guide=guides[platform];
  return <>
    <p>{guide.compatibility}</p>
    <h2 id="prepare">Export from {platform==="telegram"?"Telegram Desktop":platforms[platform]}</h2>
    <ol>{guide.prepare.map(step => <li key={step}>{step}</li>)}</ol>
    <h2 id="import">Import into PastChats</h2>
    <ol>{guide.load.map(step => <li key={step}>{step}</li>)}</ol>
    <p>{guide.tip}</p>
    <h2 id="limits">File limits and safety</h2>
    <p>{platform==="whatsapp"?"A transcript can contain up to 32 MiB of text and 250,000 messages.":"All JSON files together must fit within 32 MiB and 250,000 messages before you select chats."} The ZIP limit is 1 GiB on disk and expanded, with up to 10,000 entries and 128 MiB per file. Large exports can exhaust memory, especially on phones.</p>
    <p>Keep the original export private. Browser storage can be erased and portable backups are unencrypted.</p>
  </>;
}
