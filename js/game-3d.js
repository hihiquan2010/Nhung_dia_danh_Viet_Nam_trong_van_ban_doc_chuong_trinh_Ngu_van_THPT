import * as THREE from "https://esm.sh/three@0.170.0";

const WHITE = 0xf4f0e2;

function material(color, roughness = 0.78, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addBox(scene, size, position, surface, castShadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), surface);
  mesh.position.set(...position);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addSphere(scene, radius, position, surface, segments = 20) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, segments, Math.max(12, segments - 4)),
    surface,
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

function addCylinder(scene, radius, height, position, surface, segments = 16) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, segments),
    surface,
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function addSegment(scene, start, end, radius, surface) {
  const from = new THREE.Vector3(...start);
  const to = new THREE.Vector3(...end);
  const direction = new THREE.Vector3().subVectors(to, from);
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, direction.length(), 12),
    surface,
  );
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize(),
  );
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

function addFloor(scene, color, size = 40) {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    material(color),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.08;
  floor.receiveShadow = true;
  scene.add(floor);
}

function addLabel(scene, text, width = 1.45, height = 0.34) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  context.fillStyle = "#18362f";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#f4e4bc";
  context.font = "700 48px Arial, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(String(text).slice(0, 40), canvas.width / 2, canvas.height / 2, 480);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  scene.add(label);
  return label;
}

function addStadium(scene) {
  const seatColors = [0x788b6b, 0xb5a375, 0x9a6d55, 0x5f8177];
  for (let row = 0; row < 5; row += 1) {
    for (let seat = 0; seat < 18; seat += 1) {
      const x = -9 + seat * 1.05;
      const z = -4 - row * 0.78;
      const color = seatColors[(seat + row * 3) % seatColors.length];
      addBox(
        scene,
        [0.83, 0.28 + row * 0.04, 0.58],
        [x, 0.42 + row * 0.25, z],
        material(color),
        false,
      );
    }
  }
}

function addGoal(scene) {
  const postMaterial = material(WHITE, 0.35, 0.12);
  for (const x of [-3.6, 3.6]) {
    addCylinder(scene, 0.09, 3.2, [x, 1.6, -7], postMaterial);
  }
  addCylinder(scene, 0.09, 7.2, [0, 3.16, -7], postMaterial);
  for (let x = -3.4; x <= 3.4; x += 0.42) {
    addSegment(scene, [x, 0.08, -6.9], [x, 3.05, -6.9], 0.009, postMaterial);
  }
  for (let y = 0.2; y <= 3; y += 0.38) {
    addSegment(scene, [-3.5, y, -6.9], [3.5, y, -6.9], 0.009, postMaterial);
  }
  for (const x of [-3.58, 3.58]) {
    addSegment(scene, [x, 0.08, -6.9], [x, 0.08, -4.8], 0.04, postMaterial);
    addSegment(scene, [x, 3.1, -6.9], [x, 3.1, -4.8], 0.04, postMaterial);
  }
  addSegment(scene, [-3.58, 3.12, -6.9], [3.58, 3.12, -6.9], 0.04, postMaterial);
}

function addGoalkeeper(scene) {
  const player = new THREE.Group();
  player.position.set(0, 0.05, -6.45);
  scene.add(player);

  const jersey = material(0xd58c42, 0.64);
  const skin = material(0xc99370, 0.72);
  const shorts = material(0x394b59, 0.8);
  addBox(player, [0.62, 0.84, 0.34], [0, 1.38, 0], jersey);
  addSphere(player, 0.25, [0, 2.02, 0], skin, 16);
  addSegment(player, [-0.28, 1.68, 0], [-0.8, 1.28, -0.04], 0.105, jersey);
  addSegment(player, [0.28, 1.68, 0], [0.8, 1.28, -0.04], 0.105, jersey);
  addSphere(player, 0.15, [-0.82, 1.25, -0.04], material(0xe4ddc4));
  addSphere(player, 0.15, [0.82, 1.25, -0.04], material(0xe4ddc4));
  addBox(player, [0.66, 0.32, 0.38], [0, 0.8, 0], shorts);
  addSegment(player, [-0.18, 0.7, 0], [-0.32, 0.14, 0.02], 0.12, shorts);
  addSegment(player, [0.18, 0.7, 0], [0.32, 0.14, 0.02], 0.12, shorts);
  return player;
}

function addTableTennisCourt(scene) {
  addFloor(scene, 0x304f55);
  const floor = addBox(scene, [15, 0.08, 12], [0, -0.03, -1], material(0x2d4550));
  floor.receiveShadow = true;
  addBox(scene, [6.8, 0.2, 3.6], [0, 1.15, -1], material(0x236e68, 0.45));

  const tableLegs = material(0x41494b, 0.55, 0.2);
  for (const x of [-2.7, 2.7]) {
    for (const z of [-2.2, 0.2]) {
      addBox(scene, [0.12, 1.05, 0.12], [x, 0.56, z], tableLegs);
    }
  }
  const net = material(0xe7e9d8, 0.8);
  addBox(scene, [6.9, 0.43, 0.055], [0, 1.48, -1], net, false);
  addBox(scene, [0.025, 0.018, 3.55], [0, 1.26, -1], material(WHITE), false);
}

function addPaddle(scene, x, z, color, flip = false) {
  const group = new THREE.Group();
  group.position.set(x, 1.55, z);
  scene.add(group);
  const face = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.1, 28),
    material(color, 0.42),
  );
  face.rotation.x = Math.PI / 2;
  group.add(face);
  const handle = addBox(group, [0.16, 0.64, 0.14], [0, -0.48, 0], material(0x9d704d));
  handle.rotation.z = flip ? -0.18 : 0.18;
  return group;
}

function addBasketballCourt(scene) {
  addFloor(scene, 0x6a462e, 32);
  addBox(scene, [17, 0.1, 18], [0, -0.03, 1], material(0xb77b4a, 0.58));
  const lines = material(0xeed4a7);
  addBox(scene, [0.055, 0.025, 15], [0, 0.04, 1], lines, false);
  addBox(scene, [15, 0.025, 0.055], [0, 0.04, 2.8], lines, false);
  addBox(scene, [15, 0.025, 0.055], [0, 0.04, -5.4], lines, false);
  for (let index = 0; index < 4; index += 1) {
    const x = -5.1 + index * 3.4;
    const board = material(0xe7e2d4, 0.34);
    const frame = material(0xc27b43, 0.4, 0.16);
    addBox(scene, [1.32, 0.92, 0.12], [x, 4.1, -6.2], board);
    addBox(scene, [0.82, 0.035, 0.04], [x, 3.92, -6.11], frame, false);
    addBox(scene, [0.035, 0.56, 0.04], [x, 4.18, -6.11], frame, false);
    addCylinder(scene, 0.06, 3.1, [x, 1.58, -6.45], frame);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.045, 8, 28),
      frame,
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, 3.48, -5.72);
    scene.add(rim);
    for (let strand = -2; strand <= 2; strand += 1) {
      addSegment(
        scene,
        [x + strand * 0.13, 3.43, -5.72],
        [x + strand * 0.075, 2.97, -5.72],
        0.012,
        material(WHITE),
      );
    }
  }
}

function buildWorld(scene, mode, landmarkData = []) {
  const skyColors = {
    world: 0xc8ddd2,
    football: 0xb4d0d5,
    "table-tennis": 0xc3d1d1,
    basketball: 0xc9d2d3,
    "wood-stack": 0xe2d2b6,
  };
  scene.background = new THREE.Color(skyColors[mode]);
  scene.fog = new THREE.Fog(skyColors[mode], 19, 42);
  scene.add(new THREE.HemisphereLight(0xfff3dd, 0x46534d, 2.1));
  const sun = new THREE.DirectionalLight(0xffe6bd, 3.2);
  sun.position.set(-5, 11, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  scene.add(sun);

  if (mode === "world") {
    scene.background = new THREE.Color(0xc9dcd5);
    scene.fog = new THREE.Fog(0xc9dcd5, 28, 78);
    addFloor(scene, 0x6f8f62, 70);

    addBox(scene, [42, 0.12, 3.4], [0, 0.03, 2], material(0xd1bd87), false);
    addBox(scene, [3.4, 0.12, 42], [0, 0.03, 0], material(0xd1bd87), false);
    addBox(scene, [14, 0.05, 24], [-15, 0.035, -12], material(0x7f9c66), false);
    addBox(scene, [16, 0.05, 20], [16, 0.035, 12], material(0x849e70), false);

    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(8.5, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x70aeb0,
        roughness: 0.16,
        metalness: 0.08,
        transparent: true,
        opacity: 0.86,
      }),
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(15, 0.09, -14);
    lake.receiveShadow = true;
    scene.add(lake);

    for (const [x, z, scale] of [[-25,-25,1.4],[24,-25,1.7],[28,20,1.5],[-26,24,1.8]]) {
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(8 * scale, 24, 16),
        material(0x6e8957, 0.92),
      );
      hill.scale.y = 0.34;
      hill.position.set(x, 1.2, z);
      hill.receiveShadow = true;
      scene.add(hill);
    }

    const worldLandmarks = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    landmarkData.slice(0, 88).forEach((landmark, index) => {
      const normalized = landmarkData.length > 1
        ? (index + 0.5) / landmarkData.length
        : 0.5;
      const radius = 9 + 47 * Math.sqrt(normalized);
      const angle = index * goldenAngle;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const marker = addCylinder(
        scene,
        0.92,
        2.35,
        [x, 1.18, z],
        material(index % 3 === 0 ? 0x4f7566 : index % 3 === 1 ? 0x9a7348 : 0x657d96),
        16,
      );
      marker.userData.landmark = landmark;
      marker.userData.worldLandmark = true;
      marker.userData.baseName = landmark.name;
      const top = addCylinder(
        scene,
        1.38,
        0.28,
        [x, 2.54, z],
        material(index % 2 ? 0xd1bd87 : 0xe6d6a7),
        20,
      );
      top.userData.landmark = landmark;
      top.userData.worldLandmark = true;
      const label = addLabel(scene, landmark.name, 3.4, 0.58);
      label.position.set(x, 3.58, z);
      label.userData.landmark = landmark;
      label.userData.worldLandmark = true;
      worldLandmarks.push(marker, top, label);
    });

    for (let index = 0; index < 34; index += 1) {
      const angle = (index / 34) * Math.PI * 2;
      const radius = 20 + (index % 5) * 2.8;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      addCylinder(scene, 0.16, 2.8, [x, 1.4, z], material(0x70543a));
      addSphere(scene, 1.05, [x, 3.18, z], material(index % 3 === 0 ? 0x6f9857 : 0x4e7a4d), 12);
    }

    const character = new THREE.Group();
    character.position.set(0, 0.05, 8);
    scene.add(character);
    addBox(character, [0.78, 1.12, 0.46], [0, 1.42, 0], material(0x5a8069));
    addCylinder(character, 0.28, 0.18, [0, 2.18, 0], material(0x3f5c49), 16);
    addSphere(character, 0.26, [0, 2.02, 0], material(0xb98a67), 18);
    addSegment(character, [-0.36, 1.68, 0], [-0.62, 0.92, 0.02], 0.09, material(0x5a8069));
    addSegment(character, [0.36, 1.68, 0], [0.62, 0.92, 0.02], 0.09, material(0x5a8069));
    addSegment(character, [-0.22, 0.84, 0], [-0.28, 0.12, 0.08], 0.12, material(0x34474a));
    addSegment(character, [0.22, 0.84, 0], [0.28, 0.12, 0.08], 0.12, material(0x34474a));
    addBox(character, [0.22, 0.28, 0.08], [-0.42, 1.18, 0.3], material(0xd5b66b), false);
    return { character, worldLandmarks };
  }

  if (mode === "football") {
    addFloor(scene, 0x477149, 38);
    for (let stripe = -8; stripe < 8; stripe += 2) {
      addBox(
        scene,
        [1.8, 0.012, 28],
        [stripe, 0, -1],
        material(stripe % 4 === 0 ? 0x4d784f : 0x456d48),
        false,
      );
    }
    const fieldMark = material(0xd8dec9, 0.9);
    addBox(scene, [0.035, 0.02, 27], [0, 0.012, -1], fieldMark, false);
    addBox(scene, [18, 0.02, 0.035], [0, 0.012, -1], fieldMark, false);
    addStadium(scene);
    addGoal(scene);
    return {
      goalkeeper: addGoalkeeper(scene),
      ball: addSphere(scene, 0.3, [0, 0.28, 5], material(WHITE, 0.32)),
    };
  }

  if (mode === "table-tennis") {
    addTableTennisCourt(scene);
    const ball = addSphere(scene, 0.16, [0, 2.4, 2], material(0xf5c957, 0.32));
    const leftPaddle = addPaddle(scene, -3.1, 1.7, 0xb64c3c);
    const rightPaddle = addPaddle(scene, 3.1, -3.6, 0x435f9b, true);
    return { ball, leftPaddle, rightPaddle };
  }

  if (mode === "basketball") {
    addBasketballCourt(scene);
    return { ball: addSphere(scene, 0.38, [0, 0.45, 7], material(0xd56d32, 0.48)) };
  }

  addFloor(scene, 0x88714e, 30);
  addBox(scene, [10, 0.38, 7], [0, 0.05, 0], material(0x7d6040));
  return { stackBlocks: [], movingBlock: null };
}

export function createImmersiveScene({ container, mode, getState }) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  const cameraSettings = {
    world: { position: [0, 8.5, 18], target: [0, 1.2, 4] },
    football: { position: [0, 5.2, 13], target: [0, 1.6, -2.7] },
    "table-tennis": { position: [0, 6.4, 11], target: [0, 1.3, -1] },
    basketball: { position: [0, 8.2, 15], target: [0, 2.5, -2.1] },
    "wood-stack": { position: [0, 7.2, 12], target: [0, 2.5, 0] },
  }[mode];
  camera.position.set(...cameraSettings.position);
  const cameraTarget = new THREE.Vector3(...cameraSettings.target);
  camera.lookAt(cameraTarget);

  const objects = buildWorld(scene, mode, getState().landmarks || []);
  const initialBallPosition = objects.ball?.position.clone();
  const stackedBlocks = [];
  let action = null;
  let stackMissStartedAt = 0;
  let animationFrame = 0;
  let disposed = false;
  let pointerX = 0;
  let pointerY = 0;
  const movementKeys = new Set();
  let lastWorldLocation = "";
  let cameraYaw = Math.PI;
  let cameraPitch = 0.42;
  let dragStart = null;

  function resize() {
    if (disposed) return;
    const { width, height } = container.getBoundingClientRect();
    if (width <= 0 || height <= 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  function drawWoodStack(state) {
    const blocks = state.tower?.blocks || [];
    while (stackedBlocks.length < blocks.length) {
      const block = blocks[stackedBlocks.length];
      const width = Math.max(0.3, (block.width / 100) * 8);
      const mesh = addBox(
        scene,
        [width, 0.7, 1.08],
        [0, 0.5 + stackedBlocks.length * 0.72, 0],
        material(0xa97949),
      );
      const label = addLabel(scene, block.name, Math.min(2.4, width * 0.9), 0.27);
      label.position.z = 0.55;
      stackedBlocks.push({ mesh, label, width });
    }

    blocks.forEach((block, index) => {
      const view = stackedBlocks[index];
      const width = Math.max(0.3, (block.width / 100) * 8);
      view.mesh.scale.x = width / view.width;
      view.mesh.position.x = ((block.left + block.width / 2) / 100 - 0.5) * 8;
      view.label.position.set(view.mesh.position.x, view.mesh.position.y, 0.56);
    });

    if (!objects.movingBlock) {
      objects.movingBlock = addBox(
        scene,
        [1, 0.7, 1.08],
        [0, 2.1, 0],
        material(0xd2a568),
      );
      objects.movingLabel = addLabel(scene, "", 1.3, 0.27);
    }
    const movingWidth = Math.max(0.3, (state.tower?.width || 64) / 100 * 8);
    objects.movingBlock.scale.x = movingWidth;
    objects.movingBlock.position.x =
      ((state.movingBlockLeft + (state.tower?.width || 64) / 2) / 100 - 0.5) * 8;
    objects.movingBlock.userData.stackBaseY = 2.1 + blocks.length * 0.72;
    objects.movingBlock.position.y = objects.movingBlock.userData.stackBaseY;
    objects.movingLabel.position.set(
      objects.movingBlock.position.x,
      objects.movingBlock.position.y,
      0.56,
    );
    const name = state.question?.correctPlace?.name || "";
    if (objects.movingLabel.userData.text !== name) {
      objects.movingLabel.userData.text = name;
      updateLabel(objects.movingLabel, name);
    }
  }

  function renderFrame(time) {
    if (disposed) return;
    const state = getState();
    const elapsed = time * 0.001;

    if (mode === "world" && objects.character) {
      let moveX = 0;
      let moveZ = 0;
      if (movementKeys.has("w") || movementKeys.has("arrowup")) {
        moveX -= Math.sin(cameraYaw);
        moveZ -= Math.cos(cameraYaw);
      }
      if (movementKeys.has("s") || movementKeys.has("arrowdown")) {
        moveX += Math.sin(cameraYaw);
        moveZ += Math.cos(cameraYaw);
      }
      if (movementKeys.has("a") || movementKeys.has("arrowleft")) {
        moveX -= Math.cos(cameraYaw);
        moveZ += Math.sin(cameraYaw);
      }
      if (movementKeys.has("d") || movementKeys.has("arrowright")) {
        moveX += Math.cos(cameraYaw);
        moveZ -= Math.sin(cameraYaw);
      }
      if (moveX !== 0 || moveZ !== 0) {
        const length = Math.hypot(moveX, moveZ);
        moveX /= length;
        moveZ /= length;
        objects.character.position.x = THREE.MathUtils.clamp(
          objects.character.position.x + moveX * 0.09,
          -54,
          54,
        );
        objects.character.position.z = THREE.MathUtils.clamp(
          objects.character.position.z + moveZ * 0.09,
          -54,
          54,
        );
        objects.character.rotation.y = Math.atan2(moveX, moveZ);
      }

      if (state.character === "character-explorer") {
        objects.character.children[0].material.color.setHex(0x4b7e82);
      } else if (state.character === "character-poet") {
        objects.character.children[0].material.color.setHex(0x9a6c85);
      } else {
        objects.character.children[0].material.color.setHex(0x5a8069);
      }

      const orbitDistance = 13;
      const orbitHeight = 5.8 + cameraPitch * 7;
      const desiredCameraX =
        objects.character.position.x - Math.sin(cameraYaw) * orbitDistance;
      const desiredCameraZ =
        objects.character.position.z - Math.cos(cameraYaw) * orbitDistance;
      camera.position.x += (desiredCameraX - camera.position.x) * 0.12;
      camera.position.y += (orbitHeight - camera.position.y) * 0.12;
      camera.position.z += (desiredCameraZ - camera.position.z) * 0.12;
      cameraTarget.set(
        objects.character.position.x,
        1.2,
        objects.character.position.z,
      );

      const uniqueWorldLandmarks = new Map();
      for (const object of objects.worldLandmarks || []) {
        if (object.userData?.landmark) {
          uniqueWorldLandmarks.set(object.userData.landmark.name, object);
        }
      }
      let nearestName = "Cổng văn học";
      let nearestDistance = 8;
      uniqueWorldLandmarks.forEach((object, name) => {
        const distance = Math.hypot(
          objects.character.position.x - object.position.x,
          objects.character.position.z - object.position.z,
        );
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestName = name;
        }
      });
      if (nearestName !== lastWorldLocation) {
        lastWorldLocation = nearestName;
        window.dispatchEvent(
          new CustomEvent("literary-world-location", { detail: { name: nearestName } }),
        );
      }
    }

    if (mode === "football" && objects.goalkeeper) {
      objects.goalkeeper.position.x = Math.sin(elapsed * 1.5) * 0.9;
      objects.goalkeeper.rotation.z = Math.sin(elapsed * 1.15) * 0.05;
    }

    if (mode === "table-tennis") {
      const phase = (elapsed % 5.2) / 5.2;
      objects.ball.position.set(
        -3.8 + phase * 7.6,
        2.1 + Math.sin(phase * Math.PI) * 1.25,
        1.4 - phase * 4.8,
      );
      objects.ball.rotation.x += 0.08;
      objects.ball.rotation.z += 0.035;
      objects.leftPaddle.rotation.y = Math.sin(elapsed * 2.3) * 0.11;
      objects.rightPaddle.rotation.y = Math.sin(elapsed * 1.7 + 1) * 0.1;
    }

    if (mode === "wood-stack") drawWoodStack(state);
    if (mode === "wood-stack" && stackMissStartedAt && objects.movingBlock) {
      const fallProgress = Math.min((time - stackMissStartedAt) / 650, 1);
      objects.movingBlock.position.y =
        objects.movingBlock.userData.stackBaseY - fallProgress * 2.3;
      objects.movingBlock.rotation.z = fallProgress * 0.8;
    } else if (mode === "wood-stack" && objects.movingBlock) {
      objects.movingBlock.rotation.z = 0;
    }

    if (objects.ball && action) {
      const progress = Math.min((time - action.startedAt) / action.duration, 1);
      const eased = 1 - (1 - progress) ** 2;
      objects.ball.position.lerpVectors(action.from, action.to, eased);
      objects.ball.position.y += Math.sin(progress * Math.PI) * action.arc;
      objects.ball.rotation.x += 0.12;
      objects.ball.rotation.z += 0.08;
      if (progress >= 1) {
        action = null;
        if (initialBallPosition) objects.ball.position.copy(initialBallPosition);
      }
    }

    if (mode !== "world") {
      camera.position.x += (pointerX * 0.55 - camera.position.x) * 0.035;
      camera.position.y +=
        (cameraSettings.position[1] + pointerY * 0.2 - camera.position.y) * 0.035;
    }
    camera.lookAt(cameraTarget);
    renderer.render(scene, camera);
    animationFrame = window.requestAnimationFrame(renderFrame);
  }

  function updateLabel(label, text) {
    const texture = label.material.map;
    const context = texture.image.getContext("2d");
    context.clearRect(0, 0, 512, 128);
    context.fillStyle = "#18362f";
    context.fillRect(0, 0, 512, 128);
    context.fillStyle = "#f4e4bc";
    context.font = "700 48px Arial, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(text).slice(0, 40), 256, 64, 480);
    texture.needsUpdate = true;
  }

  function onPointerMove(event) {
    if (mode !== "world" || !dragStart) {
      const bounds = container.getBoundingClientRect();
      pointerX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
      pointerY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
      return;
    }
    cameraYaw -= (event.clientX - dragStart.x) * 0.008;
    cameraPitch = THREE.MathUtils.clamp(
      cameraPitch - (event.clientY - dragStart.y) * 0.004,
      -0.45,
      0.85,
    );
    dragStart = { x: event.clientX, y: event.clientY };
  }

  function onPointerDown(event) {
    if (mode !== "world") return;
    dragStart = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY };
    container.setPointerCapture?.(event.pointerId);
  }

  function onPointerUp(event) {
    if (mode !== "world" || !dragStart) return;
    const moved =
      Math.abs(event.clientX - dragStart.startX) > 5 ||
      Math.abs(event.clientY - dragStart.startY) > 5;
    if (!moved) {
      const bounds = container.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(objects.worldLandmarks || [], false);
      const landmark = hits[0]?.object?.userData?.landmark;
      if (landmark) {
        window.dispatchEvent(
          new CustomEvent("literary-world-location", {
            detail: { name: landmark.name, landmark },
          }),
        );
        if (landmark.pageUrl) {
          window.setTimeout(() => {
            window.location.assign(landmark.pageUrl);
          }, 180);
        }
      }
    }
    dragStart = null;
  }

  function onWorldKeyDown(event) {
    if (mode !== "world") return;
    const key = event.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
      movementKeys.add(key);
      event.preventDefault();
    }
  }

  function onWorldKeyUp(event) {
    movementKeys.delete(event.key.toLowerCase());
  }

  container.addEventListener("pointermove", onPointerMove);
  container.addEventListener("pointerdown", onPointerDown);
  container.addEventListener("pointerup", onPointerUp);
  window.addEventListener("keydown", onWorldKeyDown);
  window.addEventListener("keyup", onWorldKeyUp);
  animationFrame = window.requestAnimationFrame(renderFrame);

  return {
    act(input) {
      const now = performance.now();
      if (mode === "football" && input.type === "kick" && objects.ball) {
        const x = ((input.targetIndex ?? 0) - 1.5) * 1.72;
        action = {
          from: new THREE.Vector3(0, 0.28, 5),
          to: new THREE.Vector3(x, input.success ? 1.7 : 0.65, -6.75),
          arc: input.success ? 2.4 : 0.9,
          duration: 900,
          startedAt: now,
        };
      }

      if (mode === "table-tennis" && input.type === "rally") {
        const paddle = input.action === "hit" ? objects.leftPaddle : objects.rightPaddle;
        paddle.rotation.y = -0.48;
        window.setTimeout(() => {
          if (!disposed) paddle.rotation.y = 0;
        }, 260);
      }

      if (mode === "basketball" && input.type === "shot" && objects.ball) {
        const targetIndex = Math.max(0, Math.min(3, input.targetIndex));
        const targetX = -5.1 + targetIndex * 3.4;
        action = {
          from: new THREE.Vector3(0, 0.45, 7),
          to: new THREE.Vector3(targetX, input.success ? 3.15 : 2.5, -5.35),
          arc: input.success ? 3.1 : 1.8,
          duration: 1050,
          startedAt: now,
        };
      }

      if (mode === "wood-stack" && input.type === "stack" && !input.success) {
        stackMissStartedAt = now;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerdown", onPointerDown);
      container.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onWorldKeyDown);
      window.removeEventListener("keyup", onWorldKeyUp);
      scene.traverse((object) => {
        object.geometry?.dispose();
        if (Array.isArray(object.material)) {
          object.material.forEach((surface) => {
            surface.map?.dispose();
            surface.dispose();
          });
        } else {
          object.material?.map?.dispose();
          object.material?.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
