import type { Metadata } from 'next';
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export function meta(title: string, description: string, path: string, absolute = false): Metadata {
  const t = absolute ? title : `${title} | Suku`;
  return { title: absolute ? { absolute: title } : title, description, alternates: { canonical: path },
    openGraph: { title: t, description, url: path, siteName: 'Suku', type: 'website', images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'Suku, a video editor for people who talk to camera' }] },
    twitter: { card: 'summary_large_image', title: t, description, images: ['/opengraph-image'] } };
}
