// Openings you nearly know (PLAN.md piece 13): the named openings that run through the most boards you already know,
// one per family, from queries/extras.cypher. The bar shows how much of each you know already against what's new, so
// an all-known bar is an opening you already play without knowing its name. One click adds it to your openings.
import { useState } from "react";
import type { Extra } from "./api.ts";
import { Cypher } from "./Cypher.tsx";

export function Extras({ extras, cypher, mine, add, roads }: {
  extras: Extra[]; cypher: string; mine: string[]; add: (id: string) => void; roads: number;
}) {
  const has = new Set(mine);
  // What the last click did, said right here, so nobody has to scroll up to find out.
  const [added, setAdded] = useState<{ name: string; before: number } | null>(null);
  const more = added ? roads - added.before : 0;
  return (
    <section className="extras" aria-labelledby="extras-title">
      <div className="extras-words">
        <h2 id="extras-title">Openings you nearly know</h2>
        <p>Most of the moves in these named openings reach boards that also come up in your own opening, so you only need
          a few new moves to play them. Each row says how many (the first three moves aren't counted, because most
          openings start the same way). In the bar, grey is moves you already play and yellow is new ones. Add one and
          Rome also finds the other move orders that reach it.</p>
        {added && (
          <p className="added" aria-live="polite">Added {added.name} to your openings.{" "}
            {roads < 0 ? <>Relate is searching for the move orders that reach it... </> : more > 0 ? <>That added {more} more move {more === 1 ? "order" : "orders"}, {roads} in total. </> : <>It didn't add any new move orders. </>}
            <a href="#try">See them</a></p>
        )}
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
                <div className="extra-bar" role="img" aria-label={`${e.shared} moves you already play, ${e.toLearn} new`}>
                  <span className="known" title="moves you already play" style={{ flexGrow: e.shared }} />
                  {e.toLearn > 0 && <span className="new" style={{ flexGrow: e.toLearn }} />}
                </div>
                <span className="extra-count">
                  {e.toLearn === 0 ? `No new moves: you already play all ${total}` : `${e.toLearn} new ${e.toLearn === 1 ? "move" : "moves"} to learn, out of ${total}`}
                </span>
                {has.has(e.opening.id) ? (
                  <span className="status">In your openings</span>
                ) : (
                  <button onClick={() => (setAdded({ name: e.opening.name, before: Math.max(roads, 0) }), add(e.opening.id))}>Add it to my openings</button>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
