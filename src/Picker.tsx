// Your own openings: search the named openings, tick lines one by one or every line matching the
// search, and say whether you play them as White or Black. Ticked lines are kept as ids; an id is "eco|name|pgn",
// so the summary can group them by family without asking the server again.
import { useEffect, useState } from "react";
import { api, type GamesResponse, type Opening } from "./api.ts";

export type Side = "white" | "black";
const family = (id: string) => id.split("|")[1].split(":")[0];

export function Picker({ mine, setMine, side, setSide, games, setGames }: {
  mine: string[]; setMine: (ids: string[]) => void; side: Side; setSide: (s: Side) => void;
  games: Games; setGames: SetGames;
}) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ openings: Opening[]; total: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (q.trim().length < 2) return setFound(null);
    let live = true;
    const t = setTimeout(() => {
      api.openings(q).then((r) => live && (setFound(r), setError("")), () => live && setError("Search failed. Try again."));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const has = new Set(mine);
  const toggle = (id: string) => setMine(has.has(id) ? mine.filter((m) => m !== id) : [...mine, id]);
  const addAll = async () => {
    try {
      const all = await api.openings(q, true);
      setMine([...new Set([...mine, ...all.openings.map((o) => o.id)])]);
    } catch {
      setError("Couldn't tick them all. Try again.");
    }
  };
  const families = Object.entries(
    mine.reduce<Record<string, number>>((acc, id) => ((acc[family(id)] = (acc[family(id)] ?? 0) + 1), acc), {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <section className="picker" aria-label="Your openings">
      <div className="from-games">
        <GamesForm games={games} setGames={setGames} />
        <GamesResult games={games} use={(ids, s) => { setMine(ids); setSide(s); }} />
      </div>

      <fieldset className="side">
        <legend>You play them as</legend>
        {(["white", "black"] as const).map((s) => (
          <label key={s}>
            <input type="radio" name="side" value={s} checked={side === s} onChange={() => setSide(s)} /> {s === "white" ? "White" : "Black"}
          </label>
        ))}
      </fieldset>

      {families.length ? (
        <ul className="families">
          {families.map(([f, n]) => (
            <li key={f}>
              {f} <span className="status">{n} {n === 1 ? "line" : "lines"}</span>{" "}
              <button className="act quiet" onClick={() => setMine(mine.filter((id) => family(id) !== f))} aria-label={`Remove ${f}`}>Remove</button>
            </li>
          ))}
          <li><button className="act quiet" onClick={() => setMine([])}>Clear all</button></li>
        </ul>
      ) : (
        <p className="status">No openings ticked yet.</p>
      )}

      <label className="search">
        Or add an opening by name{" "}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="London, Caro-Kann, B90..." />
      </label>
      {error && <p role="alert">{error}</p>}
      {found && (
        found.total === 0 ? <p className="status">No named opening matches "{q.trim()}".</p> : (
          <>
            <button className="act" onClick={addAll}>Tick all {found.total} lines matching "{q.trim()}"</button>
            <ul className="found">
              {found.openings.map((o) => (
                <li key={o.id}>
                  <label>
                    <input type="checkbox" checked={has.has(o.id)} onChange={() => toggle(o.id)} /> {o.name}{" "}
                    <span className="status">{o.eco} {o.pgn}</span>
                  </label>
                </li>
              ))}
            </ul>
            {found.total > found.openings.length && (
              <p className="status">Showing the shortest {found.openings.length} of {found.total}.</p>
            )}
          </>
        )
      )}
    </section>
  );
}

// Your openings from your own games: your last 60 rated games on Lichess or chess.com, the openings in them by the
// side you played, and a button per side that makes those your openings. The state lives in App, so the line under
// the picks (compact) and the "Your own openings" window show the same games.
export type Games = { site: "lichess" | "chesscom"; user: string; busy: boolean; count: number; got: GamesResponse | null; error: string };
export type SetGames = (f: (g: Games) => Games) => void;
export const NO_GAMES: Games = { site: "lichess", user: "", busy: false, count: 0, got: null, error: "" };
const siteName = (s: Games["site"]) => (s === "lichess" ? "Lichess" : "chess.com");

export function GamesForm({ games: g, setGames, compact = false, onRead }: {
  games: Games; setGames: SetGames; compact?: boolean; onRead?: () => void;
}) {
  const read = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = g.user.trim();
    if (!user || g.busy) return;
    // the same player read again: their games are already here, so just open them
    if (g.got && g.got.site === g.site && g.got.user.toLowerCase() === user.toLowerCase()) return onRead?.();
    setGames((x) => ({ ...x, busy: true, count: 0, error: "" }));
    try {
      const got = await api.games(g.site, user, (count) => setGames((x) => ({ ...x, count })));
      setGames((x) => ({ ...x, busy: false, got }));
      onRead?.();
    } catch (err) {
      setGames((x) => ({ ...x, busy: false, got: null, error: (err as Error).message }));
    }
  };
  const name = compact ? "site-line" : "site";
  return (
    <form className={compact ? "games-line" : undefined} onSubmit={read}>
      <fieldset>
        <legend>{compact ? "Or read your last 60 games from" : "Read your last 60 games from"}</legend>
        {(["lichess", "chesscom"] as const).map((s) => (
          <label key={s}><input type="radio" name={name} value={s} checked={g.site === s} onChange={() => setGames((x) => ({ ...x, site: s }))} /> {siteName(s)}</label>
        ))}
      </fieldset>
      <div className="from-games-row">
        <input type="text" aria-label={`Your ${siteName(g.site)} username`} placeholder={`Your ${siteName(g.site)} username`} value={g.user}
          onChange={(e) => setGames((x) => ({ ...x, user: e.target.value }))} autoComplete="off" spellCheck={false} />
        <button className="act" type="submit" disabled={!g.user.trim()} aria-busy={g.busy}>Read my games</button>
      </div>
      {/* Reading: a thin road under the box that fills as Lichess sends each game (chess.com sends no count, so its
          road runs until the answer comes). Nothing on the page is rewritten while it reads. */}
      {g.busy && (
        <div className="reading" role="status">
          <p>Reading {g.user.trim()}'s last 60 games on {siteName(g.site)}{g.count > 0 && <>: <b>{g.count}</b> so far</>}</p>
          <span className={g.site === "lichess" && g.count > 0 ? "road" : "road wait"} style={{ "--done": Math.min(1, g.count / 60) } as React.CSSProperties} />
        </div>
      )}
      {g.error && <p role="alert">{g.error}</p>}
    </form>
  );
}

export function GamesResult({ games: { got }, use }: { games: Games; use: (ids: string[], side: Side) => void }) {
  if (!got) return null;
  if (got.white.length + got.black.length === 0) return <p className="status">No named opening in {got.user}'s last {got.games} rated games.</p>;
  return (
    <div className="from-games-sides">
      {(["white", "black"] as const).map((s) => got[s].length > 0 && (
        <div key={s}>
          <p>{got.user} as {s === "white" ? "White" : "Black"}</p>
          <ul>{got[s].map((o) => <li key={o.name}>{o.name} <span className="status">{o.games} {o.games === 1 ? "game" : "games"}</span></li>)}</ul>
          <button className="act" onClick={() => use(got[s].flatMap((o) => o.ids), s)}>Use these as {s === "white" ? "White" : "Black"}</button>
        </div>
      ))}
    </div>
  );
}
