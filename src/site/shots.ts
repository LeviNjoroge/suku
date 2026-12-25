export type Shot = { line: string; frame: string; add: string; secs: number; warn?: string };
const has = (s: string, r: RegExp) => r.test(s);
/** A shot list from a script, by plain rules. No AI and no network. */
export function shots(script: string, wpm: number): Shot[] {
  const parts = script.replace(/\r/g, '').split(/\n+/).flatMap((l) => l.match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)/g) ?? []).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
  const out: string[] = [];
  for (const p of parts) { const last = out[out.length - 1]; if (last && last.split(/\s+/).length <= 2 && !/[?!]$/.test(last)) out[out.length - 1] = `${last} ${p}`; else out.push(p); }
  let wide = false;
  return out.map((line, i) => {
    const words = line.split(/\s+/).length, end = i === out.length - 1 && i > 0; wide = !wide;
    let frame = wide ? 'Head and shoulders' : 'Step closer, face fills the top half', add = 'Captions only';
    if (i === 0) { frame = 'Close, eyes level with the lens'; add = 'Put the main word on screen big'; }
    else if (has(line, /\b(this|these|here|look at|screen|app|page|click|open|product|photo|picture)\b/i)) { frame = 'Hold it up, or leave room beside you'; add = 'Insert: film or screenshot the thing itself'; }
    if (i && has(line, /\d|\b(percent|half|double|twice|hundred|thousand|million)\b/i)) add = 'Show the number on screen';
    if (i && has(line, /^(first|second|third|fourth|fifth|one|two|three|four|five|next|finally|then|step \w+)\b/i)) { add = 'Number this point on screen'; frame = 'Same framing for every point in the list'; }
    if (line.endsWith('?')) add = 'Ask it to the lens, then wait one beat';
    if (has(line, /\b(but|however|instead|mistake|wrong|never|stop|don'?t)\b/i) && add === 'Captions only') add = 'Change size on the turn: zoom in a little';
    if (end) { frame = 'Close again, same as the opening'; add = has(line, /\b(try|follow|comment|save|send|book|download|visit|link|share)\b/i) ? 'Write the one thing to do on screen' : 'Consider ending on one thing to do'; }
    return { line, frame, add, secs: Math.max(0.8, (words / wpm) * 60 + 0.25), warn: words > 24 ? `${words} words. Split it so you can say it in one breath.` : undefined };
  });
}
