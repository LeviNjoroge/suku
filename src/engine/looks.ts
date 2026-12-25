import type { CaptionStyle, Doc, Style } from './types';
import { defaultStyle } from './types';

export type Look = {
  id: string; name: string; note: string; free?: boolean; style: Partial<Omit<Style, 'caption'>> & { caption?: Partial<CaptionStyle> };
  /** Least seconds between punch-ins when Suku edits for you. */
  zoomEvery: number; swatch: string[];
  /** Effects this look reaches for first in a first draft. */
  prefer?: string[];
};
const BR = 'Bricolage Grotesque Variable', IN = 'Instrument Sans Variable';
const cap = (style: string, color: string, accent: string, o: Partial<CaptionStyle> = {}): Partial<CaptionStyle> => ({ style, color, accent, size: 1, y: 0.74, upper: false, perLine: 3, ...o });

export const LOOKS: Look[] = [
  { id: 'plain', name: 'Plain', note: 'Clean captions, honest colour, mango for the key words.', free: true, zoomEvery: 4, swatch: ['#0B1526', '#FFFFFF', '#FFB000'], prefer: ['punch-in', 'headline'], style: { grade: 'none', music: 'none', gap: 0.45, accent: '#FFB000', ink: '#0B1526', font: BR, caption: cap('steady', '#FFFFFF', '#FFB000') } },
  { id: 'cobalt', name: 'Cobalt', note: 'Blue highlighter, crisp cuts, a steady beat.', free: true, zoomEvery: 3, swatch: ['#1F4BFF', '#FFFFFF', '#0B1526'], prefer: ['punch-in', 'back-word'], style: { grade: 'punch', gradeAmount: 0.7, music: 'market', musicGain: 0.3, gap: 0.35, accent: '#1F4BFF', ink: '#0B1526', font: BR, caption: cap('marker', '#FFFFFF', '#1F4BFF') } },
  { id: 'loud', name: 'Loud', note: 'Springy outlined words and frequent zooms.', free: true, zoomEvery: 2.2, swatch: ['#FFD400', '#0B1526', '#FF5A36'], prefer: ['punch-in', 'impact', 'slam', 'back-word'], style: { grade: 'punch', music: 'runway', musicGain: 0.3, gap: 0.25, accent: '#FFD400', ink: '#0B1526', font: 'Archivo Black', caption: cap('bounce', '#FFFFFF', '#FFD400', { upper: true, perLine: 2, size: 1.05 }) } },
  { id: 'interview', name: 'Interview', note: 'A quiet caption strip and room to breathe.', free: true, zoomEvery: 8, swatch: ['#16233A', '#E8EDF5', '#5CC8FF'], prefer: ['slow-push', 'quote'], style: { grade: 'none', music: 'none', sounds: false, gap: 0.7, accent: '#5CC8FF', ink: '#16233A', font: IN, caption: cap('subtitle', '#FFFFFF', '#5CC8FF', { perLine: 6, y: 0.8 }) } },
  { id: 'porchlight', name: 'Porch light', note: 'Warm evening colour with soft strings.', free: true, zoomEvery: 5, swatch: ['#FF9A3D', '#FFF3DF', '#3A2417'], prefer: ['slow-push', 'punch-in'], style: { grade: 'warm', gradeAmount: 0.9, music: 'porch', musicGain: 0.35, gap: 0.5, accent: '#FF9A3D', ink: '#3A2417', font: BR, caption: cap('steady', '#FFF9EE', '#FFB86B') } },
  { id: 'pocket', name: 'Pocket', note: 'Rounded letters on friendly pills.', free: true, zoomEvery: 3.5, swatch: ['#2BB673', '#FFFFFF', '#0B1526'], prefer: ['punch-in', 'chat'], style: { grade: 'none', music: 'workshop', musicGain: 0.28, gap: 0.4, accent: '#7BE3A8', ink: '#0F2A20', font: 'Baloo 2', caption: cap('pebble', '#FFFFFF', '#7BE3A8') } },
  { id: 'broadsheet', name: 'Broadsheet', note: 'Serif lines and measured pacing for essays.', zoomEvery: 6, swatch: ['#FFFDF7', '#1A1A1A', '#C8402F'], prefer: ['slow-push', 'quote', 'house-lights'], style: { grade: 'film', gradeAmount: 0.7, music: 'dawn', musicGain: 0.3, gap: 0.55, accent: '#FF8A73', ink: '#1A1A1A', font: 'DM Serif Display', caption: cap('column', '#FFFDF7', '#FF8A73', { perLine: 4 }) } },
  { id: 'billboard', name: 'Billboard', note: 'Tall capitals, two words at a time, big words behind you.', zoomEvery: 2.6, swatch: ['#FF5A36', '#FFFFFF', '#101010'], prefer: ['back-word', 'punch-in', 'slam'], style: { grade: 'punch', music: 'runway', musicGain: 0.32, gap: 0.28, accent: '#FF5A36', ink: '#101010', font: 'Anton', caption: cap('poster', '#FFFFFF', '#FF7A52', { upper: true, perLine: 2 }) } },
  { id: 'chalkboard', name: 'Chalkboard', note: 'Hand lettering for lessons and how-tos.', zoomEvery: 4.5, swatch: ['#1F4D3F', '#F6F3E8', '#FFE08A'], prefer: ['punch-in', 'swash'], style: { grade: 'warm', gradeAmount: 0.5, music: 'workshop', musicGain: 0.25, gap: 0.45, accent: '#FFE08A', ink: '#1F4D3F', font: 'Caveat Brush', caption: cap('chalk', '#FFFFFF', '#FFE08A', { perLine: 4 }) } },
  { id: 'console', name: 'Console', note: 'Typed captions and cool light for software people.', zoomEvery: 4, swatch: ['#0E1A2E', '#7FD6A4', '#E8EEF8'], prefer: ['punch-in', 'typed-search'], style: { grade: 'cool', gradeAmount: 0.7, music: 'late-bus', musicGain: 0.3, gap: 0.4, accent: '#7FD6A4', ink: '#0E1A2E', font: 'Space Mono', caption: cap('terminal', '#E8EEF8', '#7FD6A4', { perLine: 4 }) } },
  { id: 'nightshift', name: 'Night shift', note: 'Blue dusk, glowing words, low chords.', zoomEvery: 5, swatch: ['#141B38', '#FFC45C', '#8E9BD0'], prefer: ['slow-push', 'house-lights'], style: { grade: 'dusk', music: 'late-bus', musicGain: 0.36, gap: 0.5, accent: '#FFC45C', ink: '#141B38', font: BR, caption: cap('glow', '#FFF6E2', '#FFC45C') } },
  { id: 'proofroom', name: 'Proof room', note: 'Black and white with one hard red.', zoomEvery: 3.5, swatch: ['#111111', '#FFFFFF', '#FF4B3E'], prefer: ['punch-in', 'back-word', 'stamp'], style: { grade: 'mono', music: 'runway', musicGain: 0.25, gap: 0.35, accent: '#FF4B3E', ink: '#111111', font: 'Archivo Black', caption: cap('tile', '#FFFFFF', '#FF4B3E', { upper: true, perLine: 3, size: 0.95 }) } },
  { id: 'receipt', name: 'Receipt', note: 'Inked paper strips for prices, tests and reviews.', zoomEvery: 4, swatch: ['#FFFDF6', '#0B1526', '#C4F042'], prefer: ['punch-in', 'count-up'], style: { grade: 'film', gradeAmount: 0.6, music: 'porch', musicGain: 0.28, gap: 0.4, accent: '#C4F042', ink: '#0B1526', font: 'Space Mono', caption: cap('ticket', '#0B1526', '#C4F042', { perLine: 4 }) } },
  { id: 'climb', name: 'Climb', note: 'Words rise line by line over a lifted grade.', zoomEvery: 3, swatch: ['#5CC8FF', '#FFFFFF', '#12304A'], prefer: ['punch-in', 'pull-back', 'back-word'], style: { grade: 'cool', gradeAmount: 0.55, music: 'market', musicGain: 0.32, gap: 0.32, accent: '#5CC8FF', ink: '#12304A', font: BR, caption: cap('ladder', '#FFFFFF', '#5CC8FF', { size: 1.05 }) } },
];

export function applyLook(doc: Doc, id: string): Doc {
  const l = LOOKS.find((x) => x.id === id); if (!l) return doc;
  const base = defaultStyle(), { caption, ...rest } = l.style;
  return { ...doc, style: { ...base, ...rest, look: l.id, caption: { ...base.caption, ...caption, on: doc.style.caption.on } } };
}
