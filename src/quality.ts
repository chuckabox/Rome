// How much the page draws: "auto" starts full and steps down if frames run slow (World3D measures), "high" always
// draws everything, "low" draws the light version (no contact shading or glow, one pixel per CSS pixel, a smaller
// graph canvas), "still" draws the light version once and stops: nothing in the 3D moves. The choice is kept between visits; auto's own step down is told to the header button.
export type Quality = "auto" | "high" | "low" | "still";
const KEY = "rome-quality";
let pick: Quality = (() => { try { const q = localStorage.getItem(KEY); return q === "high" || q === "low" || q === "still" ? q : "auto"; } catch { return "auto"; } })();
let lowered = false; // auto has stepped down on this machine
let slow = false; // frames ran slow (World3D measures); App asks the viewer once a visit
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());

export const quality = {
  get pick() { return pick; },
  get low() { return pick === "low" || pick === "still" || (pick === "auto" && lowered); },
  get still() { return pick === "still"; },
  get lowered() { return lowered; },
  set(q: Quality) { pick = q; try { q === "auto" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, q); } catch { /* private mode */ } tell(); },
  lower() { if (!lowered) lowered = true, tell(); },
  get slow() { return slow; },
  lag() { if (!slow) slow = true, tell(); },
  on(f: () => void) { subs.add(f); return () => void subs.delete(f); },
};
