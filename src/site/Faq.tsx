import type { QA } from './faq-data';
export const Faq = ({ items }: { items: QA[] }) => <div className="s-faq">{items.map((x) => <details key={x.q}><summary>{x.q}</summary><p>{x.a}</p></details>)}</div>;
