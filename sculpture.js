import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const NODE_IDS = [
  "Node_00_Center",
  "Node_01_Top",
  "Node_02_TopRight",
  "Node_03_BottomRight",
  "Node_04_Bottom",
  "Node_05_BottomLeft",
  "Node_06_TopLeft",
];

// Exact 15 EXO-NODUS optical beams matching blender/build_exo_nodus.py
const BEAM_LINKS = [
  ["Beam_R00", 0, 1, 0.00],
  ["Beam_R01", 0, 2, 0.08],
  ["Beam_R02", 0, 3, 0.16],
  ["Beam_R03", 0, 4, 0.24],
  ["Beam_R04", 0, 5, 0.32],
  ["Beam_R05", 0, 6, 0.40],
  ["Beam_P00", 1, 2, 0.48],
  ["Beam_P01", 2, 3, 0.56],
  ["Beam_P02", 3, 4, 0.64],
  ["Beam_P03", 4, 5, 0.72],
  ["Beam_P04", 5, 6, 0.80],
  ["Beam_P05", 6, 1, 0.88],
  ["Beam_C00", 6, 2, 0.52],
  ["Beam_C01", 1, 5, 0.68],
  ["Beam_C02", 1, 3, 0.76],
];

const UP_Y = new THREE.Vector3(0, 1, 0);

function buildStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060a10);

  const panels = [
    { pos: [0, 7, 5], scale: [12, 3, 1], color: 0xffffff, intensity: 4.2 },
    { pos: [-8, 2, 4], scale: [3, 9, 1], color: 0xe6f2ff, intensity: 2.8 },
    { pos: [8, 1.5, 4], scale: [3, 8, 1], color: 0xd8f4ff, intensity: 2.4 },
    { pos: [0, -6, 3], scale: [10, 3, 1], color: 0x0ed4ff, intensity: 1.5 },
    { pos: [0, 1, -8], scale: [10, 6, 1], color: 0x0bb8e6, intensity: 2.2 },
  ];

  const geo = new THREE.PlaneGeometry(1, 1);
  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.color).multiplyScalar(p.intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...p.pos);
    mesh.scale.set(...p.scale);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  }

  const target = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  geo.dispose();
  return target;
}

export async function createExoNodusSculpture(canvas, glbUrl = "./assets/exo_nodus.glb") {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;

  const scene = new THREE.Scene();
  const envRT = buildStudioEnvironment(renderer);
  scene.environment = envRT.texture;

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 0.12, 10.6);

  // Studio lights matching Blender .blend intent
  const keyLight = new THREE.DirectionalLight(0xf6f9ff, 2.2);
  keyLight.position.set(0.5, 4.5, 5.2);
  scene.add(keyLight);

  const rimLeft = new THREE.DirectionalLight(0xd9f0ff, 1.2);
  rimLeft.position.set(-5.0, 1.5, 3.0);
  scene.add(rimLeft);

  const cyanGlow = new THREE.PointLight(0x1ce8ff, 6.5, 11.0, 1.6);
  cyanGlow.position.set(0, 0.55, -0.45);
  scene.add(cyanGlow);

  // Assembly root for visitor orientation + scroll offset separation
  const assembly = new THREE.Group();
  scene.add(assembly);

  // Fetch GLB bytes so we also report exact payload size
  const resp = await fetch(glbUrl);
  if (!resp.ok) throw new Error(`No se pudo cargar ${glbUrl} (HTTP ${resp.status})`);
  const buf = await resp.arrayBuffer();
  const glbBytes = buf.byteLength;

  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buf, "./assets/");
  const root = gltf.scene;
  assembly.add(root);

  // Index parts by stable Blender object IDs
  const byName = new Map();
  let totalTriangles = 0;
  root.traverse((obj) => {
    if (obj.name) byName.set(obj.name, obj);
    if (obj.isMesh) {
      const geo = obj.geometry;
      if (geo.index) totalTriangles += geo.index.count / 3;
      else if (geo.attributes.position) totalTriangles += geo.attributes.position.count / 3;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.name && m.name.includes("Titanium")) {
          m.envMapIntensity = 1.45;
          m.roughness = Math.min(m.roughness ?? 0.22, 0.24);
          m.metalness = Math.max(m.metalness ?? 0.94, 0.92);
        } else if (m.name && m.name.includes("Subtitle")) {
          m.envMapIntensity = 1.3;
        }
      }
    }
  });

  // Collect 7 nodes with immutable rest poses + spring state
  const nodes = NODE_IDS.map((id, idx) => {
    const obj = byName.get(id);
    if (!obj) throw new Error(`Falta el nodo esperado en GLB: ${id}`);
    const restPos = obj.position.clone();
    const emblemCenter = new THREE.Vector3(0, 0.58, 0);
    const radial = restPos.clone().sub(emblemCenter);
    if (radial.lengthSq() < 1e-4) radial.set(0, 0, 1);
    else radial.normalize();
    return {
      id,
      idx,
      obj,
      restPos,
      radial,
      offset: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      target: new THREE.Vector3(),
      hoverEnergy: 0,
    };
  });

  // Collect 15 beams with independent cloned emissive materials for per-beam pulse & hover
  const beams = BEAM_LINKS.map(([id, aIdx, bIdx, phase]) => {
    const obj = byName.get(id);
    if (!obj) throw new Error(`Falta el haz esperado en GLB: ${id}`);
    const restPos = obj.position.clone();
    const restQuat = obj.quaternion.clone();
    const restLen = nodes[aIdx].restPos.distanceTo(nodes[bIdx].restPos);
    const isChord = id.startsWith("Beam_C");
    const mat = obj.material.clone();
    mat.color = new THREE.Color(0x28eeff);
    mat.emissive = new THREE.Color(0x14d8ff);
    mat.emissiveIntensity = isChord ? 1.7 : 2.3;
    mat.roughness = 0.15;
    mat.metalness = 0.05;
    obj.material = mat;
    return {
      id,
      aIdx,
      bIdx,
      phase,
      isChord,
      obj,
      mat,
      restPos,
      restQuat,
      restLen,
      zBias: restPos.z - nodes[aIdx].restPos.z,
    };
  });

  const wordmark = byName.get("Text_ExoNodus") || null;
  const subtitle = byName.get("Text_Subtitle") || null;
  const wordmarkRestY = wordmark ? wordmark.position.y : -1.52;
  const subtitleRestY = subtitle ? subtitle.position.y : -2.02;

  // Interactive & spring state
  const state = {
    expanded: false,
    paused: false,
    hoveredNode: -1,
    scrollProgress: 0,
    // Visitor orientation preserved independently of scroll
    userYaw: 0,
    userPitch: 0,
    velYaw: 0,
    velPitch: 0,
    dragging: false,
    time: 0,
    accum: 0,
    lastFrameMs: 0,
    fps: 60,
  };

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2(99, 99);
  const invAssembly = new THREE.Matrix4();
  const localRayOrigin = new THREE.Vector3();
  const localRayDir = new THREE.Vector3();
  const tmpVec = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const FIXED_DT = 1 / 120;

  function updateHover(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointerNdc, camera);
    assembly.updateMatrixWorld();
    invAssembly.copy(assembly.matrixWorld).invert();

    // Transform pointer ray into assembly-local coordinates (per blender-to-web SKILL.md)
    localRayOrigin.copy(raycaster.ray.origin).applyMatrix4(invAssembly);
    localRayDir.copy(raycaster.ray.direction).transformDirection(invAssembly).normalize();

    let bestIdx = -1;
    let bestDist = 0.44;
    for (const n of nodes) {
      tmpVec.copy(n.obj.position).sub(localRayOrigin);
      const proj = tmpVec.dot(localRayDir);
      if (proj < 0) continue;
      const distSq = tmpVec.lengthSq() - proj * proj;
      const dist = Math.sqrt(Math.max(0, distSq));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = n.idx;
      }
    }
    state.hoveredNode = bestIdx;
  }

  function clearHover() {
    state.hoveredNode = -1;
  }

  function stepPhysics(dt) {
    const scrollScatter = Math.sin(Math.min(1, Math.max(0, state.scrollProgress)) * Math.PI) * 0.42;
    const expandAmount = (state.expanded ? 0.85 : 0) + scrollScatter;

    const stiffness = 135.0;
    const damping = 15.5;

    for (const n of nodes) {
      const isHovered = state.hoveredNode === n.idx;
      n.hoverEnergy += ((isHovered ? 1 : 0) - n.hoverEnergy) * Math.min(1, dt * 12);

      n.target.set(0, 0, 0);
      if (expandAmount > 0.001) {
        if (n.idx === 0) {
          n.target.set(0, 0, expandAmount * 0.55);
        } else {
          n.target.copy(n.radial).multiplyScalar(expandAmount * 0.62);
          n.target.z += (n.idx % 2 === 0 ? 1 : -1) * expandAmount * 0.28;
        }
      }
      if (n.hoverEnergy > 0.001) {
        n.target.z += n.hoverEnergy * 0.28;
        if (n.idx !== 0) {
          n.target.x += n.radial.x * n.hoverEnergy * 0.14;
          n.target.y += n.radial.y * n.hoverEnergy * 0.14;
        }
      }

      // Bounded damped spring integration
      tmpVec.copy(n.target).sub(n.offset).multiplyScalar(stiffness);
      n.vel.addScaledVector(tmpVec, dt);
      n.vel.multiplyScalar(Math.exp(-damping * dt));
      n.offset.addScaledVector(n.vel, dt);
      if (n.offset.length() > 1.35) n.offset.setLength(1.35);

      n.obj.position.copy(n.restPos).add(n.offset);
    }

    // Re-couple all 15 optical cyan beams to moving nodes + traveling idle pulse
    const interactionDamp = state.dragging || state.hoveredNode >= 0 ? 0.55 : 1.0;
    const pulsePhase = (state.time / 6.0) % 1.0;

    for (const b of beams) {
      const pa = nodes[b.aIdx].obj.position;
      const pb = nodes[b.bIdx].obj.position;
      tmpMid.copy(pa).add(pb).multiplyScalar(0.5);
      tmpMid.z += b.zBias;
      tmpDir.copy(pb).sub(pa);
      const len = Math.max(0.001, tmpDir.length());
      tmpDir.divideScalar(len);
      tmpQuat.setFromUnitVectors(UP_Y, tmpDir);

      b.obj.position.copy(tmpMid);
      b.obj.quaternion.copy(tmpQuat);
      b.obj.scale.set(1, len / b.restLen, 1);

      // Periodic optical light wave + hover highlight
      let dPhase = Math.abs(pulsePhase - b.phase);
      if (dPhase > 0.5) dPhase = 1.0 - dPhase;
      const wave = Math.exp(-(dPhase * dPhase) / 0.012) * 2.2 * interactionDamp;
      const hoverBoost =
        state.hoveredNode === b.aIdx || state.hoveredNode === b.bIdx ? 2.4 : 0.0;
      const chordScrollBoost =
        b.isChord && state.scrollProgress > 0.45 && state.scrollProgress < 0.85 ? 1.4 : 0.0;
      b.mat.emissiveIntensity = (b.isChord ? 1.55 : 2.15) + wave + hoverBoost + chordScrollBoost;
    }

    if (wordmark) {
      wordmark.position.y = wordmarkRestY - expandAmount * 0.22;
    }
    if (subtitle) {
      subtitle.position.y = subtitleRestY - expandAmount * 0.26;
    }

    // Visitor inertia (separate from scroll turn!)
    if (!state.dragging) {
      state.userYaw += state.velYaw * dt;
      state.userPitch += state.velPitch * dt;
      const decay = Math.exp(-5.5 * dt);
      state.velYaw *= decay;
      state.velPitch *= decay;
    }
    state.userPitch = Math.max(-0.65, Math.min(0.65, state.userPitch));

    const idleBreathYaw = Math.sin(state.time * 0.45) * 0.06;
    const scrollYaw = Math.sin(state.scrollProgress * Math.PI * 2.0) * 0.24;
    assembly.rotation.y = state.userYaw + scrollYaw + idleBreathYaw;
    assembly.rotation.x = state.userPitch + Math.cos(state.time * 0.35) * 0.025;

    cyanGlow.intensity = 6.0 + Math.sin(state.time * 1.4) * 1.1;
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w < 720 ? 13.4 : 10.6;
    assembly.position.x = w >= 1120 ? 0.55 : 0.0;
    camera.updateProjectionMatrix();
  }

  function renderFrame(rawDt) {
    const t0 = performance.now();
    const dt = Math.min(rawDt, 0.05);
    if (!state.paused) {
      state.time += dt;
      state.accum += dt;
      while (state.accum >= FIXED_DT) {
        stepPhysics(FIXED_DT);
        state.accum -= FIXED_DT;
      }
    }
    renderer.render(scene, camera);
    const ms = performance.now() - t0;
    state.lastFrameMs = state.lastFrameMs * 0.85 + ms * 0.15;
    if (rawDt > 0.001) {
      state.fps = state.fps * 0.9 + Math.min(120, 1 / rawDt) * 0.1;
    }
  }

  function getMetrics() {
    const gl = renderer.getContext();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return {
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles || Math.round(totalTriangles),
      glbPayload: `${(glbBytes / 1024).toFixed(1)} KB`,
      fps: `${state.fps.toFixed(1)} fps`,
      frameTime: `${state.lastFrameMs.toFixed(2)} ms`,
      nodes: `${nodes.length} nodos / ${beams.length} haces`,
      gpu: String(gpu).slice(0, 34),
    };
  }

  function resetView() {
    state.userYaw = 0;
    state.userPitch = 0;
    state.velYaw = 0;
    state.velPitch = 0;
    state.expanded = false;
  }

  function dispose() {
    envRT.dispose();
    renderer.dispose();
  }

  resize();
  stepPhysics(FIXED_DT);
  renderer.render(scene, camera);

  return {
    state,
    resize,
    renderFrame,
    updateHover,
    clearHover,
    resetView,
    getMetrics,
    dispose,
  };
}
