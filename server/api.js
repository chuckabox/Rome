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

    if (url.pathname === "/api/openings" && request.method === "GET") {
      const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
      if (q.length < 2) return json({ openings: [], total: 0 });
      const match = "MATCH (o:Opening) WHERE toLower(o.name) CONTAINS $q OR toLower(o.eco) = $q";
      const limit = url.searchParams.get("all") === "1" ? 2000 : 30;
      const openings = rows(
        `${match} RETURN o.id AS id, o.eco AS eco, o.name AS name, o.pgn AS pgn
         ORDER BY size(o.name), o.plies LIMIT ${limit}`,
        { q },
      );
      const total = rows(`${match} RETURN count(o) AS n`, { q })[0].n;
      return json({ openings, total });
    }

    if (url.pathname === "/api/doors" && request.method === "POST") {
      const { mine } = await request.json().catch(() => ({}));
      if (!Array.isArray(mine) || mine.length > 2000 || !mine.every((m) => typeof m === "string"))
        return json({ error: "mine must be a list of opening ids" }, 400);
      const t0 = performance.now();
      const sideRoads = rows(CYPHER.sideRoads, { mine }).map((r) => ({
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
      return json({ sideRoads, extras, cypher: CYPHER, relate: { ms, ...STORE } });
    }

    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "the graph query failed" }, 500);
  }
}
