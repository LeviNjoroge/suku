import type { Metadata } from 'next';
import { EditorApp } from '@/editor';
export const metadata: Metadata = { title: 'Edit a video', description: 'Cut the pauses, add captions and effects, and download the video. No account needed.' };
export default function Page() { return <EditorApp mode="try" />; }
