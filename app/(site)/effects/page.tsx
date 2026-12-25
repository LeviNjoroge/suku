import { CAPTIONS } from '@/engine/captions';
import { EFFECTS } from '@/engine/effects';
import { LOOKS } from '@/engine/looks';
import { Catalog } from '@/site/Catalog';
import { Closing } from '@/site/parts';
import { meta } from '@/site/seo';
export const metadata = meta('Effects, captions and looks', `Watch ${EFFECTS.length} effects, ${CAPTIONS.length} caption styles and ${LOOKS.length} looks play on sample footage, and get the sentence that asks for each one.`, '/effects');
export default function Effects() {
  return <><section className="s-page"><div className="s-wrap"><div className="s-top"><h1>Watch every effect before you use it</h1><p>Search for the moment you have, such as a number, a list or a question. Open one to see what to say to get it.</p></div><Catalog /></div></section><Closing title="Try any of these on the sample." text="The sample take opens with its words already timed." /></>;
}
