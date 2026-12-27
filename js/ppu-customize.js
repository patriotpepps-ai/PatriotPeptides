/* Patriot Peptides USA · 3D merch customizer (v1).
   Four white garments, 360° orbit, color, logo/text layers, PNG + JSON export.
   TODO: connect Add to bag once custom merch SKUs and pricing exist. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js";

const SWATCHES = [
  ["White", "#ffffff"], ["Black", "#1a1a1a"], ["Navy", "#12266E"],
  ["Heather gray", "#9aa0a8"], ["Red", "#C8102E"], ["Royal blue", "#1d4ea3"]
];
const GARMENTS = {
  hat: { file: "models/garments/hat.glb", label: "Hat", places: [["front", "Front panel"], ["side", "Side"]] },
  tshirt: { file: "models/garments/tshirt.glb", label: "T-shirt", places: [["front", "Front"], ["back", "Back"], ["left", "Left sleeve"], ["right", "Right sleeve"]] },
  tank: { file: "models/garments/tank.glb", label: "Tank top", places: [["front", "Front"], ["back", "Back"], ["left", "Left side"], ["right", "Right side"]] },
  hoodie: { file: "models/garments/hoodie.glb", label: "Hoodie", places: [["front", "Front"], ["back", "Back"], ["left", "Left sleeve"], ["right", "Right sleeve"]] }
};
const LOGO = "img/pst-emblem-384.webp";
const STORE = "ppu-customize-v1";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const state = {
  garment: "tshirt",
  part: "front",
  colors: { body: "#ffffff", front: "#ffffff", mesh: "#ffffff", bill: "#ffffff" },
  layers: [],
  selected: null
};

let renderer, scene, camera, controls, canvas, viewEl;
let garmentRoot = null, hitMeshes = [], decalGroup = null;
let loader3d, raycaster, pointer;
let draggingDecal = false, dragMoved = false;
let loadToken = 0;
const texCache = new Map();

function uid() { return "L" + Math.random().toString(36).slice(2, 9); }
function hex(c) { return new THREE.Color(c).getStyle(); }

function defaultLayer(partial) {
  return {
    id: uid(), type: "image", name: "Design", src: "", text: "", font: "Archivo Black, Arial Black, sans-serif",
    color: "#12266E", fontSize: 72, place: state.garment === "hat" ? "front" : "front",
    ox: 0, oy: 0, scale: 80, rot: 0, bright: 100, flip: false, ...partial
  };
}

function saveDraft() {
  try { localStorage.setItem(STORE, JSON.stringify(exportConfig())); } catch {}
}

function exportConfig() {
  return {
    version: 1,
    garment: state.garment,
    colors: { ...state.colors },
    layers: state.layers.map(l => ({ ...l })),
    todo: "Add to cart / order: send this config with the chosen garment. Checkout is not connected yet."
  };
}

function applyConfig(cfg) {
  if (!cfg || !GARMENTS[cfg.garment]) return;
  state.garment = cfg.garment;
  state.colors = { body: "#ffffff", front: "#ffffff", mesh: "#ffffff", bill: "#ffffff", ...(cfg.colors || {}) };
  state.layers = Array.isArray(cfg.layers) ? cfg.layers.map(l => defaultLayer(l)) : [];
  state.selected = state.layers[0]?.id || null;
  state.part = "front";
}

/* ---------- 3D scene ---------- */
function initScene() {
  canvas = $("[data-canvas]");
  viewEl = $("[data-view]");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(document.documentElement.getAttribute("data-theme") === "light" ? 0xe8edf4 : 0x121a2c);

  camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  camera.position.set(0, 0.12, 2.6);

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.2;
  controls.maxDistance = 5.2;
  controls.target.set(0, 0, 0);
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 0.9;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7388, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.35); key.position.set(2.2, 3.2, 3.4); scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.55); fill.position.set(-3, 1.2, -1.4); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 0.35); rim.position.set(0, 1.5, -3); scene.add(rim);

  loader3d = new GLTFLoader();
  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();

  resize();
  window.addEventListener("resize", resize);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  tick();
}

function resize() {
  const w = viewEl.clientWidth, h = canvas.clientHeight || 360;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}

function tick() {
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

function resetView() {
  const hat = state.garment === "hat";
  camera.position.set(0, hat ? 0.02 : 0.12, hat ? 3.15 : 2.6);
  controls.target.set(0, 0, 0);
  controls.update();
}

function zoomBy(dir) {
  const v = camera.position.clone().sub(controls.target);
  v.setLength(THREE.MathUtils.clamp(v.length() * (dir > 0 ? 0.86 : 1.16), controls.minDistance, controls.maxDistance));
  camera.position.copy(controls.target).add(v);
}

function clearGarment() {
  if (decalGroup) {
    scene.remove(decalGroup);
    decalGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
  if (garmentRoot) { scene.remove(garmentRoot); garmentRoot.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  garmentRoot = null; hitMeshes = []; decalGroup = null;
}

function fabricMaterial(src, color) {
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    map: src.map || null,
    normalMap: src.normalMap || null,
    roughnessMap: src.roughnessMap || null,
    metalnessMap: src.metalnessMap || null,
    roughness: 0.86,
    metalness: 0.02
  });
  if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
  return m;
}

function meshPatternTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#f4f4f4"; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(40,40,40,.28)"; g.lineWidth = 2;
  for (let i = 0; i <= 128; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function splitHat(mesh) {
  const geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  const pos = geo.attributes.position, uv = geo.attributes.uv, nor = geo.attributes.normal;
  const groups = { front: [], mesh: [], bill: [] };
  const triCount = pos.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i = t * 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    // Bill points toward +Z. Crown front is +Z, mesh back is -Z.
    let g = "mesh";
    if (cy < -0.18 && cz > 0.02) g = "bill";
    else if (cz >= -0.02) g = "front";
    groups[g].push(i, i + 1, i + 2);
  }
  const make = (ids, name) => {
    const g = new THREE.BufferGeometry();
    const p = [], n = [], uvs = [];
    ids.forEach(ix => {
      p.push(pos.getX(ix), pos.getY(ix), pos.getZ(ix));
      if (nor) n.push(nor.getX(ix), nor.getY(ix), nor.getZ(ix));
      if (uv) uvs.push(uv.getX(ix), uv.getY(ix));
    });
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    if (n.length) g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3));
    else g.computeVertexNormals();
    if (uvs.length) g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    const meshOut = new THREE.Mesh(g, mesh.material);
    meshOut.name = name;
    meshOut.castShadow = meshOut.receiveShadow = false;
    return meshOut;
  };
  const group = new THREE.Group();
  group.add(make(groups.front, "front"), make(groups.mesh, "mesh"), make(groups.bill, "bill"));
  return group;
}

function paintGarment() {
  if (!garmentRoot) return;
  garmentRoot.traverse(o => {
    if (!o.isMesh || o.userData.decal) return;
    const part = o.userData.part || "body";
    const color = state.garment === "hat" ? state.colors[part] || "#ffffff" : state.colors.body;
    if (o.material?.color) o.material.color.set(color);
  });
}

async function loadGarment() {
  const token = ++loadToken;
  $("[data-load]").hidden = false;
  $("[data-load]").textContent = "Loading 3D view…";
  clearGarment();
  const spec = GARMENTS[state.garment];
  try {
    const gltf = await loader3d.loadAsync(spec.file);
    if (token !== loadToken) return;
    const srcMesh = [];
    gltf.scene.traverse(o => { if (o.isMesh) srcMesh.push(o); });
    const root = new THREE.Group();
    if (state.garment === "hat") {
      srcMesh.forEach(m => {
        m.material = Array.isArray(m.material) ? m.material[0] : m.material;
        const split = splitHat(m);
        split.children.forEach(ch => {
          const src = m.material;
          if (ch.name === "mesh") {
            ch.material = new THREE.MeshStandardMaterial({ color: state.colors.mesh, map: meshPatternTexture(), roughness: 0.92, metalness: 0.02 });
          } else {
            ch.material = fabricMaterial({ normalMap: src.normalMap, roughnessMap: src.roughnessMap }, state.colors[ch.name] || "#ffffff");
          }
          ch.userData.part = ch.name;
          root.add(ch);
        });
      });
    } else {
      srcMesh.forEach(m => {
        const src = Array.isArray(m.material) ? m.material[0] : m.material;
        const mesh = new THREE.Mesh(m.geometry, fabricMaterial(src, state.colors.body));
        mesh.userData.part = "body";
        root.add(mesh);
      });
    }
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    root.position.sub(center);
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    root.scale.setScalar(1.55 / maxDim);
    decalGroup = new THREE.Group();
    scene.add(root);
    scene.add(decalGroup);
    garmentRoot = root;
    hitMeshes = [];
    root.traverse(o => { if (o.isMesh && !o.userData.decal) hitMeshes.push(o); });
    paintGarment();
    await rebuildDecals();
    resetView();
    $("[data-load]").hidden = true;
  } catch (err) {
    console.warn("garment", err);
    $("[data-load]").hidden = false;
    $("[data-load]").textContent = "The 3D view could not load. Refresh and try again.";
  }
}

/* ---------- decals ---------- */
function layerTexture(layer) {
  const key = JSON.stringify([layer.type, layer.src, layer.text, layer.font, layer.color, layer.fontSize, layer.bright, layer.flip]);
  if (texCache.has(key)) return Promise.resolve(texCache.get(key));
  return new Promise((resolve, reject) => {
    const c = document.createElement("canvas");
    const g = c.getContext("2d");
    if (layer.type === "text") {
      const size = Math.max(28, Number(layer.fontSize) || 72);
      g.font = `700 ${size}px ${layer.font}`;
      const w = Math.ceil(g.measureText(layer.text || " ").width) + 24;
      c.width = Math.max(64, w); c.height = Math.ceil(size * 1.5);
      g.font = `700 ${size}px ${layer.font}`;
      g.fillStyle = layer.color || "#12266E";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(layer.text || "", c.width / 2, c.height / 2);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
      texCache.set(key, tex); resolve(tex); return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const max = 1024, s = Math.min(1, max / Math.max(img.width, img.height));
      c.width = Math.max(2, Math.round(img.width * s));
      c.height = Math.max(2, Math.round(img.height * s));
      g.clearRect(0, 0, c.width, c.height);
      g.filter = `brightness(${Number(layer.bright) || 100}%)`;
      if (layer.flip) { g.translate(c.width, 0); g.scale(-1, 1); }
      g.drawImage(img, 0, 0, c.width, c.height);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
      texCache.set(key, tex); resolve(tex);
    };
    img.onerror = reject;
    img.src = layer.src;
  });
}

function garmentBox() {
  const box = new THREE.Box3();
  hitMeshes.forEach(m => box.expandByObject(m));
  return box;
}

function placePoint(layer) {
  const mesh = targetMeshFor(layer);
  const box = mesh ? new THREE.Box3().setFromObject(mesh) : garmentBox();
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const ox = (Number(layer.ox) || 0) / 100, oy = (Number(layer.oy) || 0) / 100;
  const p = c.clone(), n = new THREE.Vector3(0, 0, 1);
  if (layer.place === "back") { p.set(c.x + ox * s.x * 0.28, c.y + oy * s.y * 0.28, box.min.z); n.set(0, 0, -1); }
  else if (layer.place === "left") { p.set(box.min.x, c.y + oy * s.y * 0.22, c.z + ox * s.z * 0.22); n.set(-1, 0, 0); }
  else if (layer.place === "right") { p.set(box.max.x, c.y + oy * s.y * 0.22, c.z + ox * s.z * 0.22); n.set(1, 0, 0); }
  else if (layer.place === "side") { p.set(box.max.x, c.y + oy * s.y * 0.18, c.z + ox * s.z * 0.18); n.set(1, 0.05, 0.15).normalize(); }
  else { p.set(c.x + ox * s.x * 0.28, c.y + oy * s.y * 0.28, box.max.z); n.set(0, 0, 1); }
  return { p, n, s };
}

function targetMeshFor(layer) {
  if (state.garment === "hat") {
    const want = layer.place === "side" ? "mesh" : "front";
    return hitMeshes.find(m => m.userData.part === want) || hitMeshes[0];
  }
  return hitMeshes[0];
}

async function rebuildDecals() {
  if (!decalGroup) return;
  [...decalGroup.children].forEach(ch => { decalGroup.remove(ch); ch.geometry?.dispose(); ch.material?.dispose(); });
  garmentRoot.updateMatrixWorld(true);
  for (const layer of state.layers) {
    const mesh = targetMeshFor(layer);
    if (!mesh) continue;
    let tex;
    try { tex = await layerTexture(layer); } catch { continue; }
    const { p, n, s } = placePoint(layer);
    const sizeN = (Number(layer.scale) || 80) / 100;
    const dim = Math.max(s.x, s.y) * 0.42 * sizeN;
    const orient = new THREE.Euler();
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4().lookAt(p, p.clone().add(n), up);
    orient.setFromRotationMatrix(m);
    orient.z += THREE.MathUtils.degToRad(Number(layer.rot) || 0);
    const depth = Math.max(0.08, Math.min(s.x, s.y, s.z) * 0.28);
    const geo = new DecalGeometry(mesh, p, orient, new THREE.Vector3(dim, dim, depth));
    const mat = new THREE.MeshStandardMaterial({
      map: tex, transparent: true, depthTest: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.7, metalness: 0
    });
    const decal = new THREE.Mesh(geo, mat);
    decal.userData.decal = true;
    decal.userData.layerId = layer.id;
    decal.renderOrder = 2;
    decalGroup.add(decal);
  }
}

/* ---------- pointer: orbit vs move design ---------- */
function setPointer(e) {
  const r = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
  pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
}

function hitGarment(e) {
  setPointer(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(hitMeshes, false);
  return hits[0] || null;
}

function onPointerDown(e) {
  dragMoved = false;
  draggingDecal = false;
  controls.enabled = true;
  if (!state.selected || !decalGroup) return;
  setPointer(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(decalGroup.children, false);
  if (!hits.length) return;
  const id = hits[0].object.userData.layerId;
  if (id) state.selected = id;
  draggingDecal = true;
  controls.enabled = false;
  canvas.setPointerCapture?.(e.pointerId);
}

function onPointerMove(e) {
  if (!draggingDecal || !state.selected) return;
  const layer = state.layers.find(l => l.id === state.selected); if (!layer) return;
  const hit = hitGarment(e); if (!hit) return;
  dragMoved = true;
  const box = garmentBox();
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const local = garmentRoot.worldToLocal(hit.point.clone());
  if (layer.place === "left" || layer.place === "right" || layer.place === "side") {
    layer.ox = THREE.MathUtils.clamp(((local.z - c.z) / (s.z * 0.22)) * 100, -100, 100);
    layer.oy = THREE.MathUtils.clamp(((local.y - c.y) / (s.y * 0.22)) * 100, -100, 100);
  } else {
    layer.ox = THREE.MathUtils.clamp(((local.x - c.x) / (s.x * 0.28)) * 100, -100, 100);
    layer.oy = THREE.MathUtils.clamp(((local.y - c.y) / (s.y * 0.28)) * 100, -100, 100);
  }
  syncEdit();
  rebuildDecals();
}

function onPointerUp() {
  if (draggingDecal && dragMoved) saveDraft();
  draggingDecal = false;
  controls.enabled = true;
}

/* ---------- UI ---------- */
function currentColor() {
  return state.garment === "hat" ? state.colors[state.part] : state.colors.body;
}
function setCurrentColor(v) {
  if (state.garment === "hat") state.colors[state.part] = v;
  else state.colors.body = v;
  $("[data-color]").value = v;
  $$("[data-swatches] button").forEach(b => b.setAttribute("aria-pressed", b.dataset.hex.toLowerCase() === v.toLowerCase()));
  paintGarment();
  saveDraft();
}

function renderSwatches() {
  $("[data-swatches]").innerHTML = SWATCHES.map(([n, h]) => `<button type="button" data-hex="${h}" title="${n}" aria-label="${n}" aria-pressed="false" style="background:${h}"></button>`).join("");
}

function renderPlaces() {
  const places = GARMENTS[state.garment].places;
  $("[data-places]").innerHTML = places.map(([k, t]) => `<button type="button" data-place="${k}" aria-pressed="false">${t}</button>`).join("");
}

function renderLayers() {
  const ul = $("[data-layers]");
  $("[data-layer-empty]").hidden = state.layers.length > 0;
  ul.innerHTML = state.layers.map((l, i) => `<li><button type="button" data-layer="${l.id}" aria-pressed="${l.id === state.selected}">${i + 1}. ${l.type === "text" ? (l.text || "Text") : l.name}</button></li>`).join("");
  const layer = state.layers.find(l => l.id === state.selected);
  $("[data-edit]").hidden = !layer;
  $("[data-img-edit]").hidden = !layer || layer.type !== "image";
  if (layer) syncEdit();
}

function syncEdit() {
  const layer = state.layers.find(l => l.id === state.selected); if (!layer) return;
  $$("[data-places] button").forEach(b => b.setAttribute("aria-pressed", b.dataset.place === layer.place));
  $("[data-ox]").value = layer.ox; $("[data-oy]").value = layer.oy;
  $("[data-scale]").value = layer.scale; $("[data-rot]").value = layer.rot;
  $("[data-bright]").value = layer.bright;
}

function syncGarmentUi() {
  $$("[data-garment]").forEach(b => b.setAttribute("aria-checked", b.dataset.garment === state.garment));
  $("[data-hat-parts]").hidden = state.garment !== "hat";
  $$("[data-part]").forEach(b => b.setAttribute("aria-pressed", b.dataset.part === state.part));
  $("[data-color]").value = currentColor();
  renderPlaces();
  renderLayers();
  setCurrentColor(currentColor());
}

function selectedLayer() { return state.layers.find(l => l.id === state.selected); }

function addLayer(partial) {
  const layer = defaultLayer(partial);
  if (state.garment === "hat" && !["front", "side"].includes(layer.place)) layer.place = "front";
  state.layers.push(layer);
  state.selected = layer.id;
  renderLayers();
  rebuildDecals();
  saveDraft();
}

function download(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

function bindUi() {
  renderSwatches();
  document.addEventListener("click", e => {
    const g = e.target.closest("[data-garment]");
    if (g) {
      state.garment = g.dataset.garment;
      state.layers.forEach(l => {
        const ok = GARMENTS[state.garment].places.some(p => p[0] === l.place);
        if (!ok) l.place = "front";
      });
      texCache.clear();
      syncGarmentUi(); loadGarment(); saveDraft(); return;
    }
    const part = e.target.closest("[data-part]");
    if (part) { state.part = part.dataset.part; syncGarmentUi(); return; }
    const sw = e.target.closest("[data-hex]");
    if (sw) { setCurrentColor(sw.dataset.hex); return; }
    if (e.target.closest("[data-reset]")) { resetView(); return; }
    const z = e.target.closest("[data-zoom]");
    if (z) { zoomBy(Number(z.dataset.zoom)); return; }
    if (e.target.closest("[data-add-logo]")) { addLayer({ type: "image", name: "Patriot logo", src: LOGO, scale: 70 }); return; }
    if (e.target.closest("[data-add-text]")) { $("[data-text-form]").hidden = !$("[data-text-form]").hidden; return; }
    if (e.target.closest("[data-text-apply]")) {
      const text = $("[data-text]").value.trim(); if (!text) return;
      addLayer({ type: "text", name: text, text, font: $("[data-font]").value, color: $("[data-text-color]").value, fontSize: Number($("[data-text-size]").value), scale: 90 });
      $("[data-text-form]").hidden = true; return;
    }
    const lb = e.target.closest("[data-layer]");
    if (lb) { state.selected = lb.dataset.layer; renderLayers(); return; }
    const pl = e.target.closest("[data-place]");
    if (pl && selectedLayer()) { selectedLayer().place = pl.dataset.place; selectedLayer().ox = 0; selectedLayer().oy = 0; syncEdit(); rebuildDecals(); saveDraft(); return; }
    if (e.target.closest("[data-flip]") && selectedLayer()) { selectedLayer().flip = !selectedLayer().flip; rebuildDecals(); saveDraft(); return; }
    if (e.target.closest("[data-del]") && selectedLayer()) {
      state.layers = state.layers.filter(l => l.id !== state.selected);
      state.selected = state.layers.at(-1)?.id || null;
      renderLayers(); rebuildDecals(); saveDraft(); return;
    }
    if (e.target.closest("[data-png]")) {
      renderer.render(scene, camera);
      canvas.toBlob(b => b && download(`patriot-${state.garment}-preview.png`, b), "image/png");
      return;
    }
    if (e.target.closest("[data-json]")) {
      download(`patriot-${state.garment}-design.json`, new Blob([JSON.stringify(exportConfig(), null, 2)], { type: "application/json" }));
      return;
    }
    if (e.target.closest("[data-cart]")) {
      // TODO: add this custom design to the bag / order.
      window.PPU_CUSTOM_MERCH?.addToCart?.(exportConfig());
    }
  });
  $("[data-color]").addEventListener("input", e => setCurrentColor(e.target.value));
  $("[data-upload]").addEventListener("change", e => {
    const f = e.target.files?.[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => addLayer({ type: "image", name: f.name.replace(/\.[^.]+$/, "") || "Upload", src: reader.result, scale: 80 });
    reader.readAsDataURL(f);
    e.target.value = "";
  });
  ["ox", "oy", "scale", "rot", "bright"].forEach(k => {
    $(`[data-${k}]`).addEventListener("input", ev => {
      const layer = selectedLayer(); if (!layer) return;
      layer[k] = Number(ev.target.value);
      rebuildDecals();
    });
    $(`[data-${k}]`).addEventListener("change", saveDraft);
  });
  $("[data-open]").addEventListener("change", e => {
    const f = e.target.files?.[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { applyConfig(JSON.parse(reader.result)); syncGarmentUi(); loadGarment(); saveDraft(); }
      catch { alert("That design file could not be opened."); }
    };
    reader.readAsText(f);
    e.target.value = "";
  });
}

window.PPU_CUSTOM_MERCH = {
  getConfig: exportConfig,
  addToCart(config) {
    // TODO: send `config` to the bag once custom merch checkout exists.
    console.info("Custom merch cart hook", config || exportConfig());
  }
};

async function boot() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved) applyConfig(saved);
  } catch {}
  const want = new URLSearchParams(location.search).get("garment");
  if (want && GARMENTS[want]) state.garment = want;
  initScene();
  bindUi();
  syncGarmentUi();
  await loadGarment();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
