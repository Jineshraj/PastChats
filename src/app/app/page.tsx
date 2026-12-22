import Workspace from "@/features/library/Workspace";
import "./workspace.css";
import "./chat.css";
import "./media.css";
import "./search.css";
import "./backup.css";

export const metadata = {
  title: "Chat Archive Library",
  robots: { index: false, follow: false },
  manifest: "/app/manifest.webmanifest",
};

export default function AppPage() {
  return <Workspace/>;
}
