/* Orbit Fusion — original local WebGL sculpture. No textures or network calls. */
(function () {
  'use strict';
  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec3 aTargetColor;
    uniform mat4 uModel;
    uniform mat4 uViewProjection;
    uniform float uMorph;
    uniform float uPointSize;
    uniform float uPulse;
    uniform float uKind;
    varying vec3 vLocal;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec3 vTint;
    void main() {
      vec4 world = uModel * vec4(aPosition, 1.0);
      vLocal = aPosition;
      vWorld = world.xyz;
      vNormal = mat3(uModel) * aNormal;
      vTint = mix(aNormal, aTargetColor, uMorph);
      gl_Position = uViewProjection * world;
      // The sphere-shaded marker surface sits slightly ahead of its track center.
      if (uKind > 2.5) gl_Position.z -= 0.003 * gl_Position.w;
      gl_PointSize = clamp(uPointSize * 2.35 / max(0.4, gl_Position.w) * (1.0 + uPulse * 0.10), 1.0, 48.0);
    }
  `;
  const fragmentSource = `
    precision highp float;
    uniform vec3 uEye;
    uniform float uKind;
    uniform float uFocus;
    uniform float uProgress;
    uniform float uPulse;
    varying vec3 vLocal;
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec3 vTint;
    void main() {
      vec3 light = normalize(vec3(-0.65, 0.9, 0.90));
      vec3 view = normalize(uEye - vWorld);
      if (uKind > 2.5) {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        p.y = -p.y;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        vec3 n = normalize(vec3(p, sqrt(max(0.0, 1.0 - r2))));
        float diffuse = max(dot(n, light), 0.0);
        float shine = pow(max(dot(n, normalize(light + vec3(0.0, 0.0, 1.0))), 0.0), 35.0);
        float edge = 1.0 - smoothstep(0.82, 1.0, r2);
        vec3 color = vTint * (0.31 + diffuse * 0.85) + vec3(0.86, 0.92, 1.0) * shine * 0.63;
        color += vTint * pow(1.0 - n.z, 3.0) * 0.30;
        gl_FragColor = vec4(pow(max(color, vec3(0.0)), vec3(0.84)), edge);
        return;
      }
      vec3 n = normalize(vNormal);
      float facing = max(dot(n, view), 0.0);
      float diffuse = max(dot(n, light), 0.0);
      if (uKind > 1.5) {
        float rim = pow(1.0 - facing, 5.0);
        gl_FragColor = vec4(vec3(0.39, 0.48, 0.80), rim * (0.12 + 0.26 * diffuse));
        return;
      }
      vec3 reflected = reflect(-view, n);
      if (uKind > 0.5) {
        float specular = pow(max(dot(n, normalize(light + view)), 0.0), 45.0);
        vec3 color = vec3(0.76, 0.53, 0.31) * (0.38 + diffuse * 0.76);
        color += vec3(0.98, 0.88, 0.72) * specular * 0.8;
        gl_FragColor = vec4(pow(color, vec3(0.82)), 1.0);
        return;
      }
      float upper = smoothstep(-0.4, 0.9, n.y);
      float softbox = pow(max(dot(reflected, normalize(vec3(-0.70, 1.20, -0.35))), 0.0), 18.0);
      float softLight = pow(max(dot(reflected, normalize(vec3(0.58, 0.78, 0.80))), 0.0), 9.0);
      float glint = pow(max(dot(reflected, normalize(vec3(-0.60, 1.10, -0.25))), 0.0), 80.0);
      float ribbon = sin(vLocal.y * 8.0 + vLocal.x * 5.5 + sin(vLocal.z * 6.0));
      vec3 navy = mix(vec3(0.018, 0.029, 0.067), vec3(0.070, 0.108, 0.210), upper);
      navy *= 0.96 + ribbon * 0.035;
      vec3 color = navy * (0.43 + diffuse * 0.74);
      color += vec3(0.47, 0.57, 0.80) * softbox * 0.75;
      color += vec3(0.22, 0.28, 0.46) * softLight * 0.13;
      color += vec3(0.91, 0.90, 0.95) * glint * 0.22;
      float fresnel = pow(1.0 - facing, 3.5);
      color += vec3(0.21, 0.30, 0.55) * fresnel * (0.22 + diffuse * 0.36 + uProgress * 0.035 + uPulse * 0.04);
      color *= 1.0 - uFocus * 0.08;
      gl_FragColor = vec4(pow(max(color, vec3(0.0)), vec3(0.82)), 1.0);
    }
  `;
  function multiply(a,b) {
    const out=new Float32Array(16);
    for(let c=0;c<4;c++)for(let r=0;r<4;r++){let value=0;for(let k=0;k<4;k++)value+=a[k*4+r]*b[c*4+k];out[c*4+r]=value;}
    return out;
  }
  const identity=()=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
  function rotateX(a){const c=Math.cos(a),s=Math.sin(a);return new Float32Array([1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]);}
  function rotateY(a){const c=Math.cos(a),s=Math.sin(a);return new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]);}
  function rotateZ(a){const c=Math.cos(a),s=Math.sin(a);return new Float32Array([c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]);}
  function scaled(matrix,amount){const out=new Float32Array(matrix);for(let c=0;c<3;c++)for(let r=0;r<3;r++)out[c*4+r]*=amount;return out;}
  function projection(aspect,distance){
    const f=1/Math.tan(40*Math.PI/360),near=.1,far=20;
    const p=new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0]);
    const view=identity();view[14]=-distance;return multiply(p,view);
  }
  function vertex(out,x,y,z,nx,ny,nz){out.push(x,y,z,nx,ny,nz,0,0,0);}
  function sphereGeometry(latitudes=48,longitudes=72){
    const vertices=[],indices=[];
    for(let y=0;y<=latitudes;y++){const t=y*Math.PI/latitudes;for(let x=0;x<=longitudes;x++){const p=x*2*Math.PI/longitudes,sx=Math.sin(t)*Math.cos(p),sy=Math.cos(t),sz=Math.sin(t)*Math.sin(p);vertex(vertices,sx,sy,sz,sx,sy,sz);}}
    for(let y=0;y<latitudes;y++)for(let x=0;x<longitudes;x++){const a=y*(longitudes+1)+x,b=a+longitudes+1;indices.push(a,a+1,b,a+1,b+1,b);}
    return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices),points:false};
  }
  function trackGeometry(segments=192,sides=8){
    const vertices=[],indices=[];
    for(let i=0;i<=segments;i++){const a=i*Math.PI*2/segments,ca=Math.cos(a),sa=Math.sin(a);for(let j=0;j<=sides;j++){const b=j*Math.PI*2/sides,cb=Math.cos(b),sb=Math.sin(b);vertex(vertices,ca*(1.55+.009*cb),sa*(1.55+.009*cb),.009*sb,ca*cb,sa*cb,sb);}}
    for(let i=0;i<segments;i++)for(let j=0;j<sides;j++){const a=i*(sides+1)+j,b=a+sides+1;indices.push(a,b,a+1,a+1,b,b+1);}
    return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices),points:false};
  }
  const COLORS={done:[.19,.68,.58],active:[.98,.59,.34],waiting:[.31,.34,.48],skipped:[.20,.23,.32]};
  function activityColors(items){
    const focused=items.findIndex(item=>item.status==='in_progress');
    const eligible=item=>item.status!=='done'&&item.status!=='skipped'&&item.ready!==false;
    const selected=items.findIndex(item=>item.next&&eligible(item));
    const next=selected>=0?selected:focused>=0?focused:items.findIndex(eligible);
    return items.map((item,index)=>(item.status==='done'?COLORS.done:item.status==='skipped'?COLORS.skipped:index===next?COLORS.active:COLORS.waiting).slice());
  }
  function markerGeometry(items,previous,next){
    const vertices=[],indices=[];
    items.forEach((item,index)=>{const x=items.length===1?0:-1.42+2.84*index/(items.length-1),y=-Math.sqrt(1.55*1.55-x*x);vertices.push(x,y,0,...previous[index],...next[index]);indices.push(index);});
    return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices),points:true};
  }
  function invoke(callback,value){if(typeof callback==='function')try{callback(value);}catch(_){}}

  globalThis.createFusionScene=function(canvas,options={}){
    let gl=null,program=null,sphere=null,track=null,markers=null,locations=null,observer=null,frame=null;
    let destroyed=false,lost=false,ready=false,sceneVisible=true,pixelRatio=1;
    let activities=[],colorsFrom=[],colorsTo=[],activitySignature='[]';
    let angle=.28,focus=0,distance=3.55,progress=0,morph=1,pulse=0,pulseStrength=0;
    let target={angle,focus,distance,progress,morph};
    const doc=canvas&&canvas.ownerDocument||globalThis.document;
    const motionQuery=globalThis.matchMedia?globalThis.matchMedia('(prefers-reduced-motion: reduce)'):null;
    const reduce=()=>Boolean((motionQuery&&motionQuery.matches)||(typeof options.reducedMotion==='function'&&options.reducedMotion()));
    const hidden=()=>{if(!sceneVisible||(doc&&doc.hidden))return true;const box=canvas&&canvas.getBoundingClientRect?canvas.getBoundingClientRect():null;return Boolean(box&&(!(box.width>0)||!(box.height>0)));};
    const now=()=>globalThis.performance?globalThis.performance.now():Date.now();
    const raf=typeof globalThis.requestAnimationFrame==='function'?globalThis.requestAnimationFrame.bind(globalThis):null;
    const caf=typeof globalThis.cancelAnimationFrame==='function'?globalThis.cancelAnimationFrame.bind(globalThis):null;
    const api={setMode,setActivities,setProgress,resize,rotate,destroy,get supported(){return ready&&!lost&&!destroyed;}};
    function status(value,message){ready=value;invoke(options.onStatus,value);if(message)invoke(options.onError,message);}
    function cancel(){if(frame!==null&&caf)caf(frame);frame=null;}
    function settle(){angle=target.angle;focus=target.focus;distance=target.distance;progress=target.progress;morph=target.morph;pulse=0;pulseStrength=0;}
    function releaseMesh(mesh){if(gl&&!lost&&mesh){gl.deleteBuffer(mesh.vertex);gl.deleteBuffer(mesh.index);}}
    function release(){releaseMesh(sphere);releaseMesh(track);releaseMesh(markers);if(gl&&!lost&&program)gl.deleteProgram(program);sphere=null;track=null;markers=null;program=null;locations=null;}
    function shader(type,source){
      const item=gl.createShader(type);if(!item)throw new Error('Orb shader allocation failed');
      gl.shaderSource(item,source);gl.compileShader(item);
      if(!gl.getShaderParameter(item,gl.COMPILE_STATUS)){const detail=gl.getShaderInfoLog(item);gl.deleteShader(item);throw new Error('Orb shader compilation failed: '+detail);}
      return item;
    }
    function upload(geometry){
      const vertexBuffer=gl.createBuffer(),index=gl.createBuffer();
      if(!vertexBuffer||!index){if(vertexBuffer)gl.deleteBuffer(vertexBuffer);if(index)gl.deleteBuffer(index);throw new Error('Orb geometry allocation failed');}
      gl.bindBuffer(gl.ARRAY_BUFFER,vertexBuffer);gl.bufferData(gl.ARRAY_BUFFER,geometry.vertices,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,geometry.indices,gl.STATIC_DRAW);
      return {vertex:vertexBuffer,index,count:geometry.indices.length,points:geometry.points};
    }
    function refreshMarkers(){releaseMesh(markers);markers=null;if(gl&&!lost&&activities.length)markers=upload(markerGeometry(activities,colorsFrom,colorsTo));}
    function initialize(){
      if(destroyed)return;let vs=null,fs=null;
      try{
        gl=canvas&&canvas.getContext?canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,depth:true,preserveDrawingBuffer:false,powerPreference:'low-power'}):null;
        if(!gl)throw new Error('Interactive 3D is unavailable; the static orb remains visible.');
        lost=false;release();vs=shader(gl.VERTEX_SHADER,vertexSource);fs=shader(gl.FRAGMENT_SHADER,fragmentSource);
        program=gl.createProgram();if(!program)throw new Error('Orb program allocation failed');
        gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Orb shader linking failed: '+gl.getProgramInfoLog(program));
        gl.deleteShader(vs);gl.deleteShader(fs);vs=null;fs=null;
        locations={position:gl.getAttribLocation(program,'aPosition'),normal:gl.getAttribLocation(program,'aNormal'),color:gl.getAttribLocation(program,'aTargetColor'),
          model:gl.getUniformLocation(program,'uModel'),vp:gl.getUniformLocation(program,'uViewProjection'),eye:gl.getUniformLocation(program,'uEye'),
          kind:gl.getUniformLocation(program,'uKind'),focus:gl.getUniformLocation(program,'uFocus'),progress:gl.getUniformLocation(program,'uProgress'),
          morph:gl.getUniformLocation(program,'uMorph'),pointSize:gl.getUniformLocation(program,'uPointSize'),pulse:gl.getUniformLocation(program,'uPulse')};
        sphere=upload(sphereGeometry());track=upload(trackGeometry());refreshMarkers();
        gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);status(true);resize();
      }catch(error){if(gl&&!lost){if(vs)gl.deleteShader(vs);if(fs)gl.deleteShader(fs);}release();status(false,String(error&&error.message||error));}
    }
    function draw(mesh,model,kind){
      if(!mesh||!mesh.count)return;
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertex);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);
      for(const [location,offset]of[[locations.position,0],[locations.normal,12],[locations.color,24]]){gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,3,gl.FLOAT,false,36,offset);}
      gl.uniformMatrix4fv(locations.model,false,model);gl.uniform1f(locations.kind,kind);
      gl.drawElements(mesh.points?gl.POINTS:gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
    }
    function render(){
      if(!api.supported||hidden()||!canvas.width||!canvas.height)return;
      if(canvas.isConnected===false){destroy();return;}
      try{
        const aspect=canvas.width/canvas.height,eyeDistance=distance*Math.max(1,1.55/aspect);
        gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
        gl.uniformMatrix4fv(locations.vp,false,projection(aspect,eyeDistance));gl.uniform3f(locations.eye,0,0,eyeDistance);
        gl.uniform1f(locations.focus,focus);gl.uniform1f(locations.progress,progress);gl.uniform1f(locations.morph,morph);gl.uniform1f(locations.pulse,pulse);
        gl.uniform1f(locations.pointSize,Math.max(2,Math.min(17,118/Math.max(6,activities.length)))*pixelRatio);
        const orb=multiply(multiply(rotateZ(-.12),rotateX(.08)),rotateY(angle));
        const orbit=multiply(rotateZ(.13+focus*.035),rotateX(-1.43+focus*.035));
        gl.disable(gl.BLEND);gl.depthMask(true);draw(sphere,orb,0);draw(track,orbit,1);
        gl.enable(gl.BLEND);gl.depthMask(false);draw(sphere,scaled(orb,1.018),2);draw(markers,orbit,3);
        gl.depthMask(true);gl.disable(gl.BLEND);
      }catch(error){cancel();release();status(false,String(error&&error.message||error));}
    }
    function resize(){
      if(!api.supported)return;
      const box=canvas.getBoundingClientRect(),width=box.width||canvas.clientWidth,height=box.height||canvas.clientHeight;
      if(!(width>0&&height>0))return;
      pixelRatio=Math.min(2,Math.max(1,Number(globalThis.devicePixelRatio)||1),1000/width,700/height);
      const w=Math.max(1,Math.round(width*pixelRatio)),h=Math.max(1,Math.round(height*pixelRatio));
      if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;render();
    }
    function transition(milliseconds=520){
      cancel();if(!api.supported)return;
      if(reduce()||hidden()||!raf){settle();render();return;}
      const start=now(),from={angle,focus,distance,progress,morph},strength=pulseStrength;
      const step=timestamp=>{
        frame=null;if(!api.supported)return;if(canvas.isConnected===false){destroy();return;}
        if(hidden()||reduce()){settle();render();return;}
        const t=Math.min(1,Math.max(0,(timestamp-start)/milliseconds)),eased=1-Math.pow(1-t,3);
        angle=from.angle+(target.angle-from.angle)*eased;focus=from.focus+(target.focus-from.focus)*eased;
        distance=from.distance+(target.distance-from.distance)*eased;progress=from.progress+(target.progress-from.progress)*eased;
        morph=from.morph+(target.morph-from.morph)*eased;pulse=Math.sin(t*Math.PI)*strength;
        if(t===1)settle();render();if(t<1&&api.supported)frame=raf(step);
      };frame=raf(step);
    }
    function setMode(mode){
      const modes={today:[0,3.55],focus:[1,3.40],week:[.1,3.65],projects:[.1,3.55],review:[.15,3.65],ideas:[.1,3.65]};
      if(!Object.prototype.hasOwnProperty.call(modes,mode))return;
      sceneVisible=mode==='today'||mode==='focus';
      const [nextFocus,nextDistance]=modes[mode];if(nextFocus===target.focus&&nextDistance===target.distance)return;
      target={...target,focus:nextFocus,distance:nextDistance};transition(650);
    }
    function setActivities(items){
      if(!Array.isArray(items))return;const seen=new Set();
      const next=items.filter(item=>item&&typeof item.id==='string'&&!seen.has(item.id)&&seen.add(item.id)).slice(0,1000)
        .map(item=>({id:item.id,status:['done','skipped','in_progress','partial','planned'].includes(item.status)?item.status:'planned',ready:item.ready!==false,next:item.next===true}));
      const signature=JSON.stringify(next);if(signature===activitySignature)return;
      const previous=new Map(activities.map((item,index)=>[item.id,colorsFrom[index].map((value,n)=>value+(colorsTo[index][n]-value)*morph)]));
      const nextColors=activityColors(next),oldDone=activities.filter(item=>item.status==='done').length;
      colorsFrom=next.map((item,index)=>previous.get(item.id)||nextColors[index].slice());colorsTo=nextColors;
      activities=next;activitySignature=signature;morph=0;target={...target,morph:1};
      pulseStrength=oldDone<activities.filter(item=>item.status==='done').length?1:0;
      if(api.supported)try{refreshMarkers();}catch(error){release();status(false,String(error&&error.message||error));return;}
      transition(440);
    }
    function setProgress(value){if(!Number.isFinite(value))return;const next=Math.max(0,Math.min(1,value));if(next===target.progress)return;target={...target,progress:next};transition(440);}
    function rotate(delta=.22){if(!Number.isFinite(delta))return;target={...target,angle:target.angle+Math.max(-1.2,Math.min(1.2,delta))};transition(620);}
    function motionChanged(){if(reduce()){cancel();settle();render();}}
    function visibilityChanged(){if(hidden()){cancel();settle();}else resize();}
    function contextLost(event){event.preventDefault();cancel();lost=true;release();status(false);}
    function contextRestored(){if(!destroyed){settle();initialize();}}
    function destroy(){
      if(destroyed)return;cancel();if(observer)observer.disconnect();
      if(canvas&&canvas.removeEventListener){canvas.removeEventListener('webglcontextlost',contextLost);canvas.removeEventListener('webglcontextrestored',contextRestored);}
      if(motionQuery&&motionQuery.removeEventListener)motionQuery.removeEventListener('change',motionChanged);
      if(doc&&doc.removeEventListener)doc.removeEventListener('visibilitychange',visibilityChanged);
      release();destroyed=true;status(false);
    }
    if(canvas&&canvas.addEventListener){canvas.addEventListener('webglcontextlost',contextLost,false);canvas.addEventListener('webglcontextrestored',contextRestored,false);}
    if(motionQuery&&motionQuery.addEventListener)motionQuery.addEventListener('change',motionChanged);
    if(doc&&doc.addEventListener)doc.addEventListener('visibilitychange',visibilityChanged);
    initialize();
    if(canvas&&globalThis.ResizeObserver){observer=new ResizeObserver(()=>{if(canvas.isConnected===false)destroy();else resize();});observer.observe(canvas);}
    return api;
  };
})();
