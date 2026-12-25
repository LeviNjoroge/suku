export type Part = { h: string; p?: string[]; ul?: string[] };
export function Legal({ title, lead, parts }: { title: string; lead: string; parts: Part[] }) {
  return (
    <article className="s-page"><div className="s-wrap s-article">
      <header><p className="s-draft" role="note"><strong>Draft:</strong> have a lawyer review before launch.</p><h1>{title}</h1><p className="s-lead">{lead}</p><p className="s-fine">Operator: [Company name], [registered address]. Contact: [privacy and support email]. Effective from [date].</p></header>
      <nav className="s-toc" aria-label="On this page"><ul>{parts.map((x, i) => <li key={x.h}><a href={`#p${i + 1}`}>{x.h}</a></li>)}</ul></nav>
      <div className="s-prose">{parts.map((x, i) => <section key={x.h} id={`p${i + 1}`}><h2>{x.h}</h2>{x.p?.map((t) => <p key={t}>{t}</p>)}{x.ul && <ul>{x.ul.map((t) => <li key={t}>{t}</li>)}</ul>}</section>)}</div>
    </div></article>
  );
}
