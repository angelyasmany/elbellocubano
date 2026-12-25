/* Continuous backpack turntable: one sewn body, two straps and one fixed rear zipper.
   Uses the original frontal product photographs as fabric textures. No external library. */
(function (root) {
  'use strict';
  const TAU=Math.PI*2;
  const palette={
    cu:[10,54,148],pe:[214,24,32],ve:[245,199,6],
    us:[20,53,140],co:[242,195,8],es:[200,13,24]
  };
  const textureCrop={cu:[1,0],pe:[1.025,1],ve:[1.025,2],us:[1.04,9],co:[1.025,9],es:[1.025,9]};
  const norm=(a)=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
  const sub=(a,b)=>a.map((v,i)=>v-b[i]);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const signed=(v,p)=>Math.sign(v)*Math.pow(Math.abs(v),p);
  // Width / depth profile follows the silhouette of the small reference textile bag.
  const profile=[
    [0,.57,.045],[.025,.67,.105],[.065,.75,.145],[.12,.81,.165],
    [.25,.85,.182],[.42,.85,.185],[.7,.82,.181],[1.0,.77,.17],
    [1.27,.69,.152],[1.52,.59,.133],[1.77,.46,.111],
    [1.94,.36,.09],[2.025,.29,.065],[2.05,.25,.035]
  ];
  function sample(z,col){
    z=clamp(z,0,2.05);
    let i=0;while(i<profile.length-2&&z>profile[i+1][0])i++;
    const a=profile[i],b=profile[i+1],t=(z-a[0])/(b[0]-a[0]);
    return a[col]+(b[col]-a[col])*t;
  }
  function shell(t,z){
    const w=sample(z,1),d=sample(z,2);
    const x=w*signed(Math.sin(t),.64),y=-d*signed(Math.cos(t),.40);
    // Minute depth irregularities simulate a lightly filled fabric shell.
    const cloth=.0035*Math.sin(7*t+z*12)*Math.sin(z*7);
    return [x,y+cloth*Math.cos(t),z];
  }
  const clothNormal=(t,z)=>norm(cross(sub(shell(t+.002,z),shell(t-.002,z)),sub(shell(t,Math.min(2.05,z+.002)),shell(t,Math.max(0,z-.002)))));
  const frontUV=(p)=>[.5+(p[0]/.85)*.315,(473-p[2]/2.05*383)/512];
  function geometry(){
    const data=[];
    const V=(p,n,uv,m)=>[...p,...n,...uv,m];
    const tri=(a,b,c)=>data.push(...a,...b,...c);
    function bodyVertex(t,z,m){const p=shell(t,z);return V(p,clothNormal(t,z),frontUV(p),m)}
    const slices=80,rows=48;
    for(let j=0;j<rows;j++)for(let k=0;k<slices;k++){
      const a=-Math.PI/2+k*TAU/slices,b=-Math.PI/2+(k+1)*TAU/slices,z0=j*2.05/rows,z1=(j+1)*2.05/rows;
      const m=k<slices/2?1:0;
      const v0=bodyVertex(a,z0,m),v1=bodyVertex(b,z0,m),v2=bodyVertex(b,z1,m),v3=bodyVertex(a,z1,m);
      tri(v0,v1,v2);tri(v0,v2,v3);
    }
    for(const z of [0,2.05]){
      const n=[0,0,z?1:-1],c=V([0,0,z],n,[.5,.5],0);
      for(let k=0;k<slices;k++){const a=V(shell(k*TAU/slices,z),n,[0,0],0),b=V(shell((k+1)*TAU/slices,z),n,[0,0],0);tri(c,a,b)}
    }
    // Smooth rectangular/elliptical ribbons with the shoulder straps permanently attached.
    function curve(points,n){
      const out=[];
      for(let i=0;i<points.length-1;i++){
        let p0=points[Math.max(0,i-1)],p1=points[i],p2=points[i+1],p3=points[Math.min(points.length-1,i+2)];
        for(let j=0;j<n;j++){
          let t=j/n,t2=t*t,t3=t2*t;
          out.push(p1.map((v,k)=>.5*((2*v)+(-p0[k]+p2[k])*t+(2*p0[k]-5*v+4*p2[k]-p3[k])*t2+(-p0[k]+3*v-3*p2[k]+p3[k])*t3)));
        }
      }out.push(points.at(-1));return out;
    }
    function tube(points,width,thickness,m,hint=[1,0,0],n=12){
      const rings=points.map((p,i)=>{
        const tangent=norm(sub(points[Math.min(i+1,points.length-1)],points[Math.max(0,i-1)]));
        let side=norm(sub(hint,tangent.map(v=>v*dot(hint,tangent))));if(Math.hypot(...side)<.01)side=[0,1,0];
        const normal=norm(cross(tangent,side));
        return Array.from({length:n},(_,k)=>{
          const t=k*TAU/n,u=signed(Math.cos(t),.38),v=signed(Math.sin(t),.55);
          const normalV=norm(side.map((x,q)=>x*Math.cos(t)+normal[q]*Math.sin(t)));
          return V(p.map((x,q)=>x+side[q]*width*u/2+normal[q]*thickness*v/2),normalV,[k/n,i/points.length],m);
        });
      });
      for(let j=0;j<rings.length-1;j++)for(let k=0;k<n;k++){
        const a=rings[j][k],b=rings[j][(k+1)%n],c=rings[j+1][(k+1)%n],d=rings[j+1][k];tri(a,b,c);tri(a,c,d);
      }
      // Cap each rounded ribbon end; end normals are unimportant because ends are sewn into body.
      for(let k=1;k<n-1;k++){tri(rings[0][0],rings[0][k+1],rings[0][k]);tri(rings.at(-1)[0],rings.at(-1)[k],rings.at(-1)[k+1])}
    }
    for(const sign of [-1,1]){
      const path=curve([[sign*.24,.061,1.97],[sign*.32,.09,2.18],[sign*.43,.20,2.42],
        [sign*.54,.35,2.47],[sign*.60,.47,2.32],[sign*.58,.51,1.95],
        [sign*.56,.48,1.44],[sign*.53,.42,.90],[sign*.60,.36,.45],
        [sign*.69,.23,.22],[sign*.69,.13,.16]],7);
      tube(path,.135,.011,2,[1,0,0],16);
    }
    // Single zipper follows exactly the centre of the back panel, never rebuilt per angle.
    const zipperZ0=.105,zipperZ1=2.015;
    const rearY=z=>shell(Math.PI,z)[1];
    const path=Array.from({length:81},(_,i)=>{let z=zipperZ0+(zipperZ1-zipperZ0)*i/80;return [0,rearY(z)+.004,z]});
    tube(path,.064,.015,3,[1,0,0],10);
    const teeth=Array.from({length:81},(_,i)=>{let z=zipperZ0+(zipperZ1-zipperZ0)*i/80;return [0,rearY(z)+.013,z]});
    tube(teeth,.021,.014,4,[1,0,0],10);
    // A single slightly raised slider and pull tab at its top.
    function block(cx,cy,cz,w,d,h,m){
      const ps=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]].map(([x,y,z])=>[cx+x*w/2,cy+y*d/2,cz+z*h/2]);
      for(const [a,b,c,e] of [[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5]]){
        const nn=norm(cross(sub(ps[b],ps[a]),sub(ps[c],ps[a])));const p=V(ps[a],nn,[0,0],m),q=V(ps[b],nn,[0,0],m),r=V(ps[c],nn,[0,0],m),s=V(ps[e],nn,[0,0],m);tri(p,q,r);tri(p,r,s);
      }
    }
    block(0,rearY(1.99)+.023,1.99,.042,.026,.047,5);
    tube([[0,rearY(1.98)+.041,1.98],[0,rearY(1.94)+.04,1.94],[0,rearY(1.90)+.026,1.90]],.035,.018,5,[1,0,0],10);
    return new Float32Array(data);
  }
  const VERT=`
    attribute vec3 aPos;attribute vec3 aNormal;attribute vec2 aUV;attribute float aMat;
    uniform float uAngle;varying vec3 vNormal;varying vec2 vUV;varying vec3 vPos;varying float vMat;
    void main(){
      float c=cos(uAngle),s=sin(uAngle);vec3 p=vec3(c*aPos.x-s*aPos.y,s*aPos.x+c*aPos.y,aPos.z);
      vNormal=vec3(c*aNormal.x-s*aNormal.y,s*aNormal.x+c*aNormal.y,aNormal.z);
      vUV=aUV;vMat=aMat;vPos=aPos;
      float z=p.z-1.23;gl_Position=vec4(p.x/1.36,(z*.994+p.y*.108)/1.36,(p.y*.994-z*.108)/4.,1.);
    }`;
  const FRAG=`
    precision mediump float;uniform sampler2D uPhoto;uniform sampler2D uFabric;uniform vec3 uColor;uniform vec2 uCrop;
    varying vec3 vNormal;varying vec2 vUV;varying vec3 vPos;varying float vMat;
    void main(){
      vec3 n=normalize(vNormal);vec3 key=normalize(vec3(-.52,-.7,1.1));
      float lit=.81+.26*max(dot(n,key),0.)+.045*max(dot(n,normalize(vec3(.65,.9,.4))),0.);
      float grain=sin(vPos.z*275.)*sin(vPos.x*278.+vPos.y*260.)*.017;
      vec3 base=uColor;float mat=floor(vMat+.5);
      if(mat==1.){
        vec2 uv=vec2(.5+(vUV.x-.5)*uCrop.x,vUV.y+uCrop.y*(1.-vUV.y)*.6+uCrop.y*vUV.y);
        base=texture2D(uPhoto,clamp(uv,vec2(.001),vec2(.999))).rgb;
        // The source photograph carries its native textile texture and lighting.
        lit=.90+.16*max(dot(n,key),0.);
        grain*=.45;
      }else if(mat==2.){
        // Matte, woven shoulder webbing: the actual cloth swatch follows the ribbon UVs.
        float woven=texture2D(uFabric,vec2(vUV.x*.82,vUV.y*5.3)).r;
        float yarn=.015*sin(vUV.x*150.)*sin(vUV.y*1200.);
        base*=.98+(.82*(woven-.5));
        lit=.88+.15*max(dot(n,key),0.);grain=yarn;
      }else if(mat==0.){
        // Synthetic nylon body: fine, restrained grain, NOT the ribbed strap weave.
        grain*=.7;
      }
      else if(mat==3.){base*=.76;}
      else if(mat==4.){base*=.46;grain+=.045*step(.52,fract(vPos.z*130.));}
      else if(mat==5.){base*=.74;lit+=.12;}
      gl_FragColor=vec4(clamp(base*(lit+grain),0.,1.),1.);
    }`;
  function makeProgram(gl){
    const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
    const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,VERT));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;
  }
  function create(gallery,opts={}){
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,premultipliedAlpha:false});
    if(!gl)return null;
    let program;
    try{program=makeProgram(gl)}catch(e){return null}
    canvas.className='backpack-turntable';canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Vista giratoria 360° de la mochila');
    canvas.hidden=true;gallery.insertBefore(canvas,gallery.querySelector('.gallery-prev'));
    const callout=document.createElement('span');
    callout.className='zipper-callout';callout.textContent='Cierre antirrobo';callout.setAttribute('role','note');callout.hidden=true;
    gallery.insertBefore(callout,gallery.querySelector('.gallery-prev'));
    gl.useProgram(program);gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);gl.clearColor(0,0,0,0);
    const verts=geometry(),buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,verts,gl.STATIC_DRAW);
    let offset=0;
    for(const [name,count] of [['aPos',3],['aNormal',3],['aUV',2],['aMat',1]]){
      const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,count,gl.FLOAT,false,36,offset*4);offset+=count;
    }
    const angleU=gl.getUniformLocation(program,'uAngle'),colorU=gl.getUniformLocation(program,'uColor'),cropU=gl.getUniformLocation(program,'uCrop');
    gl.uniform1i(gl.getUniformLocation(program,'uPhoto'),0);
    gl.uniform1i(gl.getUniformLocation(program,'uFabric'),1);
    const fabric=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,fabric);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,1,0,gl.RGB,gl.UNSIGNED_BYTE,new Uint8Array([128,128,128]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);
    gl.activeTexture(gl.TEXTURE0);
    const weaveImage=new Image();weaveImage.onload=()=>{
      if(stopped)return;
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,fabric);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,weaveImage);gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.activeTexture(gl.TEXTURE0);
      draw();
    };weaveImage.src='assets/mochila-textura-tela.webp';
    const textures=new Map();let code=opts.code||'cu',loadedCode=null,ready=false,angle=0,lastTime=0,until=0,rearHoldUntil=0,drag=null,tween=null,frameId=0,visible=true,stopped=false,lastIndex=-1;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const report=()=>{const index=Math.round(((angle%TAU+TAU)%TAU)/TAU*8)%8;if(index!==lastIndex){lastIndex=index;opts.onAngle?.(index)}};
    function getTexture(c){
      if(textures.has(c))return textures.get(c);
      const item={tex:gl.createTexture(),ready:false,failed:false};textures.set(c,item);
      const im=new Image();im.onload=()=>{
        if(stopped)return;
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,item.tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        item.ready=true;if(c===code)display(c);else if(loadedCode&&textures.get(loadedCode)?.ready){gl.bindTexture(gl.TEXTURE_2D,textures.get(loadedCode).tex);}
      };
      im.onerror=()=>{item.failed=true;if(c===code){canvas.hidden=true;callout.hidden=true;ready=false;opts.onFallback?.(c)}};
      im.src='assets/mochila-'+c+'-frontal.webp';return item;
    }
    function display(c){
      const t=textures.get(c);if(!t?.ready)return;
      loadedCode=c;ready=true;canvas.hidden=false;opts.onReady?.(c);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t.tex);
      const rgb=palette[c];gl.uniform3f(colorU,...rgb.map(x=>x/255));gl.uniform2f(cropU,textureCrop[c][0],textureCrop[c][1]/512);
      draw();
    }
    function resize(){
      const dpr=Math.min(1.65,window.devicePixelRatio||1);
      const side=Math.max(1,Math.round(canvas.clientWidth*dpr));
      if(canvas.width!==side||canvas.height!==side){canvas.width=side;canvas.height=side}
      gl.viewport(0,0,canvas.width,canvas.height);
    }
    function draw(){
      if(!ready||stopped||!visible)return;
      resize();gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(angleU,angle);gl.drawArrays(gl.TRIANGLES,0,verts.length/9);report();
      const rearDistance=Math.abs(Math.atan2(Math.sin(angle-Math.PI),Math.cos(angle-Math.PI)));
      callout.hidden=rearDistance>.007;
    }
    function rotateTo(target,hold=3000){
      let delta=((target-angle+Math.PI)%TAU+TAU)%TAU-Math.PI;
      if(reduced.matches){angle+=delta;tween=null;draw()}else tween={from:angle,to:angle+delta,start:performance.now()};
      rearHoldUntil=0;until=performance.now()+hold;
    }
    function tick(now){
      frameId=requestAnimationFrame(tick);
      const dt=Math.min(.05,(now-(lastTime||now))/1000);lastTime=now;
      if(!ready||!visible||document.hidden||stopped)return;
      if(tween){
        const t=clamp((now-tween.start)/360,0,1),e=t*t*(3-2*t);angle=tween.from+(tween.to-tween.from)*e;if(t===1)tween=null;draw();
      }else if(!drag&&!reduced.matches&&now>until&&now>=rearHoldUntil){
        const previous=((angle%TAU)+TAU)%TAU,next=previous+dt*TAU/6.4;
        if(previous<Math.PI&&next>=Math.PI&&now-rearHoldUntil>1000){angle=Math.PI;rearHoldUntil=now+1900;}
        else angle=next%TAU;
        draw();
      }
    }
    function setCountry(c){
      if(!palette[c])return;code=c;angle=0;tween=null;lastIndex=-1;rearHoldUntil=0;callout.hidden=true;until=performance.now()+650;
      const t=getTexture(c);if(t.ready)display(c);else{ready=false;canvas.hidden=true;callout.hidden=true;opts.onFallback?.(c)}
    }
    canvas.addEventListener('pointerdown',e=>{if(!ready||e.button>0)return;drag={x:e.clientX,y:e.clientY,angle,active:false};tween=null;rearHoldUntil=0;until=performance.now()+4000;});
    canvas.addEventListener('pointermove',e=>{
      if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.active&&Math.abs(dx)<8)return;
      if(!drag.active&&Math.abs(dy)>Math.abs(dx)){drag=null;return}
      if(!drag.active){drag.active=true;canvas.setPointerCapture?.(e.pointerId)}
      angle=drag.angle+dx*TAU/Math.max(200,canvas.clientWidth);draw();
    });
    function endDrag(){drag=null;until=performance.now()+3000}
    canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);canvas.addEventListener('lostpointercapture',endDrag);
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(items=>{visible=items[0]?.isIntersecting!==false;if(visible){lastTime=0;draw()}},{threshold:.01}):null;
    observer?.observe(gallery);
    window.addEventListener('resize',draw,{passive:true});reduced.addEventListener?.('change',draw);
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();stopped=true;ready=false;canvas.hidden=true;callout.hidden=true;cancelAnimationFrame(frameId);opts.onContextLost?.(code)});
    setCountry(code);frameId=requestAnimationFrame(tick);
    return {setCountry,step(n){rotateTo(angle+n*Math.PI/4)},goTo(index){rotateTo(index*Math.PI/4)},isReady:()=>ready&&code===loadedCode};
  }
  if(typeof module==='object'&&module.exports)module.exports={geometry,palette,textureCrop};
  else root.MochilaTurntable={create};
})(typeof window!=='undefined'?window:globalThis);
