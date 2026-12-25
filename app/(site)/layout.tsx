import '@/site/site.css';
import { Footer, Header } from '@/site/chrome';
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <div className="site"><a className="s-skip" href="#main">Skip to the page</a><Header /><main id="main" tabIndex={-1}>{children}</main><Footer /></div>;
}
