import { ArrowRight } from "lucide-react";
import { platforms } from "@/core/platforms";
import { Mark, Publication } from "@/site/Publication";
import { guides, type Route } from "@/site/guides";
import { pageMeta } from "@/site/metadata";
export { generateStaticParams } from "@/site/guides";

export async function generateMetadata({ params }: Route) {
  const { platform } = await params;
  return pageMeta(`/${platform}/`, `${platforms[platform]} chat archive`, platform==="whatsapp"
    ? "Import and search Android and iPhone TXT or ZIP exports locally, browse attachments and save an unencrypted backup."
    : platform==="telegram" ? "Import Telegram Desktop JSON or ZIP exports locally. Select conversations, search messages and browse media offline."
    : platform==="instagram" ? "Read Instagram DMs from JSON or ZIP exports. Search conversations, browse local media and bookmark messages offline."
    : "Import Messenger message JSON files or a ZIP. Read chats, reactions and local attachments, and search messages offline.");
}

export default async function PlatformPage({ params }: Route) {
  const { platform } = await params;
  const name = platforms[platform];
  const guide = guides[platform];
  return <Publication><article className="article">
    <div className="flex items-center gap-3"><Mark id={platform}/>{guide.format}</div>
    <h1>Your {name} archive</h1>
    <p>{guide.description} {guide.compatibility}</p>
    <a className="btn primary" href={`/guides/${platform}/`}>How to export {name} chats <ArrowRight size={16}/></a>
    <h2>Organize your library</h2>
    <p>Create folders and name conversations in the <a href={`/app/#${platform}`}>{name} folder</a>. {platform === "whatsapp" ? "Choose Import chat to preview your TXT or ZIP export. Keep the original files as a backup." : platform==="telegram" ? "Choose Import chat and select result.json or a ZIP containing it. Review the selected chats before saving." : "Choose Import chat. If asked, select the app that created the files. Check the conversations and attachments in Preview before saving."}</p>
  </article></Publication>;
}
