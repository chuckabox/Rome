// A standalone mock of the new road drawing (Roads.tsx) for the owner to approve before it goes into the page.
// Dev only: `npm run dev`, then /mock.html. Not part of the build.
import { createRoot } from "react-dom/client";
import "./index.css";
import { Roads } from "./Roads.tsx";

createRoot(document.getElementById("root")!).render(
  <main>
    <p className="big-count" style={{ margin: 0 }}>874</p>
    <p className="road-count">games walked into your Queen's Gambit from the Queen's Pawn Game.</p>
    <Roads yours={["d4", "d5", "c4", "c6"]} theirs={["d4", "c6", "c4", "d5"]} />
  </main>,
);
