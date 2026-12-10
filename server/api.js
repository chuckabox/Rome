// The API: a web-standard (Request) => Response handler over openings.rl, opened once, read-only.
// server.js runs it on Render and for `npm start`; vite.config.ts runs it for `npm run dev`.
// Routes and shapes: src/api.ts. Every answer comes from a Cypher query on the store, never a hard-coded answer.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Chess } from "chess.js";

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
// so it travels small. depth is each board's distance in moves from the starting board (its ring on the map).
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq";
const RINGS = `MATCH (s:Position {key: $start}), (p:Position) WHERE p <> s
MATCH path = shortestPath((s)-[:MOVE*]->(p))
RETURN p.key AS k, length(path) AS d`;
const GRAPH = (() => {
  const keys = rows("MATCH (p:Position) RETURN p.key AS k ORDER BY k").map((r) => r.k);
  const at = new Map(keys.map((k, i) => [k, i]));
  const moves = rows("MATCH (a:Position)-[m:MOVE]->(b:Position) RETURN a.key AS a, b.key AS b, m.games AS g");
  const edges = moves.flatMap((r) => [at.get(r.a), at.get(r.b)]), games = moves.map((r) => r.g);
  const depth = keys.map(() => -1);
  depth[at.get(START)] = 0;
  for (const r of rows(RINGS, { start: START })) depth[at.get(r.k)] = r.d;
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

// For the MCP server (server/mcp.js): a board's number on the map from its key, and read-only Cypher on the store.
export const boardNumber = (key) => GRAPH.at.get(key);
export const cypher = (query, params = {}) => rows(query, params);

// Run both queries once on the Queen's Gambit (the page's first pick) before answering anyone, so the first visitor
// after a wake sees how long the search takes, not how long a cold store takes to warm up.
{
  const mine = rows("MATCH (o:Opening) WHERE o.name STARTS WITH \"Queen's Gambit\" RETURN o.id AS id").map((r) => r.id);
  rows(CYPHER.sideRoads, { mine });
  rows(CYPHER.extras, { mine });
}

// Your games, for /api/games: the last 60 rated games as { side, name } (the opening's name), or "none" (no such
// player) or "busy".
// Both sites turn away requests with no User-Agent.
const UA = { "user-agent": "Rome/1.0 (+https://rome-ix1r.onrender.com)" };
const GAMES = 60;
const GAMES_KEPT = new Map(); // "site:user" -> { at, body }: each player's answer, kept 30 minutes
async function lichessGames(user) {
  const res = await fetch(`https://lichess.org/api/games/user/${user}?max=${GAMES}&rated=true&moves=false&opening=true`,
    { headers: { accept: "application/x-ndjson", ...UA }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res || res.status === 429 || res.status >= 500) return "busy";
  if (!res.ok) return "none";
  const id = user.toLowerCase();
  return (await res.text()).split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))
    .filter((g) => g.variant === "standard" && g.opening?.name).slice(0, GAMES)
    // Lichess names each game's opening itself, from the same list of named openings the graph is built from.
    .map((g) => ({ side: g.players?.white?.user?.id === id ? "white" : "black", name: g.opening.name }));
}
async function chesscomGames(user) {
  const get = (u) => fetch(u, { headers: UA, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const res = await get(`https://api.chess.com/pub/player/${user.toLowerCase()}/games/archives`);
  if (!res || res.status === 429 || res.status >= 500) return "busy";
  if (!res.ok) return "none";
  const games = [];
  for (const month of ((await res.json()).archives ?? []).reverse().slice(0, 3)) { // newest months first
    const m = await get(month);
    if (!m?.ok) return games.length ? games : "busy";
    games.push(...((await m.json()).games ?? []).filter((g) => g.rules === "chess" && g.rated && g.pgn).reverse());
    if (games.length >= GAMES) break;
  }
  const id = user.toLowerCase();
  return games.slice(0, GAMES).map((g) => ({
    side: g.white?.username?.toLowerCase() === id ? "white" : "black",
    // The moves after the PGN's headers, without clock comments, move numbers or the result.
    name: openingOf(g.pgn.split(/\r?\n\r?\n/).slice(1).join(" ").replace(/\{[^}]*\}/g, " ").replace(/\d+\.(\.\.)?/g, " ")
      .split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t))),
  }));
}
// A chess.com game's opening, named by the graph: replay its first moves and keep the last board a named line ends on.
const NAMED = new Map();
for (let i = 0; i < GRAPH.body.names.length; i += 2) NAMED.set(GRAPH.keys[GRAPH.body.names[i]], GRAPH.body.names[i + 1]);
function openingOf(moves) {
  const chess = new Chess();
  let name = null;
  for (const san of moves.slice(0, 24)) {
    try { chess.move(san); } catch { break; }
    name = NAMED.get(chess.fen().split(" ").slice(0, 3).join(" ")) ?? name;
  }
  return name;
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

    // Your own openings from your games on Lichess or chess.com (their public APIs, no key): your last 60 rated games,
    // each one's opening named (by Lichess, or for chess.com by the graph), counted by the side you played, then
    // matched to the graph's named lines by Cypher.
    // The page reads Lichess itself (Lichess allows it, and sends 60 games in about 3 s to a browser but 12 s to this
    // server) and POSTs { site, user, played: [{ side, name }] } here; chess.com, and any page whose own read fails,
    // GET it read here, and that answer is kept for 30 minutes; the page keeps its own answers too, so a second read is instant.
    if (url.pathname === "/api/games" && (request.method === "GET" || request.method === "POST")) {
      const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};
      const site = (body.site ?? url.searchParams.get("site")) === "chesscom" ? "chesscom" : "lichess";
      const where = site === "lichess" ? "Lichess" : "chess.com";
      const user = String(body.user ?? url.searchParams.get("user") ?? "").trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/.test(user)) return json({ error: `That isn't a ${where} username.` }, 400);
      const key = `${site}:${user.toLowerCase()}`, kept = GAMES_KEPT.get(key);
      if (kept && Date.now() - kept.at < 30 * 60_000) return json(kept.body);
      let found;
      if (request.method === "POST") {
        const ok = Array.isArray(body.played) && body.played.length <= GAMES && body.played.every((g) =>
          (g?.side === "white" || g?.side === "black") && typeof g.name === "string" && g.name.length < 200);
        if (!ok) return json({ error: "played must be up to 60 { side, name } games" }, 400);
        found = body.played;
      } else {
        found = await (site === "lichess" ? lichessGames : chesscomGames)(user);
        if (found === "busy") return json({ error: `${where} didn't answer. Try again in a minute.` }, 503);
        if (found === "none") return json({ error: `No ${where} player called ${user}.` }, 404);
      }
      const count = { white: new Map(), black: new Map() };
      for (const { side, name } of found) if (name) count[side].set(name, (count[side].get(name) ?? 0) + 1);
      const names = [...count.white.keys(), ...count.black.keys()];
      const ids = new Map();
      for (const r of rows("MATCH (o:Opening) WHERE o.name IN $names RETURN o.name AS name, o.id AS id", { names }))
        ids.set(r.name, [...(ids.get(r.name) ?? []), r.id]);
      const top = (m) => [...m].filter(([name]) => ids.has(name)).sort((a, b) => b[1] - a[1]).slice(0, 6)
        .map(([name, n]) => ({ name, games: n, ids: ids.get(name) }));
      const out = { site, user, games: found.length, white: top(count.white), black: top(count.black) };
      if (request.method === "GET") { // only what this server read itself is kept: a POST could say anything
        if (GAMES_KEPT.size >= 500) GAMES_KEPT.delete(GAMES_KEPT.keys().next().value); // ponytail: oldest out, no LRU
        GAMES_KEPT.set(key, { at: Date.now(), body: out });
      }
      return json(out);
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
