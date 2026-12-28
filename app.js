/* Kaeru 90x180 Panel 3D Mockup — Lightweight & Demand-Rendered Three.js Simulator */
(() => {
  'use strict';

  const PANEL_W = 0.90;
  const PANEL_H = 1.80;
  const $ = (id) => document.getElementById(id);
  const isMobile = window.matchMedia('(max-width: 820px)').matches;

  const state = {
    panels: [],
    activeId: null,
    filter: 'all',
    material: 'styro',
    showTent: true,
    showHumans: true,
    showGuides: false,
    p1: { heightCm: 165, stoolCm: 0 },
    p2: { heightCm: 110, stoolCm: 0 },
    camPreset: 'front',
    textures: new Map(),
  };

  const canvas = $('canvas3d');
  const viewportWrap = $('viewportWrap');
  const sidebar = $('sidebar');
  const panelGrid = $('panelGrid');
  const holeSummary = $('holeSummary');
  const holeDot = $('holeDot');
  const poseHud = $('poseHud');
  const person2Section = $('person2Section');
  const p1Title = $('p1Title');

  // =========================================================================
  // 1. RENDERER, SCENE, SKY & LIGHTING (Mobile-adaptive GPU budget)
  // =========================================================================
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xdce8f2, 0.014);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 140);

  // Sky Dome
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(70, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x5d99d2) },
        midColor: { value: new THREE.Color(0xbcd9f2) },
        horizonColor: { value: new THREE.Color(0xeef3f5) },
      },
      vertexShader: 'varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: 'uniform vec3 topColor,midColor,horizonColor;varying vec3 vP;void main(){float h=max(normalize(vP).y,0.);vec3 c=mix(horizonColor,midColor,smoothstep(0.,.28,h));gl_FragColor=vec4(mix(c,topColor,smoothstep(.25,.85,h)),1.);}',
    })
  ));

  // Soft 3D clouds
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  [[-16, 15, -28, 1.4], [10, 17, -34, 1.8], [24, 13, -18, 1.2], [-26, 14, -10, 1.1]].forEach(([cx, cy, cz, s]) => {
    const g = new THREE.Group();
    [[0, 0, 0, 2.2], [1.8, -0.2, 0.2, 1.6], [-1.7, -0.3, -0.1, 1.5], [0.6, 0.6, -0.3, 1.4]].forEach(([x, y, z, r]) => {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.position.set(x, y, z);
      m.scale.set(r * 1.3, r * 0.65, r * 0.9);
      g.add(m);
    });
    g.position.set(cx, cy, cz);
    g.scale.setScalar(s);
    scene.add(g);
  });

  // Lights
  scene.add(new THREE.HemisphereLight(0xeef6ff, 0x739660, 0.8));
  const sunLight = new THREE.DirectionalLight(0xfff6e8, 1.16);
  sunLight.position.set(5.5, 9.5, 7.2);
  sunLight.castShadow = true;
  const smSize = isMobile ? 1024 : 2048;
  sunLight.shadow.mapSize.set(smSize, smSize);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 26;
  Object.assign(sunLight.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5 });
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.018;
  scene.add(sunLight);
  const fillLight = new THREE.DirectionalLight(0xd7e7ff, 0.32);
  fillLight.position.set(-5, 3.5, -4.5);
  scene.add(fillLight);

  // =========================================================================
  // 2. SHARED PROCEDURAL TEXTURES, MATERIALS & GEOMETRIES (Zero leak / fast)
  // =========================================================================
  function makeCanvasTex(size, drawFn, repeatX = 1, repeatY = 1) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    drawFn(c.getContext('2d'), size);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (repeatX !== 1 || repeatY !== 1) tex.repeat.set(repeatX, repeatY);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  const grassTex = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#7ca25a';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let i = 0; i < s; i += 32) ctx.fillRect(0, i, s, 16);
    for (let i = 0; i < 2400; i++) {
      const r = Math.random();
      ctx.fillStyle = r > 0.65 ? 'rgba(154,186,102,0.34)' : r > 0.3 ? 'rgba(92,130,62,0.34)' : 'rgba(138,144,92,0.22)';
      ctx.fillRect(Math.random() * s, Math.random() * s, 2, 3 + Math.random() * 3);
    }
  }, 22, 22);

  const pathTex = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#d5cec0';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(120,110,95,0.18)';
      ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  }, 10, 2);

  const styroTex = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#5da9dd';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(25,70,115,0.08)';
      ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  });

  const plywoodTex = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#cfa97a';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 36; i++) {
      ctx.strokeStyle = i % 2 ? 'rgba(235,205,160,0.18)' : 'rgba(145,98,48,0.16)';
      ctx.lineWidth = 1 + Math.random() * 2;
      const x = Math.random() * s;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + (Math.random() - 0.5) * 14, s / 2, x + (Math.random() - 0.5) * 10, s);
      ctx.stroke();
    }
  });

  const SHARED_MAT = {
    styroBack: new THREE.MeshStandardMaterial({ map: styroTex, roughness: 0.88, metalness: 0.02 }),
    styroEdge: new THREE.MeshStandardMaterial({ color: 0x6ab4e6, roughness: 0.85 }),
    plyBack: new THREE.MeshStandardMaterial({ map: plywoodTex, roughness: 0.78, metalness: 0.02 }),
    plyEdge: new THREE.MeshStandardMaterial({ color: 0xc69f70, roughness: 0.85 }),
    wood: new THREE.MeshStandardMaterial({ map: plywoodTex, roughness: 0.80 }),
    pad: new THREE.MeshStandardMaterial({ color: 0x3c414a, roughness: 0.92 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xf4cdb0, roughness: 0.62 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.25 }),
    eyeWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }),
    mouth: new THREE.MeshStandardMaterial({ color: 0xb8584b, roughness: 0.5 }),
    shoe: new THREE.MeshStandardMaterial({ color: 0x2f343d, roughness: 0.85 }),
    guide: new THREE.LineBasicMaterial({ color: 0x5379c4 }),
    p1Shirt: new THREE.MeshStandardMaterial({ color: 0x4b74b8, roughness: 0.82 }),
    p1Pants: new THREE.MeshStandardMaterial({ color: 0x353c48, roughness: 0.86 }),
    p1Hair: new THREE.MeshStandardMaterial({ color: 0x262220, roughness: 0.78 }),
    p2Shirt: new THREE.MeshStandardMaterial({ color: 0xd46a4c, roughness: 0.82 }),
    p2Pants: new THREE.MeshStandardMaterial({ color: 0x3d4b5c, roughness: 0.86 }),
    p2Hair: new THREE.MeshStandardMaterial({ color: 0x332720, roughness: 0.78 }),
  };
  const SHARED_SET = new Set(Object.values(SHARED_MAT));

  const UNIT_GEO = {
    sphere: new THREE.SphereGeometry(1, 18, 14),
    hairCap: new THREE.SphereGeometry(1, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
    smallSphere: new THREE.SphereGeometry(1, 10, 8),
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    mouth: new THREE.TorusGeometry(0.20, 0.032, 8, 14, Math.PI * 0.72),
  };
  const SHARED_GEO_SET = new Set(Object.values(UNIT_GEO));

  function clearGroup(group, keepSet) {
    for (let i = group.children.length - 1; i >= 0; i--) {
      const ch = group.children[i];
      if (keepSet && keepSet.has(ch)) continue;
      ch.traverse((node) => {
        if (node.geometry && !SHARED_GEO_SET.has(node.geometry)) node.geometry.dispose();
        if (node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          mats.forEach((m) => { if (!SHARED_SET.has(m)) m.dispose(); });
        }
      });
      group.remove(ch);
    }
  }

  // =========================================================================
  // 3. DAISEN PARK ENVIRONMENT & 2x3-KEN TENT
  // =========================================================================
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(46, 48),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.96 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const walkway = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 3.0),
    new THREE.MeshStandardMaterial({ map: pathTex, roughness: 0.94 })
  );
  walkway.rotation.x = -Math.PI / 2;
  walkway.position.set(0, 0.004, 2.7);
  walkway.receiveShadow = true;
  scene.add(walkway);

  const curbMat = new THREE.MeshStandardMaterial({ color: 0xbcb6aa, roughness: 0.9 });
  [1.2, 4.2].forEach((z) => {
    const curb = new THREE.Mesh(UNIT_GEO.box, curbMat);
    curb.scale.set(34, 0.035, 0.1);
    curb.position.set(0, 0.015, z);
    curb.receiveShadow = true;
    scene.add(curb);
  });

  // Layered park trees (shared geometries & materials)
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b513e, roughness: 0.95 });
  const leafMats = [0x4c7c44, 0x5c8f4c, 0x3f6b3a, 0x6c9c56].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }));
  const leafGeo = new THREE.DodecahedronGeometry(1, 1);
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.19, 2.2, 7);

  [
    [-11.5, -8.5, 1.3], [-7.5, -10.5, 1.15], [-2.5, -12, 1.4],
    [3.5, -11.5, 1.25], [8.2, -9.8, 1.35], [12.5, -7.8, 1.1],
    [-13, -2.5, 1.2], [13.5, -1.5, 1.25], [-10, 8.5, 1.05], [11.5, 9, 1.15],
  ].forEach(([x, z, s]) => {
    const g = new THREE.Group();
    const t = new THREE.Mesh(trunkGeo, trunkMat);
    t.position.y = 1.1;
    t.castShadow = true;
    g.add(t);
    [[0, 2.8, 0, 1.25], [-0.75, 2.35, 0.35, 0.92], [0.72, 2.4, -0.25, 0.95], [0.15, 2.25, 0.72, 0.85], [-0.25, 3.35, -0.2, 0.82]]
      .forEach(([px, py, pz, r], idx) => {
        const m = new THREE.Mesh(leafGeo, leafMats[idx % leafMats.length]);
        m.position.set(px, py, pz);
        m.scale.setScalar(r);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      });
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    scene.add(g);
  });

  // 2x3-ken White Tent (5.4 x 3.6m, eave 2.02m, peak 2.95m)
  const tentGroup = new THREE.Group();
  scene.add(tentGroup);
  (() => {
    const W = 5.4, D = 3.6, eaveY = 2.02, peakY = 2.95, tz = -1.8;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.42, metalness: 0.55 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.65, metalness: 0.35 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf9fafb, roughness: 0.72, side: THREE.DoubleSide });
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0xedf0f4, roughness: 0.78, side: THREE.DoubleSide });

    const up = new THREE.Vector3(0, 1, 0);
    const addBeam = (x1, y1, z1, x2, y2, z2, r = 0.016) => {
      const a = new THREE.Vector3(x1, y1, z1), b = new THREE.Vector3(x2, y2, z2);
      const m = new THREE.Mesh(UNIT_GEO.cyl, steelMat);
      m.scale.set(r, a.distanceTo(b), r);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(up, b.sub(a).normalize());
      tentGroup.add(m);
    };

    [-W / 2, 0, W / 2].forEach((lx) => {
      [tz - D / 2, tz + D / 2].forEach((lz) => {
        const leg = new THREE.Mesh(UNIT_GEO.cyl, steelMat);
        leg.scale.set(0.022, eaveY, 0.022);
        leg.position.set(lx, eaveY / 2, lz);
        leg.castShadow = true;
        tentGroup.add(leg);

        const w = new THREE.Mesh(UNIT_GEO.box, darkMat);
        w.scale.set(0.28, 0.09, 0.24);
        w.position.set(lx, 0.05, lz);
        w.castShadow = w.receiveShadow = true;
        tentGroup.add(w);
      });
    });

    const fz = tz + D / 2, bz = tz - D / 2;
    addBeam(-W / 2, eaveY, fz, W / 2, eaveY, fz);
    addBeam(-W / 2, eaveY, bz, W / 2, eaveY, bz);
    addBeam(-W / 2, eaveY, bz, -W / 2, eaveY, fz);
    addBeam(W / 2, eaveY, bz, W / 2, eaveY, fz);
    addBeam(0, eaveY, bz, 0, eaveY, fz, 0.014);
    addBeam(-0.9, peakY, tz, 0.9, peakY, tz, 0.015);
    [[-W / 2, fz, -0.9], [-W / 2, bz, -0.9], [W / 2, fz, 0.9], [W / 2, bz, 0.9]].forEach(([x, z, rx]) =>
      addBeam(x, eaveY, z, rx, peakY, tz, 0.013)
    );

    const hw = W / 2 + 0.05, hd = D / 2 + 0.05, rx = 0.9;
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      -hw, eaveY, tz + hd, hw, eaveY, tz + hd, rx, peakY, tz,
      -hw, eaveY, tz + hd, rx, peakY, tz, -rx, peakY, tz,
      hw, eaveY, tz - hd, -hw, eaveY, tz - hd, -rx, peakY, tz,
      hw, eaveY, tz - hd, -rx, peakY, tz, rx, peakY, tz,
      -hw, eaveY, tz - hd, -hw, eaveY, tz + hd, -rx, peakY, tz,
      hw, eaveY, tz + hd, hw, eaveY, tz - hd, rx, peakY, tz,
    ], 3));
    roofGeo.computeVertexNormals();
    const roof = new THREE.Mesh(roofGeo, canopyMat);
    roof.castShadow = roof.receiveShadow = true;
    tentGroup.add(roof);

    const skirtH = 0.24;
    [
      [W + 0.1, 0, tz + hd, 0],
      [W + 0.1, 0, tz - hd, 0],
      [D + 0.1, -hw, tz, Math.PI / 2],
      [D + 0.1, hw, tz, Math.PI / 2],
    ].forEach(([len, sx, sz, ry]) => {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(len, skirtH), skirtMat);
      s.position.set(sx, eaveY - skirtH / 2, sz);
      s.rotation.y = ry;
      s.castShadow = true;
      tentGroup.add(s);
    });

    // Reception table inside tent
    const tTop = new THREE.Mesh(UNIT_GEO.box, new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.7 }));
    tTop.scale.set(1.8, 0.04, 0.6);
    tTop.position.set(-1.55, 0.72, tz - 0.65);
    tTop.castShadow = tTop.receiveShadow = true;
    tentGroup.add(tTop);

    const tCloth = new THREE.Mesh(UNIT_GEO.box, new THREE.MeshStandardMaterial({ color: 0x386641, roughness: 0.85 }));
    tCloth.scale.set(1.82, 0.68, 0.62);
    tCloth.position.set(-1.55, 0.36, tz - 0.65);
    tCloth.castShadow = true;
    tentGroup.add(tCloth);
  })();

  // =========================================================================
  // 4. 90x180CM PANEL (Real 3D Cutout ExtrudeGeometry)
  // =========================================================================
  const panelGroup = new THREE.Group();
  panelGroup.position.set(0.75, 0, 0.06);
  scene.add(panelGroup);

  const guideGroup = new THREE.Group();
  const humansGroup = new THREE.Group();
  panelGroup.add(guideGroup, humansGroup);
  const KEEP_PANEL_CHILDREN = new Set([guideGroup, humansGroup]);

  function buildPanelMesh(panelData, frontTex) {
    clearGroup(panelGroup, KEEP_PANEL_CHILDREN);

    const isStyro = state.material === 'styro';
    const depth = isStyro ? 0.040 : 0.009;

    const shape = new THREE.Shape();
    shape.moveTo(-PANEL_W / 2, 0);
    shape.lineTo(PANEL_W / 2, 0);
    shape.lineTo(PANEL_W / 2, PANEL_H);
    shape.lineTo(-PANEL_W / 2, PANEL_H);
    shape.closePath();

    (panelData.holes || []).forEach((h) => {
      const hole = new THREE.Path();
      hole.absellipse(h.cx_cm / 100 - PANEL_W / 2, h.cy_cm / 100, h.w_cm / 200, h.h_cm / 200, 0, Math.PI * 2, true, 0);
      shape.holes.push(hole);
    });

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.0018,
      bevelSize: 0.0015,
      bevelSegments: 2,
      curveSegments: 32,
    });
    extrudeGeo.translate(0, 0, -depth);

    const board = new THREE.Mesh(
      extrudeGeo,
      isStyro ? [SHARED_MAT.styroBack, SHARED_MAT.styroEdge] : [SHARED_MAT.plyBack, SHARED_MAT.plyEdge]
    );
    board.castShadow = board.receiveShadow = true;
    panelGroup.add(board);

    const frontGeo = new THREE.ShapeGeometry(shape, 32);
    const pos = frontGeo.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) + PANEL_W / 2) / PANEL_W;
      uvs[i * 2 + 1] = pos.getY(i) / PANEL_H;
    }
    frontGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    const front = new THREE.Mesh(frontGeo, new THREE.MeshStandardMaterial({
      map: frontTex || null,
      color: frontTex ? 0xffffff : 0xf4f4f4,
      roughness: 0.56,
      alphaTest: 0.06,
    }));
    front.position.z = 0.0022;
    front.receiveShadow = true;
    panelGroup.add(front);

    // Back wooden battens & kickstand
    const bz = -depth - 0.015;
    const addBox = (sx, sy, sz, x, y, z, rx = 0) => {
      const m = new THREE.Mesh(UNIT_GEO.box, SHARED_MAT.wood);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      if (rx) m.rotation.x = rx;
      m.castShadow = true;
      panelGroup.add(m);
    };
    [-0.36, 0.36].forEach((bx) => {
      addBox(0.032, 1.72, 0.028, bx, 0.88, bz);
      addBox(0.030, 0.92, 0.026, bx, 0.40, bz - 0.28, 0.52);
      addBox(0.032, 0.028, 0.54, bx, 0.014, bz - 0.26);
    });
    addBox(0.76, 0.032, 0.026, 0, 0.18, bz);
    addBox(0.76, 0.032, 0.026, 0, 1.66, bz);

    buildGuides(panelData);
    requestRender();
  }

  function buildGuides(panelData) {
    clearGroup(guideGroup);
    if (!state.showGuides) { requestRender(); return; }
    const addLine = (x1, y1, x2, y2) => {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x1, y1, 0.02), new THREE.Vector3(x2, y2, 0.02)]);
      guideGroup.add(new THREE.Line(g, SHARED_MAT.guide));
    };
    addLine(-PANEL_W / 2, 1.86, PANEL_W / 2, 1.86);
    addLine(PANEL_W / 2 + 0.06, 0, PANEL_W / 2 + 0.06, PANEL_H);
    (panelData.holes || []).forEach((h) => {
      const hx = h.cx_cm / 100 - PANEL_W / 2, hy = h.cy_cm / 100;
      addLine(hx, 0, hx, hy);
      addLine(-PANEL_W / 2 - 0.06, hy, PANEL_W / 2 + 0.06, hy);
    });
    requestRender();
  }

  // =========================================================================
  // 5. ARTICULATED HUMANS + STEPPING STOOL (Shared mats & geos)
  // =========================================================================
  const UP_VEC = new THREE.Vector3(0, 1, 0);

  function addStool(parent, x, z, h) {
    if (h <= 0.001) return;
    const w = 0.42, d = 0.30;
    const put = (sx, sy, sz, px, py, pz, mat) => {
      const m = new THREE.Mesh(UNIT_GEO.box, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(x + px, py, z + pz);
      m.castShadow = m.receiveShadow = true;
      parent.add(m);
    };
    put(w, 0.024, d, 0, h - 0.012, 0, SHARED_MAT.wood);
    put(w - 0.05, 0.005, d - 0.05, 0, h + 0.002, 0, SHARED_MAT.pad);
    put(0.024, h - 0.024, d - 0.02, -w / 2 + 0.02, (h - 0.024) / 2, 0, SHARED_MAT.wood);
    put(0.024, h - 0.024, d - 0.02, w / 2 - 0.02, (h - 0.024) / 2, 0, SHARED_MAT.wood);
    put(w - 0.04, 0.06, 0.02, 0, h * 0.48, 0, SHARED_MAT.wood);
  }

  function createHuman(heightCm, stoolCm, hole, mats) {
    const root = new THREE.Group();
    const H = heightCm / 100;
    const stoolM = stoolCm / 100;
    const holeX = hole.cx_cm / 100 - PANEL_W / 2;
    const holeY = hole.cy_cm / 100;

    const headR = Math.max(0.088, Math.min(0.112, H * 0.066));
    const headSY = 1.16;
    const natFaceY = H - headR * headSY * 1.02 + stoolM;
    const deltaY = natFaceY - holeY;
    const crouch = Math.max(-0.08, Math.min(H * 0.34, deltaY));
    const faceY = natFaceY - crouch;
    const depth = state.material === 'styro' ? 0.040 : 0.009;
    const faceZ = -depth - 0.032;

    addStool(root, holeX, faceZ - 0.16, stoolM);

    const footY = stoolM;
    const legLen = H * 0.45, halfLeg = legLen * 0.5;
    const hipY = Math.max(footY + 0.14, faceY - headR * headSY - 0.06 - H * 0.30);
    const hipSpan = Math.min(legLen - 0.005, Math.max(0.12, hipY - footY));
    const cosK = Math.max(-0.9, Math.min(0.999, (2 * halfLeg * halfLeg - hipSpan * hipSpan) / (2 * halfLeg * halfLeg)));
    const kneeFwd = Math.sin((Math.PI - Math.acos(cosK)) / 2) * halfLeg;
    const hipZ = faceZ - 0.18 - Math.max(0, crouch) * 0.28;
    const shY = faceY - headR * headSY - 0.055;
    const shZ = faceZ - 0.06;

    // Head
    const headG = new THREE.Group();
    headG.position.set(holeX, faceY, faceZ);
    const skull = new THREE.Mesh(UNIT_GEO.sphere, SHARED_MAT.skin);
    skull.scale.set(headR * 0.90, headR * headSY, headR * 0.96);
    skull.castShadow = true;
    headG.add(skull);

    const hair = new THREE.Mesh(UNIT_GEO.hairCap, mats.hair);
    hair.scale.set(headR * 0.96, headR * headSY * 1.06, headR * 1.04);
    hair.rotation.x = -0.44;
    hair.position.set(0, headR * 0.06, -headR * 0.08);
    hair.castShadow = true;
    headG.add(hair);

    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(UNIT_GEO.smallSphere, SHARED_MAT.skin);
      ear.scale.set(headR * 0.1, headR * 0.22, headR * 0.16);
      ear.position.set(side * headR * 0.88, -headR * 0.04, -headR * 0.06);
      headG.add(ear);

      const ew = new THREE.Mesh(UNIT_GEO.smallSphere, SHARED_MAT.eyeWhite);
      ew.scale.set(headR * 0.14, headR * 0.11, headR * 0.065);
      ew.position.set(side * headR * 0.31, headR * 0.10, headR * 0.87);
      headG.add(ew);

      const pu = new THREE.Mesh(UNIT_GEO.smallSphere, SHARED_MAT.eye);
      pu.scale.setScalar(headR * 0.075);
      pu.position.set(side * headR * 0.31, headR * 0.10, headR * 0.92);
      headG.add(pu);
    });

    const nose = new THREE.Mesh(UNIT_GEO.smallSphere, SHARED_MAT.skin);
    nose.scale.set(headR * 0.09, headR * 0.11, headR * 0.13);
    nose.position.set(0, -headR * 0.08, headR * 0.94);
    headG.add(nose);

    const mouth = new THREE.Mesh(UNIT_GEO.mouth, SHARED_MAT.mouth);
    mouth.scale.setScalar(headR);
    mouth.rotation.z = Math.PI * 1.14;
    mouth.position.set(0, -headR * 0.25, headR * 0.87);
    headG.add(mouth);
    root.add(headG);

    const addLimb = (pA, pB, r, mat) => {
      const len = pA.distanceTo(pB);
      if (len < 0.005) return;
      const m = new THREE.Mesh(UNIT_GEO.cyl, mat);
      m.scale.set(r, len, r);
      m.position.copy(pA).add(pB).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(UP_VEC, pB.clone().sub(pA).normalize());
      m.castShadow = m.receiveShadow = true;
      root.add(m);
    };

    const pNeckTop = new THREE.Vector3(holeX, faceY - headR * 0.95, faceZ - 0.02);
    const pShMid = new THREE.Vector3(holeX, shY, shZ);
    const pHipMid = new THREE.Vector3(holeX, hipY, hipZ);
    addLimb(pShMid, pNeckTop, headR * 0.40, SHARED_MAT.skin);

    const shW = H * 0.21;
    const torso = new THREE.Mesh(UNIT_GEO.cyl, mats.shirt);
    torso.scale.set(shW * 0.52, Math.max(0.14, pShMid.distanceTo(pHipMid)), shW * 0.30);
    torso.position.copy(pShMid).add(pHipMid).multiplyScalar(0.5);
    torso.quaternion.setFromUnitVectors(UP_VEC, pShMid.clone().sub(pHipMid).normalize());
    torso.castShadow = torso.receiveShadow = true;
    root.add(torso);

    const stance = H * 0.072;
    [-1, 1].forEach((side) => {
      const pSh = new THREE.Vector3(holeX + side * shW * 0.56, shY - 0.02, shZ);
      const pEl = new THREE.Vector3(holeX + side * shW * 0.70, (shY + hipY) * 0.5, (shZ + hipZ) * 0.5 - 0.04);
      const pHa = new THREE.Vector3(holeX + side * shW * 0.58, hipY - 0.03, faceZ - 0.09);
      addLimb(pSh, pEl, H * 0.026, mats.shirt);
      addLimb(pEl, pHa, H * 0.021, SHARED_MAT.skin);
      const hand = new THREE.Mesh(UNIT_GEO.smallSphere, SHARED_MAT.skin);
      hand.scale.setScalar(H * 0.024);
      hand.position.copy(pHa);
      root.add(hand);

      const pH = new THREE.Vector3(holeX + side * stance, hipY, hipZ);
      const pF = new THREE.Vector3(holeX + side * (stance + 0.02), footY + 0.045, faceZ - 0.16);
      const pK = new THREE.Vector3(holeX + side * (stance + 0.015), (pH.y + pF.y) * 0.5 + 0.02, (pH.z + pF.z) * 0.5 + Math.min(0.24, kneeFwd * 0.72));
      addLimb(pH, pK, H * 0.038, mats.pants);
      addLimb(pK, pF, H * 0.028, mats.pants);

      const knee = new THREE.Mesh(UNIT_GEO.smallSphere, mats.pants);
      knee.scale.setScalar(H * 0.034);
      knee.position.copy(pK);
      root.add(knee);

      const shoe = new THREE.Mesh(UNIT_GEO.box, SHARED_MAT.shoe);
      shoe.scale.set(H * 0.056, 0.055, H * 0.145);
      shoe.position.set(pF.x, footY + 0.028, pF.z + 0.03);
      shoe.castShadow = shoe.receiveShadow = true;
      root.add(shoe);
    });

    return { group: root, deltaCm: Math.round(deltaY * 100) };
  }

  const HUMAN_PALETTES = [
    { shirt: SHARED_MAT.p1Shirt, pants: SHARED_MAT.p1Pants, hair: SHARED_MAT.p1Hair },
    { shirt: SHARED_MAT.p2Shirt, pants: SHARED_MAT.p2Pants, hair: SHARED_MAT.p2Hair },
  ];

  function rebuildHumans() {
    clearGroup(humansGroup);
    poseHud.innerHTML = '';
    const panel = getActivePanel();
    if (!panel || !state.showHumans) { requestRender(); return; }

    const holes = panel.holes || [];
    const cfgs = [state.p1, state.p2];
    holes.slice(0, 2).forEach((hole, idx) => {
      const cfg = cfgs[idx];
      const { group, deltaCm } = createHuman(cfg.heightCm, cfg.stoolCm, hole, HUMAN_PALETTES[idx]);
      humansGroup.add(group);

      const chip = document.createElement('div');
      chip.className = 'hud-chip';
      const dot = document.createElement('span');
      dot.className = 'dot';
      let txt = '自然';
      if (deltaCm > 25) { txt = `しゃがみ ${deltaCm}cm`; dot.classList.add('warn'); }
      else if (deltaCm > 8) { txt = `軽しゃがみ ${deltaCm}cm`; }
      else if (deltaCm < -8) { txt = `不足 ${Math.abs(deltaCm)}cm`; dot.classList.add('err'); }
      const stoolTxt = cfg.stoolCm > 0 ? ` · 台${cfg.stoolCm}cm` : '';
      chip.appendChild(dot);
      const span = document.createElement('span');
      span.innerHTML = `${holes.length > 1 ? `P${idx + 1} ` : ''}${cfg.heightCm}cm${stoolTxt} <span class="muted">(${txt})</span>`;
      chip.appendChild(span);
      poseHud.appendChild(chip);
    });
    requestRender();
  }

  // =========================================================================
  // 6. DEMAND-DRIVEN RENDERER + MULTI-TOUCH ORBIT CAMERA
  // =========================================================================
  const camCtrl = {
    target: new THREE.Vector3(0.75, 1.0, 0.06),
    desiredTarget: new THREE.Vector3(0.75, 1.0, 0.06),
    spherical: new THREE.Spherical(3.6, 1.46, 0.12),
    desiredSpherical: new THREE.Spherical(3.6, 1.46, 0.12),
    pointers: new Map(),
    panning: false,
    prevPinch: 0,
    prevMid: null,
  };

  let rafId = 0;
  const tmpOffset = new THREE.Vector3();

  function requestRender() {
    if (!rafId) rafId = requestAnimationFrame(renderFrame);
  }

  function renderFrame() {
    rafId = 0;
    const lerp = 0.16;
    camCtrl.target.lerp(camCtrl.desiredTarget, lerp);
    camCtrl.spherical.radius += (camCtrl.desiredSpherical.radius - camCtrl.spherical.radius) * lerp;
    camCtrl.spherical.phi += (camCtrl.desiredSpherical.phi - camCtrl.spherical.phi) * lerp;
    camCtrl.spherical.theta += (camCtrl.desiredSpherical.theta - camCtrl.spherical.theta) * lerp;

    tmpOffset.setFromSpherical(camCtrl.spherical);
    camera.position.copy(camCtrl.target).add(tmpOffset);
    camera.lookAt(camCtrl.target);
    renderer.render(scene, camera);

    const dist =
      camCtrl.target.distanceToSquared(camCtrl.desiredTarget) +
      Math.abs(camCtrl.spherical.radius - camCtrl.desiredSpherical.radius) +
      Math.abs(camCtrl.spherical.phi - camCtrl.desiredSpherical.phi) +
      Math.abs(camCtrl.spherical.theta - camCtrl.desiredSpherical.theta);

    if (dist > 0.0005 || camCtrl.pointers.size > 0) requestRender();
  }

  function setCamPreset(preset) {
    state.camPreset = preset;
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === preset));
    const p = getActivePanel();
    const h0 = p && p.holes && p.holes[0] ? p.holes[0] : { cx_cm: 45, cy_cm: 120 };
    const px = panelGroup.position.x;
    const mobZoom = isMobile ? 1.18 : 1.0;

    if (preset === 'front') {
      camCtrl.desiredTarget.set(px, 0.98, 0.06);
      camCtrl.desiredSpherical.set(3.45 * mobZoom, 1.46, 0.12);
    } else if (preset === 'face') {
      camCtrl.desiredTarget.set(px + (h0.cx_cm / 100 - PANEL_W / 2), h0.cy_cm / 100, 0.06);
      camCtrl.desiredSpherical.set(1.25 * mobZoom, 1.52, 0.06);
    } else if (preset === 'back') {
      camCtrl.desiredTarget.set(px, 0.96, -0.25);
      camCtrl.desiredSpherical.set(3.2 * mobZoom, 1.38, Math.PI - 0.42);
    } else if (preset === 'wide') {
      camCtrl.desiredTarget.set(0, 1.15, -0.9);
      camCtrl.desiredSpherical.set(8.6 * mobZoom, 1.28, 0.48);
    }
    requestRender();
  }

  function panCamera(dx, dy) {
    const f = camCtrl.desiredSpherical.radius * 0.0014;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
    camCtrl.desiredTarget.addScaledVector(right, -dx * f);
    camCtrl.desiredTarget.addScaledVector(up, dy * f);
    camCtrl.desiredTarget.y = Math.max(0.2, Math.min(3.5, camCtrl.desiredTarget.y));
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    camCtrl.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camCtrl.panning = e.button === 2 || e.shiftKey;
    camCtrl.prevPinch = 0;
    camCtrl.prevMid = null;
    requestRender();
  });

  canvas.addEventListener('pointermove', (e) => {
    const prev = camCtrl.pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    if (camCtrl.pointers.size === 1) {
      if (camCtrl.panning) panCamera(dx, dy);
      else {
        camCtrl.desiredSpherical.theta -= dx * 0.0065;
        camCtrl.desiredSpherical.phi = Math.max(0.18, Math.min(Math.PI / 2 - 0.03, camCtrl.desiredSpherical.phi - dy * 0.006));
      }
    } else if (camCtrl.pointers.size === 2) {
      const [a, b] = [...camCtrl.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (camCtrl.prevPinch > 0) {
        camCtrl.desiredSpherical.radius = Math.max(0.75, Math.min(18, camCtrl.desiredSpherical.radius * (camCtrl.prevPinch / Math.max(1, dist))));
      }
      if (camCtrl.prevMid) panCamera(mid.x - camCtrl.prevMid.x, mid.y - camCtrl.prevMid.y);
      camCtrl.prevPinch = dist;
      camCtrl.prevMid = mid;
    }
    requestRender();
  });

  const endPtr = (e) => {
    camCtrl.pointers.delete(e.pointerId);
    camCtrl.prevPinch = 0;
    camCtrl.prevMid = null;
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camCtrl.desiredSpherical.radius = Math.max(0.75, Math.min(18, camCtrl.desiredSpherical.radius * (e.deltaY > 0 ? 1.09 : 0.92)));
    requestRender();
  }, { passive: false });

  // =========================================================================
  // 7. PANEL LOADING & UI SYNC
  // =========================================================================
  const texLoader = new THREE.TextureLoader();
  const getActivePanel = () => state.panels.find((p) => p.id === state.activeId) || null;

  function loadPanelTexture(panel, cb) {
    if (state.textures.has(panel.id)) { cb(state.textures.get(panel.id)); return; }
    texLoader.load(panel.image, (tex) => {
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = Math.min(isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
      state.textures.set(panel.id, tex);
      cb(tex);
    }, undefined, () => cb(null));
  }

  function selectPanel(id) {
    const panel = state.panels.find((p) => p.id === id);
    if (!panel) return;
    state.activeId = id;
    const isTwo = (panel.holes || []).length >= 2;
    person2Section.classList.toggle('hidden', !isTwo);
    p1Title.textContent = isTwo ? '人物 1 (上穴)' : '人物';

    if (panel.holes && panel.holes.length) {
      holeSummary.textContent = panel.holes.map((h) => `${h.w_cm.toFixed(1)}×${h.h_cm.toFixed(1)}cm · Y${Math.round(h.cy_cm)}`).join(' / ');
      holeDot.className = panel.holes.some((h) => h.w_cm < 12.5 || h.w_cm > 22 || h.h_cm > 26) ? 'dot warn' : 'dot';
    }
    renderPanelGrid();
    loadPanelTexture(panel, (tex) => {
      if (state.activeId !== panel.id) return;
      buildPanelMesh(panel, tex);
      rebuildHumans();
    });
  }

  function renderPanelGrid() {
    panelGrid.innerHTML = '';
    const list = state.panels.filter((p) =>
      state.filter === 'all' ? true : state.filter === 'custom' ? !!p.custom : p.tag === state.filter
    );
    if (!list.length) {
      panelGrid.innerHTML = `<div class="panel-empty">${state.filter === 'custom' ? '+ Import から追加' : '該当なし'}</div>`;
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach((p) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'panel-card' + (p.id === state.activeId ? ' active' : '');
      card.title = p.label;
      card.innerHTML = `<div class="panel-thumb-wrap"><img class="panel-thumb" src="${p.thumb || p.image}" alt="" loading="lazy"><span class="panel-tag">${p.tag}</span>${p.custom ? '<span class="panel-del" title="削除">×</span>' : ''}</div><span class="panel-name">${p.label.replace(/^[^・]+・/, '')}</span>`;
      if (p.custom) {
        card.querySelector('.panel-del').addEventListener('click', (e) => {
          e.stopPropagation();
          const oldTex = state.textures.get(p.id);
          if (oldTex) { oldTex.dispose(); state.textures.delete(p.id); }
          state.panels = state.panels.filter((x) => x.id !== p.id);
          if (state.activeId === p.id && state.panels.length) selectPanel(state.panels[0].id);
          else renderPanelGrid();
        });
      }
      card.addEventListener('click', () => selectPanel(p.id));
      frag.appendChild(card);
    });
    panelGrid.appendChild(frag);
  }

  // =========================================================================
  // 8. CUSTOM IMAGE IMPORT + AUTO WHITE-HOLE DETECTION
  // =========================================================================
  const importModal = $('importModal');
  const importFileInput = $('importFileInput');
  const importPreviewCanvas = $('importPreviewCanvas');
  const impState = {
    img: null,
    holeCount: 1,
    holes: [
      { cx_cm: 45, cy_cm: 125, w_cm: 16, h_cm: 20 },
      { cx_cm: 62, cy_cm: 80, w_cm: 14, h_cm: 18 },
    ],
  };

  function autoDetectWhiteHoles(img) {
    const W = 180, H = 360;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const ctx = off.getContext('2d');
    ctx.drawImage(img, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3];
      if (a < 80 || (Math.min(r, g, b) > 228 && Math.max(r, g, b) - Math.min(r, g, b) < 24)) mask[i] = 1;
    }
    const vis = new Uint8Array(W * H), q = new Int32Array(W * H), comps = [];
    for (let y = 12; y < H - 18; y++) {
      for (let x = 10; x < W - 10; x++) {
        const idx = y * W + x;
        if (!mask[idx] || vis[idx]) continue;
        let head = 0, tail = 0, minX = x, maxX = x, minY = y, maxY = y, cnt = 0, edge = false;
        q[tail++] = idx; vis[idx] = 1;
        while (head < tail) {
          const cur = q[head++], cx = cur % W, cy = (cur - cx) / W;
          cnt++;
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          if (cx <= 2 || cx >= W - 3 || cy <= 2 || cy >= H - 3) edge = true;
          for (const ni of [cur - 1, cur + 1, cur - W, cur + W]) {
            if (ni >= 0 && ni < W * H && !vis[ni] && mask[ni]) { vis[ni] = 1; q[tail++] = ni; }
          }
        }
        const bw = maxX - minX + 1, bh = maxY - minY + 1;
        const wCm = (bw / W) * 90, hCm = (bh / H) * 180;
        const cyCm = (1 - (minY + maxY) / 2 / H) * 180;
        if (!edge && wCm >= 9 && wCm <= 38 && hCm >= 11 && hCm <= 44 && cnt / (bw * bh) >= 0.52 && cyCm >= 50 && cyCm <= 165) {
          comps.push({ cx_cm: +(((minX + maxX) / 2 / W) * 90).toFixed(1), cy_cm: +cyCm.toFixed(1), w_cm: +wCm.toFixed(1), h_cm: +hCm.toFixed(1), area: cnt });
        }
      }
    }
    return comps.sort((a, b) => b.area - a.area).slice(0, 2).sort((a, b) => b.cy_cm - a.cy_cm);
  }

  function syncImportUI() {
    [0, 1].forEach((i) => {
      const h = impState.holes[i], p = `h${i + 1}`;
      [['x', 'cx_cm'], ['y', 'cy_cm'], ['w', 'w_cm'], ['h', 'h_cm']].forEach(([s, k]) => {
        $(p + s).value = h[k];
        $(p + s + 'Val').textContent = `${h[k].toFixed(1)}cm`;
      });
    });
    $('impHole2Box').classList.toggle('hidden', impState.holeCount < 2);
    document.querySelectorAll('#impHoleCountSeg .seg-btn').forEach((b) => b.classList.toggle('active', +b.dataset.val === impState.holeCount));

    const ctx = importPreviewCanvas.getContext('2d');
    const W = importPreviewCanvas.width, H = importPreviewCanvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!impState.img) return;
    ctx.drawImage(impState.img, 0, 0, W, H);
    for (let i = 0; i < impState.holeCount; i++) {
      const h = impState.holes[i];
      ctx.save();
      ctx.beginPath();
      ctx.ellipse((h.cx_cm / 90) * W, (1 - h.cy_cm / 180) * H, (h.w_cm / 180) * W, (h.h_cm / 360) * H, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(83,121,196,0.24)';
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
        $('importEmpty').classList.add('hidden');
        $('btnApplyImport').disabled = false;
        $('impName').value = file.name.replace(/\.[^.]+$/, '').slice(0, 18);
        const det = autoDetectWhiteHoles(img);
        impState.holeCount = det.length >= 2 ? 2 : 1;
        if (det[0]) impState.holes[0] = det[0];
        if (det[1]) impState.holes[1] = det[1];
        if (!det.length) impState.holes[0] = { cx_cm: 45, cy_cm: 122, w_cm: 16, h_cm: 20 };
        syncImportUI();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function finalizeImport() {
    if (!impState.img) return;
    const holes = impState.holes.slice(0, impState.holeCount).map((h) => ({ ...h }));
    const full = document.createElement('canvas');
    full.width = 600; full.height = 1200;
    const ctx = full.getContext('2d');
    ctx.drawImage(impState.img, 0, 0, 600, 1200);
    ctx.globalCompositeOperation = 'destination-out';
    holes.forEach((h) => {
      ctx.beginPath();
      ctx.ellipse((h.cx_cm / 90) * 600, (1 - h.cy_cm / 180) * 1200, (h.w_cm / 90) * 300, (h.h_cm / 180) * 600, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    const thumb = document.createElement('canvas');
    thumb.width = 120; thumb.height = 240;
    thumb.getContext('2d').drawImage(full, 0, 0, 120, 240);

    const id = 'custom_' + Date.now();
    const tex = new THREE.CanvasTexture(full);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = Math.min(isMobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
    state.textures.set(id, tex);

    state.panels.unshift({
      id,
      label: ($('impName').value || '').trim() || `追加案${state.panels.filter((p) => p.custom).length + 1}`,
      tag: holes.length >= 2 ? '2人' : '1人',
      image: full.toDataURL('image/png'),
      thumb: thumb.toDataURL('image/png'),
      holes,
      custom: true,
    });
    importModal.classList.add('hidden');
    selectPanel(id);
  }

  // =========================================================================
  // 9. EVENT BINDINGS & MOBILE BOTTOM SHEET
  // =========================================================================
  const bindSeg = (id, onChange) => {
    const el = $(id);
    el.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      el.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      onChange(btn.dataset.val);
    });
  };

  // Mobile Bottom Sheet tabs
  const setSheet = (tab) => {
    const next = sidebar.dataset.sheet === tab ? 'closed' : tab;
    sidebar.dataset.sheet = next;
    document.querySelectorAll('.stab').forEach((b) => b.classList.toggle('active', b.dataset.tab === next));
    setTimeout(resize, 20);
  };
  document.querySelectorAll('.stab').forEach((b) => b.addEventListener('click', () => setSheet(b.dataset.tab)));
  $('btnCloseSheet').addEventListener('click', () => setSheet('closed'));

  document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => setCamPreset(b.dataset.cam)));

  $('filterTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.ftab');
    if (!btn) return;
    state.filter = btn.dataset.filter;
    $('filterTabs').querySelectorAll('.ftab').forEach((b) => b.classList.toggle('active', b === btn));
    renderPanelGrid();
  });

  ['p1', 'p2'].forEach((key) => {
    $(key + 'Height').addEventListener('input', (e) => {
      state[key].heightCm = +e.target.value;
      $(key + 'HeightVal').textContent = `${state[key].heightCm}cm`;
      rebuildHumans();
    });
    bindSeg(key + 'StoolSeg', (v) => { state[key].stoolCm = +v; rebuildHumans(); });
  });

  document.querySelectorAll('[data-p][data-h]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.p, h = +b.dataset.h;
    state[k].heightCm = h;
    $(k + 'Height').value = h;
    $(k + 'HeightVal').textContent = `${h}cm`;
    rebuildHumans();
  }));

  bindSeg('matSeg', (v) => {
    state.material = v;
    const p = getActivePanel();
    if (p) { buildPanelMesh(p, state.textures.get(p.id) || null); rebuildHumans(); }
  });
  bindSeg('tentSeg', (v) => {
    state.showTent = v === '1';
    tentGroup.visible = state.showTent;
    panelGroup.position.x = state.showTent ? 0.75 : 0;
    setCamPreset(state.camPreset);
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

  // Modals
  const openImport = (file) => { importModal.classList.remove('hidden'); if (file) handleImportFile(file); };
  $('btnImport').addEventListener('click', () => openImport(null));
  $('closeImport').addEventListener('click', () => importModal.classList.add('hidden'));
  importModal.addEventListener('click', (e) => { if (e.target === importModal) importModal.classList.add('hidden'); });
  $('importEmpty').addEventListener('click', () => importFileInput.click());
  $('btnPickAnother').addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', (e) => { if (e.target.files[0]) handleImportFile(e.target.files[0]); });

  bindSeg('impHoleCountSeg', (v) => { impState.holeCount = +v; syncImportUI(); });
  $('btnAutoDetect').addEventListener('click', () => {
    if (!impState.img) return;
    const det = autoDetectWhiteHoles(impState.img);
    if (det.length) {
      impState.holeCount = det.length >= 2 ? 2 : 1;
      impState.holes[0] = det[0];
      if (det[1]) impState.holes[1] = det[1];
      syncImportUI();
    }
  });
  [0, 1].forEach((i) => [['x', 'cx_cm'], ['y', 'cy_cm'], ['w', 'w_cm'], ['h', 'h_cm']].forEach(([s, k]) => {
    $(`h${i + 1}${s}`).addEventListener('input', (e) => { impState.holes[i][k] = +e.target.value; syncImportUI(); });
  }));
  importPreviewCanvas.addEventListener('click', (e) => {
    if (!impState.img) { importFileInput.click(); return; }
    const r = importPreviewCanvas.getBoundingClientRect();
    const nx = Math.max(0.11, Math.min(0.89, (e.clientX - r.left) / r.width));
    const ny = Math.max(0.08, Math.min(0.78, (e.clientY - r.top) / r.height));
    const idx = e.shiftKey && impState.holeCount === 2 ? 1 : 0;
    impState.holes[idx].cx_cm = +(nx * 90).toFixed(1);
    impState.holes[idx].cy_cm = +((1 - ny) * 180).toFixed(1);
    syncImportUI();
  });
  $('btnApplyImport').addEventListener('click', finalizeImport);

  $('btnHelp').addEventListener('click', () => $('helpModal').classList.remove('hidden'));
  $('closeHelp').addEventListener('click', () => $('helpModal').classList.add('hidden'));
  $('helpModal').addEventListener('click', (e) => { if (e.target === $('helpModal')) $('helpModal').classList.add('hidden'); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { importModal.classList.add('hidden'); $('helpModal').classList.add('hidden'); } });

  // Viewport drag & drop
  const dropOverlay = $('dropOverlay');
  let dragDepth = 0;
  viewportWrap.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; dropOverlay.classList.add('show'); });
  viewportWrap.addEventListener('dragover', (e) => e.preventDefault());
  viewportWrap.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dropOverlay.classList.remove('show'); });
  viewportWrap.addEventListener('drop', (e) => {
    e.preventDefault(); dragDepth = 0; dropOverlay.classList.remove('show');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) openImport(file);
  });

  // Resize observer (smoothly tracks mobile bottom-sheet open/close & orientation changes)
  function resize() {
    const w = viewportWrap.clientWidth, h = viewportWrap.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    requestRender();
  }
  new ResizeObserver(resize).observe(viewportWrap);
  resize();

  // Bootstrap
  fetch('assets/panels.json')
    .then((r) => r.json())
    .then((list) => {
      state.panels = list;
      setCamPreset('front');
      if (list.length) selectPanel(list[0].id);
    })
    .catch(() => { holeSummary.textContent = '読込エラー'; holeDot.className = 'dot err'; });
})();
