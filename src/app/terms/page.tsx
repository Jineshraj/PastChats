import { Publication } from "@/site/Publication";
import { pageMeta } from "@/site/metadata";

export const metadata = pageMeta("/terms/", "Terms of use", "Guidelines for using the PastChats beta, respecting other people’s privacy and keeping independent copies of your archives.");

export default function Terms() {
  return <Publication><article className="article">
    <h1>Terms of use</h1>
    <p>PastChats is an independent beta for reading and organizing exported conversations. It cannot access your messaging account or restore messages to the original messaging service.</p>
    <h2>Respect other people’s privacy</h2>
    <p>Only import files you have permission to use. Check names, dates and message content before sharing. Keep other people’s personal information out of public reports.</p>
    <h2>Keep your originals</h2>
    <p>Exports can be incomplete, parsing can be inaccurate and browser data can disappear. Check important details against the original export. Keep separate copies in a private location and test your backups before changing devices or sites.</p>
    <h2>Using the beta</h2>
    <p>Features and <a href="/compatibility/">supported formats</a> may change. Use trusted files. Check the <a href="/privacy/">privacy policy</a> before using a shared device. If something goes wrong, keep the original library intact and <a href="/support/">check the troubleshooting steps</a>.</p>
  </article></Publication>;
}
