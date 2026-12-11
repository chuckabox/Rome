// The page's moving world: Roman roads at blue hour coming in from every edge to the Colosseum
// (CreativeTrio, Poly Pizza, CC0), with real chess pieces (Poly Haven's Chess Set by Riley Queen, CC0) walking along
// them. Scrolling through the dive brings the camera down to one side road (your line in travertine, their road in
// Pompeian red) and travels up it with a piece on each road, ending on the board in the arena. It's the story only:
// nothing in it is clicked (the product below the dive is where you pick and step through moves). One fixed canvas
// behind the page; three.js loads after the page so nothing waits for it.
import { Chess } from "chess.js";
import { useEffect, useRef, useState } from "react";
import type * as T from "three";
import { quality } from "./quality.ts";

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
const clamp = (t: number) => Math.min(1, Math.max(0, t));
// The land: flat where the city and its roads are, rising into low hills beyond, so the horizon has a shape that
// catches the low sun.
const CITY = 18;
const wave = (x: number, z: number) =>
  Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17 - 0.4) * 0.55 + Math.sin((x + z) * 0.11 + 2) * 0.3 + Math.sin(x * 0.53 - z * 0.41) * 0.15;
const land = (x: number, z: number) => {
  const t = clamp((Math.hypot(x, z) - CITY) / 14);
  return t * t * (3 - 2 * t) * (0.95 + 0.85 * wave(x, z));
};
// Small relief everywhere, so the ground is never a table: dips and swells a few centimetres high at three sizes, flat
// only under the Colosseum. Roads, trees and pieces all stand on height(), so nothing floats or sinks.
const bump = (x: number, z: number) => clamp((Math.hypot(x, z) - COL_R - 0.2) / 1.2) * (
  0.08 * Math.sin(x * 1.3 + z * 0.7 + 0.5) * Math.cos(z * 1.1 - x * 0.4)
  + 0.04 * Math.sin(x * 2.9 - 1) * Math.sin(z * 2.3 + 2) + 0.012 * Math.sin(x * 5.3 + z * 4.1));
const height = (x: number, z: number) => land(x, z) + bump(x, z);
// Every road layer sits this far above the ground, more than the ground's own error between its vertices.
const LIFT = 0.02;
// The time of day. Day is golden hour; blue is the hour after sunset (a deep blue sky, the city's lights on); night is
// full dark under a moon. Blue hour ships (chuckabox, 2026-12-10: "day time is boring"); ?sky=day|night shows the others.
type Look = "day" | "blue" | "night";
const LOOK: Look = (() => {
  const v = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("sky");
  return v === "blue" || v === "night" || v === "day" ? v : "blue";
})();
const DARK = LOOK !== "day";
// Set at load, not when the 3D arrives: the words over the world are light after dark, so the sky behind them has to
// be there from the first frame (index.css paints it until the canvas fades in).
if (typeof document !== "undefined") document.documentElement.dataset.sky = LOOK;
const SKY: Record<Look, { top: number; horizon: number; glow: number; glowAmt: number }> = {
  day: { top: 0xf4e7d2, horizon: 0xeedcbe, glow: 0xffc37e, glowAmt: 0.85 },
  // Blue hour, from photos of the Colosseum at dusk: a saturated royal blue, paler at the horizon, a last warm line
  // where the sun went down.
  blue: { top: 0x0b1a4a, horizon: 0x4466a8, glow: 0xe0906a, glowAmt: 0.55 },
  night: { top: 0x02050d, horizon: 0x111c36, glow: 0x34466e, glowAmt: 0.35 },
};

// The models load once per page; picking another opening rebuilds the scene from copies, so it doesn't blink.
// The models are meshopt-compressed (npm run models): the loader needs the decoder.
const gltf = async () => {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("three/addons/loaders/GLTFLoader.js"), import("three/addons/libs/meshopt_decoder.module.js")]);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
};
let models: Promise<[T.Object3D, T.Object3D, T.Object3D]> | null = null;
const loadModels = async () => {
  const loader = await gltf();
  const [c, col, cy] = await Promise.all(["chess", "colosseum", "cypress"].map((n) => loader.loadAsync(`/models/${n}.glb`)));
  return [c.scene, col.scene, cy.scene] as [T.Object3D, T.Object3D, T.Object3D];
};
// Set dressing, as in the film: loaded after the main models and added when it arrives, so the
// world never waits for it.
type Prop = "pine" | "temple" | "arch" | "rocks" | "shrub";
let props: Promise<Record<Prop, T.Object3D>> | null = null;
const loadProps = async () => {
  const loader = await gltf();
  const names: Prop[] = ["pine", "temple", "arch", "rocks", "shrub"];
  const p = Object.fromEntries(await Promise.all(names.map(async (n) => [n, (await loader.loadAsync(`/models/${n}.glb`)).scene])));
  // Warm Quaternius's blue-grey rocks to tufa. The temple and arches get the Colosseum's own stone where they're placed.
  p.rocks.traverse((m: T.Object3D) => ((m as T.Mesh).material as T.MeshStandardMaterial | undefined)?.color?.set(0x857563));
  // The temple is 51 small meshes: merge them into one per material, so each temple costs five draws, not fifty.
  const THREE = await import("three");
  const { mergeGeometries } = await import("three/addons/utils/BufferGeometryUtils.js");
  const byMat = new Map<T.Material, T.BufferGeometry[]>();
  p.temple.updateMatrixWorld(true);
  p.temple.traverse((o: T.Object3D) => {
    const m = o as T.Mesh;
    if (!m.isMesh) return;
    let g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const a of Object.keys(g.attributes)) if (a !== "position" && a !== "normal") g.deleteAttribute(a); // untextured
    const mat = m.material as T.Material;
    byMat.set(mat, [...(byMat.get(mat) ?? []), g]);
  });
  p.temple = new THREE.Group().add(...[...byMat].map(([mat, gs]) => new THREE.Mesh(mergeGeometries(gs), mat)));
  return p as Record<Prop, T.Object3D>;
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
      // Golden hour by day; after dark a cool moon, a floodlit Colosseum and lanterns (see LOOK).
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = DARK ? 1.15 : 1.05;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      // The shadow map is drawn when the frame loop asks (every other frame, every fourth on the light version), not on
      // every render call: with the contact shading's extra pass it used to be drawn twice a frame.
      renderer.shadowMap.autoUpdate = false;
      // Instances split into pieces of the city (eight slices round the Colosseum, near and far), so the ones behind
      // the camera are skipped: one instanced mesh is drawn whole or not at all.
      const split = (im: T.InstancedMesh) => {
        const m = new THREE.Matrix4(), c = new THREE.Color(), p = new THREE.Vector3(), parts = new Map<number, number[]>();
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m), p.setFromMatrixPosition(m);
          const key = Math.floor(((Math.atan2(p.z, p.x) / (2 * Math.PI) + 1) % 1) * 8) + (Math.hypot(p.x, p.z) > 9 ? 8 : 0);
          (parts.get(key) ?? parts.set(key, []).get(key)!).push(i);
        }
        return [...parts.values()].map((ids) => {
          const o = new THREE.InstancedMesh(im.geometry, im.material, ids.length);
          ids.forEach((i, j) => { im.getMatrixAt(i, m), o.setMatrixAt(j, m); if (im.instanceColor) im.getColorAt(i, c), o.setColorAt(j, c); });
          o.castShadow = im.castShadow, o.receiveShadow = im.receiveShadow;
          return o;
        });
      };
      const scene = new THREE.Scene();
      // Low mist: three's fog knows only distance, so teach it height too. Far off, the lowest ground lies in a haze
      // and the hills and treetops rise out of it, the way mist settles in the Campagna's hollows at dusk.
      const C = THREE.ShaderChunk;
      if (!C.fog_vertex.includes("vFogWorldY")) {
        C.fog_pars_vertex = C.fog_pars_vertex.replace("varying float vFogDepth;", "varying float vFogDepth; varying float vFogWorldY;");
        C.fog_vertex = C.fog_vertex.replace("vFogDepth = - mvPosition.z;", "vFogDepth = - mvPosition.z; vFogWorldY = (inverse(viewMatrix) * mvPosition).y;");
        C.fog_pars_fragment = C.fog_pars_fragment.replace("varying float vFogDepth;", "varying float vFogDepth; varying float vFogWorldY; uniform float mistAmount;");
        C.fog_fragment = C.fog_fragment.replace("float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );",
          "float fogFactor = smoothstep( fogNear, fogFar, vFogDepth ); fogFactor = max( fogFactor, MIST * ( 1.0 - smoothstep( 0.0, 0.9, vFogWorldY ) ) * smoothstep( 7.0, 24.0, vFogDepth ) );");
        C.fog_pars_fragment = C.fog_pars_fragment.replace(" uniform float mistAmount;", "");
        C.fog_fragment = C.fog_fragment.replace("MIST", DARK ? "0.5" : "0.38");
      }
      // The haze at the horizon: the fog and the sky's lower edge share it, so the land melts into the sky.
      const HAZE = SKY[LOOK].horizon;
      const fog = (scene.fog = new THREE.Fog(HAZE, 16, 48));
      scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = DARK ? 0.04 : 0.12;
      // One low warm sun carries the picture; the sky's fill stays weak so every shape keeps a lit and a shaded side,
      // and a cool back light from the other side lifts edges off the grass.
      scene.add(DARK
        ? new THREE.HemisphereLight(LOOK === "blue" ? 0x5a78c0 : 0x2a3a66, 0x07080c, LOOK === "blue" ? 0.55 : 0.35)
        : new THREE.HemisphereLight(0xffe2bd, 0x3a2e20, 0.3));
      // By day the low sun; after dark a cool moon from behind, so the floodlit Colosseum is the warm light in the picture.
      const sun = DARK ? new THREE.DirectionalLight(0x9db4ff, LOOK === "blue" ? 1.1 : 0.8) : new THREE.DirectionalLight(0xffbf73, 5.4);
      if (DARK) sun.position.set(-8, 9, -10);
      else sun.position.set(-11, 3.4, 5);
      sun.castShadow = true;
      sun.shadow.mapSize.set(4096, 4096);
      Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 45 });
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.02;
      scene.add(sun);
      if (!DARK) { // after dark it had no light to give, and an unlit light still costs every pixel its sum
        const back = new THREE.DirectionalLight(0xc4d4ff, 0.7);
        back.position.set(9, 6, -8);
        scene.add(back);
      }
      // The sky: warm gold at the horizon, paler above (the name and saying sit there), and a glow towards the sun.
      // Big enough to hold the land, follows the camera, takes no fog; it includes the tone mapping and colour space
      // chunks so it matches the rest of the scene with or without the composer.
      const MOON = new THREE.Vector3(-0.36, 0.125, -0.925).normalize(), UP = new THREE.Vector3(0, 1, 0);
      const moonSide = new THREE.Vector3().crossVectors(MOON, UP).normalize(); // the axis that tips the moon up or down
      const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 32, 16), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color(SKY[LOOK].top) }, horizon: { value: new THREE.Color(HAZE) },
          glow: { value: new THREE.Color(SKY[LOOK].glow) }, glowAmt: { value: SKY[LOOK].glowAmt },
          // After dark the glow sits low in the west, where the sun went down, not round the moon.
          sunDir: { value: (DARK ? new THREE.Vector3(-1, 0.05, 0.4) : sun.position.clone()).normalize() },
          // The moon after dark: low in the open sky left of the name, where the first screen looks (-z, up a little).
          moonDir: { value: MOON.clone() }, moonOn: { value: DARK ? 1 : 0 } },
        vertexShader: "varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform vec3 top, horizon, glow, sunDir, moonDir; uniform float glowAmt, moonOn; varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 c = mix(horizon, top, pow(h, 0.45));
            float g = pow(max(dot(d, sunDir), 0.0), 3.0);
            c = mix(c, glow, g * glowAmt * (1.0 - h * 0.7));
            if (moonOn > 0.5) {
              // A full moon about 3 degrees across: a soft limb, darker seas (maria), a wide cool halo in the haze.
              float R = 0.025, ang = acos(clamp(dot(d, moonDir), -1.0, 1.0));
              vec3 T = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0))), B = cross(T, moonDir);
              vec2 p = vec2(dot(d, T), dot(d, B)) / R;
              float r = length(p), disc = 1.0 - smoothstep(0.96, 1.0, r);
              float sea = 0.0;
              sea += exp(-dot(p - vec2(-0.25, 0.3), p - vec2(-0.25, 0.3)) * 9.0);
              sea += 0.8 * exp(-dot(p - vec2(0.2, 0.38), p - vec2(0.2, 0.38)) * 14.0);
              sea += 0.7 * exp(-dot(p - vec2(0.05, -0.05), p - vec2(0.05, -0.05)) * 12.0);
              sea += 0.6 * exp(-dot(p - vec2(-0.45, -0.25), p - vec2(-0.45, -0.25)) * 16.0);
              sea += 0.5 * exp(-dot(p - vec2(0.4, -0.35), p - vec2(0.4, -0.35)) * 20.0);
              vec3 face = vec3(0.93, 0.94, 0.97) * (0.86 - 0.3 * clamp(sea, 0.0, 1.0)) * (1.0 - 0.18 * r * r);
              float halo = exp(-ang / 0.05) * 0.06 + exp(-ang / 0.01) * 0.1;
              c = mix(c + vec3(0.62, 0.7, 0.9) * halo, face, disc);
            }
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
      sky.renderOrder = -1;
      scene.add(sky);
      // Stars after dark: a few faint at blue hour, a full sky at night. They ride with the sky dome.
      if (DARK) {
        const n = LOOK === "night" ? 1800 : 500, sp = new Float32Array(n * 3), sc = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, y = 0.08 + Math.random() * 0.92, r = Math.sqrt(1 - y * y);
          sp.set([Math.cos(th) * r * 66, y * 66, Math.sin(th) * r * 66], i * 3);
          const b = 0.35 + Math.random() ** 3 * (LOOK === "night" ? 1.6 : 0.7) + u * 0.02;
          sc.set([b * 0.92, b * 0.95, b], i * 3);
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
        sg.setAttribute("color", new THREE.BufferAttribute(sc, 3));
        sky.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false, transparent: true })));
      }
      // The ground: flat under the city, rising into hills beyond (land()), with big soft patches of drier, darker and
      // greener grass in its vertex colours so the texture's tiling never shows as a grid.
      const groundGeo = new THREE.PlaneGeometry(96, 96, 288, 288), gp = groundGeo.attributes.position;
      const tint = new Float32Array(gp.count * 3);
      for (let i = 0; i < gp.count; i++) {
        const x = gp.getX(i), z = -gp.getY(i);
        gp.setZ(i, height(x, z));
        const n = Math.sin(x * 0.37 + 0.8) * Math.sin(z * 0.29 - 1.1) * 0.6 + Math.sin(x * 0.13 - z * 0.19) * 0.4;
        const lift = clamp(land(x, z) / 3);
        tint.set([0.93 + n * 0.1 - lift * 0.06, 0.92 + n * 0.08 + lift * 0.04, 0.86 + n * 0.05 - lift * 0.04], i * 3);
      }
      groundGeo.setAttribute("color", new THREE.BufferAttribute(tint, 3));
      groundGeo.computeVertexNormals();
      const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
        map: tex("aerial_grass_rock_diff", 18, true), normalMap: tex("aerial_grass_rock_nor_gl", 18),
        roughnessMap: tex("aerial_grass_rock_rough", 18), vertexColors: true, normalScale: new THREE.Vector2(1.8, 1.8),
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
          ? new THREE.MeshStandardMaterial({ color, normalMap: kerbStone, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.8, side: THREE.DoubleSide, vertexColors: true })
          // The setts' relief at well over full strength: under a low sun every stone throws its own little shadow.
          : new THREE.MeshStandardMaterial({ ...setts, normalScale: new THREE.Vector2(2.4, 2.4), color, side: THREE.DoubleSide, vertexColors: true }));
        return mats.get(color)!;
      };
      const KERB = 0xe9dec8;
      // Roads: flat ribbons over a slightly wider kerb.
      const ribbon = (curve: T.Curve<T.Vector3>, width: number, y: number, color: number) => {
        // Cut across as well as along, so the road follows every swell of the ground under it.
        const len = curve.getLength(), segments = Math.ceil(len / 0.15), A = 2;
        const pos: number[] = [], idx: number[] = [], uv: number[] = [], col: number[] = [];
        for (let i = 0; i <= segments; i++) {
          const u = i / segments, p = curve.getPointAt(u), t = curve.getTangentAt(u);
          const n = new THREE.Vector3(-t.z, 0, t.x).normalize();
          for (let j = 0; j <= A; j++) {
            const s = j / A - 0.5, x = p.x + n.x * s * width, z = p.z + n.z * s * width;
            pos.push(x, height(x, z) + LIFT + y, z);
            uv.push((u * len) / width, j / A); // the texture runs along the road, one tile per road width
            // Wear: worn paler down the middle where wheels ran, darker grime in patches and at the edges.
            const grime = Math.sin(x * 1.7 + z * 0.9) * Math.sin(z * 2.1 - x * 0.6) * 0.5 + Math.sin(x * 4.3 - z * 3.7) * 0.25;
            const v = 0.9 + 0.1 * (1 - 4 * s * s) - 0.12 * Math.max(0, grime);
            col.push(v, v * 0.99, v * 0.97);
            if (i && j) { const a = (i - 1) * (A + 1) + j - 1, b = i * (A + 1) + j - 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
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
        const pts = [16, 11, 7.5, 4.6, RING].map((r) => V(Math.cos(r === RING ? a : wob(r)) * r, Math.sin(r === RING ? a : wob(r)) * r));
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
      const accent = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue("--main").trim() || "#9E3B2C").multiplyScalar(DARK ? 1.3 : 1).getHex(); // a touch brighter under the moon
      road(paths.theirs, accent, ROAD, 0.008);
      road(paths.yours, 0xfff4e2, ROAD, 0.01);
      // A trunk out to the near edge, so the side road starts off the map like the rest.
      road(new THREE.LineCurve3(V(0, 16), V(0, Z0)), 0xfff4e2, ROAD, 0.01);
      let lampify: ((root: T.Object3D) => void) | null = null;
      if (DARK) {
        const spots: T.Vector3[] = [];
        for (const c of [...spokes, paths.yours, paths.theirs]) {
          const len = c.getLength();
          for (let d = 1.2, k = 0; d < len - 0.6; d += 1.7, k++) {
            const u = d / len, q = c.getPointAt(u), t = c.getTangentAt(u), side = k % 2 ? 1 : -1;
            const x = q.x - t.z * side * (ROAD / 2 + 0.14), z = q.z + t.x * side * (ROAD / 2 + 0.14);
            if (Math.hypot(x, z) > RING + 0.5) spots.push(new THREE.Vector3(x, height(x, z), z));
          }
        }
        // A torch: an iron post, a bronze bowl, a flame and a soft halo in the mist.
        const m4 = new THREE.Matrix4(), POST = 0.3;
        const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.011, 0.016, POST, 6), new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.6 }), spots.length);
        const bowls = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.018, 0.04, 10), new THREE.MeshStandardMaterial({ color: 0x5a3a1c, metalness: 0.6, roughness: 0.45 }), spots.length);
        const flames = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 10, 8).scale(1, 1.7, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb35c).multiplyScalar(5), fog: false }), spots.length);
        const cv = document.createElement("canvas");
        cv.width = cv.height = 64;
        const cx = cv.getContext("2d")!, gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
        [[0, 1], [0.2, 0.55], [0.45, 0.2], [0.7, 0.05], [1, 0]].forEach(([s, a]) => gr.addColorStop(s, `rgba(255,255,255,${a})`));
        cx.fillStyle = gr, cx.fillRect(0, 0, 64, 64);
        const haloGeo = new THREE.BufferGeometry().setFromPoints(spots.map((v) => new THREE.Vector3(v.x, v.y + POST + 0.04, v.z)));
        const halos = new THREE.Points(haloGeo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), color: 0xff9a4a, size: 0.55, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
        spots.forEach((v, i) => {
          posts.setMatrixAt(i, m4.makeTranslation(v.x, v.y + POST / 2, v.z));
          bowls.setMatrixAt(i, m4.makeTranslation(v.x, v.y + POST + 0.01, v.z));
          flames.setMatrixAt(i, m4.makeTranslation(v.x, v.y + POST + 0.05, v.z));
        });
        posts.castShadow = bowls.castShadow = true;
        scene.add(posts, bowls, flames, halos);

        // The light itself: every torch is baked into one map of the ground (light, and the height of the torch's foot),
        // and the lit materials add it to their own colour. So the light falls off softly, lights the setts, grass and
        // pieces with their real texture, and rises only a little way off the ground. Too many torches for real lights.
        const SPAN = 52, RES = 512, px = SPAN / RES, SIG = 0.42;
        const sumL = new Float32Array(RES * RES), sumH = new Float32Array(RES * RES);
        for (const v of spots) {
          const cxp = (v.x / SPAN + 0.5) * RES, czp = (v.z / SPAN + 0.5) * RES, r = Math.ceil((SIG * 3) / px);
          for (let j = Math.max(0, Math.floor(czp - r)); j < Math.min(RES, czp + r); j++)
            for (let i = Math.max(0, Math.floor(cxp - r)); i < Math.min(RES, cxp + r); i++) {
              const d2 = ((i + 0.5 - cxp) ** 2 + (j + 0.5 - czp) ** 2) * px * px;
              const w = Math.exp(-d2 / (2 * SIG * SIG)) + 0.6 * Math.exp(-d2 / (2 * 0.12 * 0.12));
              sumL[j * RES + i] += w, sumH[j * RES + i] += w * v.y;
            }
        }
        const data = new Uint16Array(RES * RES * 4);
        for (let k = 0; k < RES * RES; k++) {
          data[k * 4] = THREE.DataUtils.toHalfFloat(sumL[k]);
          data[k * 4 + 1] = THREE.DataUtils.toHalfFloat(sumL[k] > 1e-4 ? sumH[k] / sumL[k] : 0);
          data[k * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
        }
        const lampMap = new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat, THREE.HalfFloatType);
        lampMap.magFilter = lampMap.minFilter = THREE.LinearFilter;
        lampMap.needsUpdate = true;
        const lampU = { value: lampMap };
        const lit = (m: T.Material) => {
          if (!(m as T.MeshStandardMaterial).isMeshStandardMaterial || m.userData.lamp) return;
          m.userData.lamp = true;
          m.onBeforeCompile = (s) => {
            s.uniforms.lampMap = lampU;
            s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLampW;")
              .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 lampP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nlampP = instanceMatrix * lampP;\n#endif\nvLampW = (modelMatrix * lampP).xyz;");
            s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vLampW;\nuniform sampler2D lampMap;")
              .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
                vec2 lampT = texture2D(lampMap, vLampW.xz / ${SPAN.toFixed(1)} + 0.5).rg;
                float lampUp = 1.0 - smoothstep(0.1, 0.9, vLampW.y - lampT.g);
                reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.52, 0.2) * 1.25 * (1.0 - exp(-1.3 * lampT.r)) * lampUp;`);
          };
          m.customProgramCacheKey = () => "lamp";
          m.needsUpdate = true;
        };
        lampify = (root) => root.traverse((o) => {
          const mm = (o as T.Mesh).material;
          if (mm && o !== posts && o !== bowls) (Array.isArray(mm) ? mm : [mm]).forEach(lit);
        });
      }

      // The Colosseum, scaled to its radius, in the page's stone white.
      const col = colosseum.scene;
      const cb = new THREE.Box3().setFromObject(col), cs = cb.getSize(new THREE.Vector3());
      col.scale.setScalar((2 * COL_R) / Math.max(cs.x, cs.z));
      const cb2 = new THREE.Box3().setFromObject(col);
      col.position.set(-(cb2.min.x + cb2.max.x) / 2, -cb2.min.y, -(cb2.min.z + cb2.max.z) / 2);
      // One stone for every building (the Colosseum, the temples, the arches), so props from different packs read as
      // one city. The models' own UVs smear a photo texture, so project new ones from world space: each face takes the
      // two axes it faces least, at one texture tile per `tile` world units, so the blocks keep a real size.
      const stoneMat = new THREE.MeshStandardMaterial({
        map: tex("large_sandstone_blocks_diff", 1, true), normalMap: tex("large_sandstone_blocks_nor_gl", 1),
        roughnessMap: tex("large_sandstone_blocks_rough", 1), color: 0xfff3e2, // travertine, warm in the low sun
        emissive: 0x5a3c1c, emissiveIntensity: 0.1, // a trace of bounce on the shaded side, no more, so it keeps its form
      });
      if (DARK) stoneMat.emissive.set(0x4a2a10), (stoneMat.emissiveIntensity = 0.35);
      const stone = (root: T.Object3D, tile: number) => {
        root.updateMatrixWorld(true);
        root.traverse((o) => {
          const m = o as T.Mesh;
          if (!m.isMesh) return;
          m.castShadow = m.receiveShadow = true;
          const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), pos = g.attributes.position, nor = g.attributes.normal;
          const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), v = new THREE.Vector3(), n = new THREE.Vector3();
          const uv = new Float32Array(pos.count * 2);
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            n.fromBufferAttribute(nor, i).applyMatrix3(nm);
            const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
            const [a, b] = ay > ax && ay > az ? [v.x, v.z] : ax > az ? [v.z, v.y] : [v.x, v.y];
            uv[2 * i] = a / tile; uv[2 * i + 1] = b / tile;
          }
          g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
          m.geometry = g;
          m.material = stoneMat;
        });
      };
      stone(col, 1.1);
      // The Colosseum's own copy of the stone: on the light version, where the floodlights are off, it glows warm
      // instead, so the city still has its lit arena.
      const colMat = stoneMat.clone();
      col.traverse((o) => { if ((o as T.Mesh).isMesh) (o as T.Mesh).material = colMat; });
      colMat.emissive.setHex(0xff9440);
      scene.add(col);
      let redraw = () => {}; // the frame loop's: draw again after the scenery lands, even on Still
      const floods: T.SpotLight[] = []; // off on the light version: ten lights summed on every pixel is its biggest cost
      if (DARK) {
        // Floodlights at the foot of the wall, aimed up the facade, warm like the real ones (sodium amber).
        const H = cb2.max.y - cb2.min.y;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + 0.3, fl = new THREE.SpotLight(0xffa04a, 22, 4.5, 0.62, 0.85, 1.6);
          fl.position.set(Math.cos(a) * (COL_R + 1.1), 0.08, Math.sin(a) * (COL_R + 1.1));
          fl.target.position.set(Math.cos(a) * COL_R * 0.85, H * 0.75, Math.sin(a) * COL_R * 0.85);
          scene.add(fl, fl.target);
          floods.push(fl);
        }
        // The arcades burn from inside: a glowing drum just inside the outer wall, seen through the arches. It is
        // painted as the inside of a real arcade (three lit storeys, dark floors between them, a pier every few metres),
        // so where the model's outer wall is open the gap reads as lit corridors, not a flat orange sheet.
        const cv = document.createElement("canvas");
        cv.width = 64, cv.height = 256;
        const g2 = cv.getContext("2d")!, img = g2.createImageData(64, 256);
        for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) {
          const sy = ((255 - y) / 256) * 3, f = sy % 1, storey = Math.sin(Math.PI * Math.min(1, f / 0.86)) ** 0.6 * (f < 0.86 ? 1 : 0);
          const pier = Math.abs(x / 64 - 0.5) < 0.16 ? 0.35 : 1, k = storey * pier * (0.75 + 0.25 * Math.sin(sy * 1.3));
          const i = (y * 64 + x) * 4;
          img.data[i] = 255 * Math.min(1, k * 1.1), img.data[i + 1] = 150 * k, img.data[i + 2] = 60 * k, img.data[i + 3] = 255;
        }
        g2.putImageData(img, 0, 0);
        const arcade = new THREE.CanvasTexture(cv);
        arcade.colorSpace = THREE.SRGBColorSpace, arcade.wrapS = THREE.RepeatWrapping, arcade.repeat.set(40, 1);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(COL_R * 0.9, COL_R * 0.9, H * 0.82, 96, 1, true),
          new THREE.MeshBasicMaterial({ map: arcade, color: new THREE.Color(0xffffff).multiplyScalar(1.3), side: THREE.DoubleSide, fog: false }));
        drum.position.y = H * 0.41;
        scene.add(drum);
        // The arena's own light over the board, so the game in the middle is the brightest thing in the city.
        const arena = new THREE.PointLight(0xffc27a, 9, 3.2, 1.4);
        arena.position.set(0, 1.4, 0);
        scene.add(arena);
      }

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
        // Along the outside of the side road's two lanes, so the dive travels down an avenue (spacing and size jittered,
        // the odd gap, the way a real avenue has lost trees).
        for (let z = Z0 + 4; z > 1; z -= 0.6 + rnd() * 0.35) for (const s of [1, -1]) if (rnd() > 0.12 && Math.hypot(SIDE + 0.75, z) > RING + 0.9) spots.push([s * (SIDE + 0.7 + rnd() * 0.15), z, 0.7 + rnd() * 0.5]);
        // Groves between the spokes and out on the hills: a few trees round each centre, open grass between groves.
        const offRoad = (x: number, z: number) => spokes.every((c) => c.getPoints(30).every((q) => Math.hypot(q.x - x, q.z - z) > 0.8));
        for (let i = 0; i < 26; i++) {
          const a = rnd() * Math.PI * 2, r = 6 + rnd() * 13, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
          for (let j = 0, n = 3 + Math.floor(rnd() * 6); j < n; j++) {
            const d = rnd() * 1.3, b = rnd() * Math.PI * 2, x = cx + Math.cos(b) * d, z = cz + Math.sin(b) * d;
            if (clear(x, z) && offRoad(x, z)) spots.push([x, z, (0.55 + rnd() * 0.95) * (1 - d * 0.15)]);
          }
        }
        // No two alike: height, width on its own, a slight lean, a turn, and a shade of green per tree.
        const trees = new THREE.InstancedMesh(geo, src.material, spots.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), shade = new THREE.Color();
        spots.forEach(([x, z, h], i) => {
          const sc = (1.4 * h) / tall, wide = sc * (1.05 + rnd() * 0.5); // big and full, so groves read as groves
          q.setFromEuler(e.set((rnd() - 0.5) * 0.09, rnd() * 6.28, (rnd() - 0.5) * 0.09));
          m4.compose(new THREE.Vector3(x, height(x, z) - 0.02, z), q, new THREE.Vector3(wide, sc, wide));
          trees.setMatrixAt(i, m4);
          trees.setColorAt(i, shade.setRGB(0.78 + rnd() * 0.3, 0.84 + rnd() * 0.24, 0.72 + rnd() * 0.28));
        });
        trees.castShadow = trees.receiveShadow = true;
        scene.add(...split(trees));
      }

      // Set dressing (Poly Pizza, CREDITS.md): stone pines and shrubs between the roads, rocks in the grass, two
      // ruined temples beside the dive and stone arches over three spokes, so the walkers pass through them. Each is
      // sized by its own bounding box; the side road's two lanes and the dive stay clear.
      (props ??= loadProps()).then(async (p) => {
        if (!live) return;
        // Built off stage, its shaders compiled in the background, then added in one go: compiling on the first frame
        // that shows them froze the page for a moment.
        const stage = new THREE.Group();
        let seed = 11;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
        const fit = (obj: T.Object3D, size: number, by: "y" | "xz" = "y") => { // scale so its height (or width) is `size`, on the ground
          obj.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(obj), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
          const g = new THREE.Group();
          obj.position.set(-c.x, -b.min.y, -c.z);
          g.add(obj);
          g.scale.setScalar(size / (by === "y" ? s.y : Math.max(s.x, s.z)));
          return g;
        };
        // Many copies of a one-mesh model as one draw call, no two alike: width apart from height, a slight lean, and a
        // shade of the model's own colour per copy (`hue` says how far the shade may wander), sat on the land.
        const e = new THREE.Euler(), shade = new THREE.Color();
        const instanced = (obj: T.Object3D, spots: number[][], squash = 1, hue = 0.25) => {
          let mesh: T.Mesh | null = null;
          obj.updateMatrixWorld(true);
          obj.traverse((o) => { if ((o as T.Mesh).isMesh && !mesh) mesh = o as T.Mesh; });
          const src = mesh! as T.Mesh, g = src.geometry.clone().applyMatrix4(src.matrixWorld);
          g.computeBoundingBox();
          const b = g.boundingBox!, c = b.getCenter(new THREE.Vector3());
          g.translate(-c.x, -b.min.y, -c.z);
          const h = b.max.y - b.min.y, im = new THREE.InstancedMesh(g, src.material, spots.length);
          spots.forEach(([x, z, size, rot], i) => {
            const sc = size / h, wide = sc * squash * (0.82 + rnd() * 0.36);
            q.setFromEuler(e.set((rnd() - 0.5) * 0.07, rot, (rnd() - 0.5) * 0.07));
            m4.compose(new THREE.Vector3(x, height(x, z) - 0.02, z), q, new THREE.Vector3(wide, sc, wide));
            im.setMatrixAt(i, m4);
            const k = 1 - hue / 2;
            im.setColorAt(i, shade.setRGB(k + rnd() * hue, k + rnd() * hue, k + rnd() * hue * 0.8));
          });
          im.castShadow = im.receiveShadow = true;
          stage.add(...split(im));
        };
        const spokePts = spokes.map((c) => c.getPoints(40));
        // Off the ring, the side road and its trunk (wider for the big trees, so the dive looks down a clear avenue),
        // and the spokes.
        const free = (x: number, z: number, d: number, lane: number) => Math.hypot(x, z) > RING + 0.9
          && !(z > 1 && Math.abs(x) < SIDE + lane) && spokePts.every((ps) => ps.every((s) => Math.hypot(s.x - x, s.z - z) > d));
        // In clumps round a few centres (sizes falling off from the middle), not sprinkled evenly.
        const scatter = (groups: number, per: number, d: number, size: number, lane = 0.7, reach = 22, spread = 1.4) => {
          const out: number[][] = [];
          for (let gi = 0; gi < groups; gi++) {
            const a = rnd() * Math.PI * 2, r = RING + 2 + rnd() * (reach - RING - 2), cx = Math.cos(a) * r, cz = Math.sin(a) * r;
            for (let j = 0, n = Math.ceil(per * (0.5 + rnd())); j < n * 3 && out.length < (gi + 1) * per * 1.5; j++) {
              const dd = rnd() * spread, b = rnd() * Math.PI * 2, x = cx + Math.cos(b) * dd, z = cz + Math.sin(b) * dd;
              if (free(x, z, d, lane)) out.push([x, z, size * (0.65 + rnd() * 0.7) * (1 - (dd / spread) * 0.3), rnd() * 6.28]);
            }
          }
          return out;
        };
        // Stone pines, the umbrella pines of the Roman roads: the acacia at its own full width, tall, in small stands.
        const phone = innerWidth < 700;
        instanced(p.pine, scatter(22, 3, 1.3, 1.85, 1.6, 21, 2.4).filter(([x, z]) => Math.hypot(x, z) > 11), 1, 0.3);
        instanced(p.shrub, scatter(phone ? 45 : 62, 7, 0.55, 0.44, 0.7, 26, 1.8), 1, 0.35);
        // Grass: tufts of thin blades over all the open ground, thick in patches and sparse between, so the ground is
        // covered, not bare. One instanced mesh, no shadows of its own.
        {
          const blades = 9, pos: number[] = [], col: number[] = [];
          for (let k = 0; k < blades; k++) {
            const a = (k / blades) * Math.PI * 2 + k * 0.7, r = 0.02, h = 0.06 + (k % 3) * 0.022, w = 0.02;
            const cx = Math.cos(a), cz = Math.sin(a), tx = cx * 0.06, tz = cz * 0.06;
            pos.push(cx * r - cz * w, 0, cz * r + cx * w, cx * r + cz * w, 0, cz * r - cx * w, tx, h, tz);
            col.push(0.7, 0.7, 0.62, 0.7, 0.7, 0.62, 1.15, 1.15, 1.02); // darker at the root, lit at the tip
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
          g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // lit like the ground
          // Grass is low, so unlike the trees it grows in the avenue between your line and their road too: it only
          // keeps off the two roads and the trunk.
          const sidePts = [paths.yours, paths.theirs].flatMap((c) => c.getPoints(80));
          // It also rings the Colosseum's foot, between the walls and the ring road.
          const ringed = (r: number) => r > COL_R + 0.12 && (r < RING - 0.42 || r > RING + 0.9);
          // The road points in a grid of half-unit cells, so each tuft checks only the few points near it: checking every
          // point for 38,000 tufts held the page for a third of a second.
          const cell = new Map<string, [number, number, number][]>(), key = (x: number, z: number) => `${Math.floor(x * 2)},${Math.floor(z * 2)}`;
          const put = (x: number, z: number, d: number) => (cell.get(key(x, z)) ?? cell.set(key(x, z), []).get(key(x, z))!).push([x, z, d]);
          sidePts.forEach((s) => put(s.x, s.z, 0.45)), spokePts.forEach((ps) => ps.forEach((s) => put(s.x, s.z, 0.42)));
          const near = (x: number, z: number) => {
            const cx = Math.floor(x * 2), cz = Math.floor(z * 2);
            for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [px, pz, d] of cell.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(px - x, pz - z) <= d) return true;
            return false;
          };
          const open = (x: number, z: number) => ringed(Math.hypot(x, z)) && !(Math.abs(x) < 0.45 && z > Z0 - 0.3) && !near(x, z);
          const spots: number[][] = [], want = phone ? 14000 : 38000;
          for (let tries = 0; spots.length < want && tries < want * 4; tries++) {
            const a = rnd() * Math.PI * 2, r = COL_R + Math.sqrt(rnd()) * 16.4, x = Math.cos(a) * r, z = Math.sin(a) * r;
            const patch = Math.sin(x * 0.9 + 1.7) * Math.sin(z * 0.7 - 0.4) + Math.sin(x * 2.3 - z * 1.9) * 0.5;
            if (rnd() > 0.3 + 0.45 * patch) continue; // thick in patches, thin between
            if (!open(x, z)) continue;
            spots.push([x, z]);
          }
          const grass = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), spots.length);
          const dry = new THREE.Color(0xa89a58), green = new THREE.Color(0x6a7a34), c = new THREE.Color();
          const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
          spots.forEach(([x, z], i) => {
            const sc = 1 + rnd() * 1.2;
            q.setFromEuler(e.set((rnd() - 0.5) * 0.25, rnd() * 6.28, (rnd() - 0.5) * 0.25));
            m4.compose(v1.set(x, height(x, z) - 0.006, z), q, v2.set(sc, sc * (0.8 + rnd() * 0.6), sc));
            grass.setMatrixAt(i, m4);
            grass.setColorAt(i, c.copy(green).lerp(dry, rnd() * 0.8));
          });
          grass.receiveShadow = true;
          stage.add(...split(grass));
        }
        instanced(p.rocks, scatter(30, 4, 0.55, 0.17, 0.7, 24, 1.2), 1, 0.2);
        const put = (obj: T.Object3D, x: number, z: number, rot: number, tile: number) => {
          obj.position.set(x, height(x, z), z);
          obj.rotation.y = rot;
          stage.add(obj);
          stone(obj, tile);
        };
        put(fit(p.temple.clone(), 1.9, "xz"), -3.8, 8.5, 0.4, 0.5);
        put(fit(p.temple.clone(), 1.6, "xz"), 0, -7.2, 1.2, 0.5);
        for (const i of [1, 5, 8]) {
          const c = spokes[i], at = c.getPointAt(0.5), t = c.getTangentAt(0.5);
          put(fit(p.arch.clone(), 1.25, "xz"), at.x, at.z, Math.atan2(t.x, t.z) + Math.PI / 2, 0.45);
        }
        await renderer.compileAsync(stage, new THREE.PerspectiveCamera(), scene).catch(() => {});
        if (live) scene.add(stage), (renderer.shadowMap.needsUpdate = true), redraw();
      }).catch((err) => console.warn("Rome: the scenery models didn't load", err));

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
      // The Graphics setting's Still: the first screen's view, drawn for a moment and then left alone (no walking,
      // no drift, no dive). calm covers both it and reduced motion.
      let still = quality.still, calm = reduce || still;
      // hop: how much the piece bobs as it goes, 0 (still) to 1 (a full walking hop)
      const place = (g: T.Group, c: T.Curve<T.Vector3>, uu: number, now: number, hop: number) => {
        const p = c.getPointAt(uu), t = c.getTangentAt(uu), k = calm ? 0 : hop;
        const beat = k * Math.abs(Math.sin(now / 160 + uu * 40));
        g.position.set(p.x, height(p.x, p.z) + LIFT + 0.02 + beat * 0.07, p.z);
        g.rotation.set(0, Math.atan2(t.x, t.z), k * Math.sin(now / 160 + uu * 40) * 0.08);
      };

      // Camera: drifting high over the city at the top, diving to the side road as you scroll through the dive.
      lampify?.(scene);
      const cam = new THREE.PerspectiveCamera(30, 2, 0.1, 80);
      // Contact shading (ambient occlusion) so trees, walls and pieces sit on the ground instead of floating: GTAO
      // through a half-float composer, then OutputPass for tone mapping. Phones skip it and render straight.
      const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { OutputPass }, { UnrealBloomPass }] = await Promise.all([
        import("three/addons/postprocessing/EffectComposer.js"), import("three/addons/postprocessing/RenderPass.js"),
        import("three/addons/postprocessing/GTAOPass.js"), import("three/addons/postprocessing/OutputPass.js"),
        import("three/addons/postprocessing/UnrealBloomPass.js"),
      ]);
      if (!live) return;
      const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
      composer.addPass(new RenderPass(scene, cam));
      const ao = new GTAOPass(scene, cam, 1, 1);
      ao.blendIntensity = 1;
      ao.updateGtaoMaterial({ radius: 0.45 }); // wider than the default, so trees and walls darken the grass round their feet
      composer.addPass(ao);
      // After dark, only true lights bloom (lamps, the arcades): a high threshold keeps the stone itself crisp.
      if (DARK) composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.5, 0.92));
      composer.addPass(new OutputPass());
      let size = "";
      const tmp = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3(), look = new THREE.Vector3();
      const hero = document.querySelector<HTMLElement>(".hero-full");
      const dive = document.querySelector<HTMLElement>(".dive");
      // The camera glides after the scroll rather than jumping with each wheel step: progress chases the scroll with a
      // short exponential damping, so a flick of the wheel becomes one smooth move.
      let ps = -1, last = 0, heroEnd = 0.71, stir = 0, lastY = scrollY; // stir: how hard you're scrolling, eased
      const fw = hero?.querySelector<HTMLElement>(".for-who");
      // Two savings for slower machines. While the product covers the whole screen (the night ground is opaque from
      // 22vh into .after), nothing of the world shows, so nothing is drawn. And on the Graphics setting's auto (quality.ts),
      // if frames run slow (median over 24 ms across two seconds), drop to the phone path: no contact shading or bloom,
      // one pixel per CSS pixel; still slow after that (over 40 ms), fewer pixels again. Low goes straight there.
      const after = document.querySelector<HTMLElement>(".after");
      let lite = quality.low, pr = 0, shots = 0, n = 0, span = 0; // shots: frames drawn since Still was picked
      const times: number[] = [];
      redraw = () => void (shots = 0);
      const light = () => (floods.forEach((f) => (f.visible = !lite)), (colMat.emissiveIntensity = lite && DARK ? 0.11 : 0));
      light();
      const offQ = quality.on(() => { lite = quality.low; still = quality.still; calm = reduce || still; shots = 0; times.length = 0; span = 0; size = ""; light(); });
      const frame = (now: number) => {
        const w = innerWidth, h = innerHeight;
        const r = after?.getBoundingClientRect();
        if (r && r.top + 0.22 * h <= 0 && r.bottom >= h) { last = 0; return; }
        // Still: a second of frames (so late fonts and textures land), then nothing until the window changes size.
        if (still && shots > 60 && size === `${w}x${h}`) return;
        shots++;
        if (!still && last && !document.hidden) {
          times.push(now - last), (span += now - last);
          // two seconds or 120 frames, whichever comes first: at 10 frames a second, 120 frames was twelve seconds of lag
          if (times.length >= 120 || (times.length >= 8 && span >= 2000)) {
            span = 0;
            const mid = [...times].sort((x, y) => x - y)[times.length >> 1];
            times.length = 0;
            // slow on any setting: tell the viewer (App's pop-up); on auto also step down by itself
            if (mid > 24) quality.lag();
            if (quality.pick === "auto" && pr !== 0.75) { if (mid > 40 && lite) pr = 0.75, size = ""; else if (mid > 24) quality.lower(); }
          }
        }
        if (size !== `${w}x${h}`) {
          size = `${w}x${h}`;
          renderer.setPixelRatio(lite ? (quality.pick === "auto" && pr ? pr : 1) : Math.min(devicePixelRatio, 1.5));
          renderer.setSize(w, h, false), composer.setSize(w, h);
          // The AO at half resolution: soft shading needs no more, and it halves the pass's cost.
          const ratio = renderer.getPixelRatio();
          ao.setSize(Math.round((w * ratio) / 2), Math.round((h * ratio) / 2));
        }
        cam.aspect = w / h;
        const narrow = w < 700;
        // Scroll progress through the hero and the dive together.
        const end = dive ? dive.offsetTop + dive.offsetHeight - h : h;
        const target = reduce ? 1 : still ? 0 : clamp(scrollY / Math.max(1, end));
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        stir += (Math.min(1, Math.abs(scrollY - lastY) / 12) - stir) * (1 - Math.exp(-dt / 0.12)), lastY = scrollY;
        last = now;
        ps = ps < 0 || calm ? target : ps + (target - ps) * (1 - Math.exp(-dt / 0.35));
        const p = ps;
        const drift = reduce ? 0.6 : still ? 0 : now / 60000;
        // Two beats: the top of the page leaves the drifting view for the start of the side road (a), then the camera
        // travels up the road with the two pieces as they walk in (b), ending close on the arena and its board.
        // The beats overlap (the walk starts before the descent ends) so the camera never stops between them.
        // Both on gentle curves with no corner where one hands over to the other (a sine ease for the descent; the walk
        // speeds up from rest, runs steady, and slows to rest), checked for kinks in its turn rate over the scroll:
        // a cubic ease here, with a second ease stacked on the swing round, packed the whole turn into a sliver.
        const a = 0.5 - 0.5 * Math.cos(Math.PI * clamp(p / 0.46)), q = clamp((p - 0.1) / 0.82), k0 = 0.3;
        const b = (q < k0 ? (q * q) / (2 * k0) : q > 1 - k0 ? 1 - k0 - (1 - q) ** 2 / (2 * k0) : q - k0 / 2) / (1 - k0);
        if (hero) hero.style.opacity = String(clamp(1 - p * 4));

        for (const wk of walkers) {
          const uu = calm ? wk.phase : (wk.phase + (now / 1000) * wk.speed) % 1;
          place(wk.g, wk.c, uu, now, 1);
          wk.g.scale.setScalar(WALKER * clamp((1 - uu) * 12)); // they shrink into the ring as they arrive
        }
        // The side road's two walk in with the scroll.
        for (const l of ["yours", "theirs"] as const) {
          const end = at[l].at(-1)! - 0.06 / paths[l].getLength();
          u[l] = end * b;
          // on the road they hop as they walk; once at the arena they keep bobbing in place while you scroll on
          const moving = b > 0 && b < 1 ? 1 : b >= 1 ? stir : 0;
          place(lead[l], paths[l], Math.max(0, u[l] - 0.1 / paths[l].getLength()), now, moving);
        }

        // Where the camera follows: the point on the road the pieces have reached, by scroll (not by clicks).
        const fz = Z0 - 0.4 + (paths.yours.getPointAt(at.yours.at(-1)!).z - (Z0 - 0.4)) * b;
        const sb = b; // the walk's own curve already starts and ends softly
        const height = (narrow ? 6 : 3.8) + 1.9 * sb, back = (narrow ? 6 : 4.2) + 1.6 * sb;
        to.set(0, height, fz + back);
        tmp.set(0, 0, fz - 1.8 + (0.6 - (fz - 1.8)) * sb); // looks ahead up the road, then at the arena
        // Top of the page: a low camera tilted up, so the name and saying sit on clean sky and the city (the
        // Colosseum, the roads, the walking pieces) runs along the bottom of the screen, like a film poster.
        // As you scroll, the camera first swings back round the circle (the short way) to the side road's end, then comes
        // in: a straight line from wherever the drift had taken it would cut across the city, looking straight down and
        // flipping over, after a few minutes on the page.
        const home = Math.atan2(Math.sin(drift), Math.cos(drift)) * (1 - a); // on the descent's own curve, not a second one
        from.set(Math.sin(home) * 10.5, narrow ? 3.4 : 3.3, Math.cos(home) * 10.5);
        cam.position.lerpVectors(from, to, a);
        // A slow sway that never stops, so the world always feels alive, even mid-dive.
        if (!calm) cam.position.x += Math.sin(now / 6000) * 0.22, cam.position.y += Math.sin(now / 4700) * 0.08;
        // Tilted down just enough that the Colosseum's arches stand under the words: where the words end (heroEnd, a
        // fraction of the screen) sets the tilt, so on a short screen the arena sits lower, never behind the text.
        // (read while the first screen shows: the fonts can land after the first frame)
        if (p < 0.4 && fw && hero) heroEnd = (hero.offsetTop + fw.offsetTop + fw.offsetHeight) / h;
        const ly = narrow ? 3.4 : 2.55 + clamp((heroEnd - 0.71) * 5) * 0.85;
        look.set(0, ly, 0).lerp(tmp, a);
        cam.fov = 30 + 8 * a;
        cam.lookAt(look);
        cam.updateProjectionMatrix();
        sky.position.copy(cam.position);
        // The moon keeps its place in the first screen as the camera drifts round (left of the name, clear of the words).
        // It drops by as much as the first screen's camera tilts down, so it stays clear of the header.
        if (DARK) sky.material.uniforms.moonDir.value.copy(MOON).applyAxisAngle(moonSide, -Math.atan2(3.4 - ly, 10.5)).applyAxisAngle(UP, home);
        // Thick haze at the top, so the far side melts behind the words and the near city stays crisp; it thins as the
        // camera dives.
        fog.near = 12 + 2 * a, fog.far = 38 + 8 * a;

        if (n++ % (lite ? 4 : 2) === 0 || shots < 3) renderer.shadowMap.needsUpdate = true;
        if (narrow || lite) renderer.render(scene, cam);
        else composer.render();
      };
      // Every shader compiled before the first frame (in the background where the browser can), so the page doesn't
      // freeze for a second or two as the world first draws.
      lite = quality.low, light();
      await renderer.compileAsync(scene, cam).catch(() => {});
      // Textures sent to the GPU one per frame before the world shows: all at once on the first frame was a 0.3 s freeze.
      const texs = new Set<T.Texture>();
      scene.traverse((o) => {
        const mm = (o as T.Mesh).material;
        if (mm) for (const m of Array.isArray(mm) ? mm : [mm]) for (const v of Object.values(m)) if ((v as T.Texture)?.isTexture) texs.add(v as T.Texture);
      });
      for (const t of texs) {
        if (!live) return;
        if (t.image) renderer.initTexture(t);
        await new Promise(requestAnimationFrame);
      }
      if (!live) return;
      renderer.setAnimationLoop(frame);
      setReady(true);
      stop = () => (offQ(), renderer.setAnimationLoop(null), ao.dispose(), composer.dispose(), renderer.dispose());
    })();
    return () => ((live = false), stop());
  }, [yours.join(), theirs.join(), flip]);

  return (
    <div className={ready ? "world ready" : "world"} aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
