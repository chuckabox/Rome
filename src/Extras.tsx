// Free extra openings (PLAN.md piece 13): the named openings that run through the most positions you already know,
// one per family, from queries/extras.cypher. "New" is how many of its positions you'd still have to learn, so a
// 0 is an opening you already play without knowing its name. One click adds it to your openings.
import type { Extra } from "./api.ts";

export function Extras({ extras, cypher, mine, add }: {
  extras: Extra[]; cypher: string; mine: string[]; add: (id: string) => void;
}) {
  const has = new Set(mine);
  return (
    <section className="extras" aria-labelledby="extras-title">
      <h2 id="extras-title">Free extra openings</h2>
      <p className="status">Openings that run through positions you already know. The fewer new positions, the cheaper to add.</p>
      <details>
        <summary>How the graph found these</summary>
        <pre className="cypher">{cypher}</pre>
      </details>
      {extras.length === 0 ? (
        <p>None: no other named opening shares positions with these lines.</p>
      ) : (
        <ol>
          {extras.map((e) => (
            <li key={e.opening.id}>
              <strong>{e.opening.name}</strong>
              <span className="pgn">{e.opening.eco} {e.opening.pgn}</span>
              <div className="row">
                <span>
                  {e.shared} positions you already know, {e.toLearn === 0 ? "nothing new to learn" : `${e.toLearn} new`}
                </span>
                {has.has(e.opening.id) ? (
                  <span className="status">In your openings</span>
                ) : (
                  <button onClick={() => add(e.opening.id)}>Add to my openings</button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
