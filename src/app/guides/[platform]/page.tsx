import { platforms } from "@/core/platforms";
import { Publication } from "@/site/Publication";
import { GuideInstructions } from "@/site/GuideInstructions";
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
  return <Publication library={platform}><article className="article guide-article">
    <a href="/guides/">All export guides</a>
    <h1>How to export {name} chats</h1>
    <nav className="resource-links" aria-label="Guide sections">
      <a href="#prepare">Export</a><a href="#import">Import</a><a href="#limits">File limits</a>
    </nav>
    <GuideInstructions platform={platform}/>
    <a className="btn primary" href={"/app/#"+platform}>Open {name} in PastChats</a>
    <p><a href={guide.source} rel="noreferrer">{name} help</a> · <a href={`/${platform}/`}>{name} archives</a></p>
  </article></Publication>;
}
