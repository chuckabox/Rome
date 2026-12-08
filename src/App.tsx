// The page: a repertoire (the sample Queen's Gambit player until you tick your own), its side roads drawn as roads
// from the API, with the Cypher that found them. Until the API answers, the waking screen (PLAN.md piece 7).
// The look comes in piece 14.
import { useEffect, useState } from "react";
import { api, type DoorsResponse, type SideRoad } from "./api.ts";
import { Board } from "./Board.tsx";
import { Extras } from "./Extras.tsx";
import { Lanes } from "./Lanes.tsx";
import { Picker, type Side } from "./Picker.tsx";
import { RoadMap } from "./RoadMap.tsx";
import sample from "./sample.json";
import { Waking, type WakeStatus } from "./Waking.tsx";

const GIVE_UP_AFTER = 180; // seconds: a wake takes about 60
const STILL = new URLSearchParams(location.search).has("still"); // ?still: no reveal, for screenshots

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
  const hasRoads = !!doors && mine.length > 0 && doors.sideRoads.length > 0;
  // With side roads on screen the picker sits under the first one, so the first screen is the road and its board.
  const picker = (
    <details className="panel" open={!mine.length}>
      <summary>Change openings</summary>
      <Picker mine={mine} setMine={setMine} side={side} setSide={setSide} />
    </details>
  );

  return (
    <main>
      <header className="masthead">
        <h1 className="sign"><span>Rome</span></h1>
        <p className="saying">All roads lead to Rome. We show you the ones you didn't take.</p>
      </header>
      <p className="lede">You studied one way into these positions. Real players take another.</p>

      <div className="repertoire">
        <p className="status" aria-live="polite">
          {isSample ? sample.label : "Your repertoire"}: {mine.length} named {mine.length === 1 ? "line" : "lines"}
          {doors && mine.length > 0 && `, ${doors.sideRoads.length} side ${doors.sideRoads.length === 1 ? "road" : "roads"}`}.
          {asking && doors && " Asking the graph..."}
        </p>
        {awake && !hasRoads && picker}
      </div>

      {(!awake || (!doors && mine.length > 0)) && (
        <Waking example={sample.preview as SideRoad} status={status} seconds={seconds} onRetry={retry} />
      )}

      {awake && !mine.length && <p className="empty">Tick an opening above to see the side roads into it.</p>}

      {doors && mine.length > 0 && (
        <div className={asking ? "results stale" : "results"} aria-busy={asking}>
          {doors.sideRoads.length === 0 ? (
            <p className="empty">No side roads: no move order with 20+ club games walks into these lines from outside them.</p>
          ) : (
            <>
              <ol className="road-list">
                {doors.sideRoads.map((r, i) => (
                  <li key={i === 0 ? "first" : r.position.key + r.theirs.moves.join(" ")} id={`road-${i}`} className={i === 0 ? "road-row first" : "road-row"}>
                    <p className="road-count">
                      <span className="big-count">{r.theirs.games.toLocaleString("en-AU")}</span> games took another road into a
                      position you know.
                    </p>
                    <div className="road-body">
                      <div className="road-graph">
                        <Lanes road={r} draw={i === 0 && !STILL} />
                        <p className="status">
                          Yours: {r.yours.opening.name}. Theirs: {r.theirs.label}.
                        </p>
                      </div>
                      <figure className="dest-sign">
                        <figcaption>Same board</figcaption>
                        <Board fen={r.position.fen} size={i === 0 ? 248 : 184} flip={flip} />
                      </figure>
                    </div>
                    {i === 0 && (
                      <details className="panel">
                        <summary>How the graph found these</summary>
                        <pre className="cypher">{doors.cypher.sideRoads}</pre>
                      </details>
                    )}
                    {i === 0 && picker}
                    {i === 0 && doors.sideRoads.length > 1 && (
                      <section className="map" aria-labelledby="map-title">
                        <h2 id="map-title">Every side road into your lines</h2>
                        <p className="status">Your lines are the roads. Each side road comes in from below, thicker for more games. Pick one to see it.</p>
                        <RoadMap roads={doors.sideRoads} />
                      </section>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}

          <Extras extras={doors.extras} cypher={doors.cypher.extras} mine={mine} add={(id) => setMine([...mine, id])} />
        </div>
      )}
    </main>
  );
}
