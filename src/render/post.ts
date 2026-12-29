// HDR frame, soft bloom at three sizes, then one composite pass: filmic curve, grade, vignette, flash and speed lines.
// Budget: 6 small passes and one full-size pass; on low the bloom starts at an eighth of the size.
import * as THREE from 'three';

const vert = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const down = `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float cut; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(float(i-(i/2)*2)-.5,float(i/2)-.5)*2.; vec3 s=texture2D(t,vUv+o*px).rgb; s=clamp(s,vec3(0.),vec3(12.)); if(!(s.r+s.g+s.b<40.)) s=vec3(0.); float l=max(s.r,max(s.g,s.b)); c+=s*mix(1.,ss(cut,cut+1.1,l),step(.001,cut)); } gl_FragColor=vec4(c*.25,1.); }`;
const blur = `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=texture2D(t,vUv).rgb*.227; c+=(texture2D(t,vUv+d*1.385).rgb+texture2D(t,vUv-d*1.385).rgb)*.316; c+=(texture2D(t,vUv+d*3.231).rgb+texture2D(t,vUv-d*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }`;
const comp = `precision highp float; float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); } varying vec2 vUv; uniform sampler2D t,b0,b1,b2; uniform float uFlash,uVig,uTime,uSpeed,uDesat,uAspect; uniform vec3 uFlashCol; uniform vec2 uFocus;
vec3 film(vec3 x){ x*=.92; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float hash(float n){ return fract(sin(n)*43758.5453); }
void main(){ vec2 u=vUv; vec3 c=min(texture2D(t,u).rgb,vec3(60.)); c+=texture2D(b0,u).rgb*.34+texture2D(b1,u).rgb*.30+texture2D(b2,u).rgb*.30; vec2 q=(u-.5)*vec2(1.,.92); c*=1.-uVig*ss(.22,.78,length(q)); c=mix(c,uFlashCol*1.5,uFlash);
 if(uSpeed>.001){ vec2 d=(u-uFocus)*vec2(uAspect,1.); float a=atan(d.y,d.x)*28.; float k=floor(a); float n=hash(k+floor(uTime*18.)*7.); float ln=step(.72,n)*ss(.5,.1,abs(fract(a)-.5))*ss(.45+n*.25,1.25,length(d)); c+=vec3(.8,.85,1.2)*ln*uSpeed*.5; }
 c=film(c); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10-uDesat); c=mix(c,c*c*(3.-2.*c),.35); c=mix(c,c+vec3(.012,.0,.030)*(1.-l),1.); c=pow(max(c,0.),vec3(1./2.2)); c+=(hash(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))-.5)/255.; gl_FragColor=vec4(c,1.); }`;

export class Post {
  readonly uni: Record<string, THREE.IUniform> = { t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 1, 1) }, uVig: { value: .42 }, uTime: { value: 0 }, uSpeed: { value: 0 }, uDesat: { value: 0 }, uAspect: { value: 2 }, uFocus: { value: new THREE.Vector2(.5, .5) } };
  private main!: THREE.WebGLRenderTarget; private mips: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget][] = []; private readonly scene = new THREE.Scene(); private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private readonly tri: THREE.Mesh;
  private readonly mDown: THREE.ShaderMaterial; private readonly mBlur: THREE.ShaderMaterial; private readonly mComp: THREE.ShaderMaterial;

  constructor(private readonly r: THREE.WebGLRenderer, private readonly samples: number, private readonly first: number) {
    const mk = (f: string, u: Record<string, THREE.IUniform>): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
    this.mDown = mk(down, { t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } }); this.mBlur = mk(blur, { t: { value: null }, d: { value: new THREE.Vector2() } }); this.mComp = mk(comp, this.uni);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); this.tri = new THREE.Mesh(g, this.mDown); this.tri.frustumCulled = false; this.scene.add(this.tri);
  }
  resize(w: number, h: number): void {
    this.main?.dispose(); this.mips.flat().forEach(t => t.dispose()); this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples }); this.mips = []; let k = this.first; for (let i = 0; i < 3; i++) { const o = { type: THREE.HalfFloatType, depthBuffer: false } as const, a = Math.max(2, Math.round(w / k)), b = Math.max(2, Math.round(h / k)); this.mips.push([new THREE.WebGLRenderTarget(a, b, o), new THREE.WebGLRenderTarget(a, b, o)]); k *= 2.6; } this.uni.uAspect!.value = w / h;
  }
  private pass(m: THREE.ShaderMaterial, out: THREE.WebGLRenderTarget | null): void { this.tri.material = m; this.r.setRenderTarget(out); this.r.render(this.scene, this.cam); }
  render(scene: THREE.Scene, cam: THREE.Camera): void {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); let src = this.main;
    this.mips.forEach(([a, b], i) => {
      const D = this.mDown.uniforms, B = this.mBlur.uniforms; D.t!.value = src.texture; (D.px!.value as THREE.Vector2).set(.5 / a.width, .5 / a.height); D.cut!.value = i === 0 ? .85 : 0; this.pass(this.mDown, a);
      B.t!.value = a.texture; (B.d!.value as THREE.Vector2).set(1 / a.width, 0); this.pass(this.mBlur, b); B.t!.value = b.texture; (B.d!.value as THREE.Vector2).set(0, 1 / a.height); this.pass(this.mBlur, a); src = a;
    });
    this.uni.t!.value = this.main.texture; this.uni.b0!.value = this.mips[0]![0].texture; this.uni.b1!.value = this.mips[1]![0].texture; this.uni.b2!.value = this.mips[2]![0].texture; this.pass(this.mComp, null);
  }
}
