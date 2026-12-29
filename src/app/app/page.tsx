import Workspace from "@/features/library/Workspace";
import "./workspace.css";
import "./chat.css";
import "./media.css";
import "./search.css";
import "./backup.css";
import "./reading.css";
import "./usability.css";

export const metadata = {
  title: "Chat Archive Library",
  robots: { index: false, follow: false },
  appleWebApp: { capable:true, title:"PastChats" },
  icons:{apple:"/app/icon-192.png", icon:"/archive.svg"},
  manifest: "/app/manifest.webmanifest",
};

export const viewport={interactiveWidget:"resizes-content" as const,themeColor:"#2557a7"};

export default function AppPage() {
  return <Workspace/>;
}
