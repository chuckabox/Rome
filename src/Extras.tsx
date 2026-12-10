// Similar openings: the named openings that run through the most boards you already know,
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
  const [all, setAll] = useState(false);
  return (
    <section className="extras" aria-labelledby="extras-title">
      <div className="extras-words">
        <h2 id="extras-title">Similar openings</h2>
        <p>These named openings share most of their moves with yours, so each one needs only a few new moves. The red
          part of each bar is what you'd still have to learn. Add one and Rome looks for the move orders into it as well.</p>
        {added && (
          <p className="added" aria-live="polite">Added {added.name} to your openings.{" "}
            {roads < 0 ? null : more > 0 ? <>Rome found {more} more move {more === 1 ? "order" : "orders"} for it, {roads} in total. </> : <>Rome found no new move orders for it. </>}
            <a href="#try">See them</a></p>
        )}
        <details>
          <summary>The query that found them</summary>
          <pre className="cypher"><Cypher text={cypher} /></pre>
        </details>
      </div>
      {extras.length === 0 ? (
        <p>No other named opening shares moves with these lines.</p>
      ) : (
        <>
        <ol className={all ? "extra-list open" : "extra-list"} id="extra-list">
          {extras.map((e) => {
            const total = e.shared + e.toLearn;
            return (
              <li key={e.opening.id}>
                <div className="extra-name">
                  <strong>{e.opening.name}</strong>
                  <span className="pgn">{e.opening.pgn}</span>
                  <span className="played">{e.games > 0 ? <><b>{e.games.toLocaleString("en-AU")}</b> club {e.games === 1 ? "game reached" : "games reached"} the {e.family}</> : <>None of the club games reached the {e.family}</>}</span>
                </div>
                <div className="extra-bar" role="img" aria-label={`${e.shared} moves you already play, ${e.toLearn} new`}>
                  <span className="known" title="moves you already play" style={{ flexGrow: e.shared }} />
                  {e.toLearn > 0 && <span className="new" style={{ flexGrow: e.toLearn }} />}
                </div>
                <span className="extra-count">
                  {e.toLearn === 0 ? "No new moves to learn" : `${e.toLearn} new ${e.toLearn === 1 ? "move" : "moves"} to learn, out of ${total}`}
                </span>
                {has.has(e.opening.id) ? (
                  <span className="status">In your openings</span>
                ) : (
                  <button className="act" onClick={() => (setAdded({ name: e.opening.name, before: Math.max(roads, 0) }), add(e.opening.id))}>Add it to my openings</button>
                )}
              </li>
            );
          })}
        </ol>
        {extras.length > 4 && (
          <button className="act more" aria-expanded={all} aria-controls="extra-list" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${extras.length}`}</button>
        )}
        </>
      )}
    </section>
  );
}
