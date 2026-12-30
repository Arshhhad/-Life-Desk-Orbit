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
    varying vec3 vLocal;
    varying vec3 vWorld;
    varying vec3 vNormal;
    float hash(vec3 p) {
      return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
    }
    float noise(vec3 p) {
      vec3 a = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hash(a), hash(a+vec3(1,0,0)), f.x),
                     mix(hash(a+vec3(0,1,0)), hash(a+vec3(1,1,0)), f.x), f.y),
                 mix(mix(hash(a+vec3(0,0,1)), hash(a+vec3(1,0,1)), f.x),
                     mix(hash(a+vec3(0,1,1)), hash(a+vec3(1,1,1)), f.x), f.y), f.z);
    }
    float clouds(vec3 p) {
      float value = 0.0, amplitude = 0.54;
      for (int i=0; i<4; i++) {
        value += noise(p) * amplitude;
        p = p * 2.07 + vec3(2.1, -1.4, 3.7);
        amplitude *= 0.47;
      }
      return value;
    }
    void main() {
      vec3 n = normalize(vNormal);
      vec3 eye = normalize(uEye - vWorld);
      vec3 light = normalize(vec3(-0.75, 0.9, 1.25));
      if (uKind > 1.5) {
        float r = length(vLocal.xy);
        float edge = smoothstep(1.27, 1.31, r) * (1.0-smoothstep(1.69, 1.76, r));
        float bands = 0.55 + 0.23 * sin(r * 150.0) + 0.14 * sin(r * 327.0);
        float gap = 1.0 - 0.78 * exp(-pow((r-1.49)*48.0, 2.0));
        float alpha = clamp(edge * bands * gap * 0.67, 0.0, 0.64);
        vec3 col = mix(vec3(0.40,0.48,0.67), vec3(0.88,0.83,0.71), smoothstep(1.27,1.65,r));
        float shadow = smoothstep(-0.45, 0.25, dot(normalize(vWorld), light));
        col *= 0.45 + shadow * 0.55;
        gl_FragColor = vec4(col, alpha);
      } else if (uKind > 0.5) {
        float rim = pow(1.0-max(dot(n,eye),0.0), 3.8);
        float illumination = 0.25 + 0.75 * max(dot(n,light),0.0);
        gl_FragColor = vec4(vec3(0.29,0.53,0.94), rim*illumination*0.43);
      } else {
        vec3 p = normalize(vLocal);
        float storm = clouds(p * 3.5);
        float bands = sin(p.y * 23.0 + storm * 6.0 + sin(p.x*5.0+p.z*4.0)*1.5);
        float silk = smoothstep(-0.55,0.7,bands);
        vec3 deep = vec3(0.11,0.18,0.36);
        vec3 blue = vec3(0.30,0.45,0.66);
        vec3 violet = vec3(0.48,0.43,0.61);
        vec3 cream = vec3(0.78,0.79,0.73);
        vec3 base = mix(deep,blue,storm*0.85+silk*0.25);
        base = mix(base,violet,smoothstep(0.30,0.72,storm)*(1.0-silk)*0.55);
        float cloud = smoothstep(0.54,0.75,storm+silk*0.18);
        base = mix(base,cream,cloud*0.86);
        float diffuse = max(dot(n, light),0.0);
        float rim = pow(1.0-max(dot(n,eye),0.0),3.0);
        vec3 halfLight = normalize(light+eye);
        float sheen = pow(max(dot(n,halfLight),0.0),35.0)*0.10;
        vec3 color = base*(0.10+diffuse*0.95);
        color += vec3(0.22,0.38,0.77)*rim*(0.12+diffuse*0.31);
        color += vec3(0.94,0.90,0.80)*sheen;
        color = pow(max(color,vec3(0.0)),vec3(0.88));
        gl_FragColor = vec4(color,1.0);
      }
    }
  `;
  function multiply(a,b) {
    const out = new Float32Array(16);
    for(let c=0;c<4;c++) for(let r=0;r<4;r++) {
      let value=0; for(let k=0;k<4;k++) value+=a[k*4+r]*b[c*4+k];
      out[c*4+r]=value;
    }
    return out;
  }
  function rotateX(a) { const c=Math.cos(a),s=Math.sin(a); return new Float32Array([1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]); }
  function rotateY(a) { const c=Math.cos(a),s=Math.sin(a); return new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]); }
  function rotateZ(a) { const c=Math.cos(a),s=Math.sin(a); return new Float32Array([c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]); }
  function scaled(m,s) { const out=new Float32Array(m); for(let c=0;c<3;c++)for(let r=0;r<3;r++)out[c*4+r]*=s;return out; }
  function projection(aspect,distance) {
    const f=1/Math.tan(40*Math.PI/360),near=0.1,far=40;
    const p=new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
    const view=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,-distance,1]);
    return multiply(p,view);
  }
  function sphereGeometry(latitudes=48,longitudes=72) {
    const vertices=[],indices=[];
    for(let y=0;y<=latitudes;y++) {
      const theta=y*Math.PI/latitudes,sy=Math.cos(theta),sr=Math.sin(theta);
      for(let x=0;x<=longitudes;x++) {
        const phi=x*2*Math.PI/longitudes,sx=sr*Math.cos(phi),sz=sr*Math.sin(phi);
        vertices.push(sx,sy,sz,sx,sy,sz);
      }
    }
    for(let y=0;y<latitudes;y++)for(let x=0;x<longitudes;x++) {
      const a=y*(longitudes+1)+x,b=a+longitudes+1;
      indices.push(a,a+1,b,a+1,b+1,b);
    }
    return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices)};
  }
  function ringGeometry(segments=192) {
    const vertices=[],indices=[];
    for(let i=0;i<=segments;i++) {
      const a=i*2*Math.PI/segments;
      for(const radius of [1.27,1.76])vertices.push(Math.cos(a)*radius,Math.sin(a)*radius,0,0,0,1);
    }
    for(let i=0;i<segments;i++){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}
    return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices)};
  }
  function invoke(callback,value) { if(typeof callback==="function")try{callback(value);}catch(_){} }
  globalThis.createLifeDeskPlanet = function(canvas,options={}) {
    let gl=null,program=null,meshes=[],locations=null,observer=null,frame=null;
    let destroyed=false,lost=false,ready=false,angle=0.38,focus=0,targetAngle=angle,targetFocus=focus;
    const motionQuery=globalThis.matchMedia?globalThis.matchMedia("(prefers-reduced-motion: reduce)"):null;
    const reduce=()=>Boolean((motionQuery&&motionQuery.matches)||(typeof options.reducedMotion==="function"&&options.reducedMotion()));
    const now=()=>globalThis.performance?globalThis.performance.now():Date.now();
    const raf=typeof globalThis.requestAnimationFrame==="function"?globalThis.requestAnimationFrame.bind(globalThis):null;
    const caf=typeof globalThis.cancelAnimationFrame==="function"?globalThis.cancelAnimationFrame.bind(globalThis):null;
    const api={render,rotate,setFocus,resize,destroy,get supported(){return ready&&!lost&&!destroyed;}};
    function status(value,message) {ready=value;invoke(options.onStatus,value);if(message)invoke(options.onError,message);}
    function cancel() {if(frame!==null&&caf)caf(frame);frame=null;}
    function release() {
      if(gl&&!lost) {
        meshes.forEach(mesh=>{gl.deleteBuffer(mesh.vertex);gl.deleteBuffer(mesh.index);});
        if(program)gl.deleteProgram(program);
      }
      meshes=[];program=null;locations=null;
    }
    function shader(type,source) {
      const item=gl.createShader(type);if(!item)throw new Error("Shader allocation failed");
      gl.shaderSource(item,source);gl.compileShader(item);
      if(!gl.getShaderParameter(item,gl.COMPILE_STATUS)) {const detail=gl.getShaderInfoLog(item);gl.deleteShader(item);throw new Error("Planet shader could not compile: "+detail);}
      return item;
    }
    function upload(geometry) {
      const vertex=gl.createBuffer(),index=gl.createBuffer();
      if(!vertex||!index){if(vertex)gl.deleteBuffer(vertex);if(index)gl.deleteBuffer(index);throw new Error("Mesh allocation failed");}
      gl.bindBuffer(gl.ARRAY_BUFFER,vertex);gl.bufferData(gl.ARRAY_BUFFER,geometry.vertices,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,geometry.indices,gl.STATIC_DRAW);
      return {vertex,index,count:geometry.indices.length};
    }
    function initialize() {
      if(destroyed)return;
      let vertexShader=null,fragmentShader=null;
      try {
        gl=canvas&&canvas.getContext?canvas.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:true,depth:true,preserveDrawingBuffer:false,powerPreference:"low-power"}):null;
        if(!gl)throw new Error("WebGL is unavailable; the visual fallback remains active.");
        lost=false;release();
        vertexShader=shader(gl.VERTEX_SHADER,vertexSource);fragmentShader=shader(gl.FRAGMENT_SHADER,fragmentSource);
        program=gl.createProgram();if(!program)throw new Error("Program allocation failed");
        gl.attachShader(program,vertexShader);gl.attachShader(program,fragmentShader);gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error("Planet shader could not link: "+gl.getProgramInfoLog(program));
        gl.deleteShader(vertexShader);gl.deleteShader(fragmentShader);vertexShader=null;fragmentShader=null;
        locations={position:gl.getAttribLocation(program,"aPosition"),normal:gl.getAttribLocation(program,"aNormal"),model:gl.getUniformLocation(program,"uModel"),vp:gl.getUniformLocation(program,"uViewProjection"),eye:gl.getUniformLocation(program,"uEye"),kind:gl.getUniformLocation(program,"uKind")};
        meshes=[];meshes.push(upload(sphereGeometry()));meshes.push(upload(ringGeometry()));
        gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        status(true);resize();
      } catch(error) {
        if(gl&&!lost){if(vertexShader)gl.deleteShader(vertexShader);if(fragmentShader)gl.deleteShader(fragmentShader);}
        release();status(false,String(error&&error.message||error));
      }
    }
    function draw(mesh,model,kind) {
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertex);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);
      gl.enableVertexAttribArray(locations.position);gl.vertexAttribPointer(locations.position,3,gl.FLOAT,false,24,0);
      gl.enableVertexAttribArray(locations.normal);gl.vertexAttribPointer(locations.normal,3,gl.FLOAT,false,24,12);
      gl.uniformMatrix4fv(locations.model,false,model);gl.uniform1f(locations.kind,kind);
      gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
    }
    function render() {
      if(!api.supported||!canvas.width||!canvas.height)return;
      try {
        const aspect=canvas.width/canvas.height,distance=(5.2-focus*0.25)/Math.min(1,aspect);
        gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
        gl.uniformMatrix4fv(locations.vp,false,projection(aspect,distance));gl.uniform3f(locations.eye,0,0,distance);
        const planet=multiply(multiply(rotateZ(-0.25),rotateX(0.16+focus*0.06)),rotateY(angle));
        const ring=multiply(rotateZ(-0.37-focus*0.08),rotateX(1.13));
        gl.disable(gl.BLEND);gl.enable(gl.CULL_FACE);gl.depthMask(true);draw(meshes[0],planet,0);
        gl.enable(gl.BLEND);gl.depthMask(false);draw(meshes[0],scaled(planet,1.028),1);
        gl.disable(gl.CULL_FACE);draw(meshes[1],ring,2);
        gl.depthMask(true);gl.enable(gl.CULL_FACE);gl.disable(gl.BLEND);
      } catch(error) {cancel();release();status(false,String(error&&error.message||error));}
    }
    function resize() {
      if(!api.supported)return;
      const box=canvas.getBoundingClientRect(),width=box.width||canvas.clientWidth,height=box.height||canvas.clientHeight;
      if(!width||!height)return;
      const dpr=Math.min(2,Math.max(1,Number(globalThis.devicePixelRatio)||1));
      const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));
      if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;render();
    }
    function transition() {
      cancel();if(!api.supported)return;
      if(reduce()||!raf){angle=targetAngle;focus=targetFocus;render();return;}
      const start=now(),fromAngle=angle,fromFocus=focus;
      const step=(timestamp)=>{
        frame=null;if(!api.supported||canvas.isConnected===false)return;
        const t=Math.min(1,Math.max(0,(timestamp-start)/520)),e=1-Math.pow(1-t,3);
        angle=fromAngle+(targetAngle-fromAngle)*e;focus=fromFocus+(targetFocus-fromFocus)*e;render();
        if(t<1&&api.supported)frame=raf(step);
      };
      frame=raf(step);
    }
    function rotate(delta=0.35) {if(!Number.isFinite(delta))return;targetAngle+=Math.max(-1.5,Math.min(1.5,delta));transition();}
    function setFocus(value) {targetFocus=value?1:0;if(targetFocus===focus)return;transition();}
    function motionChanged() {if(reduce()){cancel();angle=targetAngle;focus=targetFocus;render();}}
    function contextLost(event) {event.preventDefault();cancel();lost=true;release();status(false);}
    function contextRestored() {if(!destroyed)initialize();}
    function destroy() {
      if(destroyed)return;cancel();if(observer)observer.disconnect();
      if(canvas&&canvas.removeEventListener){canvas.removeEventListener("webglcontextlost",contextLost);canvas.removeEventListener("webglcontextrestored",contextRestored);}
      if(motionQuery&&motionQuery.removeEventListener)motionQuery.removeEventListener("change",motionChanged);
      release();destroyed=true;status(false);
    }
    if(canvas&&canvas.addEventListener){canvas.addEventListener("webglcontextlost",contextLost,false);canvas.addEventListener("webglcontextrestored",contextRestored,false);}
    if(motionQuery&&motionQuery.addEventListener)motionQuery.addEventListener("change",motionChanged);
    initialize();
    if(api.supported&&globalThis.ResizeObserver){observer=new ResizeObserver(()=>{if(canvas.isConnected===false){observer.disconnect();return;}resize();});observer.observe(canvas);}
    return api;
  };
})();
