// The page: a repertoire (the sample Queen's Gambit player until you tick your own), its side roads drawn as roads
// from the API, with the Cypher that found them. Until the API answers, the waking screen (PLAN.md piece 7).
// The look comes in piece 14.
import { useEffect, useState } from "react";
import { api, type DoorsResponse, type SideRoad } from "./api.ts";
import { Extras } from "./Extras.tsx";
import { moveLabel } from "./Lanes.tsx";
import { Roads } from "./Roads.tsx";
import { World3D } from "./World3D.tsx";
import { Cypher } from "./Cypher.tsx";
import { Picker, type Side } from "./Picker.tsx";
import { RoadMap } from "./RoadMap.tsx";
import sample from "./sample.json";
import { Waking, type WakeStatus } from "./Waking.tsx";

const GIVE_UP_AFTER = 180; // seconds: a wake takes about 60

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
  const [howMany, setHowMany] = useState(3); // ways in drawn on the roads at once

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
  const story = road ?? preview;
  // The other ways drawn beside the picked one: the next most played, by their index in the list.
  const moreIdx = doors ? [...doors.sideRoads.keys()].filter((i) => i !== sel).slice(0, howMany - 1) : [];
  const line = (moves: string[]) => moves.map(moveLabel).join(" ");
  // Where a road comes from, in plain words: the opening family its last outside position belongs to.
  const fam = (name: string) => name.split(":")[0];
  const yourFam = preset ?? (road ? fam(road.yours.opening.name) : "");
  const storyFam = road ? yourFam : "Queen's Gambit";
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
      <header className="site-head">
        <a className="wordmark" href="#top">Rome</a>
        <nav aria-label="Sections">
          <a href="#story">How it works</a>
          <a href="#try">Try it</a>
          <a href="#graph">How Relate works</a>
        </nav>
      </header>
      <section className="hero-full" id="top">
        <h1 className="sign"><span>Rome</span></h1>
        <p className="saying"><span>All roads lead to Rome.</span> <span>We show you the ones you didn't take.</span></p>
        <p className="for-who">For chess players learning their openings: see every other way into the ones you play.</p>
      </section>
      {/* How it works, told in three steps while the camera follows the two pieces in. Every move and count is the
          sample road the graph found (src/sample.json), or the top road of the opening you pick. */}
      <section className="dive" id="story" aria-label="How it works">
        <div className="beat"><div className="beat-note">
          <p className="beat-lead">In chess, the first moves of a game are called the opening. Players memorise a few, move by move.</p>
          <p className="beat-moves yours">{line(story.yours.moves)}</p>
          <p className="beat-text">This one is the {storyFam}.</p>
        </div></div>
        <div className="beat"><div className="beat-note">
          <p className="beat-lead">The same moves in a different order can end on exactly the same board.</p>
          <p className="big-count">{story.theirs.games.toLocaleString("en-AU")}</p>
          <p className="beat-text">club games on Lichess did that:</p>
          <p className="beat-moves theirs">{line(story.theirs.moves)}</p>
        </div></div>
        <div className="beat"><div className="beat-note right">
          <p className="beat-lead">If you've only learned one order, you might not recognise your own opening when it turns up.</p>
          <p className="beat-text">Rome lists every other order real players use, most common first, so you know which ones to study.</p>
        </div></div>
      </section>
    <main className="after" id="try">
      <h2 className="try-title">Pick the opening you play</h2>
      <p className="lede">We'll show every other move order real players used to reach it.</p>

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
                  <h3 className="result-head">{roads} other {roads === 1 ? "way" : "ways"} into your {yourFam}</h3>
                  {doors.relate && <p className="answered">
                    Answered by <b>Relate by Neo4j</b> in {doors.relate.ms} ms: one Cypher query over a graph of{" "}
                    {doors.relate.boards.toLocaleString("en-AU")} boards and {doors.relate.moves.toLocaleString("en-AU")} moves,
                    stored in one file, <code>openings.rl</code>. <a href="#graph">See the query</a>
                  </p>}
                  <p className="road-count">
                    The most played: <b>{road!.theirs.games.toLocaleString("en-AU")}</b> games went {line(road!.theirs.moves)}.
                    {" "}<span className="hint">Click a move on either road to see the board at that point.</span>
                  </p>
                  <div className="how-many" role="group" aria-label="How many ways in to draw">
                    <span>Draw</span>
                    {[1, 3, 5].filter((n) => n <= doors.sideRoads.length).map((n) => (
                      <button key={n} aria-pressed={howMany === n} onClick={() => setHowMany(n)}>{n}</button>
                    ))}
                    <span>{howMany === 1 ? "way in" : "ways in"}</span>
                  </div>
                  <Roads key={`${mine.join()}:${sel}`} yours={road!.yours.moves} theirs={road!.theirs.moves} flip={flip}
                    more={moreIdx.map((i) => ({ games: doors.sideRoads[i].theirs.games, moves: doors.sideRoads[i].theirs.moves }))}
                    onMore={(j) => setSel(moreIdx[j])} />
                </section>
              </div>

              {doors.sideRoads.length > 1 && (
                <aside className="all-roads" aria-labelledby="list-title">
                  <h2 id="list-title">Every way in</h2>
                  <p className="status">Most played first. Click one to see it above.</p>
                  <ol className="road-picks">
                    {doors.sideRoads.slice(0, showAll ? undefined : 8).map((r, i) => (
                      <li key={r.position.key + r.theirs.moves.join(" ")}>
                        <button className="road-pick" aria-pressed={i === sel} onClick={() => show(i)}>
                          <b>{r.theirs.games.toLocaleString("en-AU")}</b>
                          <span>{line(r.theirs.moves)}</span>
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

          {doors.sideRoads.length > 0 && (
            <section className="graph" id="graph" aria-labelledby="graph-title">
              <div className="graph-words">
                <h2 id="graph-title">How Relate found them</h2>
                <p>Relate by Neo4j is a graph database that runs inside our server and keeps the whole graph in one file. We
                  store every board as a node, and every move as a link between two boards with the number
                  of games that played it. Another way in is a move, played in 20 or more games, from a board outside your
                  opening to a board inside it. This is the Cypher query that finds them.</p>
              </div>
              <pre className="cypher"><Cypher text={doors.cypher.sideRoads} /></pre>
              {doors.sideRoads.length > 1 && (
                <figure className="mini-map">
                  <RoadMap roads={mapIdx.map((i) => doors.sideRoads[i])} selected={mapIdx.indexOf(sel)} onSelect={(j) => show(mapIdx[j])} />
                  <figcaption className="key">
                    <span><i className="k-street" /> the moves of your opening</span>
                    <span><i className="k-side" /> another way in joins here (bigger means more games)</span>
                    <span><i className="k-board" /> the one shown above</span>
                  </figcaption>
                </figure>
              )}
            </section>
          )}

          <Extras extras={doors.extras} cypher={doors.cypher.extras} mine={mine} add={(id) => setOwnMine([...mine, id])} />
        </div>
      )}
    </main>
      {/* The page ends back in Rome: the credits are stops on one last line, ending at Rome. */}
        <footer className="site-foot foot-a">
          <p className="fa-mile">Milliarium aureum</p>
          <p className="fa-note">The golden milestone was a gilded column in the Forum of Rome. Every road in the empire
            measured its miles from it, the same way every road on this page ends at one board.</p>
          <ol className="fa-line">
            <li><a href="https://relate.devpost.com/">Relate by Neo4j</a><span>The graph database. Every answer is a Cypher query on one file, openings.rl.</span></li>
            <li><a href="https://database.lichess.org/">Lichess open database</a><span>Opening names and 216,857 club games from October 2026, CC0.</span></li>
            <li><a href="https://polyhaven.com/">Poly Haven and Poly Pizza</a><span>The chess set, the Colosseum (CC0) and the cypresses (CC BY).</span></li>
            <li><b>Cinzel, Marcellus, Overpass Mono</b><span>Open fonts (OFL).</span></li>
            <li><b>MIT licence</b><span>No keys or accounts. npm install, then npm start.</span></li>
            <li className="fa-end"><a href="#top">Rome</a><span>Back to the top</span></li>
          </ol>
        </footer>
    </>
  );
}
