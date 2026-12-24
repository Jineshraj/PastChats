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
    <p>{platform==="whatsapp" ? "PastChats reads WhatsApp UTF-8 TXT and ZIP exports from Android and iPhone. Keep the original export even after importing it."
      : platform==="telegram" ? "Use Telegram Desktop on a computer. PastChats reads JSON from one chat or many. HTML exports are unsupported."
      : `This guide helps you save your own copy. PastChats supports ${name} folders only. It cannot import JSON or HTML exports.`}</p>
    <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
    <p>{guide.tip}</p>
    {platform==="telegram" && <p>Keep the original export private. Browser storage can be erased and portable backups are unencrypted. <a href="/app/#telegram">Open Telegram in PastChats</a></p>}
    <p><a href={guide.source} rel="noreferrer">{name} help</a> · <a href={`/${platform}/`}>{name} archives</a></p>
  </article></Publication>;
}
