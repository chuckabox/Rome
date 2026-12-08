// The thin page (PLAN.md piece 5): the sample player's side roads as two move lists, straight from the API, with
// the Cypher that found them. Plain on purpose; the board, lanes and look come in pieces 9 to 11.
import { useEffect, useState } from "react";
import { api, type DoorsResponse } from "./api.ts";
import sample from "./sample.json";

const numbered = (moves: string[]) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(" ");

export function App() {
  const [doors, setDoors] = useState<DoorsResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.doors(sample.mine).then(setDoors, (e: Error) => setError(e.message));
  }, []);

  return (
    <main>
      <h1>Byway</h1>
      <p>You studied one way into these positions. Real players take another.</p>
      <p className="status">
        {sample.label}, {sample.mine.length} named lines.{" "}
        {error ? `Server not answering: ${error}` : doors ? `${doors.sideRoads.length} side roads.` : "Asking the graph..."}
      </p>

      {doors && (
        <>
          <details>
            <summary>How the graph found these</summary>
            <pre className="cypher">{doors.cypher.sideRoads}</pre>
          </details>

          <ol className="roads">
            {doors.sideRoads.map((r) => (
              <li key={r.position.key + r.theirs.moves.join(" ")}>
                <p>
                  <strong>{r.theirs.games} games</strong> took another road into a position you know.
                </p>
                <p>Yours: {numbered(r.yours.moves)} <span className="status">({r.yours.opening.name})</span></p>
                <p>Theirs: {numbered(r.theirs.moves)} <span className="status">({r.theirs.label})</span></p>
                <p className="status">{r.position.fen}</p>
              </li>
            ))}
          </ol>

          <h2>Free extra openings</h2>
          <details>
            <summary>How the graph found these</summary>
            <pre className="cypher">{doors.cypher.extras}</pre>
          </details>
          <ol>
            {doors.extras.map((e) => (
              <li key={e.opening.id}>
                {e.opening.name}: {e.shared} positions you already know, {e.toLearn} new
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
