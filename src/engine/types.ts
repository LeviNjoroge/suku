/** The Suku edit document. Everything is anchored to SOURCE time, so effects and
 *  captions stay glued to the word they belong to when cuts change around them. */
export type Source = { id: string; name: string; kind: 'video' | 'image'; dur: number; w: number; h: number; path?: string; peaks?: number[] };
export type Word = { id: string; src: string; a: number; b: number; text: string; hl?: boolean };
export type Clip = { id: string; src: string; a: number; b: number };
export type Param = string | number | boolean;
export type Fx = { id: string; kind: string; src: string; t: number; dur: number; p: Record<string, Param> };
export type Sfx = { id: string; sound: string; src: string; t: number; gain: number };
export type CaptionStyle = {
  on: boolean; style: string; y: number; size: number; color: string; accent: string; upper: boolean; perLine: number;
};
export type Style = {
  look: string; caption: CaptionStyle; grade: string; gradeAmount: number;
  music: string; musicGain: number; sounds: boolean; gap: number; accent: string; ink: string; font: string;
};
export type Aspect = '9:16' | '4:5' | '1:1' | '16:9';
export type Doc = {
  v: 1; title: string; aspect: Aspect; lang: string; handle: string;
  sources: Source[]; clips: Clip[]; words: Word[]; fx: Fx[]; sfx: Sfx[]; style: Style;
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export const SIZES: Record<Aspect, [number, number]> = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };

export const defaultStyle = (): Style => ({
  look: 'plain', grade: 'none', gradeAmount: 1, music: 'none', musicGain: 0.35, sounds: true, gap: 0.45,
  accent: '#FFB000', ink: '#0B1526', font: 'Bricolage Grotesque Variable',
  caption: { on: true, style: 'steady', y: 0.74, size: 1, color: '#FFFFFF', accent: '#FFB000', upper: false, perLine: 3 },
});

export const emptyDoc = (title = 'Untitled video'): Doc => ({
  v: 1, title, aspect: '9:16', lang: 'auto', handle: '', sources: [], clips: [], words: [], fx: [], sfx: [], style: defaultStyle(),
});
