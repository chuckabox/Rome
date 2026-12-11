// The page: a repertoire (the sample Queen's Gambit player until you tick your own), its side roads drawn as roads
// from the API, with the Cypher that found them. Until the API answers, the waking screen.
import { useEffect, useRef, useState } from "react";
import { api, MCP_URL, type DoorsResponse, type SideRoad } from "./api.ts";
import { Extras } from "./Extras.tsx";
import { Galaxy } from "./Galaxy.tsx";
import { World3D } from "./World3D.tsx";
import { quality, type Quality } from "./quality.ts";
import { Cypher } from "./Cypher.tsx";
import { GamesForm, NO_GAMES, Picker, type Games, type Side } from "./Picker.tsx";
import { FootMap } from "./FootMap.tsx";
import { moveLabel, Roads } from "./Roads.tsx";
import sample from "./sample.json";
import { Waking, type WakeStatus } from "./Waking.tsx";

const GIVE_UP_AFTER = 180; // seconds: a wake takes about 60

// The first screen's choices: openings most people have heard of, not the data's top picks. Each is every named line
// whose name contains `match`, played as `side`; the Queen's Gambit is the sample player.
type Preset = { name: string; side: Side; q?: string; match?: string };
const PRESETS: Preset[] = [
  { name: "Queen's Gambit", side: "white" },
  { name: "London System", side: "white", q: "london system", match: "London System" },
  { name: "Sicilian", side: "black", q: "sicilian defense", match: "Sicilian Defense" },
  { name: "Caro-Kann", side: "black", q: "caro-kann", match: "Caro-Kann" },
  { name: "Italian Game", side: "white", q: "italian game", match: "Italian Game" },
];

// One move order as moves, the ones played at a different point from the other order marked: that is the transposition.
function Moves({ moves, other }: { moves: string[]; other: string[] }) {
  return <span className="moves">{moves.map((m, i) => <span key={i} className={m === other[i] ? undefined : "moved"}>{moveLabel(m, i)}</span>)}</span>;
}

// The move orders as a PGN file, one game each, most played first. A Lichess study imports it as chapters; a
// chess.com Analysis board lists them under Games (checked by hand). Only the first 20: a Lichess study takes at most 20 games per import.
const PGN_MAX = 20;
function downloadPgn(roads: SideRoad[], fam: string, side: Side) {
  const sans = (m: string[]) => m.map((x, i) => (i % 2 ? x : `${i / 2 + 1}. ${x}`)).join(" ");
  const text = roads.slice(0, PGN_MAX).map((r, i) => [
    `[Event "${i + 1}. Another move order into your ${fam}"]`, `[Site "https://rome-ix1r.onrender.com"]`,
    `[White "?"]`, `[Black "?"]`, `[Result "*"]`, "",
    `${sans(r.theirs.moves)} {${r.theirs.games} club games on Lichess played its last move into your opening. It ends on the same board as your line ${sans(r.yours.moves)}. ${r.theirs.by === side ? "You make the last move, so you can choose it." : "Your opponent makes the last move, so they can take you here."}} *`,
  ].join("\n")).join("\n\n") + "\n";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
  a.download = `rome-${fam.toLowerCase().replace(/[^a-z]+/g, "-")}.pgn`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// The moves as a Roman inscription: a stone tablet with a sunken panel and a dovetail handle cut into each end (a
// tabula ansata, after the dedication in Dijon's archaeological museum), the moves cut in and divided by interpuncts.
// Your line is cut in dark, their road painted red, as Roman letters were.
const Tablet = ({ moves, tone }: { moves: string[]; tone: "yours" | "theirs" }) => (
  <p className={`tablet ${tone}`}><span className="tablet-field">{moves.map(moveLabel).join(" · ")}</span></p>
);

// Drawn icons for the stepper and the list window, in the page's ink.
const Chevron = ({ left = false }: { left?: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={left ? "M15 5 8 12l7 7" : "M9 5l7 7-7 7"} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
// The film (YouTube), behind its own opening shot: the iframe loads only on a click, so the page stays light.
const FILM_ID = "wMkBgwg7RVM";
function Film() {
  const [playing, setPlaying] = useState(false);
  return (
    <section className="film" id="film" aria-labelledby="film-title">
      <h2 id="film-title">The film</h2>
      <p>Rome in under two minutes (turn the sound on).</p>
      <div className="frame">
        {playing
          ? <iframe src={`https://www.youtube-nocookie.com/embed/${FILM_ID}?autoplay=1&rel=0`} title="Rome, the film"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          : <button className="play" onClick={() => setPlaying(true)} aria-label="Play the film">
              <img src="/film/poster.webp" width="1600" height="900" loading="lazy" alt="" /><span aria-hidden="true" /></button>}
      </div>
    </section>
  );
}

const Cross = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg>
);

// The Graphics setting in the header: auto steps down by itself on a slow machine; clicks move to high, low, then still.
function Graphics() {
  const [, redraw] = useState(0);
  useEffect(() => quality.on(() => redraw((n) => n + 1)), []);
  const next: Record<Quality, Quality> = { auto: "high", high: "low", low: "still", still: "auto" };
  const now = quality.pick === "auto" ? (quality.lowered ? "Auto, lowered" : "Auto") : { high: "High", low: "Low", still: "Still" }[quality.pick];
  return (
    <button className="graphics" onClick={() => quality.set(next[quality.pick])}
      title="Auto lowers the 3D and the graph by itself if your computer struggles. Click to choose high, low, or still (the 3D stops moving).">
      {/* every label in one grid cell, the others hidden, so the button keeps the widest one's width and the nav never shifts */}
      {["Auto", "Auto, lowered", "High", "Low", "Still"].map((l) => <span key={l} aria-hidden={l !== now || undefined}>Graphics: {l}</span>)}
    </button>
  );
}

// When frames run slow, a small window by the Graphics button offers the same four choices, once a visit.
const GFX: [Quality, string][] = [["auto", "Auto"], ["high", "High"], ["low", "Low"], ["still", "Still"]];
function Lag() {
  const [, redraw] = useState(0);
  const [shut, setShut] = useState(() => { try { return sessionStorage.getItem("rome-lag") === "1"; } catch { return false; } });
  useEffect(() => quality.on(() => redraw((n) => n + 1)), []);
  if (shut || !quality.slow) return null;
  const close = () => { setShut(true); try { sessionStorage.setItem("rome-lag", "1"); } catch { /* private mode */ } };
  return (
    <dialog open className="window lag" aria-labelledby="lag-title">
      <div className="window-head">
        <h2 id="lag-title">Running slowly?</h2>
        <button className="close" aria-label="Close" onClick={close}><Cross /></button>
      </div>
      <p>The 3D is heavy for this device. Low draws a lighter world, and Still stops it moving.</p>
      <div className="lag-picks">
        {GFX.map(([q, name]) => (
          <button key={q} className="graphics" aria-pressed={quality.pick === q} onClick={() => (quality.set(q), close())}>{name}</button>
        ))}
      </div>
      <p className="lag-later">You can change it again any time with Graphics, top right.</p>
    </dialog>
  );
}

export function App() {
  const [awake, setAwake] = useState(false);
  const [status, setStatus] = useState<WakeStatus>("waking");
  const [seconds, setSeconds] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [mine, setMine] = useState<string[]>(sample.mine);
  const [side, setSide] = useState<Side>("white");
  const [doors, setDoors] = useState<DoorsResponse | null>(null);
  const [asking, setAsking] = useState(false);
  // What the answer on screen was asked for: it stays, words and all, until the next answer replaces it.
  const [answered, setAnswered] = useState<{ fam: string | null; side: Side }>({ fam: PRESETS[0].name, side: "white" });
  const [preset, setPreset] = useState<string | null>(PRESETS[0].name);

  const [sel, setSel] = useState(0);
  const [fullQuery, setFullQuery] = useState(false);
  const [copied, setCopied] = useState(false); // the MCP address, copied
  const [find, setFind] = useState(""); // the search in the "All move orders" window
  const listRef = useRef<HTMLDialogElement>(null);
  const ownRef = useRef<HTMLDialogElement>(null);
  const [games, setGames] = useState<Games>(NO_GAMES); // your Lichess or chess.com games: the line under the picks and the window share it
  const practiceRef = useRef<HTMLDialogElement>(null);
  // The header hides while you scroll down and comes back on the way up, so the links and Graphics are always one
  // flick away without covering the story or the drawing (index.css .site-head[data-bar]).
  const headRef = useRef<HTMLElement>(null);
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const head = headRef.current, y = scrollY;
      if (!head || Math.abs(y - last) < 6) return;
      head.dataset.bar = y < head.offsetHeight ? "" : y > last ? "hidden" : "shown";
      last = y;
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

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
        (d) => live && (setDoors(d), setAnswered({ fam: preset, side }), setSel(0), setAsking(false)),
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
  const n = doors?.sideRoads.length ?? 0;
  const preview = sample.preview as SideRoad; // the Queen's Gambit's top side road, from the graph at build time
  const roads = doors && mine.length > 0 ? doors.sideRoads.length : null;
  const story = preview; // the story and the 3D world always tell the Queen's Gambit; picks only change Try it
  // Where a road comes from, in plain words: the opening family its last outside position belongs to.
  const fam = (name: string) => name.split(":")[0];
  const yourFam = answered.fam ?? (road ? fam(road.yours.opening.name) : "");
  const count = (
    <span className="pick-count">
      {!awake && (pending || preset !== PRESETS[0].name) ? `Waiting for the server, ${seconds} s`
        : " " /* the heading under the picks says how many; the pick only says when it is waiting */}
    </span>
  );

  return (
    <>
      {/* The story: Rome at golden hour behind the whole page, the name on its sky, then a scroll dive up one side road
          to the board in the arena (World3D.tsx). Nothing in it is clicked; the product below is. */}
      <World3D yours={story.yours.moves} theirs={story.theirs.moves} flip={false} />
      <header className="site-head" ref={headRef}>
        <a className="wordmark" href="#top"><img src="/coin.webp" width="160" height="160" alt="" />Rome</a>
        <nav aria-label="Sections">
          <a href="#story">How it works</a>
          <a href="#film">The film</a>
          <a href="#try">Try it</a>
          <a href="#graph">How Relate works</a>
          <Graphics />
        </nav>
      </header>
      <Lag />
      <section className="hero-full" id="top">
        <h1 className="sign"><span>Rome</span></h1>
        {/* ROME struck in bronze like the coin in the tab (index.css .hero-full .sign): a bevel from the letters' own
            shape lit by one warm lamp from the upper left, a faint worn grain, a highlight, a shadow cast on the sky. */}
        <svg width="0" height="0" className="defs" aria-hidden="true">
          <filter id="bronze" x="-4%" y="-8%" width="108%" height="125%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceAlpha" stdDeviation="4.5" result="soft" />
            <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves={4} seed={3} result="noise" />
            <feColorMatrix in="noise" type="luminanceToAlpha" result="grain" />
            <feComposite in="soft" in2="grain" operator="arithmetic" k2={1} k3={-0.072} k4={0.036} result="height" />
            <feDiffuseLighting in="height" surfaceScale={5} diffuseConstant={1.2} lightingColor="#fff2de" result="diff">
              <feDistantLight azimuth={225} elevation={40} />
            </feDiffuseLighting>
            <feSpecularLighting in="height" surfaceScale={5} specularConstant={1} specularExponent={20} lightingColor="#ffd9a6" result="spec">
              <feDistantLight azimuth={225} elevation={40} />
            </feSpecularLighting>
            <feFlood floodColor="#8a6a46" result="bronze" />
            <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves={3} seed={5} result="mn" />
            <feColorMatrix in="mn" type="matrix" values="0.108 0 0 0 0.946  0.108 0 0 0 0.942  0.108 0 0 0 0.94  0 0 0 0 1" result="mottle" />
            <feComposite in="bronze" in2="mottle" operator="arithmetic" k1={1} result="metal" />
            <feComposite in="metal" in2="diff" operator="arithmetic" k1={1.35} result="lit" />
            <feComposite in="spec" in2="SourceAlpha" operator="in" result="shine" />
            <feComposite in="lit" in2="shine" operator="arithmetic" k2={1} k3={0.6} result="all" />
            <feComposite in="all" in2="SourceAlpha" operator="in" result="cast" />
            <feDropShadow in="cast" dx={4} dy={8} stdDeviation={7} floodColor="#030817" floodOpacity={0.65} />
          </filter>
        </svg>
        <p className="saying"><span>All roads lead to Rome.</span> <span>We show you the ones you didn't take.</span></p>
        <p className="for-who">Rome shows chess players every other move order into the openings they play.</p>
      </section>
      {/* How it works, told in three steps while the camera follows the two pieces in. Every move and count is the
          sample road the graph found (src/sample.json), or the top road of the opening you pick. */}
      <section className="dive" id="story" aria-label="How it works">
        <div className="beat"><div className="beat-note both">
          <p className="beat-lead">In chess, the first moves of a game are called the opening. Players memorise a few, move by move.</p>
          <Tablet moves={story.yours.moves} tone="yours" />
          <p className="beat-text">This one is the Queen's Gambit, the opening the Netflix show is named after.</p>
          <figure className="aside">
            <img src="/story/queens-gambit-poster.jpg" width="780" height="1170" alt="The poster for The Queen's Gambit, the Netflix series" />
            <figcaption>The Queen's Gambit, Netflix, 2020</figcaption>
          </figure>
        </div></div>
        <div className="beat"><div className="beat-note centre">
          <p className="beat-lead">The same moves in a different order can end on exactly the same board.</p>
          <p className="big-count">{story.theirs.games.toLocaleString("en-AU")}</p>
          <p className="beat-text" style={{ textWrap: "balance" }}>online club games (Lichess) reached the {"Queen's Gambit"} in this order instead:</p>
          <Tablet moves={story.theirs.moves} tone="theirs" />
        </div></div>
        <div className="beat"><div className="beat-note both">
          <p className="beat-lead">If you've only learned one order, you might not recognise your own opening when it turns up.</p>
          <div className="aside proof">
            <a href="https://www.chess.com/article/view/bamboozle-with-chess-transpositions">
              <img src="/proof/chesscom-article.webp" width="722" height="540" loading="lazy"
                alt="A chess.com article titled How To Bamboozle Your Opponent With Transpositions!" />
              <span>Chess.com teaches it as a trick</span></a>
            <a href="https://lichess.org/forum/team-l1chess-tools-users-team/suggestion-a-feature-to-play-moves-that-transpose-into-a-line-already-within-your-study">
              <img src="/proof/lichess-post.webp" width="1000" height="427" loading="lazy"
                alt="A Lichess forum post asking for a feature that shows moves leading into a line already in your study" />
              <span>A Lichess player asks for help with it</span></a>
          </div>
          <p className="beat-text">Rome lists every other order real players use, most common first, so you know which ones to study.</p>
        </div></div>
      </section>
    <main className="after">
      <Film />
      <h2 className="try-title" id="try">Pick the opening you play</h2>

      <div className="repertoire" role="group" aria-label="Openings">
        {PRESETS.map((p) => (
          <button key={p.name} className="pick" aria-pressed={preset === p.name} onClick={() => pick(p)}>
            {p.name} <span className="pick-side">as {p.side === "white" ? "White" : "Black"}</span>
            {preset === p.name ? count : <span className="pick-count" aria-hidden="true">{" "}</span>}
          </button>
        ))}
        <button className="pick" aria-pressed={!preset} disabled={!awake} onClick={() => ownRef.current?.showModal()} aria-haspopup="dialog">
          + Your own <span className="pick-side">openings</span> {!preset ? count : <span className="pick-count" aria-hidden="true">{" "}</span>}
        </button>
      </div>
      {/* Your own games, in view: once they're read, the window opens on them with a button per side. */}
      {awake && <GamesForm compact games={games} setGames={setGames} onRead={() => ownRef.current?.showModal()} />}
      <p className="visually-hidden" aria-live="polite">{asking ? "Relate is searching." : roads !== null ? `${roads} other move orders.` : ""}</p>
      {/* Your own openings: a window over the page, so the picks and the answer stay where they are. */}
      <dialog className="window own" ref={ownRef} aria-labelledby="own-title"
        onClick={(e) => e.target === e.currentTarget && ownRef.current?.close()}>
        <div className="window-head">
          <h2 id="own-title">Your own openings</h2>
          <button className="close" aria-label="Close" onClick={() => ownRef.current?.close()}><Cross /></button>
        </div>
        {awake && <Picker mine={mine} setMine={setOwnMine} side={side} setSide={setSide} games={games} setGames={setGames} />}
        <button className="act main" onClick={() => ownRef.current?.close()}>Show my move orders</button>
      </dialog>

      {(!awake || (!doors && mine.length > 0)) && (
        <Waking example={sample.preview as SideRoad} status={status} seconds={seconds} onRetry={retry} />
      )}

      {awake && !mine.length && <p className="empty">Pick an opening above, or <button className="act" onClick={() => ownRef.current?.showModal()}>add your own</button>, to see the other move orders that reach it.</p>}

      {doors && mine.length > 0 && (
        <div className="results" aria-busy={asking}>
          {doors.sideRoads.length === 0 ? (
            <p className="empty">No move order played in 20 or more club games reaches these lines from outside them.</p>
          ) : (
            <section className="viewer">
              {/* The answer, then what Relate did to find it, in one row. */}
              <div className="result-top">
                <div className="result-words">
                  <h3 className="result-head">{roads} other move {roads === 1 ? "order reaches" : "orders reach"} your {yourFam}</h3>
                  <p className="flow-how">Pick any move on either road to see the board at that point.</p>
                </div>
                {doors.relate && (
                  <div className="stats" aria-label="What Relate searched">
                    <p className="stats-title">Relate by Neo4j searched a graph of</p>
                    <div className="stats-lines">
                      <p><b>{doors.relate.boards.toLocaleString("en-AU")}</b> <span>boards</span></p>
                      <p><b>{doors.relate.moves.toLocaleString("en-AU")}</b> <span>moves</span></p>
                      <p><b className="time">{doors.relate.ms.toLocaleString("en-AU")} ms</b> <span>to find them</span></p>
                    </div>
                    <p className="stats-note"><a href="#graph">See the query it ran</a></p>
                  </div>
                )}
              </div>
              <Roads key={mine.join()} yours={road!.yours.moves} theirs={road!.theirs.moves} flip={flip} loading={asking}
                yourName={road!.yours.opening.name}
                stepper={<>
                  {n > 1 && (
                    <div className="stepper" role="group" aria-label="Move orders">
                      <button className="step" aria-label="Previous move order" disabled={sel === 0} onClick={() => setSel(sel - 1)}><Chevron left /></button>
                      <span className="step-count" style={{ minWidth: `${`${n} of ${n}`.length + 1}ch` }}>{sel + 1} of {n}</span>
                      <button className="step" aria-label="Next move order" disabled={sel === n - 1} onClick={() => setSel(sel + 1)}><Chevron /></button>
                    </div>
                  )}
                  <p className="step-now" aria-live="polite"><b>{road!.theirs.games.toLocaleString("en-AU")} games</b> played its last move.{" "}
                    {road!.theirs.by === answered.side ? "You can choose it." : "They can steer you here."}</p>
                </>} />
              {/* The whole list and the download, a window each. */}
              <div className="actions">
                {n > 1 && <button className="act" onClick={() => listRef.current?.showModal()}>See all {n} move orders</button>}
                <button className="act main" onClick={() => practiceRef.current?.showModal()}>Practise them on Lichess or chess.com</button>
              </div>
            </section>
          )}
          {n > 1 && (
            <dialog className="window orders" ref={listRef} aria-labelledby="orders-title"
              onClick={(e) => e.target === e.currentTarget && listRef.current?.close()}>
              <div className="window-head">
                <h2 id="orders-title">All {n} move orders</h2>
                <button className="close" aria-label="Close" onClick={() => listRef.current?.close()}><Cross /></button>
              </div>
              {n > 3 && (() => {
                const all = doors.sideRoads.reduce((t, r) => t + r.theirs.games, 0);
                const top = doors.sideRoads.slice(0, 3).reduce((t, r) => t + r.theirs.games, 0);
                return <p className="orders-plan">The top three cover <b>{top.toLocaleString("en-AU")}</b> of
                  these {all.toLocaleString("en-AU")} games, so learn those first.</p>;
              })()}
              <input type="search" className="orders-find" value={find} onChange={(e) => setFind(e.target.value)}
                placeholder="Search by opening or move, like Slav or Nf3" aria-label="Search the move orders" />
              {(() => {
                // Matches an opening name on either road, or the moves as written (1.d4 c6 2.c4 d5).
                const words = find.toLowerCase().split(/\s+/).filter(Boolean);
                const text = (r: SideRoad) => [r.yours.opening.name, r.theirs.name ?? "", r.yours.moves.map(moveLabel).join(" "),
                  r.theirs.moves.map(moveLabel).join(" ")].join(" ").toLowerCase();
                const shown = doors.sideRoads.map((r, i) => ({ r, i })).filter(({ r }) => words.every((w) => text(r).includes(w)));
                if (!shown.length) return <p className="orders-none">No move order matches "{find}".</p>;
                return (
                  <ol>
                    {shown.map(({ r, i }) => (
                      <li key={r.position.key + r.theirs.moves.join(" ")}>
                        <button className="order" aria-pressed={i === sel} onClick={() => (setSel(i), listRef.current?.close())}>
                          <span className="order-top"><b>{r.theirs.games.toLocaleString("en-AU")} games</b>
                            <span className="by">{r.theirs.by === answered.side ? "You can choose it" : "They can steer you here"}</span></span>
                          <span className="who">You</span><Moves moves={r.yours.moves} other={r.theirs.moves} />
                          <span className="order-name">{r.yours.opening.name}</span>
                          <span className="who">Them</span><Moves moves={r.theirs.moves} other={r.yours.moves} />
                          <span className="order-name">{r.theirs.name}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                );
              })()}
            </dialog>
          )}
          {n > 0 && (
            <dialog className="window practice" ref={practiceRef} aria-labelledby="practice-title"
              onClick={(e) => e.target === e.currentTarget && practiceRef.current?.close()}>
              <div className="window-head">
                <h2 id="practice-title">Practise them</h2>
                <button className="close" aria-label="Close" onClick={() => practiceRef.current?.close()}><Cross /></button>
              </div>
              <ol className="steps">
                <li><p>Download {n > PGN_MAX ? `the top ${PGN_MAX} move orders` : n > 1 ? `all ${n} move orders` : "the move order"} into
                  your {yourFam} as one file. Each comes with how many games played it and who makes the last move.</p>
                  <button className="act main" onClick={() => downloadPgn(doors.sideRoads, yourFam, answered.side)}>Download the file</button></li>
                <li><p>On Lichess, create a study at <a href="https://lichess.org/study" target="_blank" rel="noreferrer">lichess.org/study</a>.
                  In its New chapter window, open the PGN tab and upload the file: each move order becomes a chapter.</p>
                  <p>On chess.com, open the <a href="https://www.chess.com/analysis" target="_blank" rel="noreferrer">Analysis board</a> and
                  load the file as a PGN: the move orders are listed under Games.</p></li>
                <li><p>Play through each one from your side, and say the next move out loud before you click it. Once you know
                  them all, you'll recognise your {yourFam} whichever order it comes in.</p></li>
              </ol>
            </dialog>
          )}

          {doors.sideRoads.length > 0 && doors.lit && (
            <Galaxy lit={doors.lit} boards={doors.relate.boards} moves={doors.relate.moves} roads={roads ?? doors.sideRoads.length} fam={yourFam} />
          )}

          {doors.sideRoads.length > 0 && (
            <section className="graph" id="graph" aria-labelledby="graph-title">
              <div className="graph-words">
                <h2 id="graph-title">How Relate found them</h2>
                <p>Relate by Neo4j is a graph database that keeps the whole graph in one file (it's in the repo). Every board is
                  one node (a unique key makes sure of it), so two move orders that reach the same board meet there. Moves are
                  links with their game counts, and a move order counts once 20 or more games played its move into your
                  opening. Here's the Cypher query that finds them.</p>
                {/* Relate's own mascot, from relatedb.ai, unmodified (CREDITS.md): the same hello as the film. */}
                <figure className="archie">
                  <img src="/relate/archie-laptop.webp" width="200" height="200" alt="Archie, Relate's mascot, typing on a laptop" />
                  <figcaption>Say hi to Archie, Relate's mascot.</figcaption>
                </figure>
                {/* The same graph for an AI agent: Rome is an MCP server too (server/mcp.js). */}
                <div className="agent-ask">
                  <h3>Ask it from your AI agent</h3>
                  <p>Rome is also an MCP server, so Claude or any other agent can ask this graph the same questions. Add this
                    address as a connector (in Claude: Settings, Connectors).</p>
                  <div className="mcp-url">
                    <code>{MCP_URL}</code>
                    <button className="act" onClick={() => navigator.clipboard.writeText(MCP_URL).then(() => setCopied(true), () => {})}>
                      {copied ? "Copied" : "Copy"}</button>
                  </div>
                </div>
              </div>
              <div className={fullQuery ? "query open" : "query"}>
                <pre className="cypher" id="side-roads-query"><Cypher text={doors.cypher.sideRoads} /></pre>
                <button className="act" aria-expanded={fullQuery} aria-controls="side-roads-query" onClick={() => setFullQuery(!fullQuery)}>
                  {fullQuery ? "Show less" : "Show the whole query"}</button>
              </div>
            </section>
          )}

          <Extras extras={doors.extras} cypher={doors.cypher.extras} mine={mine} add={(id) => setOwnMine([...mine, id])} roads={asking ? -1 : doors.sideRoads.length} />
        </div>
      )}
    </main>
      {/* The page ends back in Rome: the credits are stops on one last line, ending at Rome. */}
        <footer className="site-foot foot-a">
          <p className="fa-mile">Milliarium aureum</p>
          <p className="fa-note">The golden milestone was a gilded column in the Forum of Rome. Every road in the empire
            measured its miles from it, the same way every road on this page ends at one board.</p>
          <FootMap />
        </footer>
    </>
  );
}
