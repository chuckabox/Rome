// The Cypher as it runs, with its keywords picked out so the shape of the query reads at a glance.
import type React from "react";
const KEY = /\b(MATCH|OPTIONAL|WHERE|WITH|RETURN|ORDER BY|DESC|AND|OR|NOT|IN|AS|DISTINCT|UNWIND|LIMIT|collect|size|split|trim)\b|(\/\/.*)|(\$\w+)/g;

// Set like a printed listing, one numbered line each, straight on the page: no box.
export function Cypher({ text }: { text: string }) {
  return <>{text.trimEnd().split(/\r?\n/).map((l, i) => <span key={i} className="cy-line">{marks(l)}</span>)}</>;
}

function marks(text: string) {
  const out: (string | React.ReactElement)[] = [];
  let last = 0;
  for (const m of text.matchAll(KEY)) {
    out.push(text.slice(last, m.index));
    out.push(<span key={m.index} className={m[2] ? "cy-note" : m[3] ? "cy-param" : "cy-key"}>{m[0]}</span>);
    last = m.index! + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}
