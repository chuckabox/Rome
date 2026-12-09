// Every way into your opening, drawn after Minard's flow map (1869): one row per move order, most played first. In each
// row your line is the ink band and the other order is the yellow band, as thick as the games that played it. They
// share any first moves as one road, split, and meet again at the square: the same board. Every row uses the same
// columns (one per move), so the rows read as one chart and a band's thickness compares straight down the page.
import { Chess } from "chess.js";
import { useMemo, useState } from "react";
import type { SideRoad } from "./api.ts";
import { Board } from "./Board.tsx";
import { moveLabel } from "./Lanes.tsx";

const COL = 150, X0 = 150, ROW = 156, TOP = 64, SPLIT = 22;
const MIN_W = 6, MAX_W = 28;

const fens = (moves: string[]) => {
  const c = new Chess();
  return [c.fen(), ...moves.map((m) => (c.move(m), c.fen()))];
};
const line = (moves: string[]) => moves.map(moveLabel).join(" ");

export function Flow({ roads, selected, onSelect, flip, loading }: {
  roads: SideRoad[]; selected: number; onSelect: (i: number) => void; flip: boolean; loading?: boolean;
}) {
  const max = Math.max(...roads.map((r) => r.theirs.games));
  const bandW = (games: number) => MIN_W + (MAX_W - MIN_W) * Math.sqrt(games / max);
  const [step, setStep] = useState<number | null>(null); // a move along the picked order, or null for the board it reaches
  const sel = roads[selected];
  const positions = useMemo(() => fens(sel.theirs.moves), [sel]);
  const at = step ?? sel.theirs.moves.length;
  const pick = (i: number) => (setStep(null), onSelect(i));
  const x = (ply: number) => X0 + ply * COL;
  const longest = Math.max(...roads.map((r) => r.theirs.moves.length));
  const W = x(longest) + 40, H = TOP + ROW * roads.length - 30;

  return (
    <div className={loading ? "flow loading" : "flow"}>
      <div className="flow-scroll">
        <svg className="flow-map" viewBox={`0 0 ${W} ${H}`} style={{ minWidth: W * 0.6 }}
          aria-label={`${roads.length} other move orders into your opening, one row each, most played first`}>
          {roads.map((r, i) => {
            const y = TOP + i * ROW, L = r.theirs.moves.length, on = i === selected, w = bandW(r.theirs.games);
            let k = 0; // first moves both orders share: one road
            while (k < L - 1 && r.yours.moves[k] === r.theirs.moves[k]) k++;
            const lane = (dy: number) => `M${x(0)} ${y} H${x(k)} C${x(k) + COL / 2} ${y} ${x(k) + COL / 2} ${y + dy} ${x(k + 1)} ${y + dy}` +
              ` H${x(L - 1)} C${x(L - 1) + COL / 2} ${y + dy} ${x(L - 1) + COL / 2} ${y} ${x(L)} ${y}`;
            const theirs = lane(SPLIT + w / 2), yours = lane(-SPLIT);
            const ty = (ply: number) => (ply < k ? y - 18 : y + SPLIT + w + 26); // their move labels sit under their band
            return (
              <g key={i} className={on ? "f-row on" : "f-row"}>
                <path className="f-band" d={theirs} style={{ strokeWidth: w, animationDelay: `${i * 60}ms` }} pathLength={1}
                  onClick={() => pick(i)} />
                <path className="f-yours" d={yours} style={{ animationDelay: `${i * 60}ms` }} pathLength={1} />
                {on && <path className="f-route" d={theirs} />}
                <rect className="f-end" x={x(L) - 10} y={y - 10} width={20} height={20} onClick={() => pick(i)} />
                <text className="f-count" x={X0 - 30} y={y + 11} role="button" tabIndex={0} aria-pressed={on}
                  aria-label={`${r.theirs.games} games: ${line(r.theirs.moves)}`}
                  onClick={() => pick(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), pick(i))}>
                  {r.theirs.games.toLocaleString("en-AU")}
                </text>
                {r.yours.moves.map((m, ply) => ply >= k && (
                  <text key={`y${ply}`} className="f-move yours" x={x(ply) + COL / 2} y={y - SPLIT - 14}>{moveLabel(m, ply)}</text>
                ))}
                {r.theirs.moves.map((m, ply) => (
                  <text key={`t${ply}`} x={x(ply) + COL / 2} y={ty(ply)}
                    className={`f-move theirs${on ? " on" : ""}${on && at === ply + 1 && step !== null ? " now" : ""}`}
                    role="button" tabIndex={0} aria-label={`Show the board after ${line(r.theirs.moves.slice(0, ply + 1))}`}
                    onClick={() => (on ? setStep(ply + 1) : (onSelect(i), setStep(ply + 1)))}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(i), setStep(ply + 1))}>
                    {moveLabel(m, ply)}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
      <aside className="flow-board" aria-live="polite">
        <Board fen={positions[at]} flip={flip} />
        {at === sel.theirs.moves.length ? (
          <p><b>{sel.theirs.games.toLocaleString("en-AU")} games</b> went {line(sel.theirs.moves)}. That is the same board
            as your {line(sel.yours.moves)}.</p>
        ) : (
          <p>The board after {line(sel.theirs.moves.slice(0, at))}.{" "}
            <button className="link" onClick={() => setStep(null)}>Show the board it reaches</button></p>
        )}
      </aside>
    </div>
  );
}
