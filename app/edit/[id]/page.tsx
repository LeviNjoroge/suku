import type { Metadata } from 'next';
import { EditorApp } from '@/editor';
export const metadata: Metadata = { title: 'Editor', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <EditorApp mode="cloud" projectId={(await params).id} />; }
