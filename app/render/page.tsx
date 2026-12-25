import type { Metadata } from 'next';
import { RenderApp } from '@/editor';
export const metadata: Metadata = { title: 'Render', robots: { index: false, follow: false } };
export default function Page() { return <RenderApp />; }
