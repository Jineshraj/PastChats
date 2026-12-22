import type { MetadataRoute } from "next";
import { platformIds } from "@/core/platforms";
import { site } from "@/site/metadata";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/guides/", ...platformIds.flatMap(id => [`/${id}/`, `/guides/${id}/`])]
    .map(path => ({ url: new URL(path, site).href }));
}
