// Openings you nearly know (PLAN.md piece 13): the named openings that run through the most boards you already know,
// one per family, from queries/extras.cypher. The bar shows how much of each you know already against what's new, so
// an all-known bar is an opening you already play without knowing its name. One click adds it to your openings.
import type { Extra } from "./api.ts";
import { Cypher } from "./Cypher.tsx";

export function Extras({ extras, cypher, mine, add }: {
  extras: Extra[]; cypher: string; mine: string[]; add: (id: string) => void;
}) {
  const has = new Set(mine);
  return (
    <section className="extras" aria-labelledby="extras-title">
      <div className="extras-words">
        <h2 id="extras-title">Openings you nearly know</h2>
        <p>These openings share most of their boards with yours, so there are only a few new moves to learn. In each bar, grey is boards you already know and yellow is new ones.</p>
        <details>
          <summary>The query that found them</summary>
          <pre className="cypher"><Cypher text={cypher} /></pre>
        </details>
      </div>
      {extras.length === 0 ? (
        <p>None: no other named opening shares boards with these lines.</p>
      ) : (
        <ol className="extra-list">
          {extras.map((e) => {
            const total = e.shared + e.toLearn;
            return (
              <li key={e.opening.id}>
                <div className="extra-name">
                  <strong>{e.opening.name}</strong>
                  <span className="pgn">{e.opening.pgn}</span>
                </div>
                <div className="extra-bar" role="img" aria-label={`${e.shared} boards you know, ${e.toLearn} new`}>
                  <span className="known" title="boards you know" style={{ flexGrow: e.shared }} />
                  {e.toLearn > 0 && <span className="new" style={{ flexGrow: e.toLearn }} />}
                </div>
                <span className="extra-count">
                  {e.toLearn === 0 ? `All ${total} boards known` : `${e.shared} known, ${e.toLearn} new`}
                </span>
                {has.has(e.opening.id) ? (
                  <span className="status">In your openings</span>
                ) : (
                  <button onClick={() => add(e.opening.id)}>Add to my openings</button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
