/* Kaeru 90x180 Panel 3D Mockup — Real-scale Three.js Simulator */
(() => {
  'use strict';

  const PANEL_W = 0.90;
  const PANEL_H = 1.80;

  // App state
  const state = {
    panels: [],
    activeId: null,
    filter: 'all',
    material: 'styro', // 'styro' (40mm) | 'ply' (9mm)
    showTent: true,
    showHumans: true,
    showGuides: false,
    p1: { heightCm: 165, stoolCm: 0 },
    p2: { heightCm: 110, stoolCm: 0 },
    camPreset: 'front',
    textures: new Map(),
  };

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas3d');
  const viewportWrap = $('viewportWrap');
  const panelGrid = $('panelGrid');
  const holeSummary = $('holeSummary');
  const holeDot = $('holeDot');
  const poseHud = $('poseHud');
  const person2Section = $('person2Section');
  const p1Title = $('p1Title');

  // =========================================================================
  // 1. THREE.JS SCENE & GRAPHICS SETUP
  // =========================================================================
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xdce8f2, 0.014);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 160);

  // Sky Dome (soft sunlit park sky gradient)
  function createSkyDome() {
    const geo = new THREE.SphereGeometry(75, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x5d99d2) },
        midColor: { value: new THREE.Color(0xbcd9f2) },
        horizonColor: { value: new THREE.Color(0xeef3f5) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, max(h, 0.0)));
          col = mix(col, topColor, smoothstep(0.25, 0.85, max(h, 0.0)));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }
  scene.add(createSkyDome());

  // Soft 3D clouds
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.86 });
  [
    [-16, 15, -28, 1.4],
    [10, 17, -34, 1.8],
    [24, 13, -18, 1.2],
    [-26, 14, -10, 1.1],
  ].forEach(([cx, cy, cz, s]) => {
    const g = new THREE.Group();
    [
      [0, 0, 0, 2.2],
      [1.8, -0.2, 0.2, 1.6],
      [-1.7, -0.3, -0.1, 1.5],
      [0.6, 0.6, -0.3, 1.4],
    ].forEach(([x, y, z, r]) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloudMat);
      m.position.set(x, y, z);
      m.scale.set(1.3, 0.65, 0.9);
      g.add(m);
    });
    g.position.set(cx, cy, cz);
    g.scale.setScalar(s);
    cloudGroup.add(g);
  });
  scene.add(cloudGroup);

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x739660, 0.78);
  hemiLight.position.set(0, 20, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff6e8, 1.18);
  sunLight.position.set(5.5, 9.5, 7.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 28;
  sunLight.shadow.camera.left = -6.5;
  sunLight.shadow.camera.right = 6.5;
  sunLight.shadow.camera.top = 6.5;
  sunLight.shadow.camera.bottom = -6.5;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.018;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0xd7e7ff, 0.32);
  fillLight.position.set(-5.0, 3.5, -4.5);
  scene.add(fillLight);

  // =========================================================================
  // 2. PROCEDURAL TEXTURES (Grass, Gravel, Styrofoam, Plywood, Tent Fabric)
  // =========================================================================
  function makeGrassTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#7ca25a';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle lawn mowing bands
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let i = 0; i < 512; i += 64) ctx.fillRect(0, i, 512, 32);
    // Fine grass blades & clover speckles
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const shade = Math.random();
      ctx.fillStyle = shade > 0.65 ? 'rgba(154,186,102,0.35)' : shade > 0.3 ? 'rgba(92,130,62,0.35)' : 'rgba(138,144,92,0.22)';
      ctx.fillRect(x, y, 2, 4 + Math.random() * 4);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makePathTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#d5cec0';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(120,110,95,0.18)';
      ctx.fillRect(x, y, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 2);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makeStyroTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#5da9dd';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(25,70,115,0.08)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function makePlywoodTexture() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#cfa97a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(145,98,48,0.16)' : 'rgba(235,205,160,0.18)';
      ctx.lineWidth = 1 + Math.random() * 3;
      const x = Math.random() * 256;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (Math.random() - 0.5) * 20, 85, x + (Math.random() - 0.5) * 20, 170, x + (Math.random() - 0.5) * 14, 256);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  const styroTex = makeStyroTexture();
  const plywoodTex = makePlywoodTexture();

  // =========================================================================
  // 3. DAISEN PARK ENVIRONMENT
  // =========================================================================
  const envGroup = new THREE.Group();
  scene.add(envGroup);

  // Main lawn
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 64),
    new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 0.96, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  envGroup.add(ground);

  // Gravel walkway in front of photo booth
  const walkway = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 3.0),
    new THREE.MeshStandardMaterial({ map: makePathTexture(), roughness: 0.94, metalness: 0 })
  );
  walkway.rotation.x = -Math.PI / 2;
  walkway.position.set(0, 0.004, 2.7);
  walkway.receiveShadow = true;
  envGroup.add(walkway);

  // Subtle curb edges
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.9 });
  [1.2, 4.2].forEach((z) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(34, 0.035, 0.1), curbMat);
    curb.position.set(0, 0.015, z);
    curb.receiveShadow = true;
    envGroup.add(curb);
  });

  // Layered park trees
  function createParkTree(x, z, scale) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11 * scale, 0.19 * scale, 2.2 * scale, 8),
      new THREE.MeshStandardMaterial({ color: 0x6b513e, roughness: 0.95 })
    );
    trunk.position.y = 1.1 * scale;
    trunk.castShadow = true;
    g.add(trunk);

    const greens = [0x4c7c44, 0x5c8f4c, 0x3f6b3a, 0x6c9c56];
    const puffs = [
      [0, 2.8, 0, 1.25],
      [-0.75, 2.35, 0.35, 0.92],
      [0.72, 2.4, -0.25, 0.95],
      [0.15, 2.25, 0.72, 0.85],
      [-0.25, 3.35, -0.2, 0.82],
    ];
    puffs.forEach(([px, py, pz, r], idx) => {
      const m = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r * scale, 1),
        new THREE.MeshStandardMaterial({ color: greens[idx % greens.length], roughness: 0.88 })
      );
      m.position.set(px * scale, py * scale, pz * scale);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    });
    g.position.set(x, 0, z);
    return g;
  }

  [
    [-11.5, -8.5, 1.3], [-7.5, -10.5, 1.15], [-2.5, -12.0, 1.4],
    [3.5, -11.5, 1.25], [8.2, -9.8, 1.35], [12.5, -7.8, 1.1],
    [-13.0, -2.5, 1.2], [13.5, -1.5, 1.25], [-10.0, 8.5, 1.05], [11.5, 9.0, 1.15],
  ].forEach(([x, z, s]) => envGroup.add(createParkTree(x, z, s)));

  // =========================================================================
  // 4. 2x3-KEN WHITE TENT (5.4m x 3.6m, eave 2.02m, peak 2.95m)
  // =========================================================================
  const tentGroup = new THREE.Group();
  scene.add(tentGroup);

  function buildTent() {
    const W = 5.40;
    const D = 3.60;
    const eaveY = 2.02;
    const peakY = 2.95;
    const tz = -1.80; // Front edge of tent sits at z = 0

    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.42, metalness: 0.55 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.65, metalness: 0.35 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xf9fafb,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const canopyShadowMat = new THREE.MeshStandardMaterial({
      color: 0xedf0f4,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });

    // 6 legs + baseplates + 20kg cast-iron weights
    const legXs = [-W / 2, 0, W / 2];
    const legZs = [tz - D / 2, tz + D / 2];
    legXs.forEach((lx) => {
      legZs.forEach((lz) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, eaveY, 12), steelMat);
        leg.position.set(lx, eaveY / 2, lz);
        leg.castShadow = true;
        tentGroup.add(leg);

        const base = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.11), darkMetal);
        base.position.set(lx, 0.006, lz);
        tentGroup.add(base);

        // Stacked 20kg weight
        const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.24), darkMetal);
        w1.position.set(lx, 0.055, lz);
        w1.castShadow = true;
        w1.receiveShadow = true;
        tentGroup.add(w1);
      });
    });

    // Perimeter horizontal eaves beams + cross beams
    const addBeam = (x1, y1, z1, x2, y2, z2, r = 0.016) => {
      const a = new THREE.Vector3(x1, y1, z1);
      const b = new THREE.Vector3(x2, y2, z2);
      const len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), steelMat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      tentGroup.add(m);
    };

    const frontZ = tz + D / 2;
    const backZ = tz - D / 2;
    addBeam(-W / 2, eaveY, frontZ, W / 2, eaveY, frontZ);
    addBeam(-W / 2, eaveY, backZ, W / 2, eaveY, backZ);
    addBeam(-W / 2, eaveY, backZ, -W / 2, eaveY, frontZ);
    addBeam(W / 2, eaveY, backZ, W / 2, eaveY, frontZ);
    addBeam(0, eaveY, backZ, 0, eaveY, frontZ, 0.014);
    // Ridge & rafters
    addBeam(-0.9, peakY, tz, 0.9, peakY, tz, 0.015);
    addBeam(-W / 2, eaveY, frontZ, -0.9, peakY, tz, 0.013);
    addBeam(-W / 2, eaveY, backZ, -0.9, peakY, tz, 0.013);
    addBeam(W / 2, eaveY, frontZ, 0.9, peakY, tz, 0.013);
    addBeam(W / 2, eaveY, backZ, 0.9, peakY, tz, 0.013);

    // Hipped roof canopy geometry
    const roofGeo = new THREE.BufferGeometry();
    const hw = W / 2 + 0.05;
    const hd = D / 2 + 0.05;
    const rx = 0.9;
    const v = [
      // Front slope
      -hw, eaveY, tz + hd,   hw, eaveY, tz + hd,   rx, peakY, tz,
      -hw, eaveY, tz + hd,   rx, peakY, tz,       -rx, peakY, tz,
      // Back slope
      hw, eaveY, tz - hd,   -hw, eaveY, tz - hd,  -rx, peakY, tz,
      hw, eaveY, tz - hd,   -rx, peakY, tz,        rx, peakY, tz,
      // Left hip
      -hw, eaveY, tz - hd,  -hw, eaveY, tz + hd,  -rx, peakY, tz,
      // Right hip
      hw, eaveY, tz + hd,    hw, eaveY, tz - hd,   rx, peakY, tz,
    ];
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    roofGeo.computeVertexNormals();
    const roof = new THREE.Mesh(roofGeo, canopyMat);
    roof.castShadow = true;
    roof.receiveShadow = true;
    tentGroup.add(roof);

    // Valance skirt (24cm drop around eave)
    const skirtH = 0.24;
    const frontSkirt = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.1, skirtH), canopyShadowMat);
    frontSkirt.position.set(0, eaveY - skirtH / 2, tz + hd);
    frontSkirt.castShadow = true;
    tentGroup.add(frontSkirt);

    const backSkirt = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.1, skirtH), canopyShadowMat);
    backSkirt.position.set(0, eaveY - skirtH / 2, tz - hd);
    tentGroup.add(backSkirt);

    [-hw, hw].forEach((sx) => {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(D + 0.1, skirtH), canopyShadowMat);
      s.rotation.y = Math.PI / 2;
      s.position.set(sx, eaveY - skirtH / 2, tz);
      tentGroup.add(s);
    });

    // Folding reception table inside tent (to the left) for authentic booth scale
    const tableGroup = new THREE.Group();
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.80, 0.04, 0.60),
      new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.7 })
    );
    top.position.y = 0.72;
    top.castShadow = true;
    top.receiveShadow = true;
    tableGroup.add(top);

    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(1.82, 0.68, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x386641, roughness: 0.85 })
    );
    cloth.position.y = 0.36;
    cloth.castShadow = true;
    tableGroup.add(cloth);
    tableGroup.position.set(-1.55, 0, tz - 0.65);
    tentGroup.add(tableGroup);

    // Subtle wooden folding chair behind table
    const chair = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.44, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.8 })
    );
    chair.position.set(-1.55, 0.22, tz - 1.25);
    chair.castShadow = true;
    tentGroup.add(chair);
  }
  buildTent();

  // =========================================================================
  // 5. 90x180CM FACE-IN-HOLE PANEL (Real 3D ExtrudeGeometry Cutouts)
  // =========================================================================
  const panelGroup = new THREE.Group();
  panelGroup.position.set(0.75, 0, 0.06); // Positioned at right-front of tent opening
  scene.add(panelGroup);

  const guideGroup = new THREE.Group();
  panelGroup.add(guideGroup);

  function buildPanelMesh(panelData, frontTex) {
    // Clear existing panel meshes (keep guideGroup)
    for (let i = panelGroup.children.length - 1; i >= 0; i--) {
      const ch = panelGroup.children[i];
      if (ch !== guideGroup && ch !== humansGroup) panelGroup.remove(ch);
    }

    const depth = state.material === 'styro' ? 0.040 : 0.009;
    const isStyro = state.material === 'styro';

    // Outer 90x180 shape centered in X, base at Y=0
    const shape = new THREE.Shape();
    shape.moveTo(-PANEL_W / 2, 0);
    shape.lineTo(PANEL_W / 2, 0);
    shape.lineTo(PANEL_W / 2, PANEL_H);
    shape.lineTo(-PANEL_W / 2, PANEL_H);
    shape.closePath();

    // Punch real 3D elliptical holes
    (panelData.holes || []).forEach((h) => {
      const hx = h.cx_cm / 100 - PANEL_W / 2;
      const hy = h.cy_cm / 100;
      const rx = (h.w_cm / 100) / 2;
      const ry = (h.h_cm / 100) / 2;
      const holePath = new THREE.Path();
      holePath.absellipse(hx, hy, rx, ry, 0, Math.PI * 2, true, 0);
      shape.holes.push(holePath);
    });

    // Board body (back + outer edges + inner cutout walls)
    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0015,
      bevelSegments: 2,
      curveSegments: 40,
    });
    // Position so front face sits at z = 0, back at z = -depth
    extrudeGeo.translate(0, 0, -depth);

    const backMat = new THREE.MeshStandardMaterial({
      map: isStyro ? styroTex : plywoodTex,
      roughness: isStyro ? 0.88 : 0.78,
      metalness: 0.02,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: isStyro ? 0x6ab4e6 : 0xc69f70,
      roughness: 0.85,
    });

    const boardMesh = new THREE.Mesh(extrudeGeo, [backMat, edgeMat]);
    boardMesh.castShadow = true;
    boardMesh.receiveShadow = true;
    panelGroup.add(boardMesh);

    // Front printed artwork plane (with matching ShapeGeometry UV mapped 0..1)
    const frontGeo = new THREE.ShapeGeometry(shape, 40);
    const pos = frontGeo.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      uvs[i * 2] = (x + PANEL_W / 2) / PANEL_W;
      uvs[i * 2 + 1] = y / PANEL_H;
    }
    frontGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex || null,
      color: frontTex ? 0xffffff : 0xf4f4f4,
      roughness: 0.56,
      metalness: 0.0,
      alphaTest: 0.06,
    });
    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    frontMesh.position.z = 0.0022;
    frontMesh.receiveShadow = true;
    panelGroup.add(frontMesh);

    // Back wooden battens (補強桟) + base stand + guy ties
    const woodMat = new THREE.MeshStandardMaterial({ map: plywoodTex, roughness: 0.82 });
    const bz = -depth - 0.015;
    [-0.36, 0.36].forEach((bx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.032, 1.72, 0.028), woodMat);
      post.position.set(bx, 0.88, bz);
      post.castShadow = true;
      panelGroup.add(post);

      // Rear triangle kickstand leg
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.92, 0.026), woodMat);
      strut.position.set(bx, 0.40, bz - 0.28);
      strut.rotation.x = 0.52;
      strut.castShadow = true;
      panelGroup.add(strut);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.028, 0.54), woodMat);
      foot.position.set(bx, 0.014, bz - 0.26);
      foot.castShadow = true;
      panelGroup.add(foot);
    });

    // Horizontal top & bottom battens (clear of face holes)
    [0.18, 1.66].forEach((by) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.032, 0.026), woodMat);
      bar.position.set(0, by, bz);
      bar.castShadow = true;
      panelGroup.add(bar);
    });

    // Update dimension guide lines
    buildGuides(panelData);
  }

  function buildGuides(panelData) {
    while (guideGroup.children.length) guideGroup.remove(guideGroup.children[0]);
    if (!state.showGuides) return;

    const lineMat = new THREE.LineBasicMaterial({ color: 0x5379c4 });
    const addLine = (x1, y1, z1, x2, y2, z2) => {
      const g = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(x1, y1, z1),
        new THREE.Vector3(x2, y2, z2),
      ]);
      guideGroup.add(new THREE.Line(g, lineMat));
    };

    // Panel width & height brackets
    addLine(-PANEL_W / 2, 1.86, 0.02, PANEL_W / 2, 1.86, 0.02);
    addLine(PANEL_W / 2 + 0.06, 0, 0.02, PANEL_W / 2 + 0.06, PANEL_H, 0.02);

    // Hole center height markers
    (panelData.holes || []).forEach((h) => {
      const hx = h.cx_cm / 100 - PANEL_W / 2;
      const hy = h.cy_cm / 100;
      addLine(hx, 0, 0.02, hx, hy, 0.02);
      addLine(-PANEL_W / 2 - 0.06, hy, 0.02, PANEL_W / 2 + 0.06, hy, 0.02);
    });
  }

  // =========================================================================
  // 6. ARTICULATED HUMAN MODELS + STEPPING STOOL
  // =========================================================================
  const humansGroup = new THREE.Group();
  panelGroup.add(humansGroup);

  function createSteppingStool(heightM) {
    const g = new THREE.Group();
    if (heightM <= 0.001) return g;

    const w = 0.42;
    const d = 0.30;
    const woodMat = new THREE.MeshStandardMaterial({ map: plywoodTex, roughness: 0.78 });
    const padMat = new THREE.MeshStandardMaterial({ color: 0x3c414a, roughness: 0.92 });

    // Top step plate + anti-slip rubber pad
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.024, d), woodMat);
    top.position.y = heightM - 0.012;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    const pad = new THREE.Mesh(new THREE.BoxGeometry(w - 0.05, 0.005, d - 0.05), padMat);
    pad.position.y = heightM + 0.002;
    g.add(pad);

    // Side panels
    [-w / 2 + 0.02, w / 2 - 0.02].forEach((sx) => {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.024, heightM - 0.024, d - 0.02), woodMat);
      side.position.set(sx, (heightM - 0.024) / 2, 0);
      side.castShadow = true;
      side.receiveShadow = true;
      g.add(side);
    });

    // Cross brace
    const brace = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.06, 0.02), woodMat);
    brace.position.set(0, heightM * 0.48, 0);
    g.add(brace);

    return g;
  }

  function createArticulatedHuman(heightCm, stoolCm, hole, palette) {
    const root = new THREE.Group();
    const H = heightCm / 100;
    const stoolM = stoolCm / 100;
    const holeX = hole.cx_cm / 100 - PANEL_W / 2;
    const holeY = hole.cy_cm / 100;

    // Proportions based on Japanese anthropometric averages
    const headR = Math.max(0.088, Math.min(0.112, H * 0.066));
    const headScaleY = 1.16;
    const naturalFaceCenterY = H - headR * headScaleY * 1.02 + stoolM;

    // Positive crouch = needs to bend knees; negative = needs to stretch/tiptoe
    const deltaY = naturalFaceCenterY - holeY;
    const maxCrouch = H * 0.34;
    const crouch = Math.max(-0.08, Math.min(maxCrouch, deltaY));
    const actualFaceY = naturalFaceCenterY - crouch;

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cdb0, roughness: 0.62 });
    const hairMat = new THREE.MeshStandardMaterial({ color: palette.hair, roughness: 0.78 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: palette.shirt, roughness: 0.82 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: palette.pants, roughness: 0.86 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x2f343d, roughness: 0.85 });

    const depth = state.material === 'styro' ? 0.040 : 0.009;
    // Face sits right inside the hole plane
    const faceZ = -depth - 0.032;

    // Stepping stool under feet
    if (stoolM > 0) {
      const stool = createSteppingStool(stoolM);
      stool.position.set(holeX, 0, faceZ - 0.16);
      root.add(stool);
    }

    // Body kinematics
    const footY = stoolM;
    const legLen = H * 0.45;
    const thighLen = legLen * 0.50;
    const shinLen = legLen * 0.50;
    const torsoH = H * 0.30;
    const hipY = Math.max(footY + 0.14, actualFaceY - headR * headScaleY - 0.06 - torsoH);
    const hipSpan = Math.min(legLen - 0.005, Math.max(0.12, hipY - footY));

    // Knee bend calculation via law of cosines
    const cosKnee = Math.max(-0.9, Math.min(0.999, (thighLen * thighLen + shinLen * shinLen - hipSpan * hipSpan) / (2 * thighLen * shinLen)));
    const bendAngle = Math.acos(cosKnee);
    const kneeForward = Math.sin((Math.PI - bendAngle) / 2) * thighLen;

    const hipZ = faceZ - 0.18 - Math.max(0, crouch) * 0.28;
    const shoulderY = actualFaceY - headR * headScaleY - 0.055;
    const shoulderZ = faceZ - 0.06;

    // Head
    const headGroup = new THREE.Group();
    headGroup.position.set(holeX, actualFaceY, faceZ);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(headR, 24, 20), skinMat);
    skull.scale.set(0.90, headScaleY, 0.96);
    skull.castShadow = true;
    headGroup.add(skull);

    // Hair cap (tilted back cleanly so forehead & eyes are unobstructed)
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 1.045, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      hairMat
    );
    hair.scale.set(0.92, headScaleY * 1.02, 1.0);
    hair.rotation.x = -0.44;
    hair.position.set(0, headR * 0.06, -headR * 0.08);
    hair.castShadow = true;
    headGroup.add(hair);

    // Ears
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.2, 10, 10), skinMat);
      ear.scale.set(0.5, 1.1, 0.8);
      ear.position.set(side * headR * 0.88, -headR * 0.04, -headR * 0.06);
      headGroup.add(ear);
    });

    // Eyes, nose & smile facing +Z (out through the panel hole)
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.25 });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    [-1, 1].forEach((side) => {
      const ew = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.13, 10, 10), eyeWhiteMat);
      ew.scale.set(1.1, 0.85, 0.5);
      ew.position.set(side * headR * 0.31, headR * 0.10, headR * 0.87);
      headGroup.add(ew);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.075, 10, 10), eyeMat);
      pupil.position.set(side * headR * 0.31, headR * 0.10, headR * 0.92);
      headGroup.add(pupil);
    });

    const nose = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.11, 10, 10), skinMat);
    nose.scale.set(0.8, 1.0, 1.2);
    nose.position.set(0, -headR * 0.08, headR * 0.94);
    headGroup.add(nose);

    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(headR * 0.20, headR * 0.032, 8, 16, Math.PI * 0.72),
      new THREE.MeshStandardMaterial({ color: 0xb8584b, roughness: 0.5 })
    );
    mouth.rotation.z = Math.PI * 1.14;
    mouth.position.set(0, -headR * 0.25, headR * 0.87);
    headGroup.add(mouth);

    root.add(headGroup);

    // Neck
    const addLimb = (pA, pB, rTop, rBot, mat) => {
      const len = pA.distanceTo(pB);
      if (len < 0.005) return;
      const geo = new THREE.CylinderGeometry(rTop, rBot, len, 14);
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pA).add(pB).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
    };

    const pNeckTop = new THREE.Vector3(holeX, actualFaceY - headR * 0.95, faceZ - 0.02);
    const pShoulderMid = new THREE.Vector3(holeX, shoulderY, shoulderZ);
    const pHipMid = new THREE.Vector3(holeX, hipY, hipZ);

    addLimb(pShoulderMid, pNeckTop, headR * 0.38, headR * 0.42, skinMat);

    // Torso (smooth tapered cylinder + rounded shoulder & hip caps)
    const shoulderW = H * 0.21;
    const torsoMeshLen = Math.max(0.14, pShoulderMid.distanceTo(pHipMid));
    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(shoulderW * 0.48, shoulderW * 0.40, torsoMeshLen, 16),
      shirtMat
    );
    torso.scale.set(1.15, 1.0, 0.65);
    torso.position.copy(pShoulderMid).add(pHipMid).multiplyScalar(0.5);
    torso.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      pShoulderMid.clone().sub(pHipMid).normalize()
    );
    torso.castShadow = true;
    torso.receiveShadow = true;
    root.add(torso);

    // Arms (hands resting naturally near hips / panel back)
    [-1, 1].forEach((side) => {
      const pSh = new THREE.Vector3(holeX + side * shoulderW * 0.56, shoulderY - 0.02, shoulderZ);
      const pEl = new THREE.Vector3(holeX + side * shoulderW * 0.70, (shoulderY + hipY) * 0.5, (shoulderZ + hipZ) * 0.5 - 0.04);
      const pHa = new THREE.Vector3(holeX + side * shoulderW * 0.58, hipY - 0.03, faceZ - 0.09);

      const shJoint = new THREE.Mesh(new THREE.SphereGeometry(H * 0.032, 10, 10), shirtMat);
      shJoint.position.copy(pSh);
      root.add(shJoint);

      addLimb(pSh, pEl, H * 0.028, H * 0.024, shirtMat);
      addLimb(pEl, pHa, H * 0.023, H * 0.019, skinMat);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(H * 0.024, 10, 10), skinMat);
      hand.position.copy(pHa);
      root.add(hand);
    });

    // Legs (hip -> knee -> ankle -> shoe)
    const stanceHalf = H * 0.072;
    [-1, 1].forEach((side) => {
      const pH = new THREE.Vector3(holeX + side * stanceHalf, hipY, hipZ);
      const pF = new THREE.Vector3(holeX + side * (stanceHalf + 0.02), footY + 0.045, faceZ - 0.16);
      const pK = new THREE.Vector3(
        holeX + side * (stanceHalf + 0.015),
        (pH.y + pF.y) * 0.5 + 0.02,
        (pH.z + pF.z) * 0.5 + Math.min(0.24, kneeForward * 0.72)
      );

      addLimb(pH, pK, H * 0.042, H * 0.034, pantsMat);
      addLimb(pK, pF, H * 0.033, H * 0.024, pantsMat);

      const knee = new THREE.Mesh(new THREE.SphereGeometry(H * 0.034, 10, 10), pantsMat);
      knee.position.copy(pK);
      root.add(knee);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(H * 0.056, 0.055, H * 0.145), shoeMat);
      shoe.position.set(pF.x, footY + 0.028, pF.z + 0.03);
      shoe.castShadow = true;
      shoe.receiveShadow = true;
      root.add(shoe);
    });

    return { group: root, deltaCm: Math.round(deltaY * 100) };
  }

  function rebuildHumans() {
    while (humansGroup.children.length) humansGroup.remove(humansGroup.children[0]);
    poseHud.innerHTML = '';

    const panel = getActivePanel();
    if (!panel || !state.showHumans) return;

    const holes = panel.holes || [];
    const palettes = [
      { shirt: 0x4b74b8, pants: 0x353c48, hair: 0x262220 },
      { shirt: 0xd46a4c, pants: 0x3d4b5c, hair: 0x332720 },
    ];

    const configs = [state.p1, state.p2];
    holes.slice(0, 2).forEach((hole, idx) => {
      const cfg = configs[idx];
      const { group, deltaCm } = createArticulatedHuman(cfg.heightCm, cfg.stoolCm, hole, palettes[idx]);
      humansGroup.add(group);

      // Concise status chip (no verbose sentences)
      const chip = document.createElement('div');
      chip.className = 'hud-chip';
      const dot = document.createElement('span');
      dot.className = 'dot';

      let postureText = '自然';
      if (deltaCm > 25) {
        postureText = `しゃがみ ${deltaCm}cm`;
        dot.classList.add('warn');
      } else if (deltaCm > 8) {
        postureText = `軽しゃがみ ${deltaCm}cm`;
      } else if (deltaCm < -8) {
        postureText = `不足 ${Math.abs(deltaCm)}cm`;
        dot.classList.add('err');
      }

      const stoolTxt = cfg.stoolCm > 0 ? ` · 台${cfg.stoolCm}cm` : '';
      const label = holes.length > 1 ? `P${idx + 1} ` : '';
      chip.appendChild(dot);
      const span = document.createElement('span');
      span.innerHTML = `${label}${cfg.heightCm}cm${stoolTxt} <span class="muted">(${postureText})</span>`;
      chip.appendChild(span);
      poseHud.appendChild(chip);
    });
  }

  // =========================================================================
  // 7. SMOOTH ORBIT CAMERA CONTROLLER
  // =========================================================================
  const camCtrl = {
    target: new THREE.Vector3(0.75, 1.05, 0.06),
    desiredTarget: new THREE.Vector3(0.75, 1.05, 0.06),
    spherical: new THREE.Spherical(3.6, 1.42, 0.16),
    desiredSpherical: new THREE.Spherical(3.6, 1.42, 0.16),
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
    pinchDist: 0,
  };

  function setCamPreset(preset) {
    state.camPreset = preset;
    document.querySelectorAll('[data-cam]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === preset);
    });
    const panel = getActivePanel();
    const h0 = panel && panel.holes && panel.holes[0] ? panel.holes[0] : { cx_cm: 45, cy_cm: 120 };
    const px = panelGroup.position.x;

    if (preset === 'front') {
      camCtrl.desiredTarget.set(px, 1.00, 0.06);
      camCtrl.desiredSpherical.set(3.45, 1.46, 0.12);
    } else if (preset === 'face') {
      camCtrl.desiredTarget.set(px + (h0.cx_cm / 100 - PANEL_W / 2), h0.cy_cm / 100, 0.06);
      camCtrl.desiredSpherical.set(1.25, 1.52, 0.06);
    } else if (preset === 'back') {
      camCtrl.desiredTarget.set(px, 0.96, -0.25);
      camCtrl.desiredSpherical.set(3.2, 1.38, Math.PI - 0.42);
    } else if (preset === 'wide') {
      camCtrl.desiredTarget.set(0.0, 1.15, -0.9);
      camCtrl.desiredSpherical.set(8.6, 1.28, 0.48);
    }
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    camCtrl.dragging = true;
    camCtrl.panning = e.button === 2 || e.shiftKey;
    camCtrl.lastX = e.clientX;
    camCtrl.lastY = e.clientY;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!camCtrl.dragging) return;
    const dx = e.clientX - camCtrl.lastX;
    const dy = e.clientY - camCtrl.lastY;
    camCtrl.lastX = e.clientX;
    camCtrl.lastY = e.clientY;

    if (camCtrl.panning) {
      const factor = camCtrl.desiredSpherical.radius * 0.0014;
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
      camCtrl.desiredTarget.addScaledVector(right, -dx * factor);
      camCtrl.desiredTarget.addScaledVector(up, dy * factor);
      camCtrl.desiredTarget.y = Math.max(0.2, Math.min(3.5, camCtrl.desiredTarget.y));
    } else {
      camCtrl.desiredSpherical.theta -= dx * 0.0065;
      camCtrl.desiredSpherical.phi = Math.max(0.18, Math.min(Math.PI / 2 - 0.03, camCtrl.desiredSpherical.phi - dy * 0.006));
    }
  });
  const endDrag = () => { camCtrl.dragging = false; camCtrl.panning = false; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const s = e.deltaY > 0 ? 1.09 : 0.92;
    camCtrl.desiredSpherical.radius = Math.max(0.75, Math.min(18, camCtrl.desiredSpherical.radius * s));
  }, { passive: false });

  // Pinch zoom for touch
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      camCtrl.pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && camCtrl.pinchDist > 0) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      camCtrl.desiredSpherical.radius = Math.max(0.75, Math.min(18, camCtrl.desiredSpherical.radius * (camCtrl.pinchDist / d)));
      camCtrl.pinchDist = d;
    }
  }, { passive: true });

  // =========================================================================
  // 8. PANEL LOADING, SELECTION & UI SYNC
  // =========================================================================
  const texLoader = new THREE.TextureLoader();

  function getActivePanel() {
    return state.panels.find((p) => p.id === state.activeId) || null;
  }

  function loadPanelTexture(panel, cb) {
    if (state.textures.has(panel.id)) {
      cb(state.textures.get(panel.id));
      return;
    }
    texLoader.load(
      panel.image,
      (tex) => {
        tex.encoding = THREE.sRGBEncoding;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        state.textures.set(panel.id, tex);
        cb(tex);
      },
      undefined,
      () => cb(null)
    );
  }

  function updateHoleBadge(panel) {
    if (!panel || !panel.holes || !panel.holes.length) {
      holeSummary.textContent = '—';
      holeDot.className = 'dot';
      return;
    }
    const parts = panel.holes.map((h) => `${h.w_cm.toFixed(1)}×${h.h_cm.toFixed(1)}cm · Y${Math.round(h.cy_cm)}`);
    holeSummary.textContent = parts.join(' / ');

    // Fit check against industry standard (12-22cm W, 15-26cm H)
    const hasWarn = panel.holes.some((h) => h.w_cm < 12.5 || h.w_cm > 22 || h.h_cm > 26);
    holeDot.className = hasWarn ? 'dot warn' : 'dot';
  }

  function selectPanel(id) {
    const panel = state.panels.find((p) => p.id === id);
    if (!panel) return;
    state.activeId = id;

    const isTwo = (panel.holes || []).length >= 2;
    person2Section.classList.toggle('hidden', !isTwo);
    p1Title.textContent = isTwo ? '人物 1 (上穴)' : '人物';

    updateHoleBadge(panel);
    renderPanelGrid();

    loadPanelTexture(panel, (tex) => {
      if (state.activeId !== panel.id) return;
      buildPanelMesh(panel, tex);
      rebuildHumans();
    });
  }

  function renderPanelGrid() {
    panelGrid.innerHTML = '';
    const filtered = state.panels.filter((p) => {
      if (state.filter === 'all') return true;
      if (state.filter === 'custom') return !!p.custom;
      return p.tag === state.filter;
    });

    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'panel-empty';
      empty.textContent = state.filter === 'custom' ? '+ Import から追加' : '該当なし';
      panelGrid.appendChild(empty);
      return;
    }

    filtered.forEach((p) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'panel-card' + (p.id === state.activeId ? ' active' : '');
      card.title = p.label;

      const wrap = document.createElement('div');
      wrap.className = 'panel-thumb-wrap';

      const img = document.createElement('img');
      img.className = 'panel-thumb';
      img.src = p.thumb || p.image;
      img.alt = p.label;
      img.loading = 'lazy';
      wrap.appendChild(img);

      const tag = document.createElement('span');
      tag.className = 'panel-tag';
      tag.textContent = p.tag;
      wrap.appendChild(tag);

      if (p.custom) {
        const del = document.createElement('span');
        del.className = 'panel-del';
        del.textContent = '×';
        del.title = '削除';
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          state.panels = state.panels.filter((x) => x.id !== p.id);
          state.textures.delete(p.id);
          if (state.activeId === p.id && state.panels.length) {
            selectPanel(state.panels[0].id);
          } else {
            renderPanelGrid();
          }
        });
        wrap.appendChild(del);
      }

      const name = document.createElement('span');
      name.className = 'panel-name';
      name.textContent = p.label.replace(/^[^・]+・/, '');

      card.appendChild(wrap);
      card.appendChild(name);
      card.addEventListener('click', () => selectPanel(p.id));
      panelGrid.appendChild(card);
    });
  }

  // =========================================================================
  // 9. CUSTOM IMAGE IMPORT + AUTO WHITE-HOLE DETECTION
  // =========================================================================
  const importModal = $('importModal');
  const importFileInput = $('importFileInput');
  const importPreviewCanvas = $('importPreviewCanvas');
  const importEmpty = $('importEmpty');
  const btnApplyImport = $('btnApplyImport');
  const impState = {
    img: null,
    holeCount: 1,
    holes: [
      { cx_cm: 45, cy_cm: 125, w_cm: 16, h_cm: 20 },
      { cx_cm: 62, cy_cm: 80, w_cm: 14, h_cm: 18 },
    ],
  };

  function openImportModal(file) {
    importModal.classList.remove('hidden');
    if (file) handleImportFile(file);
  }

  function closeImportModal() {
    importModal.classList.add('hidden');
  }

  function autoDetectWhiteHoles(img) {
    const W = 180;
    const H = 360;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const ctx = off.getContext('2d');
    ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;

    // Binary mask of bright, low-saturation pixels (white/near-white cutout)
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const a = data[i * 4 + 3];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (a < 80 || (minC > 228 && maxC - minC < 24)) {
        mask[i] = 1;
      }
    }

    // BFS connected components
    const visited = new Uint8Array(W * H);
    const comps = [];
    const queue = new Int32Array(W * H);

    for (let y = 12; y < H - 18; y++) {
      for (let x = 10; x < W - 10; x++) {
        const idx = y * W + x;
        if (!mask[idx] || visited[idx]) continue;
        let head = 0, tail = 0;
        queue[tail++] = idx;
        visited[idx] = 1;
        let minX = x, maxX = x, minY = y, maxY = y, count = 0;
        let touchesBorder = false;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % W;
          const cy = (cur - cx) / W;
          count++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          if (cx <= 2 || cx >= W - 3 || cy <= 2 || cy >= H - 3) touchesBorder = true;

          const nbs = [cur - 1, cur + 1, cur - W, cur + W];
          for (let k = 0; k < 4; k++) {
            const ni = nbs[k];
            if (ni < 0 || ni >= W * H || visited[ni] || !mask[ni]) continue;
            visited[ni] = 1;
            queue[tail++] = ni;
          }
        }

        const bw = maxX - minX + 1;
        const bh = maxY - minY + 1;
        const fillRatio = count / (bw * bh);
        // Face-hole heuristic: interior oval (fill ~0.55..0.92), reasonable size in cm
        const wCm = (bw / W) * 90;
        const hCm = (bh / H) * 180;
        if (!touchesBorder && wCm >= 9 && wCm <= 38 && hCm >= 11 && hCm <= 44 && fillRatio >= 0.52) {
          const cxCm = ((minX + maxX) / 2 / W) * 90;
          const cyCm = (1 - (minY + maxY) / 2 / H) * 180;
          if (cyCm >= 50 && cyCm <= 165) {
            comps.push({ cx_cm: +cxCm.toFixed(1), cy_cm: +cyCm.toFixed(1), w_cm: +wCm.toFixed(1), h_cm: +hCm.toFixed(1), area: count });
          }
        }
      }
    }

    comps.sort((a, b) => b.area - a.area);
    const picked = comps.slice(0, 2).sort((a, b) => b.cy_cm - a.cy_cm);
    return picked;
  }

  function syncImportSliders() {
    const h1 = impState.holes[0];
    const h2 = impState.holes[1];
    $('h1x').value = h1.cx_cm; $('h1xVal').textContent = `${h1.cx_cm.toFixed(1)}cm`;
    $('h1y').value = h1.cy_cm; $('h1yVal').textContent = `${h1.cy_cm.toFixed(1)}cm`;
    $('h1w').value = h1.w_cm;  $('h1wVal').textContent = `${h1.w_cm.toFixed(1)}cm`;
    $('h1h').value = h1.h_cm;  $('h1hVal').textContent = `${h1.h_cm.toFixed(1)}cm`;

    $('h2x').value = h2.cx_cm; $('h2xVal').textContent = `${h2.cx_cm.toFixed(1)}cm`;
    $('h2y').value = h2.cy_cm; $('h2yVal').textContent = `${h2.cy_cm.toFixed(1)}cm`;
    $('h2w').value = h2.w_cm;  $('h2wVal').textContent = `${h2.w_cm.toFixed(1)}cm`;
    $('h2h').value = h2.h_cm;  $('h2hVal').textContent = `${h2.h_cm.toFixed(1)}cm`;

    $('impHole2Box').classList.toggle('hidden', impState.holeCount < 2);
    document.querySelectorAll('#impHoleCountSeg .seg-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.val) === impState.holeCount);
    });
    drawImportPreview();
  }

  function drawImportPreview() {
    const ctx = importPreviewCanvas.getContext('2d');
    const W = importPreviewCanvas.width;
    const H = importPreviewCanvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!impState.img) return;

    ctx.drawImage(impState.img, 0, 0, W, H);
    const count = impState.holeCount;
    for (let i = 0; i < count; i++) {
      const h = impState.holes[i];
      const cx = (h.cx_cm / 90) * W;
      const cy = (1 - h.cy_cm / 180) * H;
      const rx = (h.w_cm / 90) * W * 0.5;
      const ry = (h.h_cm / 180) * H * 0.5;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(83, 121, 196, 0.24)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = i === 0 ? '#d93829' : '#2563eb';
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
    }
  }

  function handleImportFile(file) {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        impState.img = img;
        importEmpty.classList.add('hidden');
        btnApplyImport.disabled = false;
        $('impName').value = file.name.replace(/\.[^.]+$/, '').slice(0, 18);

        const detected = autoDetectWhiteHoles(img);
        if (detected.length >= 2) {
          impState.holeCount = 2;
          impState.holes[0] = detected[0];
          impState.holes[1] = detected[1];
        } else if (detected.length === 1) {
          impState.holeCount = 1;
          impState.holes[0] = detected[0];
        } else {
          impState.holeCount = 1;
          impState.holes[0] = { cx_cm: 45, cy_cm: 122, w_cm: 16, h_cm: 20 };
        }
        syncImportSliders();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function finalizeImport() {
    if (!impState.img) return;
    const holes = impState.holes.slice(0, impState.holeCount).map((h) => ({ ...h }));

    // Punch alpha=0 on 600x1200 canvas
    const full = document.createElement('canvas');
    full.width = 600; full.height = 1200;
    const fctx = full.getContext('2d');
    fctx.drawImage(impState.img, 0, 0, 600, 1200);
    fctx.globalCompositeOperation = 'destination-out';
    holes.forEach((h) => {
      fctx.beginPath();
      fctx.ellipse(
        (h.cx_cm / 90) * 600,
        (1 - h.cy_cm / 180) * 1200,
        (h.w_cm / 90) * 300,
        (h.h_cm / 180) * 600,
        0, 0, Math.PI * 2
      );
      fctx.fill();
    });

    const thumb = document.createElement('canvas');
    thumb.width = 120; thumb.height = 240;
    thumb.getContext('2d').drawImage(full, 0, 0, 120, 240);

    const id = 'custom_' + Date.now();
    const label = ($('impName').value || '').trim() || `追加案${state.panels.filter((p) => p.custom).length + 1}`;
    const newPanel = {
      id,
      label,
      tag: holes.length >= 2 ? '2人' : '1人',
      image: full.toDataURL('image/png'),
      thumb: thumb.toDataURL('image/png'),
      holes,
      custom: true,
    };

    const tex = new THREE.CanvasTexture(full);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    state.textures.set(id, tex);

    state.panels.unshift(newPanel);
    closeImportModal();
    selectPanel(id);
  }

  // =========================================================================
  // 10. EVENT BINDINGS
  // =========================================================================
  // Camera presets
  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => setCamPreset(btn.dataset.cam));
  });

  // Panel filter tabs
  document.querySelectorAll('#filterTabs .ftab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      document.querySelectorAll('#filterTabs .ftab').forEach((b) => b.classList.toggle('active', b === btn));
      renderPanelGrid();
    });
  });

  // Person 1 controls (always active, including stepping stool on 1-hole panels!)
  $('p1Height').addEventListener('input', (e) => {
    state.p1.heightCm = Number(e.target.value);
    $('p1HeightVal').textContent = `${state.p1.heightCm}cm`;
    rebuildHumans();
  });
  document.querySelectorAll('[data-p1-h]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.p1.heightCm = Number(btn.dataset.p1H);
      $('p1Height').value = state.p1.heightCm;
      $('p1HeightVal').textContent = `${state.p1.heightCm}cm`;
      rebuildHumans();
    });
  });
  document.querySelectorAll('#p1StoolSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.p1.stoolCm = Number(btn.dataset.val);
      document.querySelectorAll('#p1StoolSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      rebuildHumans();
    });
  });

  // Person 2 controls
  $('p2Height').addEventListener('input', (e) => {
    state.p2.heightCm = Number(e.target.value);
    $('p2HeightVal').textContent = `${state.p2.heightCm}cm`;
    rebuildHumans();
  });
  document.querySelectorAll('[data-p2-h]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.p2.heightCm = Number(btn.dataset.p2H);
      $('p2Height').value = state.p2.heightCm;
      $('p2HeightVal').textContent = `${state.p2.heightCm}cm`;
      rebuildHumans();
    });
  });
  document.querySelectorAll('#p2StoolSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.p2.stoolCm = Number(btn.dataset.val);
      document.querySelectorAll('#p2StoolSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      rebuildHumans();
    });
  });

  // Material & Tent & Toggles
  document.querySelectorAll('#matSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.material = btn.dataset.val;
      document.querySelectorAll('#matSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      const p = getActivePanel();
      if (p) {
        buildPanelMesh(p, state.textures.get(p.id) || null);
        rebuildHumans();
      }
    });
  });

  document.querySelectorAll('#tentSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.showTent = btn.dataset.val === '1';
      document.querySelectorAll('#tentSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      tentGroup.visible = state.showTent;
      panelGroup.position.x = state.showTent ? 0.75 : 0;
      setCamPreset(state.camPreset);
    });
  });

  $('btnToggleHuman').addEventListener('click', (e) => {
    state.showHumans = !state.showHumans;
    e.currentTarget.classList.toggle('active', state.showHumans);
    rebuildHumans();
  });

  $('btnToggleGuide').addEventListener('click', (e) => {
    state.showGuides = !state.showGuides;
    e.currentTarget.classList.toggle('active', state.showGuides);
    const p = getActivePanel();
    if (p) buildGuides(p);
  });

  // Mobile drawer
  $('btnDrawer').addEventListener('click', () => $('sidebar').classList.toggle('open'));

  // Help modal
  $('btnHelp').addEventListener('click', () => $('helpModal').classList.remove('hidden'));
  $('closeHelp').addEventListener('click', () => $('helpModal').classList.add('hidden'));
  $('helpModal').addEventListener('click', (e) => { if (e.target === $('helpModal')) $('helpModal').classList.add('hidden'); });

  // Import modal bindings
  $('btnImport').addEventListener('click', () => openImportModal(null));
  $('closeImport').addEventListener('click', closeImportModal);
  importModal.addEventListener('click', (e) => { if (e.target === importModal) closeImportModal(); });
  $('importEmpty').addEventListener('click', () => importFileInput.click());
  $('btnPickAnother').addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', (e) => { if (e.target.files[0]) handleImportFile(e.target.files[0]); });

  document.querySelectorAll('#impHoleCountSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      impState.holeCount = Number(btn.dataset.val);
      syncImportSliders();
    });
  });

  $('btnAutoDetect').addEventListener('click', () => {
    if (!impState.img) return;
    const detected = autoDetectWhiteHoles(impState.img);
    if (detected.length >= 2) {
      impState.holeCount = 2;
      impState.holes[0] = detected[0];
      impState.holes[1] = detected[1];
    } else if (detected.length === 1) {
      impState.holeCount = 1;
      impState.holes[0] = detected[0];
    }
    syncImportSliders();
  });

  [
    ['h1x', 0, 'cx_cm'], ['h1y', 0, 'cy_cm'], ['h1w', 0, 'w_cm'], ['h1h', 0, 'h_cm'],
    ['h2x', 1, 'cx_cm'], ['h2y', 1, 'cy_cm'], ['h2w', 1, 'w_cm'], ['h2h', 1, 'h_cm'],
  ].forEach(([id, idx, key]) => {
    $(id).addEventListener('input', (e) => {
      impState.holes[idx][key] = Number(e.target.value);
      $(id + 'Val').textContent = `${impState.holes[idx][key].toFixed(1)}cm`;
      drawImportPreview();
    });
  });

  // Click preview canvas to position hole center
  importPreviewCanvas.addEventListener('click', (e) => {
    if (!impState.img) {
      importFileInput.click();
      return;
    }
    const rect = importPreviewCanvas.getBoundingClientRect();
    const nx = Math.max(0.11, Math.min(0.89, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.08, Math.min(0.78, (e.clientY - rect.top) / rect.height));
    const targetIdx = (e.shiftKey && impState.holeCount === 2) ? 1 : 0;
    impState.holes[targetIdx].cx_cm = +(nx * 90).toFixed(1);
    impState.holes[targetIdx].cy_cm = +((1 - ny) * 180).toFixed(1);
    syncImportSliders();
  });

  btnApplyImport.addEventListener('click', finalizeImport);

  // Drag & drop onto 3D viewport
  const dropOverlay = $('dropOverlay');
  let dragDepth = 0;
  viewportWrap.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.add('show');
  });
  viewportWrap.addEventListener('dragover', (e) => e.preventDefault());
  viewportWrap.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropOverlay.classList.remove('show');
  });
  viewportWrap.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dropOverlay.classList.remove('show');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) openImportModal(file);
  });

  // Escape key closes modals
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeImportModal();
      $('helpModal').classList.add('hidden');
    }
  });

  // =========================================================================
  // 11. RESIZE & ANIMATION LOOP
  // =========================================================================
  function resize() {
    const w = viewportWrap.clientWidth;
    const h = viewportWrap.clientHeight;
    if (w === 0 || h === 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);
  resize();

  const tmpOffset = new THREE.Vector3();
  function animate() {
    requestAnimationFrame(animate);
    const lerp = 0.12;
    camCtrl.target.lerp(camCtrl.desiredTarget, lerp);
    camCtrl.spherical.radius += (camCtrl.desiredSpherical.radius - camCtrl.spherical.radius) * lerp;
    camCtrl.spherical.phi += (camCtrl.desiredSpherical.phi - camCtrl.spherical.phi) * lerp;
    camCtrl.spherical.theta += (camCtrl.desiredSpherical.theta - camCtrl.spherical.theta) * lerp;

    tmpOffset.setFromSpherical(camCtrl.spherical);
    camera.position.copy(camCtrl.target).add(tmpOffset);
    camera.lookAt(camCtrl.target);

    renderer.render(scene, camera);
  }
  animate();

  // =========================================================================
  // 12. BOOTSTRAP
  // =========================================================================
  fetch('assets/panels.json')
    .then((r) => r.json())
    .then((list) => {
      state.panels = list;
      setCamPreset('front');
      if (list.length) selectPanel(list[0].id);
    })
    .catch((err) => {
      console.error('Failed to load panels.json', err);
      holeSummary.textContent = '読込エラー';
      holeDot.className = 'dot err';
    });
})();
