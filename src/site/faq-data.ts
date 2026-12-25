export type QA = { q: string; a: string };
export const HOME_FAQ: QA[] = [
  { q: 'Do I need to install anything?', a: 'No. Suku runs in the browser on a laptop or a phone. Recent versions of Chrome, Edge and Safari work best, because the video is decoded and rendered on your own device.' },
  { q: 'Can I use it without an account?', a: 'Yes. Open the editor, drop in a take and edit it. Paste your script and Suku lines the words up with your speech. Projects stay in that browser. You need an account for automatic transcription, chat edits that go beyond simple commands, saved styles on every device, and scheduling.' },
  { q: 'Where does my footage go?', a: 'Before you sign in, nowhere: it stays in your browser. When you work on a project while signed in, the footage is stored in your private space so you can open it on another device. Raw footage is removed 60 days after your last edit.' },
  { q: 'Will it change what I said?', a: 'No. Suku only removes stretches of your take. Every cut shows up in the transcript as a struck word or a closed gap, and you can bring any of them back.' },
  { q: 'Can it post for me?', a: 'It can, once you connect an account and the network has approved Suku to post. Approval is the network’s decision and can take time. Until then, download the video and post it yourself.' },
  { q: 'Can I pay with M-Pesa?', a: 'Yes, through Paystack. An M-Pesa payment buys a 30-day pass. It does not renew by itself, so nothing is taken from your phone later.' },
];
export const PRICE_FAQ: QA[] = [
  { q: 'How do M-Pesa payments work?', a: 'You pay once through Paystack and get a 30-day pass for the plan you chose. It never renews by itself. When it runs out you go back to the Free plan, and you can buy another pass whenever you like.' },
  { q: 'How do cards and PayPal work?', a: 'A card renews each month through Paystack or Stripe until you cancel. PayPal does the same from your PayPal account. Suku never sees your card number.' },
  { q: 'What happens when I cancel?', a: 'You keep the plan until the period you paid for ends, then move to Free. Your projects stay, within the storage rules in the privacy page.' },
  { q: 'What counts as a download?', a: 'One finished video rendered out of Suku. Editing, previewing and undoing are not counted.' },
  { q: 'What if I run out part way through the month?', a: 'The editor keeps working. The limited action stops until the month turns over or you move up a plan. You will not be charged extra.' },
];
export const faqLd = (qa: QA[]) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) });
