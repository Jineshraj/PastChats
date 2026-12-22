import { Platforms, Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta("/guides/", "Chat export guides", "Step-by-step instructions for saving WhatsApp, Telegram and Messenger conversations on your own device.");

export default function Guides() {
  return <Publication><article className="article">
    <h1>Chat export guides</h1>
    <p>Choose your messaging app to learn how to save a local copy. You can follow these steps independently of PastChats.</p>
    <Platforms index/>
  </article></Publication>;
}
