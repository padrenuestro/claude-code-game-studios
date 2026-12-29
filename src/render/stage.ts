// The moonlit terrace: painted sky and temple layers in parallax, waterfalls, mist, lit stone set, wet floor with a
// planar reflection, wind in the cherry tree and falling petals.
import * as THREE from 'three';

export interface StageTextures { sky: THREE.Texture; moon: THREE.Texture; mist: THREE.Texture; blossom: THREE.Texture; petal: THREE.Texture; noise: THREE.Texture; floorColor: THREE.Texture; floorNr: THREE.Texture; far: THREE.Texture; mid: THREE.Texture; near: THREE.Texture }
// The camera tools/art/stage.py rendered the layers with (FARW, FARS there).
const LAYER = { z: 6.4, y: 1.5, half: .92, shift: .09, aspect: 768 / 2048 };
const DEPTH = { far: 150, mid: 70, near: 44 };
const LANTERNS = [-8.85, -5.2, -1.55, 1.55, 5.2, 8.85], POST_Z = -2.45;

const flatVert = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const quad = (frag: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NormalBlending): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: flatVert, fragmentShader: 'precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv;\n' + frag, uniforms, transparent: true, depthWrite: false, blending });

const floorVert = `varying vec3 vW; varying vec4 vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=projectionMatrix*viewMatrix*w; gl_Position=vC; }`;
// Reflection, slab relief and light pools. About 14 texture reads a pixel on high, 8 on low.
const floorFrag = `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec3 vW; varying vec4 vC; uniform sampler2D tColor,tNr,tRef,tNoise; uniform vec3 uBl[2],uBc[2],uCam; uniform float uBi[2]; uniform vec4 uFeet[6]; uniform float uTime,uDim; uniform vec3 uWave[4]; 
float lamp(vec2 p,float x){ vec2 d=p-vec2(x,${POST_Z.toFixed(2)}); return 1./(.22+dot(d,d)*.62); }
void main(){ vec2 uv=vW.xz*.25; vec3 alb=texture2D(tColor,uv).rgb; vec3 nr=texture2D(tNr,uv).rgb; vec2 n=(nr.xy-.5)*.7; float rough=nr.z; float dist=length(vW-uCam); vec3 vd=normalize(uCam-vW); float fres=.10+.90*pow(1.-max(vd.y,0.),3.2);
 float pud=ss(.50,.66,texture2D(tNoise,vW.xz*vec2(.11,.17)+.31).r*.75+texture2D(tNoise,vW.xz*vec2(.31,.4)).g*.25+.06); n*=1.-.75*pud; rough=mix(rough,.06,pud*.8); float wet=1.-ss(.12,.55,rough); vec2 sc=vC.xy/vC.w*.5+.5; vec2 off=n*vec2(.012,.040); float sp=(.026+rough*.20); vec3 r=vec3(0.); float tw=0.;
 for(int i=0;i<TAPS;i++){ float t=(float(i)+.5)/float(TAPS)*2.-1.; float w=exp(-t*t*2.2); vec2 j=vec2(0.,(t+(texture2D(tNoise,gl_FragCoord.xy*.0137).g-.5)*2./float(TAPS))*sp); r+=texture2D(tRef,clamp(vec2(sc.x,1.-sc.y)+off+j,.002,.998)).rgb*w; tw+=w; } r/=tw;
 vec3 N=normalize(vec3(n.x,1.,n.y)); vec3 col=alb*vec3(.17,.16,.33)*.95; float l=0.; for(int i=0;i<6;i++){ l+=lamp(vW.xz,float(i)<.5?${LANTERNS[0]!.toFixed(2)}:float(i)<1.5?${LANTERNS[1]!.toFixed(2)}:float(i)<2.5?${LANTERNS[2]!.toFixed(2)}:float(i)<3.5?${LANTERNS[3]!.toFixed(2)}:float(i)<4.5?${LANTERNS[4]!.toFixed(2)}:${LANTERNS[5]!.toFixed(2)}); }
 col+=alb*vec3(1.,.50,.18)*l*.50; vec3 moonH=normalize(vd+normalize(vec3(.02,.42,-1.))); col+=vec3(1.,.72,.50)*pow(max(dot(normalize(vec3(n.x*1.2,1.,n.y*1.2)),moonH),0.),90.)*wet*.55;
 float sh=1.; for(int i=0;i<6;i++){ vec2 d=(vW.xz-uFeet[i].xy)/vec2(uFeet[i].z*1.25,uFeet[i].z*.80); sh*=1.-uFeet[i].w*exp(-dot(d,d)*1.8); } col*=sh;
 for(int i=0;i<2;i++){ vec3 L=uBl[i]-vW; float d2=dot(L,L); vec3 Ld=L/sqrt(d2); float a=uBi[i]/(.35+d2*.9); col+=alb*uBc[i]*a*max(dot(N,Ld),0.)*.85; vec3 H=normalize(Ld+vd); col+=uBc[i]*a*pow(max(dot(normalize(vec3(n.x*1.6,1.,n.y*1.6)),H),0.),40.)*wet*.8; }
 { float br=texture2D(tNoise,vec2(vW.x*2.6,vW.z*.45)).r; float gl=wet*(.35+1.1*ss(.30,.75,br+n.x*1.3)); 
 #define STREAK(px,w,zc,zl) exp(-pow((vW.x-(px)+n.x*.22)/((w)*(1.+max(vW.z+1.5,0.)*.16)),2.)-pow((vW.z-(zc))/(zl),2.))
 vec3 st=vec3(1.,.70,.40)*STREAK(uCam.x*.35,.52,-.2,2.0)*.60; for(int i=0;i<2;i++) st+=uBc[i]*min(uBi[i],2.)*STREAK(uBl[i].x,.17,.3,1.7)*.75*exp(-max(uBl[i].y-1.3,0.)*.5);
 st+=vec3(1.,.42,.12)*(STREAK(${LANTERNS[2]!.toFixed(2)},.20,-1.3,1.3)+STREAK(${LANTERNS[3]!.toFixed(2)},.20,-1.3,1.3)+STREAK(${LANTERNS[1]!.toFixed(2)},.24,-1.3,1.3)+STREAK(${LANTERNS[4]!.toFixed(2)},.24,-1.3,1.3))*.55; col+=st*gl*(.35+.65*sh); }
 for(int i=0;i<4;i++){ float d=length((vW.xz-uWave[i].xy)*vec2(1.,1.25)); float R=uWave[i].z; if(R>0.) col+=vec3(.55,.5,.8)*ss(.10,.0,abs(d-R))*max(0.,1.-R/1.6)*.22*wet; }
 col=mix(col,r*(.55+.45*sh),clamp(fres*(.30+.72*wet),0.,.92)); float fog=ss(9.,24.,dist); col=mix(col,vec3(.10,.07,.20),fog*.8); gl_FragColor=vec4(col*uDim,1.); }`;

const petalVert = `attribute vec4 aSeed; varying vec2 vUv; varying float vL; varying float vF; uniform float uTime,uGust; 
float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
mat3 rot(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(a.x*a.x*o+c,a.x*a.y*o+a.z*s,a.x*a.z*o-a.y*s,a.x*a.y*o-a.z*s,a.y*a.y*o+c,a.y*a.z*o+a.x*s,a.x*a.z*o+a.y*s,a.y*a.z*o-a.x*s,a.z*a.z*o+c); }
void main(){ float cell=floor(aSeed.w*3.99); vUv=vec2((uv.x+cell)*.25,uv.y); vec3 p=position; vec3 c; float s;
 if(aSeed.x<-.5){ // resting on the stone
  c=vec3((aSeed.y-.5)*17.,.012+aSeed.w*.01,aSeed.z*8.4-2.3); s=.055+.03*aSeed.w; p=rot(vec3(0.,1.,0.),aSeed.w*40.)*vec3(p.x,abs(p.x)*.35*aSeed.y,p.y); vL=.55; vF=1.; }
 else { // real petals fall at roughly 0.9 to 1.6 m/s in still air, tumbling and side-slipping
  float v=.42+.34*aSeed.w; float T=uTime*v/6.2+aSeed.x*7.; float k=fract(T); float id=floor(T); vec3 r=fract(sin(vec3(id*12.9+aSeed.y*78.2,id*39.3+aSeed.z*11.1,id*73.1+aSeed.w*52.7))*43758.5); 
  float y=5.4-k*5.5; float ph=uTime*(1.3+aSeed.w*1.4)+aSeed.y*30.; c=vec3((r.x-.5)*17.+k*(2.2+uGust*1.2)+sin(ph)*.30,y,r.z*9.-4.8+cos(ph*.8)*.25); s=.05+.035*aSeed.z; p=rot(normalize(vec3(.4+aSeed.y,aSeed.z,.3)),ph*1.7+sin(ph)*.9)*vec3(p.xy,(p.x*p.x)*.6); vL=.85+.35*sin(ph*2.); vF=ss(0.,.05,k)*ss(.0,.12,y); }
 vec4 m=viewMatrix*vec4(c+p*s,1.); vF*=ss(.8,1.8,-m.z); gl_Position=projectionMatrix*m; }`;

export class Stage {
  readonly group = new THREE.Group(); readonly floor: THREE.Mesh; readonly floorUni: Record<string, THREE.IUniform>; readonly target: THREE.WebGLRenderTarget; readonly time = { value: 0 }; readonly gust = { value: 0 };
  private readonly back = new THREE.Group(); readonly dim = { value: 1 }; private readonly mirror = new THREE.PerspectiveCamera(); private rip = 0; private readonly noReflect: THREE.Object3D[] = [];

  constructor(set: THREE.Object3D, t: StageTextures, taps: number, reflectSize: number) {
    const g = this.group, D = this.dim; t.noise.wrapS = t.noise.wrapT = THREE.RepeatWrapping; t.mist.wrapS = THREE.RepeatWrapping; for (const f of [t.floorColor, t.floorNr]) { f.wrapS = f.wrapT = THREE.RepeatWrapping; f.anisotropy = 8; }
    const put = (m: THREE.Material, w: number, h: number, x: number, y: number, z: number, order: number): THREE.Mesh => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.renderOrder = order; o.frustumCulled = false; this.back.add(o); return o; }; g.add(this.back); this.back.matrixAutoUpdate = false;
    // sky and moon
    t.sky.wrapS = THREE.MirroredRepeatWrapping;
    const sky = put(quad(`uniform sampler2D t; uniform float uTime,uDim; void main(){ vec3 c=texture2D(t,vec2((vUv.x-.5)*2.+.5,vUv.y)).rgb; c=pow(c,vec3(1.45,1.5,1.32))*vec3(.92,.86,1.12); gl_FragColor=vec4(c*mix(.22,1.05,uDim),1.); }`, { t: { value: t.sky }, uTime: this.time, uDim: D }), 1240, 250, 0, 84, -230, -30); (sky.material as THREE.Material).transparent = false;
    const mx = 0, my = 39, ms = 51;
    put(quad(`uniform float uDim; void main(){ float d=length(vUv-.5)*2.; float g=exp(-d*d*6.5)*.34+exp(-d*3.4)*.16; gl_FragColor=vec4(mix(vec3(1.6,.22,.10),vec3(1.,.66,.50),uDim)*g*(1.-ss(.75,1.,d)),1.); }`, { uDim: D }, THREE.AdditiveBlending), ms * 4, ms * 4, mx, my, -226, -29);
    put(quad(`uniform sampler2D t; uniform float uDim; void main(){ vec4 c=texture2D(t,vUv); gl_FragColor=vec4(mix(c.rgb,vec3(dot(c.rgb,vec3(.3,.6,.1))),.45)*mix(vec3(1.50,.30,.16),vec3(1.30,1.10,.90),uDim),c.a); }`, { t: { value: t.moon }, uDim: D }), ms, ms, mx, my, -225, -28);
    const cloud = (y: number, h: number, sp: number, a: number, z: number, o: number, c: string): void => { put(quad(`uniform sampler2D t; uniform float uTime,uDim; void main(){ float a=texture2D(t,vec2(vUv.x*3.2+uTime*${sp.toFixed(5)},vUv.y)).a; float e=ss(0.,.25,vUv.y)*ss(1.,.7,vUv.y); gl_FragColor=vec4(${c}*mix(.32,1.,uDim),a*e*${a.toFixed(2)}); }`, { t: { value: t.mist }, uTime: this.time, uDim: D }), 1040 * -z / 220, h, 0, y, z, o); };
    cloud(30, 34, .0016, .75, -220, -27, 'vec3(.40,.22,.44)'); cloud(66, 26, -.0011, .35, -219, -27, 'vec3(.52,.30,.46)');
    // temple islands
    const layer = (tex: THREE.Texture, d: number, o: number): void => { const w = 2 * LAYER.half * d; tex.wrapS = THREE.MirroredRepeatWrapping; put(quad(`uniform sampler2D t; uniform float uDim; void main(){ vec4 c=texture2D(t,vec2((vUv.x-.5)*2.+.5,vUv.y)); float lit=ss(.35,.8,c.r-c.b); c.rgb=mix(c.rgb,vec3(dot(c.rgb,vec3(.3,.55,.15)))*vec3(.98,.92,1.22),.28*(1.-lit)); gl_FragColor=vec4(c.rgb*mix(.28,1.,uDim)*(1.+lit*1.5),c.a*ss(0.,.10,vUv.y)); }`, { t: { value: tex }, uDim: D }), w * 2, w * LAYER.aspect, 0, LAYER.y + LAYER.shift * w, LAYER.z - d, o); };
    const fall = (x: number, top: number, bot: number, w: number, z: number, o: number, s: number): void => {
      // threads of water speeding up as they drop, spreading and dissolving into spray before the mist
      put(quad(`uniform sampler2D n; uniform float uTime,uDim; void main(){ float d=1.-vUv.y; float s=${s.toFixed(1)}; float yy=sqrt(d+.02)*1.5; float mean=(texture2D(n,vec2(s*.21,d*.9)).r-.5)*.16; float half_=mix(.13,.36,ss(0.,1.,d)); float x=(vUv.x-.5-mean*d)/half_;
 float a=texture2D(n,vec2(x*.34+s*.17,yy*.55-uTime*.30)).r; float b=texture2D(n,vec2(x*.80+s*.31,yy*.95-uTime*.46)).b; float th=a*.6+b*.55; float body=exp(-x*x*1.5)*(1.-ss(.9,1.5,abs(x))); float al=body*mix(.80,ss(.34,.78,th)*1.15,ss(.05,.7,d)); al*=ss(0.,.02,d)*(1.-ss(.62,1.,d)); float spray=exp(-pow((d-.74)*5.,2.))*.35*(.6+.8*a)*(1.-ss(.2,.5,abs(vUv.x-.5)));
 vec3 c=mix(vec3(.30,.31,.62),vec3(.80,.82,1.08),ss(.35,.85,th)); gl_FragColor=vec4(c*mix(.35,1.,uDim),clamp(al*.85+spray,0.,1.)); }`, { n: { value: t.noise }, uTime: this.time, uDim: D }), w * 2.3, top - bot, x, (top + bot) / 2, z, o); };
    layer(t.far, DEPTH.far, -24); fall(5.6, 5.4, -7, 1.8, -143, -23, 1); fall(-40, 1.5, -8, 1.6, -143, -23, 5); cloud(-3, 15, .0042, .85, -120, -22, 'vec3(.34,.22,.52)');
    layer(t.mid, DEPTH.mid, -20); fall(-23.8, 1.4, -6.5, 1.15, -63, -19, 2); fall(30.6, 6.6, -6.5, 1.45, -63, -19, 3); fall(34.2, 4.4, -6.5, .7, -63, -19, 4); cloud(-3.0, 9, -.0075, .8, -56, -18, 'vec3(.36,.24,.55)');
    layer(t.near, DEPTH.near, -16); cloud(-1.6, 6.5, .011, .9, -34, -14, 'vec3(.36,.24,.55)'); cloud(-.4, 3.6, -.016, .55, -16, -12, 'vec3(.42,.28,.58)');
    this.buildSet(set, t); g.add(set);
    // floor
    this.target = new THREE.WebGLRenderTarget(reflectSize, Math.round(reflectSize * .5), { type: THREE.HalfFloatType, samples: 0 });
    this.floorUni = { tColor: { value: t.floorColor }, tNr: { value: t.floorNr }, tRef: { value: this.target.texture }, tNoise: { value: t.noise }, uCam: { value: new THREE.Vector3() }, uBl: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uBc: { value: [new THREE.Color(), new THREE.Color()] }, uBi: { value: [0, 0] }, uFeet: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 1, 0)) }, uTime: this.time, uDim: { value: 1 }, uWave: { value: Array.from({ length: 4 }, () => new THREE.Vector3(0, 0, 0)) } };
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(36, 16).rotateX(-Math.PI / 2).translate(0, 0, 5.2), new THREE.ShaderMaterial({ vertexShader: floorVert, fragmentShader: floorFrag, uniforms: this.floorUni, defines: { TAPS: taps } })); g.add(this.floor); this.noReflect.push(this.floor);
    this.buildPetals(t.petal);
  }

  private buildSet(set: THREE.Object3D, t: StageTextures): void {
    set.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const name = (o.name || o.parent?.name || '').replace(/_\d+$/, ''); m.frustumCulled = false;
      if (name === 'glow') { m.material = new THREE.ShaderMaterial({ vertexShader: `varying float vY; void main(){ vec4 w=modelMatrix*vec4(position,1.); vY=w.y; gl_Position=projectionMatrix*viewMatrix*w; }`, fragmentShader: `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying float vY; uniform float uTime; void main(){ float y=clamp((vY-1.17)/.26,0.,1.); float f=.92+.08*sin(uTime*7.3)*sin(uTime*3.1+1.); gl_FragColor=vec4(mix(vec3(2.6,1.05,.24),vec3(4.6,2.6,.9),exp(-pow((y-.38)*3.2,2.)))*f,1.); }`, uniforms: { uTime: this.time }, side: THREE.DoubleSide }); return; }
      if (name === 'bloom') {
        m.material = new THREE.ShaderMaterial({ vertexShader: `attribute vec4 color; varying vec2 vUv; varying vec3 vC; uniform float uTime,uGust; void main(){ vUv=uv; vC=color.rgb; vec3 p=(modelMatrix*vec4(position,1.)).xyz; float s=.010+.012*uGust; p.x+=sin(uTime*1.3+p.x*1.7+p.y*2.3)*s*(p.y*.35); p.y+=sin(uTime*1.9+p.x*2.9+p.z)*s*.7; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; varying vec3 vC; uniform sampler2D t; uniform float uDim; void main(){ vec4 c=texture2D(t,vUv); if(c.a<.45) discard; vec3 l=vC*vec3(1.10,2.5,1.65); l=l*2.7+vec3(.20,.16,.26); c.rgb=mix(c.rgb,vec3(1.,.80,.88),.22); l=min(l,vec3(1.75)); gl_FragColor=vec4(c.rgb*l*mix(.5,1.,uDim),1.); }`, uniforms: { t: { value: t.blossom }, uTime: this.time, uGust: this.gust, uDim: this.dim }, side: THREE.DoubleSide }); return;
      }
      const carve = name === 'panel' ? 1 : 0, bark = name === 'bark' ? 1 : 0, iron = name === 'iron' ? 1 : 0;
      m.material = new THREE.ShaderMaterial({ vertexShader: `attribute vec4 color; varying vec2 vUv; varying vec3 vC,vN,vW; void main(){ vUv=uv; vC=color.rgb; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`, side: bark ? THREE.DoubleSide : THREE.FrontSide,
        fragmentShader: `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; varying vec3 vC,vN,vW; uniform sampler2D n; uniform vec3 uBl[2],uBc[2]; uniform float uBi[2],uDim;
float ring(vec2 p,vec2 c,float r,float w){ return ss(w,w*.4,abs(length(p-c)-r)); }
float carving(vec2 u){ vec2 p=abs(u-.5)*2.; float b=max(ss(.03,.012,abs(max(p.x,p.y)-.90)),0.); vec2 q=u-.5; float a=atan(q.y,q.x),r=length(q); float f=ss(.035,.012,abs(r-.20-.10*abs(cos(a*3.)))); f=max(f,ss(.03,.01,abs(r-.09))); f=max(f,ring(p,vec2(.66,.62),.16,.05)); f=max(f,ring(p,vec2(.60,.56),.07,.04)); return max(b,f); }
void main(){ vec3 g=texture2D(n,vUv*${bark ? 'vec2(1.6,.5)' : 'vec2(.55)'}).rgb, h=texture2D(n,vUv*2.3).rgb; vec3 c=vC*${bark ? '(.45+1.1*g.b*h.r*1.6)' : iron ? '(.8+.5*h.g)' : '(.62+.5*g.r+.30*h.g)'};
 ${carve ? 'vec2 u=vUv; float k=carving(u), k2=carving(u+vec2(.012,-.014)); c*=1.-.45*k; c+=vC*1.1*clamp(k2-k,0.,1.);' : ''} ${!carve && !bark && !iron ? 'c=mix(c,c*vec3(.55,.75,.55),ss(.52,.75,g.g)*ss(.35,.0,vW.y)*.8);' : ''}
 for(int i=0;i<2;i++){ vec3 L=uBl[i]-vW; float d2=dot(L,L); c+=uBc[i]*uBi[i]*.10*max(dot(vN,normalize(L)),0.)/(.5+d2*.8); } gl_FragColor=vec4(c*${bark ? '2.3' : '1.0'}*vec3(1.08,.96,.94)*mix(.5,1.,uDim)${bark ? '+vec3(.012,.008,.020)' : ''},1.); }`,
        uniforms: { n: { value: t.noise }, uBl: { value: null }, uBc: { value: null }, uBi: { value: null }, uDim: this.dim } }); this.blades.push(m.material as THREE.ShaderMaterial);
    });
    for (const x of LANTERNS) { const h = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), quad(`uniform float uTime; void main(){ float d=length(vUv-.5)*2.; float f=.95+.05*sin(uTime*5.+${x.toFixed(1)}); gl_FragColor=vec4(vec3(1.,.46,.14)*(exp(-d*d*9.)*.55+exp(-d*4.)*.22)*(1.-ss(.7,1.,d))*f,1.); }`, { uTime: this.time }, THREE.AdditiveBlending)); h.position.set(x, 1.36, -POST_Z * -1 + .2); h.renderOrder = 2; this.group.add(h); }
  }
  private readonly blades: THREE.ShaderMaterial[] = [];

  private buildPetals(tex: THREE.Texture): void {
    const N = 300, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1, 2, 1); g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv')); const s = new Float32Array(N * 4); let a = 9; const r = (): number => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    for (let i = 0; i < N; i++) { s[i * 4] = i < 170 ? -1 : r(); s[i * 4 + 1] = i < 170 && r() < .45 ? .12 + r() * .25 : r(); s[i * 4 + 2] = r(); s[i * 4 + 3] = r(); } g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = N;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: petalVert, fragmentShader: `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; varying float vL,vF; uniform sampler2D t; uniform float uDim; void main(){ vec4 c=texture2D(t,vUv); if(c.a*vF<.4) discard; gl_FragColor=vec4(c.rgb*vec3(.92,.60,.78)*vL*mix(.55,1.,uDim),1.); }`, uniforms: { t: { value: tex }, uTime: this.time, uGust: this.gust, uDim: this.dim }, side: THREE.DoubleSide })); m.frustumCulled = false; this.group.add(m); this.noReflect.push(m);
  }

  /** Shares the blades' light with the stone and the floor. */
  bindBlades(l: THREE.PointLight[]): void { const u = this.floorUni; u.uBl!.value = l.map(x => x.position); u.uBc!.value = l.map(x => x.color); for (const m of this.blades) { m.uniforms.uBl!.value = u.uBl!.value; m.uniforms.uBc!.value = u.uBc!.value; m.uniforms.uBi!.value = u.uBi!.value; } }
  setBladeIntensity(a: number, b: number): void { const v = this.floorUni.uBi!.value as number[]; v[0] = a; v[1] = b; }
  setContact(i: number, p: THREE.Vector3, r: number, s: number): void { (this.floorUni.uFeet!.value as THREE.Vector4[])[i]!.set(p.x, p.z, r, s * Math.max(0, 1 - p.y / 1.4)); }
  ripple(x: number, z = 0): void { (this.floorUni.uWave!.value as THREE.Vector3[])[this.rip++ % 4]!.set(x, z, .02); }

  update(dt: number, cam: THREE.PerspectiveCamera): void {
    this.time.value += dt; this.gust.value = .5 + .5 * Math.sin(this.time.value * .37) * Math.sin(this.time.value * .23 + 1); for (const w of this.floorUni.uWave!.value as THREE.Vector3[]) if (w.z > 0) { w.z += dt * 2.2; if (w.z > 1.6) w.z = 0; } (this.floorUni.uCam!.value as THREE.Vector3).copy(cam.position); this.floorUni.uDim!.value = .45 + .55 * this.dim.value;
    // the painted distance keeps its own, lower horizon: turned about the eye by most of the camera's pitch, like a shifted lens
    const pitch = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ').x, b = cam.position; this.back.matrix.makeTranslation(b.x, b.y, b.z).multiply(mB.makeRotationX(pitch * .82)).multiply(mB.makeTranslation(-b.x, -(1.42 + (b.y - 1.42) * .15), -b.z));
  }

  /** Draws the scene upside down for the wet stone. hide: things that must not show up in it. */
  renderReflection(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, hide: THREE.Object3D[]): void {
    const m = this.mirror; m.copy(cam, false); m.position.set(cam.position.x, -cam.position.y, cam.position.z); const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ'); m.quaternion.setFromEuler(new THREE.Euler(-e.x, e.y, -e.z, 'YXZ')); m.updateMatrixWorld(true);
    m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse);     // the picture comes out upside down; the floor samples it at 1 - y
    const all = [...this.noReflect, ...hide], vis = all.map(o => o.visible); for (const o of all) o.visible = false; r.setRenderTarget(this.target); r.clear(); r.render(scene, m); r.setRenderTarget(null); all.forEach((o, i) => { o.visible = vis[i]!; });
  }
}
const mB = new THREE.Matrix4();
