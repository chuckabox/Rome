// The page: a repertoire (the sample Queen's Gambit player until you tick your own), its side roads drawn as roads
// from the API, with the Cypher that found them. Until the API answers, the waking screen (PLAN.md piece 7).
// The look comes in piece 14.
import { useEffect, useState } from "react";
import { api, type DoorsResponse, type SideRoad } from "./api.ts";
import { Board } from "./Board.tsx";
import { Lanes } from "./Lanes.tsx";
import { Picker, type Side } from "./Picker.tsx";
import { RoadMap } from "./RoadMap.tsx";
import sample from "./sample.json";
import { Waking, type WakeStatus } from "./Waking.tsx";

const GIVE_UP_AFTER = 180; // seconds: a wake takes about 60

export function App() {
  const [awake, setAwake] = useState(false);
  const [status, setStatus] = useState<WakeStatus>("waking");
  const [seconds, setSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [mine, setMine] = useState<string[]>(sample.mine);
  const [side, setSide] = useState<Side>("white");
  const [doors, setDoors] = useState<DoorsResponse | null>(null);
  const [asking, setAsking] = useState(false);

  // Poll /api/health until the server answers.
  useEffect(() => {
    let live = true;
    const start = Date.now();
    const elapsed = () => Math.round((Date.now() - start) / 1000);
    const tick = setInterval(() => live && setSeconds(elapsed()), 1000);
    (async () => {
      while (live) {
        try {
          await api.health();
          return live && (setStatus("asking"), setAwake(true));
        } catch {
          if (elapsed() > GIVE_UP_AFTER) return live && setStatus("stuck");
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    })().finally(() => clearInterval(tick));
    return () => {
      live = false;
      clearInterval(tick);
    };
  }, [attempt]);

  // Ask for the side roads whenever the repertoire changes (a short wait, so ticking several lines asks once).
  useEffect(() => {
    if (!awake) return;
    if (!mine.length) return setDoors(null);
    let live = true;
    setAsking(true);
    const t = setTimeout(() => {
      api.doors(mine).then(
        (d) => live && (setDoors(d), setAsking(false)),
        () => live && (setStatus("stuck"), setAwake(false), setAsking(false)),
      );
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [awake, mine]);

  const retry = () => {
    setStatus("waking");
    setSeconds(0);
    setAttempt((a) => a + 1);
  };

  const isSample = mine.length === sample.mine.length && mine.every((id, i) => id === sample.mine[i]);
  const flip = side === "black";

  return (
    <main>
      <h1>Rome</h1>
      <p>You studied one way into these positions. Real players take another.</p>
      <p className="status">
        {isSample ? sample.label : "Your repertoire"}, {mine.length} named {mine.length === 1 ? "line" : "lines"}.
        {doors && mine.length > 0 && ` ${doors.sideRoads.length} side roads.`}
        {asking && doors && " Asking the graph..."}
      </p>

      {(!awake || (!doors && mine.length > 0)) && (
        <Waking example={sample.preview as SideRoad} status={status} seconds={seconds} onRetry={retry} />
      )}

      {awake && <Picker mine={mine} setMine={setMine} side={side} setSide={setSide} />}

      {awake && !mine.length && <p>Tick an opening above to see the side roads into it.</p>}

      {doors && mine.length > 0 && (
        <div className={asking ? "results stale" : "results"} aria-busy={asking}>
          <details>
            <summary>How the graph found these</summary>
            <pre className="cypher">{doors.cypher.sideRoads}</pre>
          </details>

          {doors.sideRoads.length === 0 ? (
            <p>No side roads: no move order with 20+ club games walks into these lines from outside them.</p>
          ) : (
            <>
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
                    <Board fen={r.position.fen} size={200} flip={flip} />
                    <p className="status">{r.position.fen}</p>
                  </li>
                ))}
              </ol>
            </>
          )}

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
        </div>
      )}
    </main>
  );
}
