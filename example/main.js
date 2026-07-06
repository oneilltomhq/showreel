// A small but real Three.js WebGPU app: a constellation of named nodes with
// hover highlight, click-to-select detail panel, and orbit controls.
//
// The ONLY showreel-specific code is the block marked "showreel runtime"
// at the bottom — everything else is a normal app.
import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createShowreel, screenPointOf } from "@oneilltom/showreel/runtime";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e14);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 3.2, 9);

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(1);
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.autoRotate = true;
controls.autoRotateSpeed = 1.2;

scene.add(new THREE.AmbientLight(0xffffff, 0.35));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(4, 6, 3);
scene.add(key);

// --- constellation ------------------------------------------------------
const NODES = [
  { name: "alpha",   color: 0xe4574d },
  { name: "beta",    color: 0x4d9de4 },
  { name: "gamma",   color: 0x5fc46c },
  { name: "delta",   color: 0xe4b34d },
  { name: "epsilon", color: 0xa06de0 },
];
const nodeMeshes = [];
const geo = new THREE.IcosahedronGeometry(0.55, 1);
NODES.forEach((n, i) => {
  const angle = (i / NODES.length) * Math.PI * 2;
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: n.color, roughness: 0.35 })
  );
  mesh.position.set(Math.cos(angle) * 3.4, Math.sin(i * 2.1) * 0.9, Math.sin(angle) * 3.4);
  mesh.userData.name = n.name;
  scene.add(mesh);
  nodeMeshes.push(mesh);
});
const hub = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.35, 2),
  new THREE.MeshStandardMaterial({ color: 0x8a94ab, roughness: 0.2, metalness: 0.6 })
);
scene.add(hub);
const linePositions = [];
for (const m of nodeMeshes) linePositions.push(0, 0, 0, m.position.x, m.position.y, m.position.z);
const lineGeo = new THREE.BufferGeometry();
lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
scene.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x2c344a })));

// --- hover + select -----------------------------------------------------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hoverEl = document.getElementById("hover");
const detailEl = document.getElementById("detail");
let hovered = null;

function pick(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObjects(nodeMeshes)[0]?.object ?? null;
}

renderer.domElement.addEventListener("pointermove", (e) => {
  const hit = pick(e);
  if (hovered && hovered !== hit) hovered.scale.setScalar(1);
  hovered = hit;
  if (hit) {
    hit.scale.setScalar(1.25);
    hoverEl.style.display = "block";
    hoverEl.style.left = `${e.clientX + 14}px`;
    hoverEl.style.top = `${e.clientY + 14}px`;
    hoverEl.textContent = `node:${hit.userData.name}`;
  } else {
    hoverEl.style.display = "none";
  }
});

renderer.domElement.addEventListener("click", (e) => {
  const hit = pick(e);
  if (hit) {
    detailEl.style.display = "block";
    detailEl.innerHTML = `<h3>${hit.userData.name}</h3><div class="meta">constellation node · ${hit.position
      .toArray()
      .map((v) => v.toFixed(2))
      .join(", ")}</div>`;
  } else {
    detailEl.style.display = "none";
  }
});

// --- showreel runtime: the app-side half of the capture contract --------
// Each node is a named, locatable target. The locator projects the LIVE
// object each time it's asked, so coordinates are correct mid-orbit,
// mid-zoom, mid-anything.
const sr = createShowreel();
for (const mesh of nodeMeshes) {
  sr.target(`node:${mesh.userData.name}`, () =>
    screenPointOf(mesh, camera, renderer.domElement)
  );
}

// --- loop ---------------------------------------------------------------
await renderer.init();
await renderer.renderAsync(scene, camera);
document.body.dataset.ready = "1"; // readiness set OUTSIDE rAF: under the
// capture clock, rAF only fires on __tick, which capture starts after this.

function frame() {
  requestAnimationFrame(frame);
  controls.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
