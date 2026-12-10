// The contract between the page and server/api.js: change both together.

export type Opening = { id: string; eco: string; name: string; pgn: string };

// GET /api/health: the waking screen polls this; it answers once the store is open.
export type HealthResponse = { ok: true; openings: number };

// GET /api/openings?q=<text>: search by name or ECO, the shortest 30; &all=1 for every match (at most 2000).
export type OpeningsResponse = { openings: Opening[]; total: number };

// POST /api/doors
export type DoorsRequest = { mine: string[] }; // Opening ids
export type SideRoad = {
  position: { key: string; fen: string };
  yours: { opening: Opening; moves: string[] }; // my named line, up to the shared position
  // the real road in (the most played shortest one), its games, and who plays its last move, the one into my line
  theirs: { moves: string[]; games: number; by: "white" | "black"; name: string | null }; // name: the last named opening on their road
};
// shared and toLearn: positions shared with mine, and new ones. games: club games that reached the family's first board.
export type Extra = { opening: Opening; shared: number; toLearn: number; family: string; games: number };
export type DoorsResponse = {
  sideRoads: SideRoad[]; // most games first
  extras: Extra[]; // top 10, one per family
  cypher: { sideRoads: string; extras: string }; // the exact query text, for the toggle
  relate: { ms: number; boards: number; moves: number }; // how long Relate took, and the store's size
  lit: { yours: number[]; roads: number[][] }; // board numbers in GraphResponse: my boards, each road from the start
};
// GET /api/graph: every board (by number) with its distance in moves from the start, every move as two numbers, and
// the club games on each move (games[i] is the move edges[2i] to edges[2i+1]).
// names: the named boards as [board, name, board, name, ...].
export type GraphResponse = { depth: number[]; edges: number[]; games: number[]; names: (number | string)[] };
// GET /api/board?n=<board>: one board from the map, with every move into and out of it, most played first.
export type BoardMove = { n: number; san: string; games: number; name: string | null };
export type BoardResponse = { n: number; fen: string; name: string | null; depth: number; ins: BoardMove[]; outs: BoardMove[]; cypher: string };
// GET /api/games?site=lichess|chesscom&user=<name> (or POST { site, user, played: [{ side, name }] } when the page has
// read the games itself): the openings in your last 60 rated games, by the side you played,
// most played first (at most 6 a side), each with the graph's ids for that named line.
export type GamesOpening = { name: string; games: number; ids: string[] };
export type GamesResponse = { site: "lichess" | "chesscom"; user: string; games: number; white: GamesOpening[]; black: GamesOpening[] };
export type ApiError = { error: string };

// Where the API lives: empty means the same origin (local); the Render static site sets VITE_API_URL.
const BASE = import.meta.env.VITE_API_URL ?? "";
// Rome's MCP server (server/mcp.js) lives on the API too, so an agent can ask the same graph.
export const MCP_URL = `${BASE || location.origin}/mcp`;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, init);
  const body = await res.json();
  if (!res.ok) throw new Error((body as ApiError).error ?? `HTTP ${res.status}`);
  return body as T;
}

// Your Lichess games, read by the page itself: Lichess allows it, and sends 60 games to a browser in about 3 s (12 s to
// our server). They stream in one per line, so the count goes up as they arrive. Only { side, name } goes to the API,
// which matches the names to the graph by Cypher.
const KEPT = new Map<string, Promise<GamesResponse>>();
class NoPlayer extends Error {}
async function lichessHere(user: string, onCount?: (n: number) => void): Promise<GamesResponse> {
  const res = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=60&rated=true&moves=false&opening=true`,
    { headers: { accept: "application/x-ndjson" }, signal: AbortSignal.timeout(20_000) });
  if (res.status === 404) throw new NoPlayer(`No Lichess player called ${user}.`);
  if (!res.ok || !res.body) throw new Error(`Lichess ${res.status}`);
  const id = user.toLowerCase(), played: { side: "white" | "black"; name: string }[] = [];
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "", n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    const lines = (rest + (value ?? "")).split("\n");
    rest = done ? "" : lines.pop()!;
    for (const l of lines.filter((l) => l.trim())) {
      const g = JSON.parse(l);
      onCount?.(++n);
      if (g.variant === "standard" && g.opening?.name)
        played.push({ side: g.players?.white?.user?.id === id ? "white" : "black", name: g.opening.name });
    }
    if (done) break;
  }
  return call<GamesResponse>("/api/games", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ site: "lichess", user, played }),
  });
}

export const api = {
  // A sleeping Render service holds the request open while it wakes, so give up after 10 s and ask again.
  health: () => call<HealthResponse>("/api/health", { signal: AbortSignal.timeout(10_000) }),
  openings: (q: string, all = false) =>
    call<OpeningsResponse>(`/api/openings?q=${encodeURIComponent(q)}${all ? "&all=1" : ""}`),
  graph: () => call<GraphResponse>("/api/graph"),
  board: (n: number) => call<BoardResponse>(`/api/board?n=${n}`),
  // Each player's answer is kept for the visit, so reading the same name again is instant.
  games: (site: "lichess" | "chesscom", user: string, onCount?: (n: number) => void) => {
    const key = `${site}:${user.toLowerCase()}`;
    let got = KEPT.get(key);
    if (!got) {
      const server = () => call<GamesResponse>(`/api/games?site=${site}&user=${encodeURIComponent(user)}`);
      got = site === "lichess" ? lichessHere(user, onCount).catch((e) => (e instanceof NoPlayer ? Promise.reject(e) : server())) : server();
      KEPT.set(key, got);
      got.catch(() => KEPT.delete(key));
    }
    return got;
  },
  doors: (mine: string[]) =>
    call<DoorsResponse>("/api/doors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mine } satisfies DoorsRequest),
    }),
};
