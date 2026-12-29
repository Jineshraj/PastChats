import type { Metadata } from "next";

export const site = new URL(process.env.SITE_URL || "http://localhost:3000");

export function pageMeta(path: string, title: string, description: string): Metadata {
  const socialTitle = path === "/" ? title : `${title} | PastChats`;
  return {
    title, description,
    alternates: { canonical: path },
    openGraph: { type: "website", title: socialTitle, description, url: path, siteName: "PastChats",
      images:[{url:"/app/icon-512.png",width:512,height:512,alt:"PastChats"}] },
    twitter: { card: "summary", title: socialTitle, description },
  };
}
