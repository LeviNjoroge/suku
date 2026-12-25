import type { MetadataRoute } from 'next';
import { CAPTIONS } from '@/engine/captions';
import { EFFECTS } from '@/engine/effects';
import { GUIDES } from '@/site/guides';
import { SITE } from '@/site/seo';
export default function sitemap(): MetadataRoute.Sitemap {
  const ids = [...new Set([...EFFECTS, ...CAPTIONS].map((x) => x.id))];
  return ['', '/effects', '/free', '/guides', '/pricing', '/privacy', '/terms', ...GUIDES.map((g) => `/guides/${g.slug}`), ...ids.map((i) => `/effects/${i}`)].map((p) => ({ url: `${SITE}${p}` }));
}
