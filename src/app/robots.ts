import { site } from "@/site/metadata";

export const dynamic = "force-static";

export default function robots() {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: new URL("/sitemap.xml", site).href };
}
