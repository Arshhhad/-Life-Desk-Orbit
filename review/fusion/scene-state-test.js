const fs = require('fs');
const vm = require('vm');
const assert = require('assert/strict');
const path = require('path');
const dir = __dirname;
const source = fs.readFileSync(path.join(dir, '../../preview/fusion/assets/scene.js'), 'utf8');

function harness(available = true) {
  let clock = 0, id = 0, reduced = false;
  const raf = new Map(), statuses = [], errors = [], listeners = new Map();
  const visibility = new Map(), motionListeners = new Map();
  const document = { hidden:false, addEventListener:(n,f)=>visibility.set(n,f), removeEventListener:n=>visibility.delete(n) };
  const media = { get matches(){return reduced;}, addEventListener:(n,f)=>motionListeners.set(n,f), removeEventListener:n=>motionListeners.delete(n) };
  const box = { width:280, height:170 };
  const canvas = { width:0, height:0, isConnected:true, ownerDocument:document,
    getBoundingClientRect:()=>box, addEventListener:(n,f)=>listeners.set(n,f), removeEventListener:n=>listeners.delete(n) };
  const buffers = [], shaderTexts = [], uniforms = {}, bindings = {}, enabled = new Set();
  let draws = [], clears = 0, observation;
  const gl = {
    VERTEX_SHADER:0x8B31,FRAGMENT_SHADER:0x8B30,COMPILE_STATUS:0x8B81,LINK_STATUS:0x8B82,
    ARRAY_BUFFER:0x8892,ELEMENT_ARRAY_BUFFER:0x8893,STATIC_DRAW:0x88E4,DEPTH_TEST:0x0B71,
    LEQUAL:0x0203,CULL_FACE:0x0B44,BACK:0x0405,SRC_ALPHA:0x0302,ONE_MINUS_SRC_ALPHA:0x0303,
    ONE:1,BLEND:0x0BE2,FLOAT:0x1406,TRIANGLES:4,POINTS:0,UNSIGNED_SHORT:0x1403,COLOR_BUFFER_BIT:0x4000,DEPTH_BUFFER_BIT:0x0100,
    createShader:kind=>({kind}), shaderSource:(s,t)=>{s.source=t;shaderTexts.push({kind:s.kind,source:t});},
    compileShader(){},getShaderParameter:()=>true,getShaderInfoLog:()=>'',deleteShader(){},
    createProgram:()=>({}),attachShader(){},linkProgram(){},getProgramParameter:()=>true,getProgramInfoLog:()=>'',deleteProgram(){},
    getAttribLocation:(_,n)=>({aPosition:0,aNormal:1,aTargetColor:2}[n]),getUniformLocation:(_,n)=>n,
    createBuffer:()=>{const b={id:buffers.length};buffers.push(b);return b;},deleteBuffer:b=>b.deleted=true,
    bindBuffer:(kind,b)=>bindings[kind]=b,bufferData:(kind,data)=>{bindings[kind].data=data.slice();},
    clearColor(){},enable:k=>enabled.add(k),disable:k=>enabled.delete(k),depthFunc(){},cullFace(){},blendFuncSeparate(){},
    viewport(){},clear(){draws=[];clears++;},useProgram(){},enableVertexAttribArray(){},vertexAttribPointer(){},depthMask(){},
    uniformMatrix4fv:(n,_,v)=>uniforms[n]=Array.from(v),uniform3f:(n,a,b,c)=>uniforms[n]=[a,b,c],uniform1f:(n,v)=>uniforms[n]=v,
    drawElements:(primitive,count)=>draws.push({primitive,count,vertex:bindings[0x8892].id,index:bindings[0x8893].id,blend:enabled.has(0x0BE2),uniforms:JSON.parse(JSON.stringify(uniforms))})
  };
  canvas.getContext=()=>available?gl:null;
  const context = {console,Float32Array,Uint16Array,Math,Number,Boolean,Object,String,Date,document,
    performance:{now:()=>clock},matchMedia:()=>media,devicePixelRatio:2,
    requestAnimationFrame:f=>{raf.set(++id,f);return id;},cancelAnimationFrame:n=>raf.delete(n),
    ResizeObserver:class{constructor(f){this.callback=f;observation=this;}observe(){}disconnect(){this.disconnected=true;}}
  };
  vm.runInNewContext(source,context);
  const api=context.createFusionScene(canvas,{onStatus:v=>statuses.push(v),onError:v=>errors.push(v),reducedMotion:()=>false});
  function advance(ms=16.667){clock+=ms;const list=[...raf.values()];raf.clear();list.forEach(f=>f(clock));}
  function finish(){for(let i=0;raf.size&&i<120;i++)advance();assert.equal(raf.size,0,'finite transition');}
  function snapshot(name){
    const used=new Set(draws.flatMap(draw=>[draw.vertex,draw.index]));
    fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify({width:canvas.width,height:canvas.height,shaders:shaderTexts.slice(-2),
      buffers:buffers.filter(b=>used.has(b.id)).map(b=>({id:b.id,type:b.data instanceof Float32Array?'float32':'uint16',data:Buffer.from(b.data.buffer,b.data.byteOffset,b.data.byteLength).toString('base64')})),draws},null,2));
  }
  function markerColors(){const points=draws.find(draw=>draw.primitive===0);if(!points)return [];const data=buffers[points.vertex].data;return Array.from({length:points.count},(_,i)=>Array.from(data.slice(i*9+6,i*9+9)));}
  return {api,canvas,document,context,box,raf,listeners,visibility,motionListeners,errors,statuses,gl,buffers,
    advance,finish,snapshot,markerColors,get draws(){return draws;},get clears(){return clears;},get observation(){return observation;},setReduced:v=>reduced=v};
}
const almost=(actual,expected)=>assert.ok(actual.every((v,i)=>Math.abs(v-expected[i])<1e-6),JSON.stringify({actual,expected}));
const tasks=Array.from({length:6},(_,i)=>({id:'activity-'+i,status:'planned',ready:true}));
const h=harness();
assert.equal(h.api.supported,true);assert.equal(h.draws.length,3);assert.equal(h.raf.size,0);
assert.equal(h.canvas.width,560);assert.equal(h.canvas.height,340);
assert.equal(h.draws[0].count,48*72*6);assert.equal(h.draws[1].count,192*8*6);
assert.ok(h.draws.flatMap(d=>d.uniforms.uModel).every(Number.isFinite));
h.snapshot('scene-neutral');
h.api.setActivities(tasks);h.finish();assert.equal(h.draws.length,4);assert.equal(h.draws[3].count,6);
almost(h.markerColors()[0],[.98,.59,.34]);almost(h.markerColors()[5],[.31,.34,.48]);
h.snapshot('scene-today');
const demo=tasks.map((t,i)=>({...t,status:i<2?'done':'planned'}));
h.api.setActivities(demo);h.advance(120);assert.ok(h.draws[3].uniforms.uPulse>0);assert.ok(h.draws[3].uniforms.uMorph>0&&h.draws[3].uniforms.uMorph<1);h.finish();
assert.equal(h.draws[3].uniforms.uPulse,0);almost(h.markerColors()[0],[.19,.68,.58]);almost(h.markerColors()[1],[.19,.68,.58]);almost(h.markerColors()[2],[.98,.59,.34]);
h.api.setProgress(2/6);h.finish();h.snapshot('scene-demo');
const stableClears=h.clears;h.api.setActivities(demo);assert.equal(h.clears,stableClears);assert.equal(h.raf.size,0);
h.api.setMode('focus');assert.equal(h.raf.size,1);h.finish();
assert.equal(h.draws[0].uniforms.uFocus,1);assert.ok(Math.abs(h.draws[0].uniforms.uEye[2]-3.4)<1e-8);
h.snapshot('scene-focus');
h.api.setActivities([...demo,{id:'extra',status:'planned'}]);h.finish();assert.equal(h.draws[3].count,7);
h.api.setActivities([]);h.finish();assert.equal(h.draws.length,3);
h.api.setActivities(Array.from({length:1000},(_,i)=>({id:String(i),status:'planned'})));h.finish();
assert.equal(h.draws.length,4);assert.equal(h.draws[3].primitive,0);assert.equal(h.draws[3].count,1000);
assert.equal(h.buffers.filter(b=>!b.deleted).length,6,'replaced marker buffers are released');
h.api.setActivities([null,{},...demo,demo[0],{id:'extra',status:'invalid',ready:false}]);h.finish();assert.equal(h.draws[3].count,7);
h.api.setActivities(demo.map((t,i)=>({...t,ready:i>3})));h.finish();almost(h.markerColors()[2],[.31,.34,.48]);almost(h.markerColors()[4],[.98,.59,.34]);
h.api.setActivities(demo.map((t,i)=>({...t,next:i===5})));h.finish();almost(h.markerColors()[2],[.31,.34,.48]);almost(h.markerColors()[5],[.98,.59,.34]);
h.api.setActivities(demo.map((t,i)=>({...t,status:i===3?'in_progress':t.status,next:i===5})));h.finish();almost(h.markerColors()[3],[.31,.34,.48]);almost(h.markerColors()[5],[.98,.59,.34]);
h.api.setActivities(demo.map((t,i)=>({...t,ready:i>3})));h.finish();
h.api.setMode('today');h.advance(100);const beforeHiddenMode=h.clears;h.api.setMode('week');assert.equal(h.raf.size,0);assert.equal(h.clears,beforeHiddenMode);
h.api.setActivities(demo);assert.equal(h.raf.size,0);h.api.setMode('today');h.finish();assert.equal(h.draws[0].uniforms.uFocus,0);
h.api.setProgress(9);h.finish();assert.equal(h.draws[0].uniforms.uProgress,1);
const before=h.clears;h.api.setMode('__proto__');h.api.rotate(NaN);h.api.setProgress(NaN);h.api.setActivities(null);assert.equal(h.clears,before);
h.api.rotate(.3);assert.equal(h.raf.size,1);h.document.hidden=true;h.visibility.get('visibilitychange')();assert.equal(h.raf.size,0);
const hiddenClears=h.clears;h.api.setMode('focus');assert.equal(h.raf.size,0);assert.equal(h.clears,hiddenClears);
h.document.hidden=false;h.visibility.get('visibilitychange')();assert.equal(h.draws[0].uniforms.uFocus,1);
h.setReduced(true);h.api.setMode('today');assert.equal(h.raf.size,0);assert.equal(h.draws[0].uniforms.uFocus,0);
h.setReduced(false);h.api.rotate(.2);h.setReduced(true);h.motionListeners.get('change')();assert.equal(h.raf.size,0);
h.setReduced(false);h.box.width=0;h.box.height=0;const beforeZeroBox=h.clears;h.api.rotate(.2);assert.equal(h.raf.size,0);assert.equal(h.clears,beforeZeroBox);h.box.width=280;h.box.height=170;h.api.resize();
h.context.devicePixelRatio=3;h.box.width=2000;h.box.height=1200;h.api.resize();assert.ok(h.canvas.width<=1000&&h.canvas.height<=700);
let prevented=false;h.listeners.get('webglcontextlost')({preventDefault(){prevented=true;}});assert.ok(prevented);assert.equal(h.api.supported,false);
h.listeners.get('webglcontextrestored')();assert.equal(h.api.supported,true);assert.equal(h.draws[3].count,6);almost(h.markerColors()[2],[.98,.59,.34]);
h.canvas.isConnected=false;h.observation.callback();assert.equal(h.api.supported,false);assert.equal(h.raf.size,0);
assert.equal(h.listeners.size,0);assert.equal(h.visibility.size,0);assert.equal(h.motionListeners.size,0);h.api.destroy();
const fallback=harness(false);assert.equal(fallback.api.supported,false);assert.ok(fallback.errors.length);fallback.api.setActivities(demo);fallback.api.setMode('focus');fallback.api.setProgress(.4);fallback.api.rotate(.2);assert.equal(fallback.raf.size,0);fallback.api.destroy();
console.log('PASS: real activity counts/colors/readiness; explicit hero selection; neutral and demo states; finite completion/mode transitions; marker buffer cleanup; 1000 tasks in one point draw; invalid inputs; hidden view/tab/zero-size pause; reduced motion; DPR cap; context restore; detach/destroy; no-WebGL fallback.');
console.log('Saved exact production shader/buffer/matrix snapshots for native EGL rendering. These checks do not measure browser frame rate.');
