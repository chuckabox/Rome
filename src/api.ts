// The contract between the page and server/api.js (PLAN.md "Contracts"). Change it there first.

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
  theirs: { label: string; moves: string[]; games: number }; // the real road in, its last named opening, games
};
export type Extra = { opening: Opening; shared: number; toLearn: number }; // positions shared with mine, new ones
export type DoorsResponse = {
  sideRoads: SideRoad[]; // most games first
  extras: Extra[]; // top 10, one per family
  cypher: { sideRoads: string; extras: string }; // the exact query text, for the toggle
  relate: { ms: number; boards: number; moves: number }; // how long Relate took, and the store's size
};
export type ApiError = { error: string };

// Where the API lives: empty means the same origin (local); the Render static site sets VITE_API_URL.
const BASE = import.meta.env.VITE_API_URL ?? "";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, init);
  const body = await res.json();
  if (!res.ok) throw new Error((body as ApiError).error ?? `HTTP ${res.status}`);
  return body as T;
}

export const api = {
  // A sleeping Render service holds the request open while it wakes, so give up after 10 s and ask again.
  health: () => call<HealthResponse>("/api/health", { signal: AbortSignal.timeout(10_000) }),
  openings: (q: string, all = false) =>
    call<OpeningsResponse>(`/api/openings?q=${encodeURIComponent(q)}${all ? "&all=1" : ""}`),
  doors: (mine: string[]) =>
    call<DoorsResponse>("/api/doors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mine } satisfies DoorsRequest),
    }),
};
