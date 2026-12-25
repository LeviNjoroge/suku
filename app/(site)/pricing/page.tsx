import { PLANS, PASS_DAYS, type PlanId } from '@/lib/plans';
import { Faq } from '@/site/Faq';
import { PRICE_FAQ, faqLd } from '@/site/faq-data';
import { Closing, Json } from '@/site/parts';
import { PriceTable } from '@/site/PriceTable';
import { meta } from '@/site/seo';
export const metadata = meta('Pricing', `Edit for free. Creator is $${PLANS.creator.usd} or KSh ${PLANS.creator.kes} a month, Studio is $${PLANS.studio.usd} or KSh ${PLANS.studio.kes}. Pay by card, PayPal or M-Pesa.`, '/pricing');
const IDS = Object.keys(PLANS) as PlanId[], n = (x: number) => x.toLocaleString('en-US');
export default function Pricing() {
  const rows: [string, (id: PlanId) => string][] = [
    ['Downloads a month', (i) => n(PLANS[i].exports)], ['Transcription a month', (i) => `${n(PLANS[i].minutes)} min`], ['Chat edits a month', (i) => n(PLANS[i].messages)],
    ['Accounts you can post to', (i) => n(PLANS[i].accounts)], ['Suku mark on the video', (i) => (PLANS[i].watermark ? 'Small mark' : 'None')],
  ];
  return (
    <>
      <Json data={faqLd(PRICE_FAQ)} />
      <section className="s-page"><div className="s-wrap"><div className="s-top"><h1>Pay for how often you post</h1><p>Every plan opens the same editor. Paid plans give you more downloads each month, take the Suku mark off, and unlock the rest of the looks, captions and effects.</p></div><PriceTable full /></div></section>
      <section className="s-sec s-paper"><div className="s-wrap"><h2>The limits side by side</h2>
        <table className="s-table"><thead><tr><th scope="col"><span className="sr">Limit</span></th>{IDS.map((i) => <th scope="col" key={i}>{PLANS[i].name}</th>)}</tr></thead><tbody>{rows.map(([t, f]) => <tr key={t}><th scope="row">{t}</th>{IDS.map((i) => <td key={i}>{f(i)}</td>)}</tr>)}</tbody></table>
      </div></section>
      <section className="s-sec"><div className="s-wrap s-split"><h2>Two ways to pay</h2><dl className="s-place">
        <div><dt>M-Pesa, one pass at a time</dt><dd>You approve one payment on your phone and get {PASS_DAYS} days. It stops by itself. To carry on, you buy the next pass.</dd></div>
        <div><dt>Card or PayPal, every month</dt><dd>Cards renew monthly through Paystack or Stripe, and PayPal renews from your PayPal account. Cancel in settings and you keep the days you paid for.</dd></div>
      </dl></div></section>
      <section className="s-sec s-paper"><div className="s-wrap s-split s-qa"><h2>Before you pay</h2><Faq items={PRICE_FAQ} /></div></section>
      <Closing title="Make one video before you decide." text={`The Free plan covers ${PLANS.free.exports} downloads a month, and you do not need a card.`} />
    </>
  );
}
