'use client';
import { DEMOS } from './demos';
export function Demo({ id }: { id: keyof typeof DEMOS }) { const D = DEMOS[id]; return <D />; }
