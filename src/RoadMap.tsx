// The overview map (PLAN.md piece 11b): every side road from the side-roads query on one road map, drawn like a
// directory page. Your lines are white streets on a grid (a junction per position, built from the query's
// `yoursMoves`), the busiest running straight along the top. Each side road joins at its shared position as a short
// yellow ramp with its diamond and count, thicker for more games. The page passes only the top few roads. The picked one is drawn in full: a yellow main
// road leaving your lines where its moves stop matching yours and rejoining them at the shared position.
// ponytail: a side road's own positions in between aren't drawn (the query returns its moves, not its positions), so
// the picked one is one curve from the fork to the merge. Add each step's position key to the query if that matters.
import type { SideRoad } from "./api.ts";
import { moveLabel } from "./Lanes.tsx";

const COL = 96, ROW = 74, PAD = 48;

type Node = { san: string; ply: number; kids: Node[]; games: number; roads: number[]; x: number; y: number };

export function tree(roads: SideRoad[]) {
  const root: Node = { san: "", ply: -1, kids: [], games: 0, roads: [], x: 0, y: 0 };
  const forks: Node[] = [];
  roads.forEach((r, i) => {
    let n = root, fork = root;
    r.yours.moves.forEach((san, ply) => {
      let k = n.kids.find((c) => c.san === san);
      if (!k) n.kids.push((k = { san, ply, kids: [], games: 0, roads: [], x: 0, y: 0 }));
      k.games += r.theirs.games;
      n = k;
      if (r.theirs.moves.slice(0, ply + 1).join(" ") === r.yours.moves.slice(0, ply + 1).join(" ")) fork = k;
    });
    n.roads.push(i);
    forks.push(fork);
  });
  // Busiest branch first, so it carries straight on as the main road; each leaf gets its own row, a taller one when
  // a junction on it takes more than one ramp.
  let y = PAD;
  const place = (n: Node, depth: number) => {
    n.kids.sort((a, b) => b.games - a.games);
    n.x = PAD + depth * COL;
    if (!n.kids.length) (n.y = y), (y += ROW);
    n.kids.forEach((k) => place(k, depth + 1));
    if (n.kids.length) n.y = n.kids[0].y;
  };
  place(root, 0);
  const all: Node[] = [];
  const walk = (n: Node) => { all.push(n); n.kids.forEach(walk); };
  walk(root);
  const ends: Node[] = [];
  all.forEach((n) => n.roads.forEach((i) => (ends[i] = n)));
  return { all, ends, forks, width: Math.max(...all.map((n) => n.x)) + PAD + 24, height: y + ROW / 2 };
}

// Drawn like a metro map: your lines are stone lines with 45-degree turns and a station at every board; where a side
// road comes in, that station is an interchange, a giallo ring sized by its games, with the count beside it. Click an
// interchange to walk that road in the viewer above.
export function RoadMap({ roads, selected, onSelect }: { roads: SideRoad[]; selected: number; onSelect: (i: number) => void }) {
  const { all, width, height } = tree(roads);
  const max = Math.max(...roads.map((r) => r.theirs.games));
  const C = 14; // the 45-degree corner
  const line = (n: Node, k: Node) => k.y === n.y
    ? `M${n.x} ${n.y} H${k.x}`
    : `M${n.x} ${n.y} H${n.x + 8} l${C} ${C} V${k.y - C} l${C} ${C} H${k.x}`;
  const edges = all.flatMap((n) => n.kids.map((k) => ({ n, k })));
  return (
    <div className="lanes-wrap">
      <svg className="metro" viewBox={`0 0 ${width + 60} ${height}`} role="img"
        aria-label={`Map of your lines with ${roads.length} side roads joining them`}>
        {edges.map(({ n, k }) => <path key={`c${k.x},${k.y}`} className="m-casing" d={line(n, k)} />)}
        {edges.map(({ n, k }) => <path key={`l${k.x},${k.y}`} className="m-line" d={line(n, k)} />)}
        {edges.map(({ k }) => (
          <text key={`t${k.x},${k.y}`} className="m-move" x={k.x - COL / 2} y={k.y - 14}>{moveLabel(k.san, k.ply)}</text>
        ))}
        {all.filter((n) => n.ply >= 0 && !n.roads.length).map((n) => (
          <circle key={`s${n.x},${n.y}`} className="m-station" cx={n.x} cy={n.y} r={4} />
        ))}
        {all.filter((n) => n.roads.length).map((n) => {
          const games = n.roads.map((i) => roads[i].theirs.games);
          const r = 8 + 10 * Math.sqrt(Math.max(...games) / max);
          const on = n.roads.includes(selected);
          return (
            <g key={`i${n.x},${n.y}`} className={on ? "m-stop on" : "m-stop"} role="button" tabIndex={0} aria-pressed={on}
              aria-label={`${games.join(" and ")} games came in here`}
              onClick={() => onSelect(on ? selected : n.roads[0])}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(n.roads[0]))}>
              <circle className="m-ring" cx={n.x} cy={n.y} r={r} />
              <text className="m-count" x={n.x + r + 6} y={n.y + 26}>{games.join(" + ")}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
