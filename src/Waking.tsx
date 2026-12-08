// Shown until the side roads arrive (PLAN.md piece 7): a free Render service sleeps and takes about a minute to
// wake. The example is real, from src/sample.json, written by `npm run graph`, so this needs no server.
import type { SideRoad } from "./api.ts";
import { Board } from "./Board.tsx";

export type WakeStatus = "waking" | "asking" | "stuck";

const numbered = (moves: string[]) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(" ");

export function Waking({ example, status, seconds, onRetry }: { example: SideRoad; status: WakeStatus; seconds: number; onRetry: () => void }) {
  return (
    <section className="waking" aria-live="polite">
      <p>
        Here's one from the graph. <strong>{example.theirs.games} club games</strong> reached a Queen's Gambit position
        by a road most players never study:
      </p>
      <p>Yours: {numbered(example.yours.moves)} <span className="status">({example.yours.opening.name})</span></p>
      <p>Theirs: {numbered(example.theirs.moves)} <span className="status">({example.theirs.label})</span></p>
      <p>Same board:</p>
      <Board fen={example.position.fen} size={240} />
      <p className="status">{example.position.fen}</p>

      {status === "stuck" && (
        <p className="waking-note">
          The server still isn't answering. <button onClick={onRetry}>Try again</button>
        </p>
      )}
      {status === "asking" && <p className="waking-note">Asking the graph for the rest...</p>}
      {status === "waking" && (
        <>
          <p className="waking-note">Waking the server, about a minute. {seconds > 0 && `${seconds} s so far.`}</p>
          <progress max={60} value={Math.min(seconds, 60)} aria-label="Waking the server" />
        </>
      )}
    </section>
  );
}
