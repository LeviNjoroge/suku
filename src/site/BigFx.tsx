'use client';
import { FxPreview } from '../editor/catalog-preview';
export const BigFx = (p: { kind: 'effect' | 'caption' | 'look'; id: string }) => <FxPreview {...p} className="s-fx" active large />;
