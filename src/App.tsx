// The page: the sample player's side roads as two move lists, straight from the API, with the Cypher that found
// them. Until they arrive, the waking screen (PLAN.md piece 7). Plain on purpose; the board, lanes and look come in
// pieces 10 to 14.
import { useEffect, useState } from "react";
import { api, type DoorsResponse, type SideRoad } from "./api.ts";
import { Board } from "./Board.tsx";
import { Lanes } from "./Lanes.tsx";
import { RoadMap } from "./RoadMap.tsx";
import sample from "./sample.json";
import { Waking, type WakeStatus } from "./Waking.tsx";

const GIVE_UP_AFTER = 180; // seconds: a wake takes about 60

export function App() {
  const [doors, setDoors] = useState<DoorsResponse | null>(null);
  const [status, setStatus] = useState<WakeStatus>("waking");
  const [seconds, setSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);

  // Poll /api/health until the server answers, then ask for the side roads.
  useEffect(() => {
    let live = true;
    const start = Date.now();
    const elapsed = () => Math.round((Date.now() - start) / 1000);
    const tick = setInterval(() => live && setSeconds(elapsed()), 1000);
    (async () => {
      while (live) {
        try {
          await api.health();
          break;
        } catch {
          if (elapsed() > GIVE_UP_AFTER) return live && setStatus("stuck");
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      if (!live) return;
      setStatus("asking");
      try {
        const d = await api.doors(sample.mine);
        if (live) setDoors(d);
      } catch {
        if (live) setStatus("stuck");
      }
    })().finally(() => clearInterval(tick));
    return () => {
      live = false;
      clearInterval(tick);
    };
  }, [attempt]);

  const retry = () => {
    setStatus("waking");
    setSeconds(0);
    setAttempt((a) => a + 1);
  };

  return (
    <main>
      <h1>Rome</h1>
      <p>You studied one way into these positions. Real players take another.</p>
      <p className="status">
        {sample.label}, {sample.mine.length} named lines.{doors && ` ${doors.sideRoads.length} side roads.`}
      </p>

      {!doors && <Waking example={sample.preview as SideRoad} status={status} seconds={seconds} onRetry={retry} />}

      {doors && (
        <>
          <details>
            <summary>How the graph found these</summary>
            <pre className="cypher">{doors.cypher.sideRoads}</pre>
          </details>

          <h2>Every side road into your lines</h2>
          <p className="status">Your lines are the roads; each side road comes in from below, thicker for more games.</p>
          <RoadMap roads={doors.sideRoads} />

          <ol className="roads">
            {doors.sideRoads.map((r, i) => (
              <li key={r.position.key + r.theirs.moves.join(" ")} id={`road-${i}`}>
                <p>
                  <strong>{r.theirs.games} games</strong> took another road into a position you know.
                </p>
                <Lanes road={r} draw={i === 0} />
                <p className="status">Yours: {r.yours.opening.name}. Theirs: {r.theirs.label}.</p>
                <Board fen={r.position.fen} size={200} />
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
