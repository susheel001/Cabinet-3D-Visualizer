/* ═══════════════════════════════════════════════════════════════════════════
   CABINET VIZ — script.js
   Pipeline: parseCSV → buildHierarchy → renderScene → interactivity

   COORDINATE SYSTEM EXPLANATION
   ─────────────────────────────
   CSV uses a furniture/engineering convention:
     LenX = width,  LenY = depth,  LenZ = height
     PosX = X,      PosY = depth-offset,  PosZ = height-offset

   Three.js uses a Y-up graphics convention:
     width = X axis,  height = Y axis (up),  depth = Z axis

   Mapping (applied in buildHierarchy):
     CSV LenX → Three.js width  (X) — unchanged
     CSV LenY → Three.js depth  (Z) — swap!
     CSV LenZ → Three.js height (Y) — swap!
     CSV PosX → Three.js X      — unchanged
     CSV PosY → Three.js Z      — swap! (depth offset)
     CSV PosZ → Three.js Y      — swap! (height offset)

   HIERARCHY
   ─────────
   Level 0 = Wall    → root reference frame, placed at world origin
   Level 1 = Cabinet → positioned relative to Wall origin using its PosX/Y/Z
   Level 2 = Planks  → positioned relative to Cabinet origin using their PosX/Y/Z
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

// ─── ORBIT CONTROLS (inline, r128 compatible) ────────────────────────────────
(function () {
  THREE.OrbitControls = function (object, domElement) {
    this.object = object;
    this.domElement = domElement;
    this.enabled = true;
    this.target = new THREE.Vector3();
    this.minDistance = 0; this.maxDistance = Infinity;
    this.minPolarAngle = 0; this.maxPolarAngle = Math.PI;
    this.enableDamping = true; this.dampingFactor = 0.07;
    this.enableZoom = true; this.zoomSpeed = 1.0;
    this.enableRotate = true; this.rotateSpeed = 0.9;
    this.enablePan = true;

    var scope = this;
    var STATE = { NONE: -1, ROTATE: 0, DOLLY: 1, PAN: 2 };
    var state = STATE.NONE;
    var spherical = new THREE.Spherical();
    var sphericalDelta = new THREE.Spherical();
    var scale = 1;
    var panOffset = new THREE.Vector3();
    var rotateStart = new THREE.Vector2(), rotateEnd = new THREE.Vector2(), rotateDelta = new THREE.Vector2();
    var dollyStart = new THREE.Vector2(), dollyEnd = new THREE.Vector2(), dollyDelta = new THREE.Vector2();
    var panStart = new THREE.Vector2(), panEnd = new THREE.Vector2(), panDelta = new THREE.Vector2();

    function getZoomScale() { return Math.pow(0.95, scope.zoomSpeed); }
    function rotateLeft(a) { sphericalDelta.theta -= a; }
    function rotateUp(a)   { sphericalDelta.phi   -= a; }

    var _panL = new THREE.Vector3(), _panU = new THREE.Vector3(), _panOff = new THREE.Vector3();
    function panLeft(d, m)  { _panL.setFromMatrixColumn(m, 0); _panL.multiplyScalar(-d); panOffset.add(_panL); }
    function panUp(d, m)    { _panU.setFromMatrixColumn(m, 1); _panU.multiplyScalar(d);  panOffset.add(_panU); }
    function pan(dx, dy) {
      if (scope.object.isPerspectiveCamera) {
        var pos = scope.object.position;
        _panOff.copy(pos).sub(scope.target);
        var td = _panOff.length() * Math.tan((scope.object.fov / 2) * Math.PI / 180);
        panLeft(2 * dx * td / domElement.clientHeight, scope.object.matrix);
        panUp(2 * dy * td / domElement.clientHeight, scope.object.matrix);
      }
    }
    function dollyIn(s)  { scale /= s; }
    function dollyOut(s) { scale *= s; }

    this.update = (function () {
      var offset = new THREE.Vector3();
      var quat = new THREE.Quaternion().setFromUnitVectors(object.up, new THREE.Vector3(0, 1, 0));
      var quatInverse = quat.clone().invert();
      return function update() {
        var pos = scope.object.position;
        offset.copy(pos).sub(scope.target).applyQuaternion(quat);
        spherical.setFromVector3(offset);
        spherical.theta += sphericalDelta.theta * (scope.enableDamping ? scope.dampingFactor : 1);
        spherical.phi   += sphericalDelta.phi   * (scope.enableDamping ? scope.dampingFactor : 1);
        spherical.phi = Math.max(0.001, Math.min(Math.PI - 0.001, spherical.phi));
        spherical.radius *= scale;
        spherical.radius = Math.max(scope.minDistance, Math.min(scope.maxDistance, spherical.radius));
        scope.target.addScaledVector(panOffset, scope.enableDamping ? scope.dampingFactor : 1);
        offset.setFromSpherical(spherical).applyQuaternion(quatInverse);
        pos.copy(scope.target).add(offset);
        scope.object.lookAt(scope.target);
        if (scope.enableDamping) {
          sphericalDelta.theta *= 1 - scope.dampingFactor;
          sphericalDelta.phi   *= 1 - scope.dampingFactor;
          panOffset.multiplyScalar(1 - scope.dampingFactor);
        } else { sphericalDelta.set(0, 0, 0); panOffset.set(0, 0, 0); }
        scale = 1;
      };
    })();

    function onMouseDown(e) {
      if (!scope.enabled) return;
      e.preventDefault();
      if (e.button === 0)      { state = STATE.ROTATE; rotateStart.set(e.clientX, e.clientY); }
      else if (e.button === 1) { state = STATE.DOLLY;  dollyStart.set(e.clientX, e.clientY); }
      else if (e.button === 2) { state = STATE.PAN;    panStart.set(e.clientX, e.clientY); }
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    }
    function onMouseMove(e) {
      if (!scope.enabled) return;
      if (state === STATE.ROTATE) {
        rotateEnd.set(e.clientX, e.clientY);
        rotateDelta.subVectors(rotateEnd, rotateStart).multiplyScalar(scope.rotateSpeed);
        rotateLeft(2 * Math.PI * rotateDelta.x / domElement.clientHeight);
        rotateUp(2 * Math.PI * rotateDelta.y / domElement.clientHeight);
        rotateStart.copy(rotateEnd);
      } else if (state === STATE.DOLLY) {
        dollyEnd.set(e.clientX, e.clientY);
        dollyDelta.subVectors(dollyEnd, dollyStart);
        dollyDelta.y > 0 ? dollyIn(getZoomScale()) : dollyOut(getZoomScale());
        dollyStart.copy(dollyEnd);
      } else if (state === STATE.PAN) {
        panEnd.set(e.clientX, e.clientY);
        panDelta.subVectors(panEnd, panStart);
        pan(panDelta.x, panDelta.y);
        panStart.copy(panEnd);
      }
      scope.update();
    }
    function onMouseUp() {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      state = STATE.NONE;
    }
    function onWheel(e) {
      if (!scope.enabled) return;
      e.preventDefault();
      e.deltaY < 0 ? dollyOut(getZoomScale()) : dollyIn(getZoomScale());
      scope.update();
    }

    domElement.addEventListener('mousedown', onMouseDown);
    domElement.addEventListener('wheel', onWheel, { passive: false });
    domElement.addEventListener('contextmenu', e => e.preventDefault());

    // Touch
    var _tState = STATE.NONE, _tStart = new THREE.Vector2(), _tPinch = 0;
    domElement.addEventListener('touchstart', function (e) {
      e.preventDefault();
      if (e.touches.length === 1) { _tState = STATE.ROTATE; _tStart.set(e.touches[0].pageX, e.touches[0].pageY); }
      else if (e.touches.length === 2) { _tState = STATE.DOLLY; _tPinch = Math.hypot(e.touches[0].pageX - e.touches[1].pageX, e.touches[0].pageY - e.touches[1].pageY); }
    }, { passive: false });
    domElement.addEventListener('touchmove', function (e) {
      e.preventDefault();
      if (_tState === STATE.ROTATE && e.touches.length === 1) {
        var nx = e.touches[0].pageX, ny = e.touches[0].pageY;
        rotateLeft(2 * Math.PI * (nx - _tStart.x) / domElement.clientHeight * scope.rotateSpeed);
        rotateUp(2 * Math.PI * (ny - _tStart.y) / domElement.clientHeight * scope.rotateSpeed);
        _tStart.set(nx, ny); scope.update();
      } else if (_tState === STATE.DOLLY && e.touches.length === 2) {
        var p = Math.hypot(e.touches[0].pageX - e.touches[1].pageX, e.touches[0].pageY - e.touches[1].pageY);
        p > _tPinch ? dollyOut(getZoomScale()) : dollyIn(getZoomScale());
        _tPinch = p; scope.update();
      }
    }, { passive: false });

    // init from camera position
    var _i = new THREE.Vector3().copy(object.position).sub(this.target);
    _i.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(object.up, new THREE.Vector3(0, 1, 0)));
    spherical.setFromVector3(_i);

    this.dispose = function () {
      domElement.removeEventListener('mousedown', onMouseDown);
      domElement.removeEventListener('wheel', onWheel);
    };
  };
})();

// ═══════════════════════════════════════════════════════════════════════════
// APP STATE
// ═══════════════════════════════════════════════════════════════════════════
const App = {
  scene: null, camera: null, renderer: null, controls: null,
  plankMeshes: [],   // [{ mesh, data }]
  labelEls: [],      // [{ el, mesh }]
  selectedMesh: null,
  showPlanks: true,
  wireframe: false,
  labels: true,
  exploded: false,
  explodeOffset: 0,
  explodeCenter: null,
  validation: null,
  sceneReady: false,

  // Material → hex color map
  matColors: {},
  matColorIdx: 0,
  PALETTE: [
    '#1a56db', '#059669', '#d97706', '#dc2626', '#7c3aed',
    '#0891b2', '#c2410c', '#15803d', '#a21caf', '#1e40af'
  ],
};

function getMatColor(mat) {
  if (!App.matColors[mat]) {
    App.matColors[mat] = App.PALETTE[App.matColorIdx % App.PALETTE.length];
    App.matColorIdx++;
  }
  return App.matColors[mat];
}

// ═══════════════════════════════════════════════════════════════════════════
// LOGGING
// ═══════════════════════════════════════════════════════════════════════════
function log(msg, type = 'ok') {
  const area = document.getElementById('log-area');
  const span = document.createElement('span');
  span.className = `log-${type}`;
  span.textContent = msg;
  area.appendChild(span);
  area.appendChild(document.createElement('br'));
  area.scrollTop = area.scrollHeight;
  console[type === 'err' ? 'error' : type === 'warn' ? 'warn' : 'log'](`[${type.toUpperCase()}] ${msg}`);
}

function escapeHTML(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDisplayNumber(value) {
  if (!Number.isFinite(value)) return '-';
  return Number(value.toFixed(2)).toString();
}

function formatPoint(x, y, z) {
  return `(${formatDisplayNumber(x)}, ${formatDisplayNumber(y)}, ${formatDisplayNumber(z)})`;
}

function summarizeValidationEntries(entries) {
  if (!entries.length) return '';
  const preview = entries
    .slice(0, 3)
    .map(entry => `${entry.name} (row ${entry.row})`)
    .join(', ');
  return entries.length > 3 ? `${preview} +${entries.length - 3} more` : preview;
}

function splitCSVRow(line) {
  const cells = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
      continue;
    }

    current += ch;
  }

  cells.push(current.trim());
  return cells;
}

// ═══════════════════════════════════════════════════════════════════════════
// STEP 1 — parseCSV(text)
// Converts raw CSV → array of clean row objects with numeric dimensions.
//
// Handles:
//   • BOM character at start of file
//   • Extra spaces around values
//   • Units like "1362mm" → 1362
//   • Missing / empty cells → NaN (handled later)
// ═══════════════════════════════════════════════════════════════════════════
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) { log('CSV file has no data rows.', 'err'); return []; }

  // Normalize headers: lowercase, trim, remove BOM, replace spaces with underscores
  const headers = splitCSVRow(lines[0].replace(/^\uFEFF/, ''))
    .map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const hasLevelColumn = headers.includes('level') || headers.includes('entity_level');

  log(`Headers found: [${headers.join(', ')}]`);

  // Helper: strip non-numeric chars and parse float
  function toNum(str) {
    if (!str && str !== 0) return NaN;
    const cleaned = String(str).replace(/[^0-9.\-]/g, '');
    return cleaned === '' ? NaN : parseFloat(cleaned);
  }

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Split CSV line with quote awareness so values containing commas stay intact
    const cells = splitCSVRow(line);
    const row = {};
    headers.forEach((h, idx) => { row[h] = cells[idx] !== undefined ? cells[idx] : ''; });

    // Attach parsed numerics with clear names
    row._lenx  = toNum(row.lenx);    // CSV width  → Three.js X
    row._leny  = toNum(row.leny);    // CSV depth  → Three.js Z
    row._lenz  = toNum(row.lenz);    // CSV height → Three.js Y
    row._posx  = toNum(row.posx  || row.x);
    row._posy  = toNum(row.posy  || row.y);
    row._posz  = toNum(row.posz  || row.z);
    const levelValue = row.level || row.entity_level;
    row._level = levelValue === undefined || levelValue === null || String(levelValue).trim() === ''
      ? NaN
      : parseInt(levelValue, 10);
    row._row   = i + 1;

    rows.push(row);
  }

  rows._meta = { headers, hasLevelColumn };
  log(`Parsed ${rows.length} data rows.`);
  return rows;
}

// ═══════════════════════════════════════════════════════════════════════════
// STEP 2 — buildHierarchy(rows)
// Groups rows into Wall / Cabinet / Planks based on 'level' column.
// Applies coordinate remapping here (CSV → Three.js).
//
// WHY REMAP HERE:
//   Keep the rest of the code (renderScene, createBox) in pure Three.js space.
//   This single function is the "translation boundary".
// ═══════════════════════════════════════════════════════════════════════════
function buildHierarchy(rows) {
  const h = { wall: null, cabinet: null, planks: [], skipped: 0 };
  const headers = (rows && rows._meta && rows._meta.headers) || [];
  const hasLevelColumn = !!(rows && rows._meta && rows._meta.hasLevelColumn);

  // Determine entity name field (try common column names in order)
  const nameField = ['entity_name', 'name', 'part_name', 'description', 'item']
    .find(f => rows[0] && f in rows[0]) || headers[0] || 'entity_name';

  const sourceRows = hasLevelColumn
    ? rows
    : rows.map((row, i) => ({ ...row, _level: i === 0 ? 0 : i === 1 ? 1 : 2 }));

  if (!hasLevelColumn && rows.length > 0) {
    log('No "level" column found — inferring: row 1=Wall, row 2=Cabinet, rest=Planks', 'warn');
  }

  sourceRows.forEach(row => {
    const rawName = row[nameField] || row.entity_name || `Row_${row._row}`;
    const level   = row._level;

    // ── VALIDATE DIMENSIONS ──────────────────────────────────────────────
    // Skip anything with zero / negative / NaN dimensions to avoid
    // invisible or inverted geometry in Three.js
    const dimsOK = [row._lenx, row._leny, row._lenz].every(v => !isNaN(v) && v > 0);
    if (!dimsOK) {
      log(`⚠ Skipped "${rawName}" (row ${row._row}) — invalid dims [${row._lenx}, ${row._leny}, ${row._lenz}]`, 'warn');
      h.skipped++;
      return;
    }

    if (![0, 1, 2].includes(level)) {
      log(`⚠ Skipped "${rawName}" (row ${row._row}) — invalid level "${row._level}"`, 'warn');
      h.skipped++;
      return;
    }

    // ── COORDINATE REMAPPING ─────────────────────────────────────────────
    // CSV: LenX=width, LenY=depth, LenZ=height
    // Three.js: width=X, height=Y(up), depth=Z
    // → swap LenY↔LenZ and PosY↔PosZ
    const obj = {
      name:     rawName,
      level,
      width:    row._lenx,          // LenX → Three.js X width
      height:   row._lenz,          // LenZ → Three.js Y height (UP)
      depth:    row._leny,          // LenY → Three.js Z depth
      px:       isNaN(row._posx) ? 0 : row._posx,   // PosX → Three.js X
      py:       isNaN(row._posz) ? 0 : row._posz,   // PosZ → Three.js Y (height offset)
      pz:       isNaN(row._posy) ? 0 : row._posy,   // PosY → Three.js Z (depth offset)
      material: row.material || row.mat || row.material_name || 'Default',
      plank_id: row.plank_id || row.id || row.part_id || String(row._row),
      csvRow:   row._row,
      csvPosition: {
        x: isNaN(row._posx) ? 0 : row._posx,
        y: isNaN(row._posy) ? 0 : row._posy,
        z: isNaN(row._posz) ? 0 : row._posz,
      },
      hasNegativeCsvPosition: [row._posx, row._posy, row._posz].some(v => !isNaN(v) && v < 0),
      rawRow:   row,
    };

    if (level === 0) {
      if (h.wall) {
        log(`Extra wall skipped: "${rawName}" (row ${row._row})`, 'warn');
        h.skipped++;
        return;
      }
      h.wall = obj;
      return;
    }

    if (level === 1) {
      if (h.cabinet) {
        log(`Extra cabinet skipped: "${rawName}" (row ${row._row})`, 'warn');
        h.skipped++;
        return;
      }
      h.cabinet = obj;
      return;
    }

    h.planks.push(obj);
  });

  log(`Hierarchy built → Wall: ${!!h.wall}, Cabinet: ${!!h.cabinet}, Planks: ${h.planks.length}, Skipped: ${h.skipped}`);
  return h;
}

// ═══════════════════════════════════════════════════════════════════════════
// THREE.JS INIT
// ═══════════════════════════════════════════════════════════════════════════
function initThree() {
  const canvas = document.getElementById('three-canvas');
  const wrap   = document.getElementById('canvas-wrap');

  // Scene
  App.scene = new THREE.Scene();
  App.scene.background = new THREE.Color(0xf7f9fc);
  App.scene.fog = new THREE.FogExp2(0xf7f9fc, 0.00025);

  // Camera
  App.camera = new THREE.PerspectiveCamera(42, wrap.clientWidth / wrap.clientHeight, 1, 200000);
  App.camera.position.set(2500, 1800, 2800);
  App.camera.up.set(0, 1, 0);

  // Renderer
  App.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  App.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  App.renderer.setSize(wrap.clientWidth, wrap.clientHeight);
  App.renderer.shadowMap.enabled = true;
  App.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // OrbitControls
  App.controls = new THREE.OrbitControls(App.camera, canvas);
  App.controls.enableDamping = true;
  App.controls.dampingFactor = 0.07;
  App.controls.minDistance = 50;
  App.controls.maxDistance = 80000;

  // Lights
  App.scene.add(new THREE.AmbientLight(0xffffff, 0.55));

  const sun = new THREE.DirectionalLight(0xffffff, 0.9);
  sun.position.set(4000, 6000, 3000);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 100;
  sun.shadow.camera.far  = 20000;
  sun.shadow.camera.left = sun.shadow.camera.bottom = -5000;
  sun.shadow.camera.right = sun.shadow.camera.top  =  5000;
  App.scene.add(sun);

  const fill = new THREE.DirectionalLight(0xe8f0ff, 0.35);
  fill.position.set(-3000, 1000, -2000);
  App.scene.add(fill);

  // Grid — subtle, light gray
  const grid = new THREE.GridHelper(20000, 80, 0xdde3ec, 0xeef1f5);
  grid.position.y = -1;
  grid.userData._persistentHelper = true;
  App.scene.add(grid);

  // Axes (X=red, Y=green, Z=blue)
  const axes = new THREE.AxesHelper(600);
  axes.userData._persistentHelper = true;
  App.scene.add(axes);

  // Render loop
  (function animate() {
    requestAnimationFrame(animate);
    App.controls.update();
    App.renderer.render(App.scene, App.camera);
    updateLabels();
  })();

  // Resize
  window.addEventListener('resize', () => {
    App.camera.aspect = wrap.clientWidth / wrap.clientHeight;
    App.camera.updateProjectionMatrix();
    App.renderer.setSize(wrap.clientWidth, wrap.clientHeight);
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// STEP 3 — createBox({ width, height, depth, x, y, z, color, opacity, name, meta })
//
// Reusable factory for every 3D object in the scene.
//
// POSITIONING NOTE:
//   Three.js BoxGeometry is centered at origin.
//   To align the *bottom-left-front* corner at (x, y, z), we shift:
//     mesh.position = (x + width/2, y + height/2, z + depth/2)
//   This matches how furniture dimensions are usually specified.
// ═══════════════════════════════════════════════════════════════════════════
function createBox({ width, height, depth, x, y, z, color, opacity = 1, name = '', meta = {} }) {
  const geo = new THREE.BoxGeometry(width, height, depth);
  const mat = new THREE.MeshPhongMaterial({
    color: new THREE.Color(color),
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity >= 0.9,
    shininess: 20,
  });

  const mesh = new THREE.Mesh(geo, mat);

  // Shift so bottom-left-front corner is at (x, y, z)
  mesh.position.set(x + width / 2, y + height / 2, z + depth / 2);
  mesh.castShadow    = true;
  mesh.receiveShadow = true;

  // Store metadata for raycasting / UI
  mesh.userData = { name, ...meta, _renderedObject: true };

  // Wireframe edges overlay
  const edges  = new THREE.EdgesGeometry(geo);
  const wfMat  = new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.12 });
  const wfMesh = new THREE.LineSegments(edges, wfMat);
  mesh.add(wfMesh);
  mesh.userData._wf = wfMesh;

  App.scene.add(mesh);
  return mesh;
}

// ═══════════════════════════════════════════════════════════════════════════
// STEP 4 — renderScene(hierarchy)
// Builds the full 3D scene. Clears previous objects first.
// ═══════════════════════════════════════════════════════════════════════════
function renderScene(hierarchy) {
  clearScene();
  const { wall, cabinet, planks } = hierarchy;
  document.getElementById('wall-info').textContent = 'No wall loaded';
  document.getElementById('cabinet-info').textContent = 'No cabinet loaded';
  document.getElementById('planks-info').textContent = '0 planks across 0 materials';
  const validation = {
    skipped: hierarchy.skipped,
    outsideCabinet: [],
    negativePositions: [],
    notes: [],
  };

  // ── WALL (Level 0) ─────────────────────────────────────────────────────
  // The wall is the root reference. We render it as a thin backing slab.
  // It defines (0,0,0) of the world. Cabinet and planks are offset FROM here.
  let wallOX = 0, wallOY = 0, wallOZ = 0;

  if (wall) {
    log(`Wall: "${wall.name}" | ${wall.width} × ${wall.height} × ${wall.depth} mm`);
    wallOX = wall.px; wallOY = wall.py; wallOZ = wall.pz;

    createBox({
      width: wall.width, height: wall.height, depth: wall.depth,
      x: wallOX, y: wallOY, z: wallOZ - wall.depth,
      color: '#cbd5e1', opacity: 0.55,
      name: wall.name,
      meta: { type: 'wall', level: 0 },
    });

    // Update sidebar hierarchy info
    document.getElementById('wall-info').textContent =
      `${wall.name} | ${wall.width}×${wall.height}×${wall.depth} mm`;
  }

  // ── CABINET (Level 1) ──────────────────────────────────────────────────
  // Position = wall_origin + cabinet's own PosX/Y/Z from CSV.
  // Rendered as a semi-transparent volume so planks inside are visible.
  let cabOX = 0, cabOY = 0, cabOZ = 0;

  if (cabinet) {
    log(`Cabinet: "${cabinet.name}" | ${cabinet.width}×${cabinet.height}×${cabinet.depth} mm @ CSV(${cabinet.rawRow._posx}, ${cabinet.rawRow._posy}, ${cabinet.rawRow._posz})`);

    // Cabinet world origin = wall_origin + cabinet offset
    cabOX = wallOX + cabinet.px;
    cabOY = wallOY + cabinet.py;
    cabOZ = wallOZ + cabinet.pz;

    // Transparent body
    createBox({
      width: cabinet.width, height: cabinet.height, depth: cabinet.depth,
      x: cabOX, y: cabOY, z: cabOZ,
      color: '#3b82f6', opacity: 0.07,
      name: cabinet.name,
      meta: { type: 'cabinet', level: 1 },
    });

    // Solid outline (EdgesGeometry at cabinet scale)
    const cabGeo   = new THREE.BoxGeometry(cabinet.width, cabinet.height, cabinet.depth);
    const cabEdges = new THREE.EdgesGeometry(cabGeo);
    const cabLine  = new THREE.LineSegments(cabEdges,
      new THREE.LineBasicMaterial({ color: 0x1a56db, transparent: true, opacity: 0.6 }));
    cabLine.position.set(cabOX + cabinet.width / 2, cabOY + cabinet.height / 2, cabOZ + cabinet.depth / 2);
    cabLine.userData = { _renderedObject: true, type: 'cabinet-outline' };
    App.scene.add(cabLine);

    document.getElementById('cabinet-info').textContent =
      `${cabinet.name} | ${cabinet.width}×${cabinet.height}×${cabinet.depth} mm`;
  }

  // ── PLANKS (Level 2) ───────────────────────────────────────────────────
  // Each plank is positioned relative to the CABINET'S world origin.
  //
  // World position formula:
  //   Three.js X = cabOX + plank.px   (plank's PosX offset)
  //   Three.js Y = cabOY + plank.py   (plank's PosZ remapped to Y)
  //   Three.js Z = cabOZ + plank.pz   (plank's PosY remapped to Z)
  //
  // This ensures planks sit correctly within the cabinet's volume.

  if (!cabinet && planks.length) {
    validation.notes.push({
      kind: 'info',
      title: 'Cabinet bounds check unavailable',
      detail: 'No cabinet row was found, so cabinet-envelope validation could not be applied.',
    });
  }

  const plankParentOX = cabinet ? cabOX : wallOX;
  const plankParentOY = cabinet ? cabOY : wallOY;
  const plankParentOZ = cabinet ? cabOZ : wallOZ;

  const matCounts = {};
  let animDelay = 0;

  planks.forEach((plank, idx) => {
    const color    = getMatColor(plank.material);
    const colorInt = parseInt(color.replace('#', ''), 16);

    // World position: nearest available parent origin + plank offset
    const wx = plankParentOX + plank.px;
    const wy = plankParentOY + plank.py;
    const wz = plankParentOZ + plank.pz;
    const hasNegativeCsvPosition = plank.hasNegativeCsvPosition;
    const outsideCabinet = !!cabinet && (
      wx < cabOX ||
      wy < cabOY ||
      wz < cabOZ ||
      wx + plank.width > cabOX + cabinet.width ||
      wy + plank.height > cabOY + cabinet.height ||
      wz + plank.depth > cabOZ + cabinet.depth
    );

    plank.hasNegativeCsvPosition = hasNegativeCsvPosition;
    plank.outsideCabinet = outsideCabinet;

    if (hasNegativeCsvPosition) {
      validation.negativePositions.push({
        name: plank.name,
        row: plank.csvRow,
      });
    }

    if (outsideCabinet) {
      validation.outsideCabinet.push({
        name: plank.name,
        row: plank.csvRow,
      });
      log(`Plank outside cabinet bounds: "${plank.name}" (row ${plank.csvRow})`, 'warn');
    }

    // Console mapping log (critical for demo explanation)
    console.log(
      `Plank ID ${plank.plank_id} | "${plank.name}" | Row ${plank.rawRow._row}\n` +
      `  CSV → PosX:${plank.rawRow._posx} PosY:${plank.rawRow._posy} PosZ:${plank.rawRow._posz}\n` +
      `  Three.js → X:${wx.toFixed(1)} Y:${wy.toFixed(1)} Z:${wz.toFixed(1)}\n` +
      `  Dims → W:${plank.width} H:${plank.height} D:${plank.depth}`
    );

    const mesh = createBox({
      width: plank.width, height: plank.height, depth: plank.depth,
      x: wx, y: wy, z: wz,
      color,
      opacity: 0.90,
      name: plank.name,
      meta: {
        type: 'plank', level: 2,
        plank_id: plank.plank_id,
        material: plank.material,
        csvRow: plank.csvRow,
        csvPos: formatPoint(plank.csvPosition.x, plank.csvPosition.y, plank.csvPosition.z),
        dims: `${plank.width} × ${plank.height} × ${plank.depth} mm`,
        pos_world: `(${wx.toFixed(0)}, ${wy.toFixed(0)}, ${wz.toFixed(0)})`,
        negativeCsvPosition: hasNegativeCsvPosition,
        outsideCabinet: outsideCabinet,
        _baseX: wx, _baseY: wy, _baseZ: wz,
        _baseCenterX: wx + plank.width / 2,
        _baseCenterY: wy + plank.height / 2,
        _baseCenterZ: wz + plank.depth / 2,
        _plankIdx: idx,
      },
    });

    App.plankMeshes.push({ mesh, data: plank });

    // Material count
    matCounts[plank.material] = (matCounts[plank.material] || 0) + 1;

    // Label
    addLabel(mesh, plank.name || `P${plank.plank_id}`, color);
  });

  // ── UPDATE SIDEBAR ────────────────────────────────────────────────────
  document.getElementById('planks-info').textContent =
    `${planks.length} planks across ${Object.keys(matCounts).length} materials`;

  updateStats(planks.length, matCounts, hierarchy.skipped);
  buildMatList(matCounts);
  App.validation = validation;
  updateValidationPanel(validation);
  buildPlankList(planks);
  App.explodeCenter = getExplodeCenter(cabinet, cabOX, cabOY, cabOZ, wall, wallOX, wallOY, wallOZ, planks);
  applyExplodeState();

  if (cabinet) focusCamera(cabinet, cabOX, cabOY, cabOZ);
  else if (wall) focusCamera(wall, wallOX, wallOY, wallOZ - wall.depth);
  else focusCameraToPlanks();

  // Status bar
  const hasValidationWarnings = validation.skipped > 0 || validation.outsideCabinet.length > 0;
  document.getElementById('status-dot').className = `status-indicator ${hasValidationWarnings ? 'warn' : 'live'}`;
  document.getElementById('status-text').textContent = `${planks.length} planks rendered`;
  document.getElementById('empty-state').classList.add('hidden');
  App.sceneReady = true;

  log(`✓ Scene built: ${planks.length} planks, ${Object.keys(matCounts).length} materials.`);
}

// ═══════════════════════════════════════════════════════════════════════════
// CLEAR SCENE — remove previously rendered objects, keep grid/axes/lights
// ═══════════════════════════════════════════════════════════════════════════
function clearScene() {
  const remove = [];
  App.scene.traverse(obj => {
    if (obj.userData && obj.userData._renderedObject) remove.push(obj);
  });
  // Deduplicate and remove
  [...new Set(remove)].forEach(o => {
    if (o.parent) o.parent.remove(o);
    disposeObject3D(o);
  });

  // Remove HTML labels
  App.labelEls.forEach(({ el }) => el.remove());
  App.labelEls = [];
  App.plankMeshes = [];
  App.selectedMesh = null;

  // Reset material map
  App.matColors = {};
  App.matColorIdx = 0;
  App.explodeCenter = null;
  App.validation = null;
  updateValidationPanel(null);
}

function disposeObject3D(obj) {
  obj.traverse(node => {
    if (node.geometry) node.geometry.dispose();
    if (node.material) {
      if (Array.isArray(node.material)) node.material.forEach(m => m && m.dispose && m.dispose());
      else if (node.material.dispose) node.material.dispose();
    }
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// LABELS — HTML overlays anchored to mesh world positions
// ═══════════════════════════════════════════════════════════════════════════
function addLabel(mesh, text, color) {
  const el = document.createElement('div');
  el.className = 'scene-label';
  el.style.borderLeft = `3px solid ${color}`;
  el.style.color = color;
  el.textContent = text;
  el.style.display = App.labels ? 'block' : 'none';
  document.getElementById('canvas-wrap').appendChild(el);
  App.labelEls.push({ el, mesh });
}

function updateLabels() {
  if (!App.sceneReady) return;
  const v = new THREE.Vector3();
  const wrap = document.getElementById('canvas-wrap');
  App.labelEls.forEach(({ el, mesh }) => {
    if (!App.labels || !mesh.visible) { el.style.display = 'none'; return; }
    v.setFromMatrixPosition(mesh.matrixWorld).project(App.camera);
    if (v.z > 1) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    el.style.left = ((v.x *  0.5 + 0.5) * wrap.clientWidth)  + 'px';
    el.style.top  = ((v.y * -0.5 + 0.5) * wrap.clientHeight) + 'px';
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// RAYCASTING — hover tooltip + click selection
// ═══════════════════════════════════════════════════════════════════════════
const _ray   = new THREE.Raycaster();
const _mouse = new THREE.Vector2();

document.getElementById('three-canvas').addEventListener('mousemove', e => {
  if (!App.sceneReady) return;
  const rect = e.target.getBoundingClientRect();
  _mouse.x =  ((e.clientX - rect.left) / rect.width)  * 2 - 1;
  _mouse.y = -((e.clientY - rect.top)  / rect.height) * 2 + 1;

  _ray.setFromCamera(_mouse, App.camera);
  const hits = _ray.intersectObjects(App.plankMeshes.map(p => p.mesh), false);
  const tip  = document.getElementById('tooltip');

  if (hits.length) {
    const ud = hits[0].object.userData;
    document.getElementById('tip-title').textContent = ud.name || '—';
    document.getElementById('tip-body').innerHTML =
      `ID: <strong>${ud.plank_id}</strong><br/>` +
      `Material: ${ud.material}<br/>` +
      `Dimensions: ${ud.dims}<br/>` +
      `World pos: ${ud.pos_world}`;
    const tipFlags = [];
    if (ud.outsideCabinet) tipFlags.push('outside cabinet');
    if (ud.negativeCsvPosition) tipFlags.push('negative CSV position');
    document.getElementById('tip-title').textContent = ud.name || '-';
    document.getElementById('tip-body').innerHTML =
      `Row: <strong>${escapeHTML(ud.csvRow || '-')}</strong><br/>` +
      `ID: <strong>${escapeHTML(ud.plank_id || '-')}</strong><br/>` +
      `Material: ${escapeHTML(ud.material || '-')}<br/>` +
      `CSV pos: ${escapeHTML(ud.csvPos || '-') }<br/>` +
      `World pos: ${escapeHTML(ud.pos_world || '-')}<br/>` +
      `Dimensions: ${escapeHTML(ud.dims || '-')}<br/>` +
      `Status: ${escapeHTML(tipFlags.join(', ') || 'OK')}`;
    tip.style.display = 'block';
    tip.style.left = (e.clientX - rect.left + 16) + 'px';
    tip.style.top  = (e.clientY - rect.top  - 12) + 'px';
    e.target.style.cursor = 'pointer';
  } else {
    tip.style.display = 'none';
    e.target.style.cursor = 'default';
  }
});

document.getElementById('three-canvas').addEventListener('mouseleave', () => {
  document.getElementById('tooltip').style.display = 'none';
});

document.getElementById('three-canvas').addEventListener('click', e => {
  if (!App.sceneReady) return;
  const rect = e.target.getBoundingClientRect();
  _mouse.x =  ((e.clientX - rect.left) / rect.width)  * 2 - 1;
  _mouse.y = -((e.clientY - rect.top)  / rect.height) * 2 + 1;
  _ray.setFromCamera(_mouse, App.camera);
  const hits = _ray.intersectObjects(App.plankMeshes.map(p => p.mesh), false);

  // Deselect
  if (App.selectedMesh) { App.selectedMesh.material.emissive.setHex(0x000000); App.selectedMesh = null; }

  if (hits.length) {
    App.selectedMesh = hits[0].object;
    App.selectedMesh.material.emissive.setHex(0x2563eb);
    App.selectedMesh.material.emissiveIntensity = 0.25;
    const id = App.selectedMesh.userData.plank_id;
    document.querySelectorAll('.plank-item').forEach(el => {
      const sel = el.dataset.id === String(id);
      el.classList.toggle('selected', sel);
      if (sel) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// CAMERA
// ═══════════════════════════════════════════════════════════════════════════
function focusCamera(obj, ox, oy, oz) {
  if (!obj) return;
  const cx = ox + obj.width  / 2;
  const cy = oy + obj.height / 2;
  const cz = oz + obj.depth  / 2;
  const sz = Math.max(obj.width, obj.height, obj.depth);
  App.controls.target.set(cx, cy, cz);
  App.camera.position.set(cx + sz * 1.1, cy + sz * 0.8, cz + sz * 1.4);
  App.camera.lookAt(cx, cy, cz);
  App.controls.update();
}

function getExplodeCenter(cabinet, cabOX, cabOY, cabOZ, wall, wallOX, wallOY, wallOZ, planks) {
  if (cabinet) {
    return {
      x: cabOX + cabinet.width / 2,
      y: cabOY + cabinet.height / 2,
      z: cabOZ + cabinet.depth / 2,
    };
  }

  if (wall) {
    return {
      x: wallOX + wall.width / 2,
      y: wallOY + wall.height / 2,
      z: wallOZ - wall.depth / 2,
    };
  }

  if (!planks.length) return null;

  const bounds = new THREE.Box3();
  App.plankMeshes.forEach(({ mesh }) => bounds.expandByObject(mesh));
  if (bounds.isEmpty()) return null;
  return bounds.getCenter(new THREE.Vector3());
}

function focusCameraToPlanks() {
  if (!App.plankMeshes.length) return;

  const bounds = new THREE.Box3();
  App.plankMeshes.forEach(({ mesh }) => bounds.expandByObject(mesh));
  if (bounds.isEmpty()) return;

  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 400);
  App.controls.target.copy(center);
  App.camera.position.set(center.x + span * 1.1, center.y + span * 0.8, center.z + span * 1.4);
  App.camera.lookAt(center);
  App.controls.update();
}

function resetCamera() {
  App.camera.position.set(2500, 1800, 2800);
  App.controls.target.set(0, 300, 0);
  App.controls.update();
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPLODE VIEW
// Spreads planks outward from the cabinet center for inspection.
// ═══════════════════════════════════════════════════════════════════════════
function applyExplodeState() {
  App.plankMeshes.forEach(({ mesh }) => {
    const ud = mesh.userData;
    if (ud._baseX === undefined || ud._baseCenterX === undefined) return;

    const width = mesh.geometry.parameters.width;
    const height = mesh.geometry.parameters.height;
    const depth = mesh.geometry.parameters.depth;

    let offsetX = 0;
    let offsetY = 0;
    let offsetZ = 0;

    if (App.exploded && App.explodeCenter) {
      const direction = new THREE.Vector3(
        ud._baseCenterX - App.explodeCenter.x,
        ud._baseCenterY - App.explodeCenter.y,
        ud._baseCenterZ - App.explodeCenter.z
      );

      if (direction.lengthSq() < 1e-6) {
        direction.set(0, 1, 0);
      } else {
        direction.normalize();
      }

      const offset = Math.max(width, height, depth, 80) * 0.45;
      offsetX = direction.x * offset;
      offsetY = direction.y * offset;
      offsetZ = direction.z * offset;
    }

    mesh.position.set(
      ud._baseX + width / 2 + offsetX,
      ud._baseY + height / 2 + offsetY,
      ud._baseZ + depth / 2 + offsetZ
    );
  });

  document.getElementById('btn-explode').classList.toggle('active', App.exploded);
}

function toggleExplode() {
  App.exploded = !App.exploded;
  applyExplodeState();
}

// ═══════════════════════════════════════════════════════════════════════════
// UI — STATS, MATERIAL LIST, PLANK LIST
// ═══════════════════════════════════════════════════════════════════════════
function updateValidationPanel(validation) {
  const skippedEl = document.getElementById('validation-skipped');
  const outsideEl = document.getElementById('validation-outside');
  const negativeEl = document.getElementById('validation-negative');
  const listEl = document.getElementById('validation-list');

  skippedEl.textContent = String(validation?.skipped || 0);
  outsideEl.textContent = String(validation?.outsideCabinet?.length || 0);
  negativeEl.textContent = String(validation?.negativePositions?.length || 0);

  if (!validation) {
    listEl.innerHTML = '<p class="empty-note">Upload a CSV to see validation results.</p>';
    return;
  }

  const items = [];

  if (!validation.skipped && !validation.outsideCabinet.length && !validation.negativePositions.length && !validation.notes.length) {
    listEl.innerHTML = `
      <div class="validation-item ok">
        <strong>Data check passed</strong>
        <p>No skipped rows and no cabinet-bound violations were detected.</p>
      </div>`;
    return;
  }

  if (validation.skipped) {
    items.push(`
      <div class="validation-item warn">
        <strong>${validation.skipped} row(s) skipped</strong>
        <p>Rows with invalid dimensions, invalid levels, or duplicate wall/cabinet parents were ignored safely.</p>
      </div>`);
  }

  if (validation.outsideCabinet.length) {
    items.push(`
      <div class="validation-item warn">
        <strong>${validation.outsideCabinet.length} plank(s) extend outside the cabinet</strong>
        <p>${escapeHTML(summarizeValidationEntries(validation.outsideCabinet))}</p>
      </div>`);
  }

  if (validation.negativePositions.length) {
    items.push(`
      <div class="validation-item info">
        <strong>${validation.negativePositions.length} plank(s) use negative positions</strong>
        <p>${escapeHTML(summarizeValidationEntries(validation.negativePositions))}. Negative positions are allowed and rendered as-is.</p>
      </div>`);
  }

  validation.notes.forEach(note => {
    items.push(`
      <div class="validation-item ${note.kind || 'info'}">
        <strong>${escapeHTML(note.title)}</strong>
        <p>${escapeHTML(note.detail)}</p>
      </div>`);
  });

  listEl.innerHTML = items.join('');
}

function updateStats(plankCount, matCounts, skipped) {
  document.getElementById('stat-planks').textContent   = plankCount;
  document.getElementById('stat-mats').textContent     = Object.keys(matCounts).length;
  document.getElementById('stat-skipped').textContent  = skipped;
  document.getElementById('stat-levels').textContent   = '0 -> 1 -> 2';
  document.getElementById('stat-levels').textContent   = '0→1→2';
}

function buildMatList(matCounts) {
  const el = document.getElementById('mat-list');
  el.innerHTML = '';
  Object.entries(matCounts).forEach(([mat, count]) => {
    const color = getMatColor(mat);
    el.innerHTML += `
      <div class="mat-row">
        <div class="mat-swatch" style="background:${color}"></div>
        <span class="mat-name">${mat}</span>
        <span class="mat-count">${count}</span>
      </div>`;
  });
}

function buildPlankList(planks) {
  const el = document.getElementById('plank-list');
  el.innerHTML = '';
  planks.forEach((p, i) => {
    const color = getMatColor(p.material);
    const item  = document.createElement('div');
    item.className  = 'plank-item';
    item.dataset.id = p.plank_id;
    item.style.animationDelay = `${i * 30}ms`;
    const flags = [];
    if (p.outsideCabinet) flags.push('<span class="plank-flag plank-flag--warn">outside cabinet</span>');
    if (p.hasNegativeCsvPosition) flags.push('<span class="plank-flag plank-flag--info">negative position</span>');
    item.innerHTML = `
      <div class="plank-name">
        <div class="plank-color-dot" style="background:${color}"></div>
        ${p.name}
      </div>
      <div class="plank-meta">ID ${p.plank_id} &nbsp;·&nbsp; ${p.width}×${p.height}×${p.depth} mm &nbsp;·&nbsp; ${p.material}</div>`;

    item.innerHTML = `
      <div class="plank-name">
        <div class="plank-color-dot" style="background:${color}"></div>
        ${escapeHTML(p.name)}
      </div>
      <div class="plank-meta">Row ${p.csvRow} - ID ${escapeHTML(p.plank_id)} - ${p.width}x${p.height}x${p.depth} mm - ${escapeHTML(p.material)}</div>
      ${flags.length ? `<div class="plank-flags">${flags.join('')}</div>` : ''}`;

    item.addEventListener('click', () => {
      const entry = App.plankMeshes.find(m => String(m.data.plank_id) === String(p.plank_id));
      if (!entry) return;
      if (App.selectedMesh) { App.selectedMesh.material.emissive.setHex(0x000000); }
      App.selectedMesh = entry.mesh;
      App.selectedMesh.material.emissive.setHex(0x2563eb);
      App.selectedMesh.material.emissiveIntensity = 0.25;
      document.querySelectorAll('.plank-item').forEach(e => e.classList.remove('selected'));
      item.classList.add('selected');
      App.controls.target.copy(entry.mesh.position);
      App.controls.update();
    });

    el.appendChild(item);
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// TOOLBAR BUTTONS
// ═══════════════════════════════════════════════════════════════════════════
document.getElementById('btn-planks').addEventListener('click', function () {
  App.showPlanks = !App.showPlanks;
  App.plankMeshes.forEach(({ mesh }) => { mesh.visible = App.showPlanks; });
  this.innerHTML = App.showPlanks
    ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/></svg> Hide Planks`
    : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/></svg> Show Planks`;
  this.classList.toggle('active', !App.showPlanks);
});

document.getElementById('btn-wire').addEventListener('click', function () {
  App.wireframe = !App.wireframe;
  App.plankMeshes.forEach(({ mesh }) => {
    mesh.material.wireframe = App.wireframe;
    const wf = mesh.userData._wf;
    if (wf) wf.material.opacity = App.wireframe ? 0.5 : 0.12;
  });
  this.classList.toggle('active', App.wireframe);
});

document.getElementById('btn-labels').addEventListener('click', function () {
  App.labels = !App.labels;
  App.labelEls.forEach(({ el }) => { el.style.display = App.labels ? 'block' : 'none'; });
  this.classList.toggle('active', !App.labels);
});

document.getElementById('btn-explode').addEventListener('click', toggleExplode);

document.getElementById('btn-reset').addEventListener('click', resetCamera);

// ═══════════════════════════════════════════════════════════════════════════
// CSV UPLOAD
// ═══════════════════════════════════════════════════════════════════════════
document.getElementById('csv-input').addEventListener('change', function (e) {
  const file = e.target.files[0];
  if (!file) return;

  document.getElementById('file-name').textContent = file.name;
  document.getElementById('file-badge').classList.remove('hidden');
  document.getElementById('status-dot').className = 'status-indicator';
  document.getElementById('status-text').textContent = 'Parsing CSV...';
  document.getElementById('status-text').textContent = 'Parsing CSV…';
  document.getElementById('log-area').innerHTML = '';
  document.getElementById('status-text').textContent = 'Parsing CSV...';

  log(`Loading: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`);

  // Shimmer loading state
  document.querySelectorAll('.stat-card').forEach(c => c.classList.add('loading'));

  const reader = new FileReader();
  reader.onload = ev => {
    setTimeout(() => {  // small delay lets the UI update first
      try {
        const rows = parseCSV(ev.target.result);
        if (!rows.length) {
          document.querySelectorAll('.stat-card').forEach(c => c.classList.remove('loading'));
          updateValidationPanel(null);
          log('No valid rows found in CSV.', 'err');
          return;
        }
        const hierarchy = buildHierarchy(rows);
        document.querySelectorAll('.stat-card').forEach(c => c.classList.remove('loading'));
        renderScene(hierarchy);
      } catch (err) {
        document.querySelectorAll('.stat-card').forEach(c => c.classList.remove('loading'));
        updateValidationPanel(null);
        log(`Fatal: ${err.message}`, 'err');
        document.getElementById('status-dot').className = 'status-indicator error';
        document.getElementById('status-text').textContent = 'Error - check console';
        document.getElementById('status-text').textContent = 'Error — check console';
        console.error(err);
        document.getElementById('status-text').textContent = 'Error - check console';
      }
    }, 80);
  };
  reader.readAsText(file);
});

// ═══════════════════════════════════════════════════════════════════════════
// DEMO DATA — loaded automatically so the app isn't blank on first open
// ═══════════════════════════════════════════════════════════════════════════
const DEMO_CSV = `entity_name,level,plank_id,lenx,leny,lenz,posx,posy,posz,material
Wall_A,0,0,3000mm,250mm,2400mm,0,0,0,Plaster
Shoerack,1,1,1000mm,270mm,700mm,0,0,0,MDF
back plank,2,2,1362mm,10mm,422mm,0,0,0,inner
top plank,2,3,1362mm,10mm,422mm,0,0,278mm,inner
left plank,2,4,10mm,500mm,424mm,0,0,0mm,inner
right plank,2,5,10mm,500mm,424mm,1352mm,0,0mm,inner
bottom plank,2,6,1362mm,18mm,422mm,0,18mm,0mm,inner
skirting,2,7,1380mm,110mm,10mm,0,-20mm,0,217 DM
Component#137,2,8,1370mm,18mm,460mm,0,18mm,0,217 DM`;

function loadDemo() {
  log('Loading demo cabinet scene…');
  document.getElementById('file-badge').classList.remove('hidden');
  document.getElementById('file-name').textContent = 'sample.csv';
  const rows = parseCSV(DEMO_CSV);
  const hier = buildHierarchy(rows);
  renderScene(hier);
}

// ═══════════════════════════════════════════════════════════════════════════
// BOOT
// ═══════════════════════════════════════════════════════════════════════════
initThree();
loadDemo();
