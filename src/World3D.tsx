// The page's moving world (DESIGN.md "Motion"): Roman roads at golden hour coming in from every edge to the Colosseum
// (CreativeTrio, Poly Pizza, CC0), with real chess pieces (Poly Haven's Chess Set by Riley Queen, CC0) walking along
// them. Scrolling through the dive brings the camera down to one side road (your line in travertine, their road in
// Pompeian red) and travels up it with a piece on each road, ending on the board in the arena. It's the story only:
// nothing in it is clicked (the product below the dive is where you pick and step through moves). One fixed canvas
// behind the page; three.js loads after the page so nothing waits for it.
import { Chess } from "chess.js";
import { useEffect, useRef, useState } from "react";
import type * as T from "three";

type Lane = "yours" | "theirs";
const SQ = 0.0579; // one square of the Poly Haven board, in its own units
const COL_R = 2.7, RING = 3.6, ROAD = 0.6; // Colosseum radius, ring-road radius, road width
const BOARD = 3.3; // the board, scaled to sit in the arena
const Z0 = 9.4, TRUNK = 0.6, SIDE = 1.55; // the side road's start (towards you), shared-step length, how far apart
const WALKER = 5.5; // walking pieces are drawn bigger than the board's own
const fens = (moves: string[]) => {
  const c = new Chess();
  return [c.fen(), ...moves.map((m) => (c.move(m), c.fen()))];
};
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

// The models load once per page; picking another opening rebuilds the scene from copies, so it doesn't blink.
let models: Promise<[T.Object3D, T.Object3D, T.Object3D]> | null = null;
const loadModels = async () => {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const loader = new GLTFLoader();
  const [c, col, cy] = await Promise.all(["chess", "colosseum", "cypress"].map((n) => loader.loadAsync(`/models/${n}.glb`)));
  return [c.scene, col.scene, cy.scene] as [T.Object3D, T.Object3D, T.Object3D];
};

export function World3D({ yours, theirs, flip = false }: { yours: string[]; theirs: string[]; flip?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  let k = 0;
  while (k < yours.length - 1 && k < theirs.length - 1 && yours[k] === theirs[k]) k++;
  const lanes = { yours, theirs };
  const fen = fens(yours).at(-1)!;

  useEffect(() => {
    let live = true, stop = () => {};
    (async () => {
      const THREE = await import("three");
      const { RoomEnvironment } = await import("three/addons/environments/RoomEnvironment.js");
      // Poly Haven textures (CC0), at full strength: stone setts on the roads, sandstone on the Colosseum, dry grass.
      const texLoader = new THREE.TextureLoader();
      const tex = (name: string, repeat: number, color = false) => {
        const t = texLoader.load(`/textures/${name}_1k.webp`);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeat, repeat);
        t.anisotropy = 8;
        if (color) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      };
      const [chessScene, colScene, cypressScene] = await (models ??= loadModels());
      const chess = { scene: chessScene.clone(true) }, colosseum = { scene: colScene.clone(true) };
      if (!live || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      // Golden hour: a low warm sun with long shadows, a warm sky bounce, and a haze the far roads melt into.
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      const scene = new THREE.Scene();
      const HAZE = 0xf0dcc0;
      scene.background = new THREE.Color(HAZE);
      scene.fog = new THREE.Fog(HAZE, 13, 32);
      scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.3;
      scene.add(new THREE.HemisphereLight(0xffe6c2, 0x4f4230, 1.0));
      const sun = new THREE.DirectionalLight(0xffc37e, 3.4);
      sun.position.set(-10, 4.2, 4.5);
      sun.castShadow = true;
      sun.shadow.mapSize.set(4096, 4096);
      Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 40 });
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.02;
      scene.add(sun);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({
        map: tex("aerial_grass_rock_diff", 16, true), normalMap: tex("aerial_grass_rock_nor_gl", 16),
        roughnessMap: tex("aerial_grass_rock_rough", 16),
      }));
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);

      // Road surfaces: stone setts. The city's roads are dark basalt (the Via Appia's stone); the side road's two are
      // pale travertine (your line) and the page's Pompeian red (their road).
      const BASALT = 0x8a8580;
      const setts = { map: tex("cobblestone_floor_08_diff", 1, true), normalMap: tex("cobblestone_floor_08_nor_gl", 1), roughnessMap: tex("cobblestone_floor_08_rough", 1) };
      const kerbStone = tex("large_sandstone_blocks_nor_gl", 1);
      const mats = new Map<number, T.Material>();
      const mat = (color: number) => {
        if (!mats.has(color)) mats.set(color, color === KERB
          ? new THREE.MeshStandardMaterial({ color, normalMap: kerbStone, roughness: 0.8, side: THREE.DoubleSide })
          : new THREE.MeshStandardMaterial({ ...setts, color, side: THREE.DoubleSide }));
        return mats.get(color)!;
      };
      const KERB = 0xe9dec8;
      // Roads: flat ribbons over a slightly wider kerb.
      const ribbon = (curve: T.Curve<T.Vector3>, width: number, y: number, color: number, segments = 200) => {
        const pos: number[] = [], idx: number[] = [], uv: number[] = [], len = curve.getLength();
        for (let i = 0; i <= segments; i++) {
          const u = i / segments, p = curve.getPointAt(u), t = curve.getTangentAt(u);
          const n = new THREE.Vector3(-t.z, 0, t.x).normalize().multiplyScalar(width / 2);
          pos.push(p.x + n.x, y, p.z + n.z, p.x - n.x, y, p.z - n.z);
          uv.push((u * len) / width, 0, (u * len) / width, 1); // the texture runs along the road, one tile per road width
          if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        const m = new THREE.Mesh(g, mat(color));
        m.receiveShadow = true;
        scene.add(m);
      };
      // Every road's grey edge sits on one layer and every top above them all, so crossings merge into one surface
      // instead of one road's edge cutting through another.
      const road = (c: T.Curve<T.Vector3>, color = BASALT, w = ROAD, y = 0.012) => {
        ribbon(c, w + 0.12, 0.004, KERB); // the travertine kerb
        ribbon(c, w, y, color);
      };
      const V = (x: number, z: number) => new THREE.Vector3(x, 0, z);

      // The ring road round the Colosseum.
      const ringPts = new THREE.EllipseCurve(0, 0, RING, RING, 0, Math.PI * 2).getPoints(160).map((p) => V(p.x, p.y));
      const ring = new THREE.CatmullRomCurve3(ringPts, true);
      // Layers, so crossings merge into one surface with no flicker: the ring road on top, the roads in from the
      // edges under it, the side road under those, every kerb under all of them.
      road(ring, BASALT, ROAD, 0.018);

      // Roads in from every edge (but the near side, where the side road comes in), each with a gentle bend.
      const spokes: T.CatmullRomCurve3[] = [];
      for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + 0.9 + (i * (2 * Math.PI - 1.8)) / 9; // angle round the centre, skipping the near side
        const wob = (r: number) => a + 0.08 * Math.sin(r * 0.9 + i * 1.7); // gentle, so roads don't cross
        const pts = [16, 11, 7.5, 4.6, 2.8, RING].map((r) => V(Math.cos(r === RING ? a : wob(r)) * r, Math.sin(r === RING ? a : wob(r)) * r));
        spokes.push(new THREE.CatmullRomCurve3(pts));
      }
      spokes.forEach((c) => road(c));
      // The side road: one start towards you, splitting into your line and their road, both into the ring.
      const forkZ = Z0 - k * TRUNK;
      const sideRoad = (side: 1 | -1) => {
        // One smooth curve per road: the shared start, a wide bend out, the long straight, a wide bend into the ring.
        const ang = 0.42, entry = V(side * RING * Math.sin(ang), RING * Math.cos(ang));
        const pts = [V(0, Z0)];
        if (k > 0) pts.push(V(0, forkZ));
        pts.push(V(side * SIDE * 0.45, forkZ - 0.7), V(side * SIDE, forkZ - 1.5), V(side * SIDE, entry.z + 1.2),
          V(side * (SIDE * 0.75 + Math.abs(entry.x) * 0.25), entry.z + 0.6), entry);
        return new THREE.CatmullRomCurve3(pts, false, "centripetal");
      };
      const paths: Record<Lane, T.CatmullRomCurve3> = { yours: sideRoad(-1), theirs: sideRoad(1) };
      // Their road takes the page's own accent (--main in index.css), so the 3D and the 2D roads always match.
      const accent = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue("--main").trim() || "#9E3B2C").getHex();
      road(paths.theirs, accent, ROAD, 0.008);
      road(paths.yours, 0xfff4e2, ROAD, 0.01);
      // A trunk out to the near edge, so the side road starts off the map like the rest.
      road(new THREE.LineCurve3(V(0, 16), V(0, Z0)), 0xfff4e2, ROAD, 0.01);

      // The Colosseum, scaled to its radius, in the page's stone white.
      const col = colosseum.scene;
      const cb = new THREE.Box3().setFromObject(col), cs = cb.getSize(new THREE.Vector3());
      col.scale.setScalar((2 * COL_R) / Math.max(cs.x, cs.z));
      const cb2 = new THREE.Box3().setFromObject(col);
      col.position.set(-(cb2.min.x + cb2.max.x) / 2, -cb2.min.y, -(cb2.min.z + cb2.max.z) / 2);
      col.traverse((o) => {
        const m = o as T.Mesh;
        if (!m.isMesh) return;
        m.castShadow = m.receiveShadow = true;
        // The model's own UVs smear a photo texture, so project new ones from world space: each face takes the two
        // axes it faces least, at one texture tile per 1.1 world units, so the blocks keep a real size.
        m.updateWorldMatrix(true, false);
        const g = m.geometry.toNonIndexed(), pos = g.attributes.position, nor = g.attributes.normal;
        const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), v = new THREE.Vector3(), n = new THREE.Vector3();
        const uv = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          n.fromBufferAttribute(nor, i).applyMatrix3(nm);
          const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
          const [a, b] = ay > ax && ay > az ? [v.x, v.z] : ax > az ? [v.z, v.y] : [v.x, v.y];
          uv[2 * i] = a / 1.1; uv[2 * i + 1] = b / 1.1;
        }
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        m.geometry = g;
        m.material = new THREE.MeshStandardMaterial({
          map: tex("large_sandstone_blocks_diff", 1, true), normalMap: tex("large_sandstone_blocks_nor_gl", 1),
          roughnessMap: tex("large_sandstone_blocks_rough", 1), color: 0xfff6ea, // travertine, warm in the low sun
          emissive: 0x5a3c1c, emissiveIntensity: 0.45, // the evening glow stone keeps on its shaded side
        });
      });
      scene.add(col);

      // Cypresses (Poly by Google, CC-BY): lining the roads in from the edges and the side road, and in loose groups
      // between them, the way they line the old roads out of Rome. One instanced mesh, so a hundred cost one draw.
      let cyMesh: T.Mesh | null = null;
      cypressScene.updateMatrixWorld(true);
      cypressScene.traverse((o) => { if ((o as T.Mesh).isMesh && !cyMesh) cyMesh = o as T.Mesh; });
      if (cyMesh) {
        const src = cyMesh as T.Mesh, geo = src.geometry.clone().applyMatrix4(src.matrixWorld);
        geo.computeBoundingBox();
        const tall = geo.boundingBox!.max.y;
        const spots: [number, number, number][] = [];
        let seed = 7;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const clear = (x: number, z: number) => Math.hypot(x, z) > RING + 0.9 && !(z > 1 && Math.abs(x) < SIDE + 0.7);
        spokes.forEach((c) => {
          for (let u = 0.12; u < 0.8; u += 0.09) {
            const p = c.getPointAt(u), t = c.getTangentAt(u);
            for (const s of [1, -1]) {
              const x = p.x - t.z * s * 0.62, z = p.z + t.x * s * 0.62;
              if (clear(x, z)) spots.push([x, z, 0.85 + rnd() * 0.35]);
            }
          }
        });
        // Along the outside of the side road's two lanes, so the dive travels down an avenue.
        for (let z = Z0 + 4; z > 1; z -= 0.75) for (const s of [1, -1]) if (Math.hypot(SIDE + 0.75, z) > RING + 0.9) spots.push([s * (SIDE + 0.75), z, 0.8 + rnd() * 0.3]);
        // Groves between the spokes.
        for (let i = 0; i < 70; i++) {
          const a = rnd() * Math.PI * 2, r = 6 + rnd() * 10, x = Math.cos(a) * r, z = Math.sin(a) * r;
          if (clear(x, z) && spokes.every((c) => c.getPoints(30).every((q) => Math.hypot(q.x - x, q.z - z) > 0.8))) spots.push([x, z, 0.7 + rnd() * 0.5]);
        }
        const trees = new THREE.InstancedMesh(geo, src.material, spots.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
        spots.forEach(([x, z, h], i) => {
          const sc = (1.1 * h) / tall;
          m4.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, rnd() * 6.28), new THREE.Vector3(sc, sc, sc));
          trees.setMatrixAt(i, m4);
        });
        trees.castShadow = trees.receiveShadow = true;
        scene.add(trees);
      }

      // The board in the arena, and its pieces from the FEN.
      const byName = (n: string) => chess.scene.getObjectByName(n)!;
      chess.scene.traverse((o) => ((o as T.Mesh).isMesh && ((o.castShadow = true), (o.receiveShadow = true))));
      const table = new THREE.Group();
      table.add(byName("board"));
      table.rotation.y = flip ? Math.PI : 0;
      table.scale.setScalar(BOARD);
      table.position.y = 0.01;
      scene.add(table);
      const templates: Record<string, T.Object3D> = {};
      for (const [l, n] of Object.entries({ p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" })) {
        templates[l.toUpperCase()] = byName(`piece_${n}_white${n === "queen" || n === "king" ? "" : "_01"}`);
        templates[l] = byName(`piece_${n}_black${n === "queen" || n === "king" ? "" : "_01"}`);
      }
      const pieces = new THREE.Group();
      table.add(pieces);
      const setFen = (f: string) => {
        pieces.clear();
        f.split(" ")[0].split("/").forEach((rank, r) => {
          let file = 0;
          for (const c of rank) {
            if (/\d/.test(c)) { file += Number(c); continue; }
            const p = templates[c].clone();
            p.position.set((file - 3.5) * SQ, templates[c].position.y, (r - 3.5) * SQ);
            if (c === "n" || c === "N") p.rotation.y = c === "N" ? Math.PI / 2 : -Math.PI / 2;
            pieces.add(p);
            file++;
          }
        });
      };
      setFen(fen);

      // Walkers: pieces hopping in along the spokes, all day.
      const walker = (letter: string) => {
        const g = new THREE.Group(), p = templates[letter].clone();
        p.position.set(0, templates[letter].position.y, 0);
        g.add(p);
        g.scale.setScalar(WALKER);
        scene.add(g);
        return g;
      };
      const kinds = "PNBRQKpnbrqk";
      const walkers = spokes.flatMap((c, i) => [0, 1, 2].map((j) => ({
        g: walker(kinds[(i * 3 + j * 5) % kinds.length]), c, phase: (j / 3 + i * 0.137) % 1, speed: 0.018 + ((i * 7 + j) % 5) * 0.002,
      })));
      // The two on the side road: a pawn on your line, a knight on their road.
      const lead: Record<Lane, T.Group> = { yours: walker("p"), theirs: walker("n") };
      lead.yours.scale.setScalar(WALKER * 1.3), lead.theirs.scale.setScalar(WALKER * 1.3); // dark, so they read on the pale roads
      const stops = (lane: Lane) => {
        const len = paths[lane].getLength(), trunk = Z0 - forkZ, n = lanes[lane].length - k;
        return [...Array(k + 1).keys()].map((i) => (i * TRUNK) / len)
          .concat([...Array(n).keys()].map((j) => (trunk + ((len - trunk) * (j + 1)) / n) / len));
      };
      const at: Record<Lane, number[]> = { yours: stops("yours"), theirs: stops("theirs") };
      const u: Record<Lane, number> = { yours: 0, theirs: 0 };
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const place = (g: T.Group, c: T.Curve<T.Vector3>, uu: number, now: number, hop: boolean) => {
        const p = c.getPointAt(uu), t = c.getTangentAt(uu);
        const beat = hop && !reduce ? Math.abs(Math.sin(now / 160 + uu * 40)) : 0;
        g.position.set(p.x, beat * 0.07, p.z);
        g.rotation.set(0, Math.atan2(t.x, t.z), hop && !reduce ? Math.sin(now / 160 + uu * 40) * 0.08 : 0);
      };

      // Camera: drifting high over the city at the top, diving to the side road as you scroll through the dive.
      const cam = new THREE.PerspectiveCamera(30, 2, 0.1, 80);
      const tmp = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3(), look = new THREE.Vector3();
      const hero = document.querySelector<HTMLElement>(".hero-full");
      const dive = document.querySelector<HTMLElement>(".dive");
      // The camera glides after the scroll rather than jumping with each wheel step: progress chases the scroll with a
      // short exponential damping, so a flick of the wheel becomes one smooth move.
      let ps = -1, last = 0;
      const frame = (now: number) => {
        const w = innerWidth, h = innerHeight;
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        const narrow = w < 700;
        // Scroll progress through the hero and the dive together.
        const end = dive ? dive.offsetTop + dive.offsetHeight - h : h;
        const target = reduce ? 1 : clamp(scrollY / Math.max(1, end));
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        ps = ps < 0 || reduce ? target : ps + (target - ps) * (1 - Math.exp(-dt / 0.35));
        const p = ps;
        const drift = reduce ? 0.6 : now / 60000;
        // Two beats: the top of the page leaves the drifting view for the start of the side road (a), then the camera
        // travels up the road with the two pieces as they walk in (b), ending close on the arena and its board.
        // The beats overlap (the walk starts before the descent ends) so the camera never stops between them.
        const a = easeInOut(clamp(p / 0.34)), b = clamp((p - 0.2) / 0.72);
        if (hero) hero.style.opacity = String(clamp(1 - p * 4));

        for (const wk of walkers) {
          const uu = reduce ? wk.phase : (wk.phase + (now / 1000) * wk.speed) % 1;
          place(wk.g, wk.c, uu, now, true);
          wk.g.scale.setScalar(WALKER * clamp((1 - uu) * 12)); // they shrink into the ring as they arrive
        }
        // The side road's two walk in with the scroll.
        for (const l of ["yours", "theirs"] as const) {
          const end = at[l].at(-1)! - 0.06 / paths[l].getLength();
          u[l] = end * b;
          const moving = b > 0 && b < 1;
          place(lead[l], paths[l], Math.max(0, u[l] - 0.1 / paths[l].getLength()), now, moving);
        }

        // Where the camera follows: the point on the road the pieces have reached, by scroll (not by clicks).
        const fz = Z0 - 0.4 + (paths.yours.getPointAt(at.yours.at(-1)!).z - (Z0 - 0.4)) * b;
        const sb = b * b * (3 - 2 * b) * 0.5 + b * 0.5; // half smoothstep, half linear: no dead stop at either end
        const height = (narrow ? 6 : 3.8) + 1.9 * sb, back = (narrow ? 6 : 4.2) + 1.6 * sb;
        to.set(0, height, fz + back);
        tmp.set(0, 0, fz - 1.8 + (0.6 - (fz - 1.8)) * sb); // looks ahead up the road, then at the arena
        // Top of the page: a low camera tilted up, so the name and saying sit on clean sky and the city (the
        // Colosseum, the roads, the walking pieces) runs along the bottom of the screen, like a film poster.
        from.set(Math.sin(drift) * 10.5, narrow ? 3.4 : 3.3, Math.cos(drift) * 10.5);
        cam.position.lerpVectors(from, to, a);
        // A slow sway that never stops, so the world always feels alive, even mid-dive.
        if (!reduce) cam.position.x += Math.sin(now / 6000) * 0.22, cam.position.y += Math.sin(now / 4700) * 0.08;
        look.set(0, narrow ? 3.4 : 3.4, 0).lerp(tmp, a);
        cam.fov = 30 + 8 * a;
        cam.lookAt(look);
        cam.updateProjectionMatrix();

        renderer.render(scene, cam);
      };
      renderer.setAnimationLoop(frame);
      setReady(true);
      stop = () => (renderer.setAnimationLoop(null), renderer.dispose());
    })();
    return () => ((live = false), stop());
  }, [yours.join(), theirs.join(), flip]);

  return (
    <div className={ready ? "world ready" : "world"} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
