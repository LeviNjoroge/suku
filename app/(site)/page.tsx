import { CAPTIONS } from '@/engine/captions';
import { EFFECTS } from '@/engine/effects';
import { LOOKS } from '@/engine/looks';
import { PLANS } from '@/lib/plans';
import { Faq } from '@/site/Faq';
import { HOME_FAQ, faqLd } from '@/site/faq-data';
import { HeroBench } from '@/site/HeroBench';
import { Actions, Closing, Go, Json } from '@/site/parts';
import { PriceTable } from '@/site/PriceTable';
import { SavedStyle } from '@/site/SavedStyle';
import { ScriptCut } from '@/site/ScriptCut';
import { SITE, meta } from '@/site/seo';
import { TalkDemo } from '@/site/TalkDemo';
import { Wall } from '@/site/Wall';

export const metadata = meta('Suku: video editor for people who talk to camera', 'Suku cuts the pauses out of your take, writes the captions and adds effects when you ask. It runs in the browser and you approve every change.', '/', true);

const WEEK = [['Mon', ''], ['Tue', '18:30'], ['Wed', ''], ['Thu', '18:30'], ['Fri', '12:00'], ['Sat', ''], ['Sun', '']] as const;

export default function Home() {
  return (
    <>
      <Json data={{ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Suku', applicationCategory: 'MultimediaApplication', operatingSystem: 'Web browser', url: SITE, description: 'A browser video editor for short vertical talking videos.', offers: Object.values(PLANS).map((p) => ({ '@type': 'Offer', name: p.name, price: String(p.usd), priceCurrency: 'USD' })) }} />
      <Json data={faqLd(HOME_FAQ)} />
      <section className="s-hero"><div className="s-wrap">
        <div className="s-hero-copy">
          <h1><span>The video editor</span> <span>for people who talk to camera</span></h1>
          <p>Drop in a raw take. Suku closes the pauses, writes the captions and adds an effect when you ask for one.</p>
          <Actions />
        </div>
        <HeroBench />
      </div></section>

      <section className="s-sec s-take"><div className="s-wrap">
        <div className="s-top"><h2>First it reads the take, then it cuts</h2><p>This is everything said in the sample, in order. The struck words and the marked silences are what Suku removes from it.</p></div>
        <ScriptCut />
      </div></section>

      <section className="s-sec s-night"><div className="s-wrap">
        <div className="s-top"><h2>Then you tell it what you want</h2><p>Write it the way you would say it to a person sitting at the desk. Press a sentence to see what it does.</p></div>
        <TalkDemo />
        <Go href="/effects">See all {EFFECTS.length} effects</Go>
      </div></section>

      <section className="s-sec"><div className="s-wrap">
        <div className="s-top"><h2>{CAPTIONS.length} ways to set the words</h2><p>Pick a caption style on its own, or take one of {LOOKS.length} looks that set captions, colour, sound and pace together.</p></div>
        <Wall />
      </div></section>

      <section className="s-sec s-paper"><div className="s-wrap s-split">
        <div><h2>Save a style once. Start every video from it.</h2><p>When a video looks right, keep its settings. The next take opens with them already on, so you only edit what is new.</p><p>You can also show Suku a video whose pace you like. It looks at a few frames and the cutting speed, then suggests settings you can keep or change.</p></div>
        <SavedStyle />
      </div></section>

      <section className="s-sec s-plan"><div className="s-wrap">
        <div className="s-top"><h2>Line up the week in one sitting</h2><p>Give each finished video a day and a time.</p></div>
        <ol className="s-week" aria-label="An example week with three videos scheduled">{WEEK.map(([d, t]) => <li key={d} className={t ? 'is-on' : undefined}><b>{d}</b>{t ? <span>{t}</span> : <span className="sr">Nothing planned</span>}</li>)}</ol>
        <p className="s-truth"><strong>Before you count on this:</strong> automatic posting needs an account you have connected, and the network has to approve Suku first. Until both are true, you download the video and post it by hand.</p>
      </div></section>

      <section className="s-sec s-where"><div className="s-wrap s-split">
        <div><h2>Your device does the work</h2><p>There is nothing to install on a phone or a laptop. Open the page, pick a file and edit. The finished video is rendered on the device in front of you.</p></div>
        <dl className="s-place">
          <div><dt>Before you sign in</dt><dd>The footage stays in your browser. Suku has no copy of it.</dd></div>
          <div><dt>After you sign in and save</dt><dd>Your project and its footage are kept in your private storage, so the phone can pick up where the laptop stopped.</dd></div>
          <div><dt>60 days after your last edit</dt><dd>The raw footage is removed from that storage. Download anything you want to keep.</dd></div>
        </dl>
      </div></section>

      <section className="s-sec s-money"><div className="s-wrap">
        <div className="s-top"><h2>Free to edit. Paid when you post often.</h2><p>Pay by card, PayPal or M-Pesa.</p></div>
        <PriceTable />
        <Go href="/pricing">Compare what is in each plan</Go>
      </div></section>

      <section className="s-sec s-paper"><div className="s-wrap s-split s-qa"><h2>Questions people ask first</h2><Faq items={HOME_FAQ} /></div></section>
      <Closing />
    </>
  );
}
