'use strict';

// A shared renderer is moved between photographs. There is no draw loop at rest.
const GGRDepth = (() => {
  const localFiles = location.protocol === 'file:';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const entries = new Map();
  const canvas = document.createElement('canvas');
  canvas.className = 'depth';
  canvas.setAttribute('aria-hidden','true');
  let renderer, active, frame = 0, last = 0;
  const requested = [0,0,0], position = [0,0,0];

  function script(file) {
    return new Promise((resolve,reject) => {
      const node = document.createElement('script');
      node.src = 'assets/depth/' + file + '.js';
      node.onload = () => { node.remove(); resolve(); };
      node.onerror = () => { node.remove(); reject(new Error('Cannot load ' + file)); };
      document.head.append(node);
    });
  }
  function prepare(name, photo) {
    if (entries.has(name)) return entries.get(name).ready;
    const entry = {image:new Image()};
    // The lightbox reuses its image element when navigating between photographs.
    if (!localFiles) entry.image.src = photo.src;
    entries.set(name,entry);
    const files = [script(name)];
    // file: photos have opaque origins and cannot be uploaded directly to WebGL.
    // This local-only resource carries the exact, unchanged WebP bytes.
    if (localFiles) files.push(script(name + '.local'));
    entry.ready = Promise.all(files).then(async () => {
      await entry.image.decode();
      return entry;
    }).catch(() => { entries.delete(name); return null; });
    return entry.ready;
  }
  function mesh(name, cols, rows, data) {
    const bytes = atob(data);
    const heights = new Uint8Array(bytes.length);
    for (let i=0;i<bytes.length;i++) heights[i] = bytes.charCodeAt(i);
    Object.assign(entries.get(name), {cols,rows,heights});
  }
  function local(name, src) {
    const image = new Image();
    image.src = src;
    entries.get(name).image = image;
  }

  function buildRenderer() {
    const gl = canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true});
    if (!gl) return null;
    const pipeline = gl.createProgram();
    function add(type,source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(pipeline,shader);
      gl.deleteShader(shader);
    }
    add(gl.VERTEX_SHADER,[
      '#version 300 es',
      'layout(location=0) in float height;',
      'uniform int columns;',
      'uniform int rows;',
      'uniform vec4 crop;',
      'uniform vec3 motion;',
      'out vec2 uv;',
      'void main(){',
      '  uv = vec2(gl_VertexID % columns,gl_VertexID / columns) / vec2(columns-1,rows-1);',
      '  vec2 ray = (uv - crop.xy) / crop.zw;',
      '  float inverseDepth = 0.19 + height * 0.81;',
      '  float z = 1.0 / inverseDepth;',
      '  vec2 pt = ray * z;',
      '  pt += motion.xy * 0.034;',
      '  vec2 projected = pt / z + motion.xy * 0.001;',
      '  projected *= 1.0 + 0.088 * motion.z - dot(motion.xy, ray) * 0.022;',
      '  gl_Position = vec4(projected * vec2(2.0,-2.0), 0.8 - 1.6*height, 1.0) * z;',
      '}'
    ].join('\n'));
    add(gl.FRAGMENT_SHADER,[
      '#version 300 es',
      'precision highp float;',
      'in vec2 uv;',
      'uniform sampler2D photo;',
      'out vec4 color;',
      'void main(){ color = texture(photo,uv); }'
    ].join('\n'));
    gl.linkProgram(pipeline);
    if (!gl.getProgramParameter(pipeline,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(pipeline));
    gl.useProgram(pipeline);
    const loc = name => gl.getUniformLocation(pipeline,name);
    const colsLoc=loc('columns'), rowsLoc=loc('rows'), cropLoc=loc('crop'), motionLoc=loc('motion');
    const vertices=gl.createBuffer(), triangles=gl.createBuffer(), texture=gl.createTexture();
    gl.bindBuffer(gl.ARRAY_BUFFER,vertices);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,1,gl.UNSIGNED_BYTE,true,0,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
    gl.enable(gl.DEPTH_TEST);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    let count=0, current;
    function upload(entry) {
      if(current === entry) return;
      const {cols,rows,heights,image} = entry;
      if (!count) {
        // All six inverse-depth fields share the same grid topology.
        const indices = new Uint32Array((cols-1)*(rows-1)*6);
        let n=0;
        for(let y=0;y<rows-1;y++) for(let x=0;x<cols-1;x++) {
          const i=y*cols+x;
          indices[n++]=i; indices[n++]=i+1; indices[n++]=i+cols;
          indices[n++]=i+cols; indices[n++]=i+1; indices[n++]=i+cols+1;
        }
        count=indices.length;
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
        gl.uniform1i(colsLoc,cols);
        gl.uniform1i(rowsLoc,rows);
      }
      gl.bufferData(gl.ARRAY_BUFFER,heights,gl.STATIC_DRAW);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.generateMipmap(gl.TEXTURE_2D);
      current=entry;
    }
    return { upload, draw(box){
      const ratio = Math.min(2,devicePixelRatio,2400/box.w);
      const width = Math.round(box.w*ratio), height = Math.round(box.h*ratio);
      if (width!==canvas.width || height!==canvas.height) {
        canvas.width=width; canvas.height=height;
      }
      gl.viewport(0,0,width,height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform4fv(cropLoc,box.crop);
      gl.uniform3fv(motionLoc,position);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
    }};
  }

  // Match object-fit, object-position and the actual letterboxing of the viewer.
  function measure(item) {
    const img=item.photo;
    const width=img.offsetWidth, height=img.offsetHeight;
    const iw=img.naturalWidth, ih=img.naturalHeight;
    if (!width || !height || !iw || !ih) return;
    const contain = item.full;
    const scale = contain ? Math.min(width/iw,height/ih) : Math.max(width/iw,height/ih);
    const w = contain ? iw*scale : width, h = contain ? ih*scale : height;
    const x = img.offsetLeft + (width-w)/2, y = img.offsetTop + (height-h)/2;
    const u = Math.min(1,w/(iw*scale)), v = Math.min(1,h/(ih*scale));
    const centerY = .5 + (item.name==='farm' ? .14*(1-v) : 0);
    item.box = {w,h,crop:[.5,centerY,u,v]};
    Object.assign(canvas.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
  }
  function reset() {
    cancelAnimationFrame(frame);
    frame=last=0;
    canvas.remove();
    if(active) active.photo.style.transform='';
    active=null;
    requested.fill(0);
    position.fill(0);
  }
  function animate(now) {
    frame=0;
    if (!active) return;
    if (!active.ready && !active.fallback) {
      if (!requested[2]) reset();
      return;
    }
    const f=1-Math.exp(-Math.min(50,now-(last||now-16)) / (requested[2] ? 92 : 116));
    last=now;
    let moving=false;
    for(let i=0;i<3;i++) {
      const d=requested[i]-position[i];
      if (Math.abs(d)>.001) {position[i]+=f*d; moving=true;}
      else position[i]=requested[i];
    }
    if(!moving && !requested[2]) return reset();
    if(active.ready && active.box) {
      renderer.draw(active.box);
      if(!canvas.isConnected) active.photo.after(canvas);
    } else if(active.fallback) {
      const [x,y,focus]=position;
      active.photo.style.transform='perspective(1200px) translate('+x*1.3+'%,'+y*1.3+'%) scale('+(1+focus*.08)+') rotateX('+(-y*3)+'deg) rotateY('+x*3+'deg)';
    }
    if(moving) frame=requestAnimationFrame(animate);
    else last=0;
  }
  function schedule() {if(!frame) frame=requestAnimationFrame(animate);}
  function begin(host) {
    reset();
    const photo=host.querySelector('img');
    const name=photo.getAttribute('src').split('/').pop().split('.')[0];
    const item=active={host,name,photo,full:host.classList.contains('stage')};
    if(renderer===undefined){
      try {renderer=buildRenderer();} catch {renderer=null;}
    }
    if (!renderer) { item.fallback=true; return; }
    prepare(name,photo).then(entry => {
      if(active!==item) return;
      try {
        if(!entry) throw Error('No mesh');
        renderer.upload(entry);
        measure(item);
        item.ready=true;
        canvas.classList.toggle('crop-top',item.full && name==='farm');
      } catch { item.fallback=true; }
      schedule();
    });
  }
  function bind(host) {
    function aim(e) {
      if(reduce.matches || e.pointerType==='touch' || !host.querySelector('img').naturalWidth) return;
      if(active?.host!==host) begin(host);
      const box=host.getBoundingClientRect();
      requested[0]=Math.max(-1,Math.min(1,2*(e.clientX-box.left)/box.width-1));
      requested[1]=Math.max(-1,Math.min(1,2*(e.clientY-box.top)/box.height-1));
      requested[2]=1;
      schedule();
    }
    function settle(){
      if(active?.host!==host) return;
      requested.fill(0);
      schedule();
    }
    host.addEventListener('pointerenter',aim);
    host.addEventListener('pointermove',aim);
    host.addEventListener('pointerleave',settle);
    host.addEventListener('pointercancel',settle);
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();reset();renderer=null;});
  canvas.addEventListener('webglcontextrestored',()=>{renderer=undefined;});
  reduce.addEventListener('change',reset);
  window.addEventListener('resize',reset);
  window.addEventListener('blur',reset);
  return {bind,reset,mesh,local};
})();