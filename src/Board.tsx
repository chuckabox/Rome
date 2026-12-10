// A chess board drawn from a FEN in plain SVG (no chessboard library). Pieces are Skoll's
// game-icons.net silhouettes (CC BY 3.0, CREDITS.md), one path each, coloured here: white pieces get a black outline
// so they read on the light squares too. Colours are the page's own.
import bishop from "./pieces/bishop.svg?raw";
import king from "./pieces/king.svg?raw";
import knight from "./pieces/knight.svg?raw";
import pawn from "./pieces/pawn.svg?raw";
import queen from "./pieces/queen.svg?raw";
import rook from "./pieces/rook.svg?raw";

const path = (svg: string) => svg.match(/ d="([^"]+)"/)![1];
export const PIECES: Record<string, string> = {
  k: path(king), q: path(queen), r: path(rook), b: path(bishop), n: path(knight), p: path(pawn),
};
const NAMES: Record<string, string> = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };

// The first FEN field as 8 ranks (8 down to 1) of 8 squares, each a piece letter or "".
export function squares(fen: string): string[][] {
  return fen.split(" ")[0].split("/").map((rank) =>
    [...rank].flatMap((c) => (/\d/.test(c) ? Array<string>(Number(c)).fill("") : [c])),
  );
}

// x and y place it inside another drawing (the road viewer's ring), sized in that drawing's units.
export function Board({ fen, flip = false, size = 320, x, y }: { fen: string; flip?: boolean; size?: number; x?: number; y?: number }) {
  const ranks = squares(fen);
  const cells = ranks.flatMap((rank, r) => rank.map((piece, f) => ({ piece, r, f })));
  const count = cells.filter((c) => c.piece).length;
  return (
    <svg className="board" data-flip={flip} viewBox="0 0 8 8" x={x} y={y} width={size} height={size} role="img"
      aria-label={`Chess board, ${count} pieces, ${fen.split(" ")[1] === "b" ? "Black" : "White"} to move`}>
      {cells.map(({ piece, r, f }) => {
        const x = flip ? 7 - f : f;
        const y = flip ? 7 - r : r;
        const white = piece !== "" && piece === piece.toUpperCase();
        const dark = (r + f) % 2 === 1;
        // Coordinates as on a real board: files along the bottom edge, ranks down the left, in the other square's colour.
        const ink = dark ? "#FBF5EA" : "#8A7150";
        return (
          <g key={`${r}${f}`} transform={`translate(${x} ${y})`}>
            <rect width="1" height="1" fill={dark ? "#C2A77E" : "#F7EEDD"} />
            {y === 7 && <text className="coord" x={0.95} y={0.95} textAnchor="end" fill={ink}>{"abcdefgh"[f]}</text>}
            {x === 0 && <text className="coord" x={0.05} y={0.27} fill={ink}>{8 - r}</text>}
            {piece && (
              <path d={PIECES[piece.toLowerCase()]} transform="translate(0.08 0.08) scale(0.0016)"
                fill={white ? "#FFFFFF" : "#1D1F1F"} stroke="#1D1F1F" strokeWidth={white ? 22 : 0}
                strokeLinejoin="round" paintOrder="stroke">
                <title>{`${white ? "White" : "Black"} ${NAMES[piece.toLowerCase()]}`}</title>
              </path>
            )}
          </g>
        );
      })}
    </svg>
  );
}
