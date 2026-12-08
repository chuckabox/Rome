// The page: a repertoire (the sample Queen's Gambit player until you tick your own), its side roads drawn as roads
// from the API, with the Cypher that found them. Until the API answers, the waking screen (PLAN.md piece 7).
// The look comes in piece 14.
import { useEffect, useState } from "react";
import { api, type DoorsResponse, type SideRoad } from "./api.ts";
import { Extras } from "./Extras.tsx";
import { moveLabel } from "./Lanes.tsx";
import { Roads } from "./Roads.tsx";
import { World3D } from "./World3D.tsx";
import { Picker, type Side } from "./Picker.tsx";
import { RoadMap } from "./RoadMap.tsx";
import sample from "./sample.json";
import { Waking, type WakeStatus } from "./Waking.tsx";

const GIVE_UP_AFTER = 180; // seconds: a wake takes about 60
const STILL = new URLSearchParams(location.search).has("still"); // ?still: no reveal, for screenshots

// The first screen's choices: openings a judge has heard of, not the data's top picks. Each is every named line
// whose name contains `match`, played as `side`; the Queen's Gambit is the sample player.
type Preset = { name: string; side: Side; q?: string; match?: string };
const PRESETS: Preset[] = [
  { name: "Queen's Gambit", side: "white" },
  { name: "London System", side: "white", q: "london system", match: "London System" },
  { name: "Sicilian", side: "black", q: "sicilian defense", match: "Sicilian Defense" },
  { name: "Caro-Kann", side: "black", q: "caro-kann", match: "Caro-Kann" },
  { name: "Italian Game", side: "white", q: "italian game", match: "Italian Game" },
];

export function App() {
  const [awake, setAwake] = useState(false);
  const [status, setStatus] = useState<WakeStatus>("waking");
  const [seconds, setSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [mine, setMine] = useState<string[]>(sample.mine);
  const [side, setSide] = useState<Side>("white");
  const [doors, setDoors] = useState<DoorsResponse | null>(null);
  const [asking, setAsking] = useState(false);
  const [preset, setPreset] = useState<string | null>(PRESETS[0].name);
  const [own, setOwn] = useState(false);
  const [sel, setSel] = useState(0);
  const [showAll, setShowAll] = useState(false);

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
        (d) => live && (setDoors(d), setSel(0), setShowAll(false), setAsking(false)),
        () => live && (setStatus("stuck"), setAwake(false), setAsking(false)),
      );
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [awake, mine]);

  // A pick made while the server was waking runs as soon as it's up.
  const [pending, setPending] = useState<Preset | null>(null);
  useEffect(() => {
    if (awake && pending) (setPending(null), pick(pending));
  }, [awake, pending]);

  const retry = () => {
    setStatus("waking");
    setSeconds(0);
    setAttempt((a) => a + 1);
  };

  const pick = async (p: Preset) => {
    setPreset(p.name);
    setOwn(false);
    setSide(p.side);
    if (!p.q) return setMine(sample.mine);
    if (!awake) return setPending(p); // asked for once the server is up
    setAsking(true);
    try {
      const all = await api.openings(p.q, true);
      setMine(all.openings.filter((o) => o.name.includes(p.match!)).map((o) => o.id));
    } catch {
      setStatus("stuck");
    }
  };
  // Any change by hand makes it your own repertoire.
  const setOwnMine = (ids: string[]) => (setPreset(null), setMine(ids));
  const flip = side === "black";
  const road = doors?.sideRoads[sel];
  const preview = sample.preview as SideRoad; // the Queen's Gambit's top side road, shown until the graph answers
  // Picking a road far down the map brings the viewer back into sight.
  const show = (i: number) => {
    setSel(i);
    document.querySelector(".viewer")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const roads = doors && mine.length > 0 ? doors.sideRoads.length : null;
  // Where a road comes from, in plain words: the opening family its last outside position belongs to.
  const fam = (name: string) => name.split(":")[0];
  const yourFam = preset ?? (road ? fam(road.yours.opening.name) : "");
  const from = (r: SideRoad) => {
    const f = fam(r.theirs.label);
    return f.startsWith(yourFam) || yourFam.startsWith(f) ? "by another move order" : `from the ${f}`;
  };
  // The map draws the top 8 (and the picked one, if it's further down): enough to read, few enough to label.
  const mapIdx = doors ? [...doors.sideRoads.keys()].filter((i) => i < 8 || i === sel) : [];
  const count = (
    <span className="pick-count">
      {!awake && (pending || preset !== PRESETS[0].name) ? `Waiting for the server, ${seconds} s`
        : asking || (awake && !doors) ? "Asking the graph..."
        : <>{mine.length} {mine.length === 1 ? "line" : "lines"}{roads !== null && <>, <b>{roads}</b> side {roads === 1 ? "road" : "roads"}</>}</>}
    </span>
  );

  return (
    <>
      {/* The story: Rome at golden hour behind the whole page, the name on its sky, then a scroll dive up one side road
          to the board in the arena (World3D.tsx). Nothing in it is clicked; the product below is. */}
      <World3D yours={(road ?? preview).yours.moves} theirs={(road ?? preview).theirs.moves} flip={flip} />
      <section className="hero-full">
        <h1 className="sign"><span>Rome</span></h1>
        <p className="saying"><span>All roads lead to Rome.</span> <span>We show you the ones you didn't take.</span></p>
      </section>
      <section className="dive" aria-label="One side road">
        <div className="dive-note">
          <p className="big-count">{(road ?? preview).theirs.games.toLocaleString("en-AU")}</p>
          <p className="road-count">games walked into your {road ? yourFam : "Queen's Gambit"} {road ? from(road) : "from the Queen's Pawn Game"}.</p>
        </div>
      </section>
    <main className="after">
      <p className="lede">Pick an opening you play. Real players reach its positions by roads you never studied.</p>

      <div className="repertoire" role="group" aria-label="Openings">
        {PRESETS.map((p) => (
          <button key={p.name} className="pick" aria-pressed={preset === p.name} onClick={() => pick(p)}>
            {p.name} <span className="pick-side">as {p.side === "white" ? "White" : "Black"}</span>
            {preset === p.name && count}
          </button>
        ))}
        <button className="pick" aria-pressed={!preset} disabled={!awake} onClick={() => setOwn(!own)} aria-expanded={own}>
          + Your own {!preset && count}
        </button>
      </div>
      <p className="visually-hidden" aria-live="polite">{asking ? "Asking the graph." : roads !== null ? `${roads} side roads.` : ""}</p>
      {awake && (own || !mine.length) && <Picker mine={mine} setMine={setOwnMine} side={side} setSide={setSide} />}

      {(!awake || (!doors && mine.length > 0)) && (
        <Waking example={sample.preview as SideRoad} status={status} seconds={seconds} onRetry={retry} />
      )}

      {awake && !mine.length && <p className="empty">Tick an opening to see the side roads into it.</p>}

      {doors && mine.length > 0 && (
        <div className={asking ? "results stale" : "results"} aria-busy={asking}>
          {doors.sideRoads.length === 0 ? (
            <p className="empty">No side roads: no move order with 20+ club games walks into these lines from outside them.</p>
          ) : (
            <div className="results-grid">
              <div className="results-main">
                <section className="viewer" aria-live="polite">
                  <p className="road-count">
                    <b>{road!.theirs.games.toLocaleString("en-AU")}</b> games walked into your
                    {" "}{yourFam} {from(road!)}.
                  </p>
                  <Roads key={`${mine.join()}:${sel}`} yours={road!.yours.moves} theirs={road!.theirs.moves} flip={flip} drive={!STILL} />
                  <div className="found-by">
                    <p>Found by one Cypher query on the Relate store: a move with 20+ club games from a position off your
                      lines into one on them.</p>
                    <pre className="cypher core">
                      {doors.cypher.sideRoads.split("\n").filter((l) => /MATCH \(prev|WHERE NOT prev/.test(l)).join("\n")}
                    </pre>
                    <details>
                      <summary>The whole query</summary>
                      <pre className="cypher">{doors.cypher.sideRoads}</pre>
                    </details>
                  </div>
                </section>

                {doors.sideRoads.length > 1 && (
                  <section className="mini-map" aria-label="Map of the top side roads">
                    <RoadMap roads={mapIdx.map((i) => doors.sideRoads[i])} selected={mapIdx.indexOf(sel)} onSelect={(j) => show(mapIdx[j])} />
                    <ul className="key" aria-hidden="true">
                      <li><i className="k-street" /> your lines</li>
                      <li><i className="k-side" /> a side road real players take</li>
                      <li><i className="k-board" /> the shared board</li>
                    </ul>
                  </section>
                )}
              </div>

              {doors.sideRoads.length > 1 && (
                <aside className="all-roads" aria-labelledby="list-title">
                  <h2 id="list-title">All {doors.sideRoads.length} side roads</h2>
                  <ol className="road-picks">
                    {doors.sideRoads.slice(0, showAll ? undefined : 8).map((r, i) => (
                      <li key={r.position.key + r.theirs.moves.join(" ")}>
                        <button className="road-pick" aria-pressed={i === sel} onClick={() => show(i)}>
                          <b>{r.theirs.games.toLocaleString("en-AU")}</b>
                          <span>{from(r)}</span>
                          <small>{r.theirs.moves.map(moveLabel).join(" ")}</small>
                        </button>
                      </li>
                    ))}
                  </ol>
                  {doors.sideRoads.length > 8 && (
                    <button onClick={() => setShowAll(!showAll)}>
                      {showAll ? "Show the top 8" : `Show all ${doors.sideRoads.length}`}
                    </button>
                  )}
                </aside>
              )}
            </div>
          )}

          <Extras extras={doors.extras} cypher={doors.cypher.extras} mine={mine} add={(id) => setOwnMine([...mine, id])} />
        </div>
      )}
    </main>
    </>
  );
}
