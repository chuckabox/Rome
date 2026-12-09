// Shown until the side roads arrive (PLAN.md piece 7): a free Render service sleeps and takes about a minute to
// wake. The example is real, from src/sample.json, written by `npm run graph`, so this needs no server.
import type { SideRoad } from "./api.ts";
import { Board } from "./Board.tsx";
import { Lanes } from "./Lanes.tsx";

export type WakeStatus = "waking" | "asking" | "stuck";


export function Waking({ example, status, seconds, onRetry }: { example: SideRoad; status: WakeStatus; seconds: number; onRetry: () => void }) {
  return (
    <section className="waking" aria-live="polite">
      <div className="waking-state">
        {status === "stuck" && (
          <p className="waking-note">
            The server still isn't answering. <button onClick={onRetry}>Try again</button>
          </p>
        )}
        {status === "asking" && <p className="waking-note">Relate is searching for the other move orders...</p>}
        {status === "waking" && (
          <>
            <p className="waking-note">Waking the server, up to a minute. {seconds > 0 && `${seconds} s so far.`}</p>
            <progress max={60} value={Math.min(seconds, 60)} aria-label="Waking the server" />
          </>
        )}
      </div>
      <p className="road-count">
        <span className="big-count">{example.theirs.games.toLocaleString("en-AU")}</span> club games reached this Queen's Gambit board
        by a move order most players never study. Here is one from the graph while the server wakes.
      </p>
      <div className="road-body">
        <div className="road-graph">
          <Lanes road={example} />
          <p className="status">Yours: {example.yours.opening.name}. Theirs: {example.theirs.label}.</p>
        </div>
        <figure className="dest-sign">
          <figcaption>Same board</figcaption>
          <Board fen={example.position.fen} size={248} />
        </figure>
      </div>
    </section>
  );
}
