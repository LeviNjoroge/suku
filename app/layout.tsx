import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import '@fontsource/anton'; import '@fontsource/archivo-black'; import '@fontsource/dm-serif-display'; import '@fontsource/dm-serif-display/400-italic.css';
import '@fontsource/caveat-brush'; import '@fontsource/space-mono/700.css'; import '@fontsource/bebas-neue'; import '@fontsource/baloo-2/800.css';
import './globals.css';

const url = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: { default: 'Suku: video editor for people who talk to camera', template: '%s | Suku' },
  description: 'Suku cuts the pauses, writes the captions and adds the effects on short vertical videos. You approve every change.',
  openGraph: { siteName: 'Suku', type: 'website' }, twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b1526' };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
