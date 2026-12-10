// The whole graph Relate holds, drawn once: every board as a dot in rings by its distance in moves from the start
// (the middle), every move as a line from one ring to the next. The answer is lit inside it: your boards in pale stone,
// each other move order's road in red, and the boards where they join your line in lamp amber. Data: GET /api/graph
// (the graph) and the doors answer's `lit` (where the answer sits in it), both from Cypher on openings.rl.
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type DoorsResponse, type GraphResponse } from "./api.ts";

type Lit = DoorsResponse["lit"];
type Layout = { x: Float32Array; y: Float32Array; ok: Uint8Array; edges: number[] };

// A radial tree: each board hangs off its most played move in from one move nearer the start, and gets a slice of its
// parent's angle in proportion to how many boards hang below it. Every other move between boards is drawn too.
function layout(g: GraphResponse): Layout {
  const n = g.depth.length, kids: number[][] = Array.from({ length: n }, () => []), parent = new Int32Array(n).fill(-1);
  const best = new Float64Array(n).fill(-1);
  for (let i = 0; i < g.edges.length; i += 2) {
    const a = g.edges[i], b = g.edges[i + 1], w = g.games[i / 2] ?? 0;
    if (g.depth[a] >= 0 && g.depth[b] === g.depth[a] + 1 && w > best[b]) parent[b] = a, best[b] = w;
  }
  for (let b = 0; b < n; b++) if (parent[b] >= 0) kids[parent[b]].push(b);
  const order = [...g.depth.keys()].filter((i) => g.depth[i] >= 0).sort((a, b) => g.depth[a] - g.depth[b]);
  const weight = new Float64Array(n);
  for (let k = order.length - 1; k >= 0; k--) { const i = order[k]; weight[i] = kids[i].length ? kids[i].reduce((t, c) => t + weight[c], 0) : 1; }
  const ang = new Float64Array(n), span = new Float64Array(n), x = new Float32Array(n), y = new Float32Array(n), ok = new Uint8Array(n);
  const deepest = Math.max(...g.depth);
  for (const i of order) {
    if (g.depth[i] === 0) span[i] = Math.PI * 2;
    let start = ang[i] - span[i] / 2;
    for (const c of kids[i]) { const s = (span[i] * weight[c]) / weight[i]; ang[c] = start + s / 2, span[c] = s, start += s; }
    // rings close together near the middle, where there are few boards, wider apart further out
    const r = Math.sqrt(g.depth[i] / deepest);
    x[i] = Math.cos(ang[i]) * r, y[i] = Math.sin(ang[i]) * r, ok[i] = 1;
  }
  return { x, y, ok, edges: g.edges };
}

export function Galaxy({ lit, boards, moves, roads, fam }: { lit: Lit; boards: number; moves: number; roads: number; fam: string }) {
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { api.graph().then(setGraph, () => {}); }, []);
  const L = useMemo(() => (graph ? layout(graph) : null), [graph]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !L) return;
    const draw = () => {
      const css = cv.clientWidth, dpr = Math.min(devicePixelRatio, 2), S = Math.round(css * dpr);
      cv.width = cv.height = S;
      const c = cv.getContext("2d")!, k = (S / 2) * 0.96, P = (i: number) => [S / 2 + L.x[i] * k, S / 2 + L.y[i] * k];
      // A move as a soft bend: out along the parent's ring, then in to the child, like a road between two rings.
      const bend = (a: number, b: number) => {
        const [ax, ay] = P(a), [bx, by] = P(b), ra = Math.hypot(L.x[a], L.y[a]), rb = Math.hypot(L.x[b], L.y[b]);
        const t = Math.atan2(L.y[b], L.x[b]), m = (ra + rb) / 2;
        c.moveTo(ax, ay); c.quadraticCurveTo(S / 2 + Math.cos(t) * m * k, S / 2 + Math.sin(t) * m * k, bx, by);
      };
      c.clearRect(0, 0, S, S);
      c.lineCap = "round";
      c.strokeStyle = "rgb(242 231 214 / 0.16)", c.lineWidth = 0.8 * dpr, c.beginPath();
      for (let i = 0; i < L.edges.length; i += 2) if (L.ok[L.edges[i]] && L.ok[L.edges[i + 1]]) bend(L.edges[i], L.edges[i + 1]);
      c.stroke();
      c.fillStyle = "rgb(242 231 214 / 0.7)";
      const q = 1.6 * dpr;
      for (let i = 0; i < L.ok.length; i++) if (L.ok[i]) { const [px, py] = P(i); c.fillRect(px - q / 2, py - q / 2, q, q); }
      // Your boards: pale stone, with the moves between them.
      const mine = new Set(lit.yours);
      c.strokeStyle = "#E8DCC4", c.lineWidth = 1.8 * dpr, c.beginPath();
      for (let i = 0; i < L.edges.length; i += 2) if (mine.has(L.edges[i]) && mine.has(L.edges[i + 1])) bend(L.edges[i], L.edges[i + 1]);
      c.stroke();
      // Their roads: red, over a faint kerb so they read on the night blue.
      for (const [w, col] of [[5, "rgb(246 238 221 / 0.25)"], [2.6, "#C4523A"]] as const) {
        c.strokeStyle = col, c.lineWidth = w * dpr, c.beginPath();
        for (const road of lit.roads) for (let j = 1; j < road.length; j++) if (L.ok[road[j - 1]] && L.ok[road[j]]) bend(road[j - 1], road[j]);
        c.stroke();
      }
      // Where each road joins your line, and the start.
      c.fillStyle = "#F2A65A";
      for (const road of lit.roads) { const e = road.at(-1)!; if (!L.ok[e]) continue; const [px, py] = P(e); c.beginPath(); c.arc(px, py, 4 * dpr, 0, Math.PI * 2); c.fill(); }
      const s0 = graph!.depth.indexOf(0), [sx, sy] = P(s0);
      c.fillStyle = "#F2E7D6", c.beginPath(), c.arc(sx, sy, 6 * dpr, 0, Math.PI * 2), c.fill();
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [L, lit, graph]);

  return (
    <section className="galaxy" aria-labelledby="galaxy-title">
      <div className="galaxy-words">
        <h2 id="galaxy-title">The whole graph</h2>
        <p>Every board Relate holds, {boards.toLocaleString("en-AU")} of them, in rings by how many moves they are from the
          starting position in the middle, joined by {moves.toLocaleString("en-AU")} moves. Your {fam} is the pale stone. The
          {" "}{roads} red roads are the other move orders into it, each ending on an amber board.</p>
      </div>
      <div className="galaxy-draw">
        <canvas ref={ref} role="img" aria-label={`The whole graph: ${boards} boards and ${moves} moves, with your ${fam} and ${roads} other move orders into it lit`} />
        {!L && <p className="galaxy-wait">Drawing the graph...</p>}
      </div>
    </section>
  );
}
