// npm test: asks the real API (server/api.js, on the committed openings.rl) what the page asks, for every opening on
// the first screen, and checks each answer. Every move order it returns is replayed with chess.js: yours and theirs
// must end on the same board (pieces, side to move, castling rights; the README's rule for "same position").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { handle } from "../server/api.js";
import { mcp } from "../server/mcp.js";
import sample from "../src/sample.json" with { type: "json" };

const ask = async (path: string, body?: object) => {
  const res = await handle(new Request(`http://local${path}`, body ? { method: "POST", body: JSON.stringify(body) } : {}));
  return { status: res.status, body: await res.json() };
};
const board = (moves: string[]) => {
  const c = new Chess();
  for (const m of moves) c.move(m);
  return c.fen().split(" ").slice(0, 3).join(" ");
};

// The same picks as PRESETS in src/App.tsx; the Queen's Gambit is the sample player's lines.
const PRESETS = [
  ["London System", "london system"],
  ["Sicilian Defense", "sicilian defense"],
  ["Caro-Kann", "caro-kann"],
  ["Italian Game", "italian game"],
];

test("health answers once the store is open", async () => {
  const { status, body } = await ask("/api/health");
  assert.equal(status, 200);
  assert.ok(body.openings > 3000);
});

for (const [match, q] of [["Queen's Gambit", ""], ...PRESETS]) {
  test(`${match}: other move orders really reach the same board`, async () => {
    const found = q ? await ask(`/api/openings?q=${encodeURIComponent(q)}&all=1`) : null;
    const mine = found ? found.body.openings.filter((o: { name: string }) => o.name.includes(match)).map((o: { id: string }) => o.id) : sample.mine;
    assert.ok(mine.length > 0, "no named lines");
    const { status, body } = await ask("/api/doors", { mine });
    assert.equal(status, 200);
    assert.ok(body.sideRoads.length > 0, "no other move orders");
    assert.ok(Array.isArray(body.extras)); // can be empty: no other named opening shares a Caro-Kann board past move 3
    assert.ok(body.relate.ms >= 0 && body.relate.boards > 0);
    for (const r of body.sideRoads) {
      assert.ok(r.theirs.games >= 20, "a move order under 20 games");
      assert.notDeepEqual(r.yours.moves, r.theirs.moves);
      assert.equal(board(r.theirs.moves), board(r.yours.moves), `${r.theirs.moves.join(" ")} vs ${r.yours.moves.join(" ")}`);
      // "by" is whoever plays the last move of their order
      assert.equal(r.theirs.by, r.theirs.moves.length % 2 ? "white" : "black");
    }
  });
}

// The numbers the README and the page quote, asked of the store itself, so a rebuild that changes them fails here.
// Reads the numbers out of README.md (each sits in a <!--claim:name--> tag) and checks them against the store and
// the build script. The one it can't check is the games count: the build read those games, the store only keeps moves.
test("the README's numbers match the store", async () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const claims = new Map([...readme.matchAll(/<!--claim:(\w+)-->([\d,]+)<!--\/claim-->/g)].map((m) => [m[1], Number(m[2].replaceAll(",", ""))]));
  const build = readFileSync(new URL("./build-graph.ts", import.meta.url), "utf8");
  const constant = (name: string) => Number(build.match(new RegExp(`const ${name} = (\\d+)`))![1]);
  const { body } = await ask("/api/doors", { mine: sample.mine });
  const top = body.sideRoads.reduce((a: { theirs: { games: number } }, b: { theirs: { games: number } }) => (b.theirs.games > a.theirs.games ? b : a));
  assert.deepEqual(top.theirs.moves, ["d4", "c6", "c4", "d5"]);
  const actual: Record<string, number> = {
    openings: (await ask("/api/health")).body.openings,
    positions: body.relate.boards,
    moves: body.relate.moves,
    sampleLines: sample.mine.length,
    sampleRoads: body.sideRoads.length,
    topGames: top.theirs.games,
    plies: constant("PLIES"),
    minGames: constant("MIN_GAMES"),
  };
  for (const [name, value] of claims) if (name !== "games") assert.equal(value, actual[name], `README claim ${name}`);
  assert.ok(Object.keys(actual).every((k) => claims.has(k)), "every checked number is still in the README");
});

test("the whole graph and one board", async () => {
  const graph = (await ask("/api/graph")).body;
  assert.equal(graph.depth.length, 14604, "a ring depth for every board");
  assert.equal(graph.edges.length, 2 * 16197, "two numbers per move");
  const start = graph.depth.indexOf(0);
  const { status, body } = await ask(`/api/board?n=${start}`);
  assert.equal(status, 200);
  assert.equal(body.ins.length, 0, "nothing moves into the starting board");
  assert.ok(body.outs.some((m: { san: string }) => m.san === "d4"));
  assert.equal((await ask("/api/board?n=-1")).status, 400);
});

// The MCP server (server/mcp.js) over HTTP, as an agent would call it: a 2025-era handshake, the tool list, one call.
test("the MCP server answers an agent", async () => {
  const call = async (id: number, method: string, params: object = {}) => {
    const res = await mcp.fetch(new Request("http://local/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }));
    const text = await res.text();
    return JSON.parse(text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data: "))!.slice(6));
  };
  const init = await call(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.equal(init.result.serverInfo.name, "rome");
  const tools = (await call(2, "tools/list")).result.tools.map((t: { name: string }) => t.name);
  assert.deepEqual(tools.sort(), ["board", "move_orders_into", "search_openings"]);
  const board = (await call(3, "tools/call", { name: "board", arguments: { moves: "1.d4 c6 2.c4 d5" } })).result.structuredContent;
  assert.ok(board.into.some((m: { move: string; games: number }) => m.move === "d5" && m.games === 874));
  // An agent asking for the Queen's Gambit gets the same lines and move orders as the page's sample.
  const qg = (await call(4, "tools/call", { name: "move_orders_into", arguments: { opening: "Queen's Gambit" } })).result.structuredContent;
  assert.equal(qg.namedLines, sample.mine.length);
  const page = await ask("/api/doors", { mine: sample.mine });
  assert.equal(qg.moveOrders, page.body.sideRoads.length);
});

test("bad requests get a 400 or 404, not a crash", async () => {
  assert.equal((await ask("/api/games?site=lichess&user=bad%20name!")).status, 400);
  assert.equal((await ask("/api/doors", { mine: "nope" })).status, 400);
  assert.equal((await ask("/api/nowhere")).status, 404);
});
