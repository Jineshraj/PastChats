import { platforms } from "@/core/platforms";
import { Publication } from "@/site/Publication";
import { guides, type Route } from "@/site/guides";
import { pageMeta } from "@/site/metadata";
export { generateStaticParams } from "@/site/guides";

export async function generateMetadata({ params }: Route) {
  const { platform } = await params;
  return pageMeta(`/guides/${platform}/`, `How to export ${platforms[platform]} chats`, guides[platform].description);
}

export default async function Guide({ params }: Route) {
  const { platform } = await params;
  const guide = guides[platform];
  const name = platforms[platform];
  return <Publication><article className="article">
    <a href="/guides/">All export guides</a>
    <h1>How to export {name} chats</h1>
    <p>{guide.compatibility}</p>
    <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
    <p>{guide.tip}</p>
    <h2>Before you import</h2>
    <p>{platform==="whatsapp"?"A transcript can contain up to 32 MiB of text and 250,000 messages.":"All JSON files together must fit within 32 MiB and 250,000 messages before you select chats."} The ZIP limit is 1 GiB on disk and expanded, with up to 10,000 entries and 128 MiB per file. Large exports can exhaust memory, especially on phones.</p>
    <p>Keep the original export private. Browser storage can be erased and portable backups are unencrypted.</p>
    <p><a href={"/app/#"+platform}>Open {name} in PastChats</a></p>
    <p><a href={guide.source} rel="noreferrer">{name} help</a> · <a href={`/${platform}/`}>{name} archives</a></p>
  </article></Publication>;
}
