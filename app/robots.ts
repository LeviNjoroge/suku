import type { MetadataRoute } from 'next';
import { SITE } from '@/site/seo';
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/app', '/edit/', '/render', '/login', '/auth/', '/oauth/'] }, sitemap: `${SITE}/sitemap.xml` };
}
