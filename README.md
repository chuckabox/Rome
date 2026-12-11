![Rome: the name in bronze over a 3D Rome at dusk, stone roads running into the floodlit Colosseum](submission/shots/hero.jpg)

# Rome

All roads lead to Rome. We show you the ones you didn't take.

Try it at [rome-ix1r.onrender.com](https://rome-ix1r.onrender.com). There's no sign-up and no keys. The
[film](https://youtu.be/wMkBgwg7RVM) (under two minutes) shows it in use.

[![Tests](https://github.com/chuckabox/Rome/actions/workflows/test.yml/badge.svg)](https://github.com/chuckabox/Rome/actions/workflows/test.yml)

## Use case

Chess players learn an opening as moves in one order. Say you play the Queen's Gambit as 1.d4 d5 2.c4 c6. On
Lichess, <!--claim:topGames-->874<!--/claim--> club games played 2...d5 from the board after 1.d4 c6
2.c4: Black swapped their first two moves and the board came out the same. If you only studied your order, you can end up in
your own opening and not notice.

Players already know this problem. Chess.com has [an article on using transpositions](https://www.chess.com/article/view/bamboozle-with-chess-transpositions)
to lead an opponent into positions they don't know well, built from the most common ones in its own games, and
[another](https://www.chess.com/article/view/transpositions) on how much it hurts when you don't understand them.
On Lichess, a player who has struggled with it for years
[asked for a tool](https://lichess.org/forum/team-l1chess-tools-users-team/suggestion-a-feature-to-play-moves-that-transpose-into-a-line-already-within-your-study)
that shows which moves transpose back into their own study.

![A Lichess forum post asking for a feature that highlights moves leading to a transposition into a line already in your study (username blurred)](submission/shots/lichess-post.png)

Rome is for club players building an opening repertoire. Pick the openings you play and it finds every other move
order real players used to get into them, most played first, so you can learn those before a game.

## What it does

![Try it: 41 other move orders reach your Queen's Gambit. Your line (pale) and their road (red setts) run into a ring road round the board, with Relate's numbers under the heading](submission/shots/try-it.jpg)

1. Scroll the first screen. Three short steps over a 3D Rome explain the problem with one real example.
2. Under "Pick the opening you play", choose one (Queen's Gambit, London System, Sicilian,
   Caro-Kann, Italian Game, or your own lines). The Queen's Gambit has
   <!--claim:sampleLines-->275<!--/claim--> named lines and <!--claim:sampleRoads-->41<!--/claim--> other move orders that reach them.
   The line under the picks reads them from your games instead: type your Lichess or chess.com username and Rome reads
   your last 60 rated games (through each site's public API, no key), lists the openings you played as White and as
   Black, and "Use these as White" (or Black) makes them your openings. You can also tick named lines by search.
3. The road drawing shows your line as a pale road and the other order as a red one, both running into a ring road
   round one board. Click any move to see the board at that point. Beside the heading, Relate shows how big a graph
   it searched (boards and moves) and how long the query took.
4. Under "Their road", the arrows step through the other move orders, most played first. Each says whose choice it
   is: "They can steer you here" when your opponent makes the last move into your opening (so you need to know it),
   and "You can choose it" when you make that move yourself. "See all move orders" opens the full list with names and a search, and
   marks the moves played at a different point.
5. "Practise them on Lichess or chess.com" opens three steps: download the move orders as a PGN file (the 20 most
   played, since a Lichess study takes at most 20 games per import), import it into
   a Lichess study (each move order becomes a chapter) or load it on the chess.com Analysis board (each one is
   listed under Games), then play through them.
6. "How Relate found them" shows the Cypher that ran.
7. "Similar openings" lists named openings that share most of their boards with yours, with how many new
   moves each needs. "Add it to my openings" adds one and Rome finds the move orders into it too.
8. "The whole graph" draws every board in the store, in rings by how many moves each is from the start, with your
   openings and their other move orders lit up. Zoom and drag it, hover a board for its name, and click one to see
   every move into and out of it, with the game counts. The rings come from a Cypher shortest-path query from the
   starting board, and each click runs a Cypher query on that board.

![The whole graph: all 14,604 boards in rings around the starting board, with the Queen's Gambit and its 41 other move orders lit up](submission/shots/graph.jpg)

## Ask it from an AI agent (MCP)

Relate is a database for agents too, so Rome is also an MCP server: an agent (Claude, or any MCP client) can ask the
same graph the page asks. It has three tools, each running the page's own Cypher:

- `search_openings`: find named openings by name or code, through the full-text index.
- `move_orders_into`: every other move order into an opening, most played first, with the similar openings.
- `board`: play some moves and get that board, with every move into and out of it.

The live server needs nothing installed. Add `https://rome-api.onrender.com/mcp` as a remote MCP server (in Claude, Settings,
Connectors, Add custom connector). To run it on your own machine instead, add this to your MCP client's config
(Claude Desktop: `claude_desktop_config.json`), with your path to the repo. Locally it gets a fourth tool,
`run_cypher`, for your own read-only queries on `openings.rl`:

```json
{ "mcpServers": { "rome": { "command": "node", "args": ["/path/to/Rome/server/mcp-stdio.js"] } } }
```

Asked "what other move orders reach the London System?", an agent calls `move_orders_into` with
`{ "opening": "London System", "limit": 3 }` and gets back (cut down):

```json
{
  "opening": "London System", "namedLines": 22, "moveOrders": 12, "searchedMs": 6,
  "top": [
    { "theirs": "1.d4 e6 2.Nf3 d5", "theirName": "Horwitz Defense", "games": 669,
      "reaches": "1.d4 d5 2.Nf3 e6", "yourLine": "Queen's Pawn Game: London System, with e6" },
    { "theirs": "1.d4 d5 2.Bf4 Nf6 3.Nf3", "theirName": "Queen's Pawn Game: Accelerated London System", "games": 414,
      "reaches": "1.d4 d5 2.Nf3 Nf6 3.Bf4", "yourLine": "Queen's Pawn Game: London System" }
  ],
  "cypher": "MATCH (m:Opening)-[:PASSES]->(q:Position) ..."
}
```

The Cypher comes back with every answer, so the agent (and you) can see how the graph found it.

## How it uses Relate

- Mode: single file. The whole graph is one committed file, `openings.rl`.
- Why this mode: the graph is built once from Lichess data that doesn't change, so nothing writes to it while the app
  runs. One file means you get the real store when you clone, and you can open it and query it yourself. The server
  opens it read-only with `Database.open("openings.rl", { readOnly: true })`, so there's no database server to start
  and nothing to download first.
- What the graph models: chess boards and the moves between them, each move counted by how many club games played
  it, plus Lichess's named openings and the boards their lines pass through. Two move orders that reach the same
  board share one node.

In detail:

- `(:Position {key, fen})`: a board, keyed by pieces, side to move and castling rights. Rome ignores the move counters and en
  passant, the way players count a transposition. <!--claim:positions-->14,604<!--/claim--> of them.
- `(:Position)-[:MOVE {san, games}]->(:Position)`: a move and how many club games played it from that board,
  whichever order they took to get there.
  <!--claim:moves-->16,197<!--/claim--> of them. Real moves are kept once <!--claim:minGames-->20<!--/claim--> or
  more games played them; every move of a named line is kept.
- `(:Opening)-[:PASSES {ply}]->(:Position)`: each of the <!--claim:openings-->3,865<!--/claim--> named Lichess
  openings and the boards its line passes through.

Each board's key and each opening's id has a unique constraint, so the build can't make the same board twice.
Without that rule a transposition wouldn't show up, because both move orders have to reach the same node. The opening
search on the page goes through a full-text index of the names and opening codes (`opening_names`), so typing
"najdorf" or "d06" finds the line without reading every opening.

Because two move orders that reach the same board share one node, the opening tree becomes a graph with merges, and
Rome looks for those merges. `queries/side-roads.cypher` finds them in two steps. First, every real move from a board
outside your openings into a board inside them:

```cypher
MATCH (m:Opening)-[:PASSES]->(q:Position) WHERE m.id IN $mine
WITH collect(DISTINCT q.key) AS myKeys
MATCH (m:Opening)-[pm:PASSES]->(p:Position) WHERE m.id IN $mine AND pm.ply >= 4
MATCH (prev:Position)-[mv:MOVE]->(p)
WHERE NOT prev.key IN myKeys AND mv.games >= 20
```

Then the road real players took to that outside board: every shortest path of moves from the starting board, keeping
the most played one. That path plus the move in is the other move order shown on the page.

```cypher
MATCH (start:Position {key: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq"})
MATCH road = allShortestPaths((start)-[:MOVE*..16]->(prev))
WITH p, prev, mv, yours, road ORDER BY [r IN reverse(relationships(road)) | r.games] DESC
```

The side to move on the outside board says who plays the move into your opening, so the page can tell you whether
your opponent can take you there or you can choose it.

`queries/extras.cypher` finds the similar openings: named openings outside yours that pass through the most
of your boards. Every move order and count in the Try it section comes from these two queries, and the opening
search from the full-text index.

Rome asks where other players' move orders merge into the openings you play. With a table of move lists that takes
a lot of string matching. In the graph, each merge is a node with more than one move coming in.

```mermaid
flowchart LR
  page["Page (React, three.js)<br/>Render static site"] -- "POST /api/doors: your opening ids<br/>GET /api/openings: search<br/>GET /api/games: your Lichess or chess.com games<br/>GET /api/graph, /api/board: the whole graph" --> api["server/api.js<br/>Node, Docker on Render"]
  agent["An AI agent<br/>(any MCP client)"] -- "/mcp: three tools" --> mcp["server/mcp.js"] --> api
  api -- "queries/side-roads.cypher<br/>queries/extras.cypher<br/>full-text index, board queries" --> relate["Relate by Neo4j<br/>@relate/relate, read-only"]
  relate --> file[("openings.rl<br/>one committed file")]
  build["npm run graph<br/>scripts/build-graph.ts"] -. "writes, once" .-> file
```

## Setup and run

You need Node 24, on Windows, macOS or Linux. On Linux, Relate's native library needs glibc 2.39 or newer (Ubuntu
24.04, Debian 13 or later). Built on `@relate/relate` 1.5.0.

```
npm install
npm start
```

On an older Linux, run it in Debian 13's Node 24 image instead, from the repo folder:

```
docker run --rm -it -p 3000:3000 -v "$PWD":/app -w /app node:24-trixie-slim sh -c "npm install && npm start"
```

`npm start` builds the page first, then serves it. Open http://localhost:3000. `npm run dev` runs the same thing with hot reload, on http://localhost:5173.

To check it works without a browser, run `npm test`. It asks the API what the page asks for each of the five
openings on the first screen, and replays every move order it gets back with chess.js to check that yours and
theirs really end on the same board. It reads the numbers out of this README and checks each one against the
store or the build script (all but the 216,857 games, which only the build saw), calls the MCP server the way an agent
would, and checks that bad requests get an error instead of a crash. GitHub Actions runs it on every
push (the badge at the top).

### Query the graph yourself

`openings.rl` is an ordinary Relate store, so you can open it and run your own Cypher. This prints every other move
order into the openings whose names contain what you type, with the similar openings:

```
node scripts/doors.ts "French Defense"
node scripts/doors.ts "Queen's Gambit Declined" "Slav Defense"
```

Or open it in a few lines of Node (save this as `try.mjs` in the repo folder, then `node try.mjs`):

```js
import { createRequire } from "node:module";
const { Database } = createRequire(import.meta.url)("@relate/relate");
const conn = Database.open("openings.rl", { readOnly: true }).connect();
console.log(conn.query("MATCH (p:Position)<-[m:MOVE]-() RETURN m.san AS move, m.games AS games ORDER BY games DESC LIMIT 5").rows);
```

To rebuild the graph from scratch, `npm run graph`. It downloads the games slice (about 100 MB) and rewrites
`openings.rl` and `src/sample.json`. You don't need to, because the built store is committed.

## Where the data lives

- `openings.rl`: the Relate store, committed. Only `scripts/build-graph.ts` writes it.
- `data/*.tsv`: the Lichess named openings (CC0), as downloaded.
- `data/games/`: the first 100 MB of Lichess's October 2026 rated games (CC0), not committed. The build reads the
  first <!--claim:plies-->16<!--/claim--> moves (plies) of each game with both players' average rating between
  1400 and 2300: <!--claim:games-->216,857<!--/claim--> games.
- `queries/`: the Cypher the API runs.
- `server/api.js`: the API routes (health, the opening search, your games, the move orders, the whole graph and one
  board). `server/mcp.js`: the MCP server. `src/`: the page.

## How it's built

React and Vite for the page, three.js for the 3D story, chess.js to replay moves into boards in the build script,
and `@relate/relate` in a small Node server. The page is a free Render static site; the API runs in Docker on a
free Render web service.

Our first graph used only Lichess's named openings, and most openings that start 1.e4 had no other move orders
into them at all. Named lines are
written to avoid each other and real games aren't, so we added Lichess club games and kept the moves that 20 or more
of them played. After that every common opening had other move orders into it, each with a game count. Then Render's Node
runtime couldn't load Relate's native library (it needs glibc 2.39), so the API moved to a Docker image on Debian
trixie.

## Credits

Built by chuckabox for the [Relate by Neo4j hackathon](https://relate.devpost.com/). Data, 3D models, textures,
fonts and chess pieces are listed with their licences in `CREDITS.md`. Code under the MIT licence (`LICENSE`).

Written with help from Claude Code (Anthropic), and the coin icon was made with Google Gemini. The app itself uses
no AI: every move order and count on the page comes from a Cypher query on the committed store.
