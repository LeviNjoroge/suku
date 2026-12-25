'use client';
import dynamic from 'next/dynamic';
export const EditorApp = dynamic(() => import('./Editor'), { ssr: false, loading: () => <div style={{ minHeight: '100dvh', background: '#0b1526' }} /> });
export const RenderApp = dynamic(() => import('./RenderHost'), { ssr: false });
