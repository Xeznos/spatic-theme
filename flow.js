(() => {
  const canvas = document.getElementById('flow');
  const home = document.getElementById('home');
  const toggle = document.getElementById('motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl2', {alpha:false, antialias:false, depth:false});
  const fallback = () => { canvas.style.display = toggle.style.display = 'none'; };
  if (!gl) return fallback();

  const vertex = `#version 300 es
    void main() {
      vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
      gl_Position = vec4(p, 0., 1.);
    }`;
  const fragment = `#version 300 es
    precision highp float;
    uniform vec2 resolution, cursor;
    uniform float clock, paper;
    out vec4 pixel;
    float hash(vec2 p) {
      vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
      q += dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p) {
      vec2 i=floor(p), f=fract(p);
      f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                 mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    mat2 rotate(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
    float fall(float x) { return exp(-abs(x)); }
    void main() {
      vec2 uv = gl_FragCoord.xy/resolution;
      float radius = min(resolution.y*.288, resolution.x*.408);
      vec2 p = (uv-vec2(.5,.535))*resolution/radius - cursor*.048;
      p = rotate(-.228+.035*sin(clock*.11)+cursor.y*.08)*p;
      float r = max(length(p),.0001);
      vec2 dir = p/r;
      float d = r-1.;
      float aa = 1./radius;
      float outside = smoothstep(-aa,aa,d);
      float t = clock*.072;
      // A thin inclined disc mapped through a radial lens. The central shadow
      // masks the far side while the near lip crosses in front of it.
      vec2 q = p*(1.-.95/(r*r+.08));
      float y = q.y + .23 - .04*sin(t) + cursor.y*.13;
      float orbit = length(vec2(q.x, y*6.8));
      float radial = orbit-1.56;
      // Advect the veil and the narrow caustic at different angular speeds.
      vec2 spin = rotate(t)*dir;
      float veil = noise(spin*3.4+d*1.2);
      vec2 stream = rotate(1.85*t+.36*veil-.7*d)*dir;
      float haze = .66*veil+.34*noise(stream*11.+d*3.);
      float bright = pow(max(0.,dot(dir,normalize(vec2(-.78,.62)+cursor*.7))),5.);
      float rim = (.10+bright*1.35+.47*pow(max(0.,dir.x),7.))*(.48+haze);
      float corona = rim*(.46*fall(d*8.)+.16*fall(d*2.2))*outside;
      float edge = rim*(.91*fall(d/(aa+.002))+.32*fall(d*85.));
      float echo = d-.025-.008*veil;
      float arc = rim*(.23*fall(echo/(.002+aa))+.065*fall(echo*42.));

      // Filter radial filaments by their projected pixel width, especially
      // where the lens compresses the far side of the disc.
      float footprint = fwidth(orbit);
      float flow = dot(stream,vec2(1.9,1.2));
      float band = noise(vec2(radial*12.+flow*.25,flow+t));
      float thread = noise(vec2(radial*54.+band*1.6,flow*.65-t));
      float rings = band+.55*(thread-.5)*(1.-smoothstep(.35,1.3,footprint*54.));
      float core = .016+.45*footprint;
      float disk = .14*fall(radial*1.55)+.50*fall(radial*9.)+.006*fall(radial/core)/core;
      disk *= (.24+1.48*rings*rings)*outside*(1.-.36*dir.x);
      float lip = p.y+.32+.039*p.x*p.x+cursor.y*.095;
      float fold = noise(vec2(p.x*2.2-t*2.,lip*24.+t));
      float front = .16*fall(lip*17.)+.34*fall((lip+.008*(fold-.5))/(.008+aa));
      front *= (.32+.36*fold)*smoothstep(.4,1.25,abs(p.x))*fall(p.x*.52);

      float light = corona+edge+arc+.58*disk+front;
      float warm = smoothstep(-.25,.86,dir.x+.12*(veil-.5));
      vec3 tint = mix(vec3(.47,.68,1.),vec3(1.,.83,.63),warm);
      vec3 base = vec3(.012,.017,.027)+outside*vec3(.012,.021,.034);
      vec3 glow = tint*light+.42*light*light;
      vec3 color = base+1.-exp(-glow);
      vec3 ink = vec3(.967,.958,.934)-vec3(.043,.039,.03)*outside;
      color = mix(color,ink*exp(-light*mix(vec3(.94,.78,.60),vec3(.62,.82,.98),warm)),paper);
      color += (hash(gl_FragCoord.xy)-.5)*(.009+.012*min(1.,light));
      pixel = vec4(color,1.);
    }`;

  let program, uniforms, frame, last, time=0, paused=reduced.matches;
  let manualPause=false, quality=1, interval=1000/60;
  let elapsed=0, samples=0, misses=0, stable=0;
  let x=0, y=0, tx=0, ty=0;
  function init() {
    program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return fallback();
    gl.useProgram(program);
    uniforms = Object.fromEntries(['resolution','cursor','clock','paper'].map(k=>[k,gl.getUniformLocation(program,k)]));
    sync();
  }
  function draw() {
    gl.uniform2f(uniforms.resolution,canvas.width,canvas.height);
    gl.uniform2f(uniforms.cursor,x,y);
    gl.uniform1f(uniforms.clock,time);
    gl.uniform1f(uniforms.paper,document.documentElement.dataset.theme==='light'?1:0);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  function resize() {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return false;
    const scale=quality*Math.min(devicePixelRatio||1,2,Math.sqrt(2400000/(w*h)));
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    if (canvas.width!==width) canvas.width=width;
    if (canvas.height!==height) canvas.height=height;
    gl.viewport(0,0,width,height);
    return true;
  }
  // Learn faster refresh intervals from rAF. Reduce pixel cost after sustained
  // misses and require several clean windows before probing a higher scale.
  function adapt(dt) {
    if (dt<2) return;
    // A single unusually short callback must not set the budget for the session.
    interval+=(Math.min(1000/60,dt)-interval)*(dt<interval ? .18 : .015);
    elapsed+=dt;
    samples++;
    if (dt>interval*1.45) misses++;
    if (elapsed<750 || samples<8) return;
    const previous=quality;
    stable=misses<=samples*.05 ? stable+1 : 0;
    if (misses>samples*.2) quality=Math.max(.55,quality*.85);
    else if (stable>=3) quality=Math.min(1,quality+.10);
    elapsed=samples=misses=0;
    if (previous!==quality) {
      stable=0;
      resize();
    }
  }
  function tick(now) {
    if (paused || home.hidden || document.hidden || gl.isContextLost()) return;
    const dt=last===undefined ? 0 : Math.min(now-last,80);
    last=now;
    adapt(dt);
    time+=dt*.001;
    const k=1-Math.exp(-dt*.004);
    x+=(tx-x)*k;
    y+=(ty-y)*k;
    draw();
    frame=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    last=undefined;
    elapsed=samples=misses=stable=0;
    interval=1000/60;
    toggle.setAttribute('aria-pressed',String(paused));
    toggle.setAttribute('aria-label',paused?'播放动画':'暂停动画');
    if (!uniforms || home.hidden || document.hidden || gl.isContextLost() || !resize()) return;
    draw();
    if (!paused) frame=requestAnimationFrame(tick);
  }
  window.addEventListener('pointermove',e=>{
    if (paused || home.hidden || e.pointerType==='touch') return;
    tx=e.clientX/innerWidth-.5;
    ty=.5-e.clientY/innerHeight;
  },{passive:true});
  document.documentElement.addEventListener('pointerleave',()=>{tx=ty=0;});
  toggle.addEventListener('click',()=>{
    manualPause=paused=!paused;
    sync();
  });
  reduced.addEventListener('change',()=>{
    paused=manualPause || reduced.matches;
    sync();
  });
  new MutationObserver(sync).observe(home,{attributes:true,attributeFilter:['hidden']});
  new ResizeObserver(sync).observe(canvas);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();cancelAnimationFrame(frame);});
  canvas.addEventListener('webglcontextrestored',init);
  window.addEventListener('palette',sync);
  document.addEventListener('visibilitychange',sync);
  init();
})();
