// The scene behind the dice, from the approved mockup (SC14, SC22 to SC25): the sea in WebGL, with a simpler 2D sea when
// WebGL won't start or drops out; the rain; the ship's rocking; ripples where dice land; the
// little taps (moon, clouds, boat, birds). Looks only: nothing here
// touches the game. All drawn in code, no pictures and no libraries.
//
//   const scene = createScenery(tile, { still });
//   scene.want({ night: 0..1, storm: 0..1, lamp: 0..1 })   eased towards every frame
//   scene.rippleAt(element, strength), scene.ripple(x, y, strength)   (x and y as parts of the tile, from the top left)
//   scene.setStill(true)                                   reduced motion: one still picture, redrawn when something changes

export function createScenery(tile,{still=false,simple=false}={}){
const $=s=>tile.querySelector(s),$$=s=>[...tile.querySelectorAll(s)];
const mood={night:0,storm:0,lamp:0},want={night:0,storm:0,lamp:0};
function light(){tile.style.setProperty('--lit',String(1-want.night*.36-want.storm*.18));$('#lamp').classList.toggle('on',want.lamp>0);$('#glass').setAttribute('fill',want.lamp?'#ffe19a':'#4a4438');$('#rain').classList.toggle('on',want.storm>0);kick();}
const NR=12,rip=new Float32Array(NR*4).fill(-99);let ri=0;
function ripple(x,y,p){if(still)return;const o=ri*4;rip[o]=x;rip[o+1]=1-y;rip[o+2]=clock;rip[o+3]=p;ri=(ri+1)%NR;}
function rippleAt(el,p){const a=el.getBoundingClientRect(),b=tile.getBoundingClientRect();ripple((a.left+a.width/2-b.left)/b.width,(a.top+a.height*.75-b.top)/b.height,p);}
/* ---------- the water, full version ---------- */
const FS=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R;uniform float T,W,N,S,L,H;uniform vec4 P[${NR}];
vec3 sky(float e,float x){
  e=clamp(e,0.,1.);
  vec3 h=mix(vec3(.93,.56,.41),vec3(.17,.26,.36),N),m=mix(vec3(.52,.35,.45),vec3(.075,.12,.21),N),t=mix(vec3(.15,.19,.33),vec3(.025,.04,.09),N);
  h=mix(h,vec3(.27,.33,.35),S);m=mix(m,vec3(.12,.155,.18),S);t=mix(t,vec3(.05,.065,.085),S);
  vec3 c=mix(h,m,smoothstep(0.,.42,e));c=mix(c,t,smoothstep(.3,1.,e));
  return c+(1.-N)*(1.-S)*vec3(.16,.08,.02)*exp(-pow((x-.3)*3.,2.)-e*7.);
}
float hash(vec2 p){p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
vec2 sea(vec2 uv){float d=max(H-uv.y,.012);return vec2((uv.x-.5)*R.x/R.y/d,1./d);}
void wv(inout vec2 g,vec2 p,vec2 d,float k,float a,float s,float z){g+=d*a*cos(dot(d,p)*k+W*s)*exp(-pow(z*k*.021,2.));}
void main(){
  vec2 uv=gl_FragCoord.xy/R;
  if(uv.y>H){
    float e=(uv.y-H)/(1.-H);vec3 c=sky(e,uv.x);
    vec2 q=gl_FragCoord.xy/R.y*70.,id=floor(q);float r=hash(id);
    vec2 o=fract(q)-.5-.3*vec2(hash(id+7.)-.5,hash(id+3.)-.5);
    c+=step(.93,r)*smoothstep(.11,.0,length(o))*(.55+.45*sin(T*1.3+r*400.))*N*(1.-S)*smoothstep(.1,.5,e);
    gl_FragColor=vec4(c,1.);return;
  }
  vec2 p=sea(uv),g=vec2(0.);float z=p.y,am=1.+2.1*S;
  wv(g,p,vec2(.35,.937),3.6,.085*am,1.05,z);wv(g,p,vec2(-.62,.785),6.1,.06*am,1.35,z);
  wv(g,p,vec2(.86,.51),10.7,.045*am,1.8,z);wv(g,p,vec2(-.2,.98),17.,.036*am,2.3,z);
  vec2 w=p+.13*vec2(sin(p.y*5.+W*.7),cos(p.x*4.3-W*.6));
  wv(g,w,vec2(.74,-.67),29.,.030*am,3.1,z);wv(g,w,vec2(-.93,-.37),43.,.020*am,3.7,z);
  float foam=0.;
  for(int i=0;i<${NR};i++){
    float a=T-P[i].z;if(a<0.||a>3.4)continue;
    vec2 d=p-sea(P[i].xy);float r=length(d),x=r-a*.58;
    float en=exp(-x*x*(x>0.?90.:9.))*exp(-a*1.15)*(1.-smoothstep(2.6,3.4,a))*P[i].w;
    g+=d/max(r,.03)*cos(x*38.)*en*.75;foam+=en*smoothstep(.55,1.,cos(x*38.))*.24;
  }
  vec3 n=normalize(vec3(-g.x,1.,-g.y)),v=normalize(vec3(p.x,-1.,p.y));
  float f=.03+.97*pow(1.-max(dot(-v,n),0.),4.);
  vec3 rf=reflect(v,n);
  vec3 deep=mix(vec3(.02,.185,.225),vec3(.008,.06,.105),max(N*.85,S*.9));
  vec2 b=p*2.1+g*1.5;b+=.5*vec2(sin(b.y*1.7+T*.35),cos(b.x*1.5-T*.3));b+=.27*vec2(sin(b.y*3.7-T*.5),cos(b.x*3.3+T*.44));
  float net=pow(1.-abs(sin(b.x*1.6)*cos(b.y*1.45)),1.);net=.6*pow(abs(net),3.2)+.4*pow(abs(net),9.);
  vec3 c=deep+vec3(.025,.125,.125)*net*(1.-.72*N)*(1.-.7*S)*smoothstep(7.,1.2,z);
  c+=vec3(.0,.055,.06)*clamp(g.y*1.6+.3,0.,1.)*(1.-.5*N);
  c=mix(c,sky(abs(rf.y)*1.15,uv.x+n.x*.5),clamp(f,0.,1.));
  float lx=uv.x-.5-.09*R.y/R.x+n.x*.22;
  c+=L*vec3(1.,.63,.25)*exp(-lx*lx*90.*R.x/R.y)*smoothstep(-.02,.2,g.y+.06)*(.12+.45*exp(-(H-uv.y)*5.))*(.45+.55*N);
  c+=foam*mix(vec3(.75,.88,.85),vec3(.42,.55,.6),N);
  c=mix(c,sky(.02,uv.x),smoothstep(9.,60.,z)*.75);
  c*=1.-.3*smoothstep(.3,.85,length((uv-vec2(.5,.55))*vec2(.9,1.)));
  gl_FragColor=vec4(c,1.);
}`;
let gl,U,glOK=false;const glc=$('#gl'),c2=$('#c2'),cx=c2.getContext('2d');
try{
  gl=glc.getContext('webgl',{alpha:false,antialias:false,depth:false});if(!gl)throw 0;
  const pr=gl.createProgram();[[gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'],[gl.FRAGMENT_SHADER,FS]].forEach(([t,s])=>{const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(h));gl.attachShader(pr,h);});
  gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error('link');gl.useProgram(pr);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const a=gl.getAttribLocation(pr,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  U=Object.fromEntries(['R','T','W','N','S','L','H','P'].map(k=>[k,gl.getUniformLocation(pr,k)]));glOK=true;
  glc.addEventListener('webglcontextlost',e=>{e.preventDefault();glOK=false;water('2d');kick();});
}catch(e){console.warn('The simple sea: WebGL didn\'t start.',e);}
/* ---------- the water, simple version: paper waves ---------- */
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),rgb=c=>`rgb(${c.map(Math.round)})`;
function draw2(w,h){
  const N=mood.night,St=mood.storm,hz=h*(1-HZ),c=(a,b,s)=>rgb(mix(mix(a,b,N),s,St));
  let g=cx.createLinearGradient(0,0,0,hz);g.addColorStop(0,c([45,52,88],[8,12,26],[16,20,26]));g.addColorStop(.6,c([140,94,114],[20,32,54],[34,43,49]));g.addColorStop(1,c([238,148,108],[45,68,92],[70,85,90]));cx.fillStyle=g;cx.fillRect(0,0,w,hz+2);
  const top=mix(mix([58,112,126],[26,58,78],N),[44,64,72],St),bot=mix(mix([9,48,64],[4,20,34],N),[8,22,32],St),n=11;
  cx.fillStyle=rgb(top);cx.fillRect(0,hz,w,h-hz);
  for(let j=0;j<n;j++){const q=j/(n-1),y=hz+(h-hz)*Math.pow(q,1.35)*.96+4,L=(60+q*150)*h/680,A=(3+q*13)*h/680*(1+St*.9),ph=clockW*(.12+q*.22)*(j%2?1:-1)+j*2.1;
    cx.beginPath();cx.moveTo(0,h);for(let x=0;x<=w+8;x+=8){const k=((x/L+ph)%1+1)%1;cx.lineTo(x,y-A*(1-Math.abs(Math.sin(Math.PI*k)))+Math.sin(clockW*.7+j)*A*.3);}cx.lineTo(w,h);
    cx.fillStyle=rgb(mix(top,bot,Math.pow(q,.6)));cx.fill();cx.strokeStyle=`rgba(200,232,225,${.13*(1-N*.5)})`;cx.lineWidth=1.5*h/680;cx.stroke();}
  if(mood.lamp>.01){g=cx.createRadialGradient(w/2+.09*h,hz,0,w/2+.09*h,hz,h*.34);g.addColorStop(0,`rgba(255,180,85,${.36*mood.lamp})`);g.addColorStop(1,'rgba(255,180,85,0)');cx.fillStyle=g;cx.fillRect(0,hz,w,h-hz);}
  for(let i=0;i<NR;i++){const o=i*4,a=clock-rip[o+2];if(a<0||a>2.4)continue;for(let b=0;b<3;b++){const r=(a*.17-b*.022)*h;if(r<=0)continue;cx.beginPath();cx.ellipse(rip[o]*w,(1-rip[o+1])*h,r,r*.48,0,0,7);cx.strokeStyle=`rgba(225,245,238,${.6*Math.exp(-a*1.5)*rip[o+3]/(1+b*.6)})`;cx.lineWidth=2*h/680;cx.stroke();}}
}
/* ---------- the rain: every drop falls, fades in and fades out on its own ---------- */
const rc=$('#rain'),rx=rc.getContext('2d'),rnd=n=>{const v=Math.sin(n*127.1)*43758.5453;return v-Math.floor(v);};
function drawRain(w,h){
  if(rc.width!==w||rc.height!==h){rc.width=w;rc.height=h;}else rx.clearRect(0,0,w,h);
  if(mood.storm<.02)return;
  const u=h/700,count=Math.round(Math.min(170,60+w/u*.11));rx.lineCap='round';
  for(let i=0;i<count;i++){
    const near=rnd(i+.5),ph=clock/(2.3-near*.8)+rnd(i+9.1),k=Math.floor(ph),t=ph-k,q=i*3.7+k*17.3;
    const x0=rnd(q)*1.2*w,y=(rnd(q+1.3)*1.05-.3+t*.5)*h,x=x0-t*.5*h*.2,len=(16+near*26)*u,a=Math.sin(Math.PI*t)*(.16+near*.26);
    rx.lineWidth=(.8+near*.7)*u;
    for(let j=0;j<4;j++){rx.strokeStyle=`rgba(207,227,234,${(a*(4-j)/4).toFixed(3)})`;const p=j/4*len,e=(j+1)/4*len;rx.beginPath();rx.moveTo(x+p*.2,y-p);rx.lineTo(x+e*.2,y-e);rx.stroke();}
  }
}
/* ---------- little pushes: tap the moon, a cloud, the boat or the birds ---------- */
// Each is a weight on a spring: a tap gives it speed, and it swings and settles by itself. A tap while it is still moving
// adds to it, up to the limit. Looks only, and nothing moves with reduced motion.
const spring=(w,c,most)=>({a:0,v:0,w,c,most});                    // w: how quickly it swings, c: how soon it settles
const swings=$$('.hang').map(e=>e.id==='moon'?spring(4,1.9,16):spring(4.6,1.9,20)),roll=spring(3.1,1.5,11),slosh=spring(3.1,2.2,34);
function push(o,far,way){const go=Math.abs(o.v)>o.w?Math.sign(o.v):way;o.v+=go*far*o.w;const over=Math.hypot(o.a,o.v/o.w)/o.most;if(over>1){o.a/=over;o.v/=over;}}
function move(o,dt){for(let i=0;i<3;i++){o.v-=(o.w*o.w*o.a+o.c*o.v)*dt/3;o.a+=o.v*dt/3;}}
const within=(r,x,y,m=0)=>r.width>0&&x>=r.left-m&&x<=r.right+m&&y>=r.top-m&&y<=r.bottom+m,box=e=>e.getBoundingClientRect();
const hop=(e,delay)=>e.animate(['none','translateY(-17px)','none','translateY(-5px)','none'].map((transform,i)=>({transform,offset:[0,.32,.64,.82,1][i],easing:i%2?'ease-in':'ease-out'})),{duration:620,delay});
function tapped(x,y){                                             // what was tapped, by name; null when it was only air or water
  if($('#crewG').classList.contains('in')&&within(box($('#crewG')),x,y,5)){if(!$('#gullA').getAnimations().length&&!$('#gullB').getAnimations().length){hop($('#gullA'),0);hop($('#gullB'),150);}return'crew';}
  if($('#capG').classList.contains('in')&&within(box($('#capG')),x,y,3)){if(!$('#wing').getAnimations().length)$('#wing').animate([{transform:'rotate(-60deg) scale(.2)',opacity:1,easing:'ease-out'},{transform:'rotate(6deg)',opacity:1,offset:.17},{transform:'none',opacity:1,offset:.24},{transform:'none',opacity:1,offset:.78,easing:'ease-in'},{transform:'rotate(-60deg) scale(.2)',opacity:1}],{duration:1300});return'captain';}
  if($$('#rock svg>.cut').some(e=>within(box(e),x,y,2))){const r=box($('#rock')),t=box(tile),way=x<r.left+r.width/2?-1:1;push(roll,8*(1+mood.storm*.5),way);push(slosh,24,1);ripple((r.left+r.width/2-t.left)/t.width,(r.bottom-t.top)/t.height+.01,.8);return'boat';}
  const i=$$('.hang').findIndex(e=>within(box(e.firstElementChild),x,y,4));
  if(i<0)return null;const e=$$('.hang')[i],r=box(e.firstElementChild);push(swings[i],e.id==='moon'?13:16,x<r.left+r.width/2?-1:1);return e.id==='moon'?'moon':'cloud';
}
tile.addEventListener('click',e=>{if(!still&&!e.target.closest('button,a,input,#order,#card,#rules,#rows'))tapped(e.clientX,e.clientY);});
/* ---------- the clock ---------- */
const HZ=.69;let clock=0,clockW=0,last=0,kind=glOK?'gl':'2d',raf=0;
function frame(t){
  raf=0;const dt=Math.min(.05,(t-last)/1000||0);last=t;
  for(const k in mood)mood[k]=still?want[k]:mood[k]+(want[k]-mood[k])*Math.min(1,dt*1.7);
  if(!still){clock+=dt;clockW+=dt*(1+mood.storm*.9);}
  const c=kind==='gl'?glc:c2,q=Math.min(devicePixelRatio||1,1.5),w=Math.round(tile.clientWidth*q),h=Math.round(tile.clientHeight*q);
  if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
  if(kind==='gl'){gl.viewport(0,0,w,h);gl.uniform2f(U.R,w,h);gl.uniform1f(U.T,clock);gl.uniform1f(U.W,clockW);gl.uniform1f(U.N,mood.night);gl.uniform1f(U.S,mood.storm);gl.uniform1f(U.L,mood.lamp);gl.uniform1f(U.H,HZ);gl.uniform4fv(U.P,rip);gl.drawArrays(gl.TRIANGLES,0,3);}
  else draw2(w,h);
  drawRain(w,h);
  const s=mood.storm,x=still?0:clockW,wrap=(n,m)=>((n%m)+m)%m;
  for(const o of[roll,slosh,...swings]){if(still)o.a=o.v=0;else move(o,dt);}
  $('#rock').style.transform=still?'none':`translateY(${(Math.sin(x*1.1)*2.4*(1+s*3)).toFixed(2)}px) rotate(${(Math.sin(x*.85)*(1.7+s*8)+roll.a).toFixed(2)}deg)`;
  $('#wFront').style.transform=`translateX(${wrap(x*13+slosh.a,120).toFixed(1)}px)`;$('#wBack').style.transform=`translateX(${(-wrap(x*7+slosh.a*.7,90)).toFixed(1)}px)`;
  $$('.hang').forEach((e,i)=>e.style.transform=`rotate(${(Math.sin(x*.5+i*2)*(1+s*4)+swings[i].a).toFixed(2)}deg)`);
  const a=$('#glass').getBoundingClientRect(),b=tile.getBoundingClientRect(),l=$('#lamp').style;l.left=a.left+a.width/2-b.left+'px';l.top=a.top+a.height/2-b.top+'px';
  if(!still)raf=requestAnimationFrame(frame);
}
function kick(){if(!raf)raf=requestAnimationFrame(frame);}
function water(k){if(k==='gl'&&!glOK)k='2d';kind=k;glc.hidden=k!=='gl';c2.hidden=k==='gl';}
new ResizeObserver(kick).observe(tile);
water(simple?'2d':kind);light();
return{ripple,rippleAt,get water(){return kind;},want(w){Object.assign(want,w);light();},wants:()=>({...want}),setStill(v){still=v;kick();}};
}
