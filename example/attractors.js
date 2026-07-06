// WebGPU-only demo: 2^18 particles whose physics run entirely in GPU compute
// shaders (TSL). Adapted from three.js `webgpu_tsl_compute_attractors_particles`
// (MIT, © three.js authors) with two changes for deterministic capture:
//   - fixed hash seeds instead of Math.random() (bit-exact frames need a
//     reproducible particle init)
//   - Inspector/GUI/TransformControls dropped; shot specs drive the uniforms
//     through showreel handles instead
import * as THREE from "three/webgpu";
import {
  float, If, PI, color, cos, instanceIndex, Loop, mix, mod, sin,
  instancedArray, Fn, uint, uniform, uniformArray, hash, vec3, vec4,
} from "three/tsl";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createShowreel, screenPointOf } from "@oneilltom/showreel/runtime";

const camera = new THREE.PerspectiveCamera(25, innerWidth / innerHeight, 0.1, 100);
camera.position.set(3, 5, 8);

const scene = new THREE.Scene();
scene.add(new THREE.AmbientLight("#ffffff", 0.5));
const directionalLight = new THREE.DirectionalLight("#ffffff", 1.5);
directionalLight.position.set(4, 2, 0);
scene.add(directionalLight);

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor("#000000");
document.body.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 0.1;
controls.maxDistance = 50;

// --- attractors ---------------------------------------------------------
const attractorsPositions = uniformArray([
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(1, 0, -0.5),
  new THREE.Vector3(0, 0.5, 1),
]);
const attractorsRotationAxes = uniformArray([
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(1, 0, -0.5).normalize(),
]);
const attractorsLength = uniform(attractorsPositions.array.length, "uint");

const attractorRefs = [];
const helpersRingGeometry = new THREE.RingGeometry(1, 1.02, 32, 1, 0, Math.PI * 1.5);
const helpersArrowGeometry = new THREE.ConeGeometry(0.1, 0.4, 12, 1, false);
const helpersMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
for (let i = 0; i < attractorsPositions.array.length; i++) {
  const reference = new THREE.Object3D();
  reference.position.copy(attractorsPositions.array[i]);
  reference.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    attractorsRotationAxes.array[i]
  );
  scene.add(reference);

  const helper = new THREE.Group();
  helper.scale.setScalar(0.325);
  reference.add(helper);
  const ring = new THREE.Mesh(helpersRingGeometry, helpersMaterial);
  ring.rotation.x = -Math.PI * 0.5;
  helper.add(ring);
  const arrow = new THREE.Mesh(helpersArrowGeometry, helpersMaterial);
  arrow.position.set(1, 0, 0.2);
  arrow.rotation.x = Math.PI * 0.5;
  helper.add(arrow);

  attractorRefs.push(reference);
}

// --- particles ----------------------------------------------------------
const count = Math.pow(2, 18);
const material = new THREE.SpriteNodeMaterial({
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

const attractorMass = uniform(Number("1e7"));
const particleGlobalMass = uniform(Number("1e4"));
const timeScale = uniform(1);
const spinningStrength = uniform(2.75);
const maxSpeed = uniform(8);
const gravityConstant = 6.67e-11;
const velocityDamping = uniform(0.1);
const scale = uniform(0.008);
const boundHalfExtent = uniform(8);
const colorA = uniform(color("#5900ff"));
const colorB = uniform(color("#ffa575"));

const positionBuffer = instancedArray(count, "vec3");
const velocityBuffer = instancedArray(count, "vec3");

const sphericalToVec3 = Fn(([phi, theta]) => {
  const sinPhiRadius = sin(phi);
  return vec3(sinPhiRadius.mul(sin(theta)), cos(phi), sinPhiRadius.mul(cos(theta)));
});

// fixed seeds (vendor example uses Math.random() here) — deterministic init
const initFn = Fn(() => {
  const position = positionBuffer.element(instanceIndex);
  const velocity = velocityBuffer.element(instanceIndex);

  const basePosition = vec3(
    hash(instanceIndex.add(uint(0x1a2b3c))),
    hash(instanceIndex.add(uint(0x4d5e6f))),
    hash(instanceIndex.add(uint(0x708192)))
  )
    .sub(0.5)
    .mul(vec3(5, 0.2, 5));
  position.assign(basePosition);

  const phi = hash(instanceIndex.add(uint(0xa3b4c5))).mul(PI).mul(2);
  const theta = hash(instanceIndex.add(uint(0xd6e7f8))).mul(PI);
  velocity.assign(sphericalToVec3(phi, theta).mul(0.05));
});
const initCompute = initFn().compute(count);

const particleMassMultiplier = hash(instanceIndex.add(uint(0x09182b)))
  .remap(0.25, 1)
  .toVar();
const particleMass = particleMassMultiplier.mul(particleGlobalMass).toVar();

const update = Fn(() => {
  const delta = float(1 / 60).mul(timeScale).toVar(); // fixed delta: consistent result
  const position = positionBuffer.element(instanceIndex);
  const velocity = velocityBuffer.element(instanceIndex);

  const force = vec3(0).toVar();
  Loop(attractorsLength, ({ i }) => {
    const attractorPosition = attractorsPositions.element(i);
    const attractorRotationAxis = attractorsRotationAxes.element(i);
    const toAttractor = attractorPosition.sub(position);
    const distance = toAttractor.length();
    const direction = toAttractor.normalize();

    const gravityStrength = attractorMass
      .mul(particleMass)
      .mul(gravityConstant)
      .div(distance.pow(2))
      .toVar();
    force.addAssign(direction.mul(gravityStrength));

    const spinningForce = attractorRotationAxis.mul(gravityStrength).mul(spinningStrength);
    force.addAssign(spinningForce.cross(toAttractor));
  });

  velocity.addAssign(force.mul(delta));
  const speed = velocity.length();
  If(speed.greaterThan(maxSpeed), () => {
    velocity.assign(velocity.normalize().mul(maxSpeed));
  });
  velocity.mulAssign(velocityDamping.oneMinus());

  position.addAssign(velocity.mul(delta));

  const halfHalfExtent = boundHalfExtent.div(2).toVar();
  position.assign(mod(position.add(halfHalfExtent), boundHalfExtent).sub(halfHalfExtent));
});
const updateCompute = update().compute(count).setName("Update Particles");

material.positionNode = positionBuffer.toAttribute();
material.colorNode = Fn(() => {
  const velocity = velocityBuffer.toAttribute();
  const colorMix = velocity.length().div(maxSpeed).smoothstep(0, 0.5);
  return vec4(mix(colorA, colorB, colorMix), 1);
})();
material.scaleNode = particleMassMultiplier.mul(scale);

const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count);
scene.add(mesh);

// --- showreel runtime: targets + handles --------------------------------
const sr = createShowreel();
attractorRefs.forEach((ref, i) => {
  sr.target(`attractor:${i}`, () => screenPointOf(ref, camera, renderer.domElement));
});
sr.handle("spinningStrength", (v) => (spinningStrength.value = v));
sr.handle("timeScale", (v) => (timeScale.value = v));
sr.handle("colors", (a, b) => {
  colorA.value.set(a);
  colorB.value.set(b);
});

// --- loop ---------------------------------------------------------------
await renderer.init();
renderer.compute(initCompute);
await renderer.renderAsync(scene, camera);
document.body.dataset.ready = "1"; // set OUTSIDE rAF (capture clock gates rAF)

function frame() {
  requestAnimationFrame(frame);
  controls.update();
  renderer.compute(updateCompute);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
