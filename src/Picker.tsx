// Your own openings (PLAN.md piece 12): search the named openings, tick lines one by one or every line matching the
// search, and say whether you play them as White or Black. Ticked lines are kept as ids; an id is "eco|name|pgn",
// so the summary can group them by family without asking the server again.
import { useEffect, useState } from "react";
import { api, type Opening } from "./api.ts";

export type Side = "white" | "black";
const family = (id: string) => id.split("|")[1].split(":")[0];

export function Picker({ mine, setMine, side, setSide }: {
  mine: string[]; setMine: (ids: string[]) => void; side: Side; setSide: (s: Side) => void;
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
    <section className="picker" aria-labelledby="picker-title">
      <h2 id="picker-title">Your openings</h2>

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
              <button onClick={() => setMine(mine.filter((id) => family(id) !== f))} aria-label={`Remove ${f}`}>Remove</button>
            </li>
          ))}
          <li><button onClick={() => setMine([])}>Clear all</button></li>
        </ul>
      ) : (
        <p className="status">No openings ticked yet.</p>
      )}

      <label className="search">
        Add an opening{" "}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="London, Caro-Kann, B90..." />
      </label>
      {error && <p role="alert">{error}</p>}
      {found && (
        found.total === 0 ? <p className="status">No named opening matches "{q.trim()}".</p> : (
          <>
            <button onClick={addAll}>Tick all {found.total} lines matching "{q.trim()}"</button>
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
