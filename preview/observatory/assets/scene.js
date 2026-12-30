(function () {
  "use strict";

  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uModel;
    uniform mat4 uViewProjection;
    varying vec3 vLocal;
    varying vec3 vWorld;
    varying vec3 vNormal;
    void main() {
      vec4 world = uModel * vec4(aPosition, 1.0);
      vLocal = aPosition;
      vWorld = world.xyz;
      vNormal = mat3(uModel) * aNormal;
      gl_Position = uViewProjection * world;
    }
  `;

  const fragmentSource = `
    precision highp float;
    uniform vec3 uEye;
    uniform float uKind;
    uniform float uFocus;
    uniform float uProgress;
    varying vec3 vLocal;
    varying vec3 vWorld;
    varying vec3 vNormal;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float noise(vec3 p) {
      vec3 a = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(a), hash(a+vec3(1,0,0)), f.x),
                     mix(hash(a+vec3(0,1,0)), hash(a+vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(a+vec3(0,0,1)), hash(a+vec3(1,0,1)), f.x),
                     mix(hash(a+vec3(0,1,1)), hash(a+vec3(1,1,1)), f.x), f.y), f.z);
    }
    float terrain(vec3 p) {
      float value = 0.0, amplitude = 0.53;
      for (int i = 0; i < 5; i++) {
        value += noise(p) * amplitude;
        p = p * 2.08 + vec3(2.7, -1.3, 4.2);
        amplitude *= 0.47;
      }
      return value;
    }
    void main() {
      vec3 n = normalize(vNormal);
      vec3 view = normalize(uEye - vWorld);
      vec3 light = normalize(vec3(-0.72, 1.15, 0.68));
      float facing = max(dot(n, view), 0.0);
      float diffuse = max(dot(n, light), 0.0);
      float quiet = mix(1.0, 0.64, uFocus);
      if (uKind > 0.5) {
        float edge = pow(1.0 - facing, uKind > 1.5 ? 4.2 : 7.0);
        float lit = 0.36 + 0.64 * diffuse;
        vec3 blue = vec3(0.23, 0.49, 0.75);
        vec3 champagne = vec3(0.93, 0.72, 0.43);
        vec3 color = mix(blue, champagne, smoothstep(0.38, 0.91, diffuse));
        float opacity = edge * lit * (uKind > 1.5 ? 0.13 : 0.62);
        gl_FragColor = vec4(color * quiet, opacity);
        return;
      }

      vec3 p = normalize(vLocal);
      float foundation = terrain(p * vec3(3.4, 4.8, 3.9));
      vec3 warp = vec3(foundation * 1.4, foundation * 0.7, foundation * 1.2);
      float continental = terrain(p * vec3(8.5, 12.0, 8.1) + warp);
      float grain = noise(p * 240.0 + vec3(4.6, 9.1, 2.3));
      float narrow = 1.0 - abs(2.0 * noise(p * 62.0 + warp * 3.0) - 1.0);
      float strata = 0.5 + 0.5 * sin(p.y * 137.0 + p.x * 52.0 + continental * 24.0);
      float mineral = smoothstep(0.48, 0.73, continental + foundation * 0.16);
      float veins = pow(narrow, 7.0) * smoothstep(0.38, 0.68, continental);
      vec3 charcoal = vec3(0.026, 0.064, 0.101);
      vec3 slate = vec3(0.115, 0.188, 0.241);
      vec3 sand = vec3(0.57, 0.43, 0.275);
      vec3 base = mix(charcoal, slate, clamp(foundation * 1.08, 0.0, 1.0));
      base = mix(base, sand, mineral * (0.55 + 0.27 * strata));
      base += vec3(0.075, 0.060, 0.040) * veins;
      base *= 0.82 + 0.27 * grain + 0.09 * strata;
      float illumination = 0.085 + pow(diffuse, 0.82) * 1.10;
      vec3 color = base * illumination;
      float rim = pow(1.0 - facing, 6.0);
      color += mix(vec3(0.10, 0.27, 0.43), vec3(0.71, 0.56, 0.36), diffuse)
        * rim * (0.16 + diffuse * 0.30 + uProgress * 0.035);
      vec3 halfLight = normalize(light + view);
      color += vec3(0.28, 0.25, 0.20) * pow(max(dot(n, halfLight), 0.0), 28.0)
        * (0.045 + mineral * 0.075);
      color = pow(max(color, vec3(0.0)), vec3(0.82));
      gl_FragColor = vec4(color * quiet, 1.0);
    }
  `;

  function multiply(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let value = 0;
      for (let k = 0; k < 4; k++) value += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = value;
    }
    return out;
  }
  function rotateX(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]); }
  function rotateY(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]); }
  function rotateZ(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]); }
  function moved(matrix, x, y) { const out = new Float32Array(matrix); out[12] = x; out[13] = y; return out; }
  function scaled(matrix, amount) {
    const out = new Float32Array(matrix);
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 4 + r] *= amount;
    return out;
  }
  function projection(aspect, distance) {
    const f = 1 / Math.tan(34 * Math.PI / 360), near = 0.1, far = 20;
    const p = new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
    const view = new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,-distance,1]);
    return multiply(p, view);
  }
  function sphereGeometry(latitudes = 64, longitudes = 96) {
    const vertices = [], indices = [];
    for (let y = 0; y <= latitudes; y++) {
      const theta = y * Math.PI / latitudes;
      for (let x = 0; x <= longitudes; x++) {
        const phi = x * 2 * Math.PI / longitudes;
        const sx = Math.sin(theta) * Math.cos(phi), sy = Math.cos(theta), sz = Math.sin(theta) * Math.sin(phi);
        vertices.push(sx, sy, sz, sx, sy, sz);
      }
    }
    for (let y = 0; y < latitudes; y++) for (let x = 0; x < longitudes; x++) {
      const a = y * (longitudes + 1) + x, b = a + longitudes + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
    return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
  }
  function invoke(callback, value) { if (typeof callback === "function") { try { callback(value); } catch (_) {} } }

  globalThis.createObservatoryScene = function (canvas, options = {}) {
    let gl = null, program = null, mesh = null, locations = null, observer = null, frame = null;
    let destroyed = false, lost = false, ready = false;
    let angle = 0.32, focus = 0, distance = 2.65, centerX = 0.68, centerY = -0.26, progress = 0;
    let target = { angle, focus, distance, centerX, centerY, progress };
    const doc = canvas && canvas.ownerDocument || globalThis.document;
    const motionQuery = globalThis.matchMedia ? globalThis.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const reduce = () => Boolean((motionQuery && motionQuery.matches) || (typeof options.reducedMotion === "function" && options.reducedMotion()));
    const hidden = () => Boolean(doc && doc.hidden);
    const now = () => globalThis.performance ? globalThis.performance.now() : Date.now();
    const raf = typeof globalThis.requestAnimationFrame === "function" ? globalThis.requestAnimationFrame.bind(globalThis) : null;
    const caf = typeof globalThis.cancelAnimationFrame === "function" ? globalThis.cancelAnimationFrame.bind(globalThis) : null;
    const api = { setMode, setProgress, resize, rotate, destroy, get supported() { return ready && !lost && !destroyed; } };

    function status(value, message) { ready = value; invoke(options.onStatus, value); if (message) invoke(options.onError, message); }
    function cancel() { if (frame !== null && caf) caf(frame); frame = null; }
    function settle() {
      angle = target.angle; focus = target.focus; distance = target.distance;
      centerX = target.centerX; centerY = target.centerY; progress = target.progress;
    }
    function release() {
      if (gl && !lost) {
        if (mesh) { gl.deleteBuffer(mesh.vertex); gl.deleteBuffer(mesh.index); }
        if (program) gl.deleteProgram(program);
      }
      mesh = null; program = null; locations = null;
    }
    function shader(type, source) {
      const item = gl.createShader(type);
      if (!item) throw new Error("Scene shader allocation failed");
      gl.shaderSource(item, source); gl.compileShader(item);
      if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) {
        const detail = gl.getShaderInfoLog(item); gl.deleteShader(item);
        throw new Error("Scene shader compilation failed: " + detail);
      }
      return item;
    }
    function upload(geometry) {
      const vertex = gl.createBuffer(), index = gl.createBuffer();
      if (!vertex || !index) {
        if (vertex) gl.deleteBuffer(vertex); if (index) gl.deleteBuffer(index);
        throw new Error("Scene geometry allocation failed");
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, vertex); gl.bufferData(gl.ARRAY_BUFFER, geometry.vertices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
      return { vertex, index, count: geometry.indices.length };
    }
    function initialize() {
      if (destroyed) return;
      let vs = null, fs = null;
      try {
        gl = canvas && canvas.getContext ? canvas.getContext("webgl", {
          alpha: true, antialias: true, premultipliedAlpha: true,
          depth: true, preserveDrawingBuffer: false, powerPreference: "low-power"
        }) : null;
        if (!gl) throw new Error("Interactive 3D is unavailable; the static scene is active.");
        lost = false; release();
        vs = shader(gl.VERTEX_SHADER, vertexSource); fs = shader(gl.FRAGMENT_SHADER, fragmentSource);
        program = gl.createProgram();
        if (!program) throw new Error("Scene program allocation failed");
        gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Scene shader linking failed: " + gl.getProgramInfoLog(program));
        gl.deleteShader(vs); gl.deleteShader(fs); vs = null; fs = null;
        locations = {
          position: gl.getAttribLocation(program, "aPosition"), normal: gl.getAttribLocation(program, "aNormal"),
          model: gl.getUniformLocation(program, "uModel"), vp: gl.getUniformLocation(program, "uViewProjection"),
          eye: gl.getUniformLocation(program, "uEye"), kind: gl.getUniformLocation(program, "uKind"),
          focus: gl.getUniformLocation(program, "uFocus"), progress: gl.getUniformLocation(program, "uProgress")
        };
        mesh = upload(sphereGeometry());
        gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
        gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        status(true); resize();
      } catch (error) {
        if (gl && !lost) { if (vs) gl.deleteShader(vs); if (fs) gl.deleteShader(fs); }
        release(); status(false, String(error && error.message || error));
      }
    }
    function draw(model, kind) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertex); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index);
      gl.enableVertexAttribArray(locations.position); gl.vertexAttribPointer(locations.position, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(locations.normal); gl.vertexAttribPointer(locations.normal, 3, gl.FLOAT, false, 24, 12);
      gl.uniformMatrix4fv(locations.model, false, model); gl.uniform1f(locations.kind, kind);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }
    function render() {
      if (!api.supported || hidden() || !canvas.width || !canvas.height) return;
      if (canvas.isConnected === false) { destroy(); return; }
      try {
        const aspect = canvas.width / canvas.height;
        const f = 1 / Math.tan(34 * Math.PI / 360);
        const layoutScale = Math.max(1, Math.min(1.42, 1.15 / aspect));
        const eyeDistance = distance * layoutScale;
        const x = centerX * eyeDistance * aspect / f, y = centerY * eyeDistance / f;
        gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(program);
        gl.uniformMatrix4fv(locations.vp, false, projection(aspect, eyeDistance));
        gl.uniform3f(locations.eye, 0, 0, eyeDistance);
        gl.uniform1f(locations.focus, focus); gl.uniform1f(locations.progress, progress);
        const rotation = multiply(multiply(rotateZ(-0.22), rotateX(0.12 + focus * 0.06)), rotateY(angle));
        const planet = moved(rotation, x, y);
        gl.disable(gl.BLEND); gl.depthMask(true); draw(planet, 0);
        gl.enable(gl.BLEND); gl.depthMask(false);
        draw(scaled(planet, 1.012), 1); draw(scaled(planet, 1.034), 2);
        gl.depthMask(true); gl.disable(gl.BLEND);
      } catch (error) { cancel(); release(); status(false, String(error && error.message || error)); }
    }
    function resize() {
      if (!api.supported) return;
      const box = canvas.getBoundingClientRect();
      const width = box.width || canvas.clientWidth, height = box.height || canvas.clientHeight;
      if (!(width > 0 && height > 0)) return;
      const dpr = Math.min(1.6, Math.max(1, Number(globalThis.devicePixelRatio) || 1), 1600 / width, 1000 / height);
      const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      render();
    }
    function transition(milliseconds = 780) {
      cancel();
      if (!api.supported) return;
      if (reduce() || hidden() || !raf) { settle(); render(); return; }
      const start = now(), from = { angle, focus, distance, centerX, centerY, progress };
      const step = (timestamp) => {
        frame = null;
        if (!api.supported) return;
        if (canvas.isConnected === false) { destroy(); return; }
        if (hidden() || reduce()) { settle(); render(); return; }
        const t = Math.min(1, Math.max(0, (timestamp - start) / milliseconds));
        const eased = 1 - Math.pow(1 - t, 3);
        angle = from.angle + (target.angle - from.angle) * eased;
        focus = from.focus + (target.focus - from.focus) * eased;
        distance = from.distance + (target.distance - from.distance) * eased;
        centerX = from.centerX + (target.centerX - from.centerX) * eased;
        centerY = from.centerY + (target.centerY - from.centerY) * eased;
        progress = from.progress + (target.progress - from.progress) * eased;
        if (t === 1) settle();
        render();
        if (t < 1 && api.supported) frame = raf(step);
      };
      frame = raf(step);
    }
    function setMode(mode) {
      const modes = {
        today: [0, 2.65, 0.68, -0.26], focus: [1, 2.05, 0.44, -0.21],
        week: [0.22, 2.85, 0.78, 0.68], projects: [0.16, 2.76, 0.80, 0.58],
        review: [0.28, 2.90, 0.82, 0.67], growth: [0.28, 2.90, 0.82, 0.67],
        ideas: [0.18, 2.80, 0.78, 0.60]
      };
      if (!Object.prototype.hasOwnProperty.call(modes, mode)) return;
      const values = modes[mode];
      if (values[0] === target.focus && values[1] === target.distance && values[2] === target.centerX && values[3] === target.centerY) return;
      target = { ...target, focus: values[0], distance: values[1], centerX: values[2], centerY: values[3] };
      transition();
    }
    function setProgress(value) {
      if (!Number.isFinite(value)) return;
      const next = Math.max(0, Math.min(1, value));
      if (next === target.progress) return;
      target = { ...target, progress: next }; transition(480);
    }
    function rotate(delta = 0.22) {
      if (!Number.isFinite(delta)) return;
      target = { ...target, angle: target.angle + Math.max(-1.2, Math.min(1.2, delta)) }; transition(620);
    }
    function motionChanged() { if (reduce()) { cancel(); settle(); render(); } }
    function visibilityChanged() { if (hidden()) { cancel(); settle(); } else { resize(); } }
    function contextLost(event) { event.preventDefault(); cancel(); lost = true; release(); status(false); }
    function contextRestored() { if (!destroyed) { settle(); initialize(); } }
    function destroy() {
      if (destroyed) return;
      cancel(); if (observer) observer.disconnect();
      if (canvas && canvas.removeEventListener) {
        canvas.removeEventListener("webglcontextlost", contextLost);
        canvas.removeEventListener("webglcontextrestored", contextRestored);
      }
      if (motionQuery && motionQuery.removeEventListener) motionQuery.removeEventListener("change", motionChanged);
      if (doc && doc.removeEventListener) doc.removeEventListener("visibilitychange", visibilityChanged);
      release(); destroyed = true; status(false);
    }
    if (canvas && canvas.addEventListener) {
      canvas.addEventListener("webglcontextlost", contextLost, false);
      canvas.addEventListener("webglcontextrestored", contextRestored, false);
    }
    if (motionQuery && motionQuery.addEventListener) motionQuery.addEventListener("change", motionChanged);
    if (doc && doc.addEventListener) doc.addEventListener("visibilitychange", visibilityChanged);
    initialize();
    if (canvas && globalThis.ResizeObserver) {
      observer = new ResizeObserver(() => { if (canvas.isConnected === false) destroy(); else resize(); });
      observer.observe(canvas);
    }
    return api;
  };
})();
