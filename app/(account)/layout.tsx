import type { Metadata } from 'next';
import './account.css';
export const metadata: Metadata = { robots: { index: false } };
export default function AccountLayout({ children }: { children: React.ReactNode }) { return <div className="acc">{children}</div>; }
