// The API: a web-standard (Request) => Response handler over openings.rl, opened once, read-only.
// server.js runs it on Render and for `npm start`; vite.config.ts runs it for `npm run dev`.
// Routes and shapes: src/api.ts. Every answer comes from a Cypher query on the store, never a hard-coded answer.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const { Database } = createRequire(import.meta.url)("@relate/relate");
const conn = Database.open(join(ROOT, "openings.rl"), { readOnly: true }).connect();
const CYPHER = {
  sideRoads: readFileSync(join(ROOT, "queries", "side-roads.cypher"), "utf8"),
  extras: readFileSync(join(ROOT, "queries", "extras.cypher"), "utf8"),
};
const rows = (cypher, params) => conn.query(cypher, params).rows;
const OPENINGS = rows("MATCH (o:Opening) RETURN count(o) AS n")[0].n;
// The store's size, shown beside each answer so the page says plainly that Relate answered it.
const STORE = {
  boards: rows("MATCH (p:Position) RETURN count(p) AS n")[0].n,
  moves: rows("MATCH ()-[m:MOVE]->() RETURN count(m) AS n")[0].n,
};
// The whole graph, for the page's map of it: every board and every move, as numbers (a board's place in the list)
// so it travels small. depth is each board's distance in moves from the starting board, found by walking the moves.
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq";
const GRAPH = (() => {
  const keys = rows("MATCH (p:Position) RETURN p.key AS k ORDER BY k").map((r) => r.k);
  const at = new Map(keys.map((k, i) => [k, i]));
  const moves = rows("MATCH (a:Position)-[m:MOVE]->(b:Position) RETURN a.key AS a, b.key AS b, m.games AS g");
  const edges = moves.flatMap((r) => [at.get(r.a), at.get(r.b)]), games = moves.map((r) => r.g);
  const out = keys.map(() => []);
  for (let i = 0; i < edges.length; i += 2) out[edges[i]].push(edges[i + 1]);
  const depth = keys.map(() => -1), queue = [at.get(START)];
  depth[queue[0]] = 0;
  for (let q = 0; q < queue.length; q++) for (const b of out[queue[q]]) if (depth[b] < 0) depth[b] = depth[queue[q]] + 1, queue.push(b);
  // names: the named boards (an opening ends there), as [board, name] pairs, for the map's labels
  const names = rows("MATCH (p:Position) WHERE p.opening IS NOT NULL RETURN p.key AS k, p.opening AS n").flatMap((r) => [at.get(r.k), r.n]);
  return { at, keys, body: { depth, edges, games, names } };
})();
// One board, when it's clicked on the map: the board itself and the most played moves into and out of it.
const BOARD = {
  board: "MATCH (p:Position {key: $k}) RETURN p.fen AS fen, p.opening AS name",
  ins: `MATCH (a:Position)-[m:MOVE]->(p:Position {key: $k})
RETURN a.key AS key, m.san AS san, m.games AS games, a.opening AS name ORDER BY m.games DESC`,
  outs: `MATCH (p:Position {key: $k})-[m:MOVE]->(b:Position)
RETURN b.key AS key, m.san AS san, m.games AS games, b.opening AS name ORDER BY m.games DESC`,
};
const yoursKeys = "MATCH (o:Opening)-[:PASSES]->(p:Position) WHERE o.id IN $mine RETURN DISTINCT p.key AS k";

// Run both queries once on the Queen's Gambit (the page's first pick) before answering anyone, so the first visitor
// after a wake sees how long the search takes, not how long a cold store takes to warm up.
{
  const mine = rows("MATCH (o:Opening) WHERE o.name STARTS WITH \"Queen's Gambit\" RETURN o.id AS id").map((r) => r.id);
  rows(CYPHER.sideRoads, { mine });
  rows(CYPHER.extras, { mine });
}

// A public, read-only API with no cookies or keys, so any origin may call it.
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS } });

export async function handle(request) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    if (url.pathname === "/api/health") return json({ ok: true, openings: OPENINGS });

    if (url.pathname === "/api/graph" && request.method === "GET") return json(GRAPH.body);

    if (url.pathname === "/api/board" && request.method === "GET") {
      const n = Number(url.searchParams.get("n")), k = GRAPH.keys[n];
      if (!Number.isInteger(n) || !k) return json({ error: "n must be a board number from /api/graph" }, 400);
      const move = (r) => ({ n: GRAPH.at.get(r.key), san: r.san, games: r.games, name: r.name ?? null });
      const { fen, name } = rows(BOARD.board, { k })[0];
      return json({ n, fen, name: name ?? null, depth: GRAPH.body.depth[n], ins: rows(BOARD.ins, { k }).map(move),
        outs: rows(BOARD.outs, { k }).map(move), cypher: BOARD.ins });
    }

    if (url.pathname === "/api/openings" && request.method === "GET") {
      const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
      if (q.length < 2) return json({ openings: [], total: 0 });
      // The full-text index (built in scripts/build-graph.ts) finds every opening with all the typed words; the
      // WHERE keeps them in the typed order, so "add all" for "queen's gambit" stays one family.
      const words = q.match(/[\p{L}\p{N}]{2,}/gu);
      if (!words) return json({ openings: [], total: 0 });
      const terms = words.map((w) => `${w}*`).join(" AND ");
      const match = `CALL db.index.fulltext.queryNodes('opening_names', $terms) YIELD node AS o
        WITH o WHERE toLower(o.name) CONTAINS $q OR toLower(o.eco) = $q`;
      const limit = url.searchParams.get("all") === "1" ? 2000 : 30;
      const openings = rows(
        `${match} RETURN o.id AS id, o.eco AS eco, o.name AS name, o.pgn AS pgn
         ORDER BY size(o.name), o.plies LIMIT ${limit}`,
        { q, terms },
      );
      const total = rows(`${match} RETURN count(o) AS n`, { q, terms })[0].n;
      return json({ openings, total });
    }

    if (url.pathname === "/api/doors" && request.method === "POST") {
      const { mine } = await request.json().catch(() => ({}));
      if (!Array.isArray(mine) || mine.length > 2000 || !mine.every((m) => typeof m === "string"))
        return json({ error: "mine must be a list of opening ids" }, 400);
      const t0 = performance.now();
      const found = rows(CYPHER.sideRoads, { mine });
      const sideRoads = found.map((r) => ({
        position: { key: r.key, fen: r.fen },
        yours: { opening: { id: r.yoursId, eco: r.yoursEco, name: r.yoursName, pgn: r.yoursPgn }, moves: r.yoursMoves },
        theirs: { moves: r.theirsMoves, games: r.games, by: r.by, name: r.theirsName },
      }));
      // The time on the page is the move-order search ("found them in"), so it stops before the extras query.
      const ms = Math.round(performance.now() - t0);
      const extras = rows(CYPHER.extras, { mine }).map((r) => ({
        opening: { id: r.id, eco: r.eco, name: r.name, pgn: r.pgn },
        shared: r.shared,
        toLearn: r.toLearn,
        family: r.family,
        games: r.games,
      }));
      // Where the answer sits in the whole graph: your boards, and each other move order's road, as board numbers.
      const lit = {
        yours: rows(yoursKeys, { mine }).map((r) => GRAPH.at.get(r.k)),
        roads: found.map((r) => r.roadKeys.map((k) => GRAPH.at.get(k))),
      };
      return json({ sideRoads, extras, cypher: CYPHER, relate: { ms, ...STORE }, lit });
    }

    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "the graph query failed" }, 500);
  }
}
