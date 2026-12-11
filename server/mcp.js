// Rome as an MCP server, so an AI agent (Claude, or any MCP client) can ask the same graph the page asks.
// The tools call the API's own routes (server/api.js), so an agent gets exactly the Cypher answers the page shows.
// Two ways in: over HTTP at /mcp on the API (server.js; live at https://rome-api.onrender.com/mcp), and over stdio
// for a local agent (`npm run mcp`, server/mcp-stdio.js), which also gets a read-only Cypher tool.
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { Chess } from "chess.js";
import * as z from "zod/v4";
import { boardNumber, cypher, handle } from "./api.js";

const ask = async (path, body) => {
  const res = await handle(new Request(`http://local${path}`, body ? { method: "POST", body: JSON.stringify(body) } : {}));
  return res.json();
};
const numbered = (moves) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(" ");
const keyOf = (fen) => fen.split(" ").slice(0, 3).join(" ");
const reply = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data });
const fail = (text) => ({ content: [{ type: "text", text }], isError: true });
const READ = { readOnlyHint: true, openWorldHint: false };

const INSTRUCTIONS = `Rome is a Relate (Neo4j) graph of chess openings, built from the Lichess named openings and the first
16 plies of 216,857 Lichess club games (ratings 1400 to 2300, October 2026). Every board is a (:Position) node keyed by
pieces, side to move and castling rights, so two move orders that reach the same board meet at one node (a
transposition). (:Position)-[:MOVE {san, games}]->(:Position) is a move and how many games played it from that board;
real moves are kept at 20+ games. (:Opening {id, eco, name, pgn})-[:PASSES {ply}]->(:Position) links each named line
to the boards it passes through. Start with search_openings or move_orders_into.`;

/** One MCP server over the graph. `withCypher` adds a raw read-only Cypher tool (local stdio only, not the public endpoint). */
export function romeServer({ withCypher = false } = {}) {
  const server = new McpServer({ name: "rome", version: "1.0.0" }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });

  server.registerTool("search_openings", {
    title: "Search the named openings",
    description: "Find Lichess named openings by name or ECO code (for example 'najdorf', 'queen's gambit declined', 'D06'), through Relate's full-text index.",
    inputSchema: z.object({ query: z.string().min(2).describe("Words from the opening's name, or an ECO code") }),
    annotations: READ,
  }, async ({ query }) => {
    // Every typed word, in any order (the page's search also wants them in the name's order).
    const words = query.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu);
    if (!words) return reply({ total: 0, openings: [] });
    const terms = words.map((w) => `${w}*`).join(" AND ");
    const found = cypher(`CALL db.index.fulltext.queryNodes('opening_names', $terms) YIELD node AS o, score
RETURN o.name AS name, o.eco AS eco, o.pgn AS moves ORDER BY score DESC, size(o.name) LIMIT 30`, { terms });
    const total = cypher("CALL db.index.fulltext.queryNodes('opening_names', $terms) YIELD node RETURN count(node) AS n", { terms })[0].n;
    return reply({ total, openings: found });
  });

  server.registerTool("move_orders_into", {
    title: "Other move orders into an opening",
    description: "Every move order real club players (20+ games) used to reach the boards of an opening from outside its own lines, most played first, and the named openings that share most of its boards. The opening is every named line whose name starts with the text (or, if none do, contains it), so 'Queen's Gambit' means all 275 Queen's Gambit lines.",
    inputSchema: z.object({
      opening: z.string().min(3).describe("An opening name, or the start of one, as Lichess names it (for example 'London System', 'Caro-Kann Defense')"),
      limit: z.number().int().min(1).max(100).default(20).describe("How many move orders to return"),
    }),
    annotations: READ,
  }, async ({ opening, limit }) => {
    const found = await ask(`/api/openings?q=${encodeURIComponent(opening)}&all=1`);
    // Names that start with the text, as the page picks them ("Queen's Gambit" leaves out the Zukertort's "Queen's
    // Gambit Invitation"); names that only contain it when none start with it (the London is "Queen's Pawn Game: London System").
    const q = opening.toLowerCase();
    const starts = found.openings.filter((o) => o.name.toLowerCase().startsWith(q));
    const lines = starts.length ? starts : found.openings.filter((o) => o.name.toLowerCase().includes(q));
    if (!lines.length) return fail(`No named opening contains "${opening}". Try search_openings first.`);
    const body = await ask("/api/doors", { mine: lines.map((o) => o.id) });
    const orders = [...body.sideRoads].sort((a, b) => b.theirs.games - a.theirs.games);
    return reply({
      opening, namedLines: lines.length, moveOrders: orders.length, searchedMs: body.relate.ms,
      top: orders.slice(0, limit).map((r) => ({
        theirs: numbered(r.theirs.moves), theirName: r.theirs.name ?? null,
        games: r.theirs.games, note: "games that played the last move into the opening from that board",
        lastMoveBy: r.theirs.by, reaches: numbered(r.yours.moves), yourLine: r.yours.opening.name,
      })),
      similarOpenings: body.extras.slice(0, 5).map((e) => ({ name: e.opening.name, newMovesToLearn: e.toLearn, sharedBoards: e.shared })),
      cypher: body.cypher.sideRoads,
    });
  });

  server.registerTool("board", {
    title: "One board and its moves",
    description: "Play moves from the starting position and get that board: its FEN, its opening name if one ends there, and every move into and out of it in the graph with game counts. Different move orders that reach the same board give the same answer.",
    inputSchema: z.object({ moves: z.string().describe("Moves in SAN from the start, for example '1.d4 c6 2.c4 d5' or 'd4 c6 c4 d5'") }),
    annotations: READ,
  }, async ({ moves }) => {
    const chess = new Chess();
    for (const san of moves.replace(/\d+\.(\.\.)?/g, " ").trim().split(/\s+/).filter(Boolean)) {
      try { chess.move(san); } catch { return fail(`"${san}" isn't a legal move there.`); }
    }
    const n = boardNumber(keyOf(chess.fen()));
    if (n === undefined) return fail("That board isn't in the graph: no named opening and no 20+ game move reaches it.");
    const b = await ask(`/api/board?n=${n}`);
    const move = (m) => ({ move: m.san, games: m.games, opening: m.name });
    return reply({ fen: b.fen, opening: b.name, movesFromStart: b.depth, into: b.ins.map(move), outOf: b.outs.map(move) });
  });

  if (withCypher) {
    server.registerTool("run_cypher", {
      title: "Run read-only Cypher",
      description: "Run any Cypher query on openings.rl (opened read-only, so writes fail). Returns up to 200 rows.",
      inputSchema: z.object({ query: z.string(), params: z.record(z.string(), z.unknown()).optional() }),
      annotations: READ,
    }, async ({ query, params }) => {
      try {
        const rows = cypher(query, params ?? {});
        return reply({ rows: rows.slice(0, 200), total: rows.length });
      } catch (e) {
        return fail(String(e?.message ?? e));
      }
    });
  }
  return server;
}

// The public endpoint: stateless, a fresh server per request (server.js runs it at /mcp).
export const mcp = createMcpHandler(() => romeServer());
