import { Closing } from '@/site/parts';
import { meta } from '@/site/seo';
import { CaptionTool, ListTool, PauseTool, ShotTool } from '@/site/tools';
export const metadata = meta('Free video tools', 'Measure the pauses in a take, turn a script into a shot list, make an .srt caption file and download an editing checklist. No account, and nothing is uploaded.', '/free');
const TOOLS = [
  { id: 'pauses', name: 'Pause calculator', text: 'See how many seconds of a take are silence, and where they are.', el: <PauseTool /> },
  { id: 'shots', name: 'Shot list maker', text: 'Paste a script. Get a shot for each line, with framing, what to add and how long it runs.', el: <ShotTool /> },
  { id: 'captions', name: 'Caption file maker', text: 'Turn a script into an .srt file that YouTube, Premiere, DaVinci Resolve and most players can open.', el: <CaptionTool /> },
  { id: 'checklist', name: 'Editing checklist and prompt', text: 'A page to work through before you post, with a prompt for whichever assistant you use.', el: <ListTool /> },
];
export default function Free() {
  return (
    <>
      <section className="s-page"><div className="s-wrap"><div className="s-top"><h1>Four small tools, free to use here</h1><p>There is no account and no limit. Files are opened by your browser and are not sent anywhere.</p></div>
        <nav className="s-jump" aria-label="Tools on this page">{TOOLS.map((t) => <a key={t.id} href={`#${t.id}`}>{t.name}</a>)}</nav></div></section>
      {TOOLS.map((t) => <section key={t.id} id={t.id} className="s-toolsec"><div className="s-wrap"><div className="s-tool-h"><h2>{t.name}</h2><p>{t.text}</p></div>{t.el}</div></section>)}
      <Closing title="Rather have the edit done for you?" text="Suku closes the pauses and writes the captions in one go." />
    </>
  );
}
