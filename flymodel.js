// 실제 파리 사진의 비율과 무늬를 보고 직접 만든 파리 세 종: 0 집파리, 1 금파리, 2 쉬파리. 작은 정사각 그림에 그려 두고 합성 단계에서 화면에 얹는다.
// 좌표: x 앞, y 위, z 오른쪽. 몸길이가 약 2.
import { program } from './view.js';
export const FLY_PX = 2.6, RES = 320; // 그림 한 변 = 몸길이의 2.6배
const SEGS = 32, GROUND = -.5;
const V = `#version 300 es
in vec3 q; in vec4 a1; in vec4 a2; in vec2 a3; // a1: 법선(털은 방향)과 부위, a2: 무늬 좌표와 털 값, a3: 움직이는 마디, 다리 번호
uniform mat3 view, headR, tailR; uniform vec4 SA[${SEGS}], SB[${SEGS}]; uniform float hairy;
out vec3 n, m, k; out vec2 w; flat out int part;
vec3 turn(vec3 p, bool dir){ if(a3.x>1.5){ vec3 o=vec3(-.12,.04,0.); return dir?tailR*p:tailR*(p-o)+o; } if(a3.x>.5){ vec3 o=vec3(.66,.04,0.); return dir?headR*p:headR*(p-o)+o; } return p; }
void main(){ part=int(a1.w+.5); w=a2.xy; vec3 p=q, N=a1.xyz; vec2 off=vec2(0.);
  if(part==6||part==8){ int i=int(a3.y+.5); vec3 A=SA[i].xyz, B=SB[i].xyz, d=normalize(B-A+vec3(1e-5)), u=normalize(cross(d,abs(d.y)>.9?vec3(1,0,0):vec3(0,1,0))), v=cross(u,d); float t=q.x, bulge=i%5==1?1.+.55*sin(3.1416*min(1.,t*1.15)):1.;
    vec3 r=u*cos(q.y)+v*sin(q.y); float R=mix(SA[i].w,SB[i].w,t)*bulge; p=mix(A,B,t)+r*R+d*(q.z*R); N=normalize(r+d*q.z*.9);
    if(part==8){ vec3 dir=normalize(r+d*.9); p+=dir*a2.x*a2.z; N=dir; } }
  else { p=turn(p,false); N=turn(N,true); if(part==7) p+=N*a2.x*hairy*a2.z+vec3(-.16,-.05,0.)*a2.x*hairy*a2.z*a2.z; }
  m=q; k=part==6?N:a1.xyz; vec3 P=view*p; n=view*N;
  if(part>=7&&part<9){ vec2 e=n.xy; e=length(e)>.01?normalize(e):vec2(1,0); P.xy+=vec2(-e.y,e.x)*a2.w*(part==7?.0078:.008)*(1.-.8*a2.z); }
  gl_Position=vec4(P.xy/1.95,-P.z*.2,1.); }`;
const LIGHT = `
uniform vec3 room, L; uniform float bright; uniform int kind;
float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
vec3 sky(vec3 R){ float up=R.y*.75+R.z*.35; return vec3(.05)+vec3(.62)*smoothstep(-.35,.75,up)+vec3(1.9)*pow(max(0.,dot(R,L)),26.); } // 방 안 빛이 비치는 정도
`;
const F = `#version 300 es
precision highp float; in vec3 n, m, k; in vec2 w; flat in int part; out vec4 o;${LIGHT}
void main(){
  vec3 N=normalize(n); if(N.z<0.&&part<7) N.z=-N.z*.2; vec3 E=vec3(0,0,1), R=reflect(-E,N), b=vec3(.02); float gloss=.25, sharp=18., metal=0., f=max(0.,N.z), up=smoothstep(-.1,.45,k.y);
  float z=abs(m.z), grain=ns(m.xz*46.)*.6+h(floor(m.xz*95.))*.4;
  vec3 metalC=mix(vec3(.02,.24,.27),mix(vec3(.09,.38,.13),vec3(.50,.45,.12),smoothstep(.72,1.,f+.12*(ns(m.xz*5.)-.5))),smoothstep(.25,.8,f));
  if(part==0){ // 가슴
    float x=m.x; 
    if(kind==0){ float s=max(1.-smoothstep(.030,.052,abs(z-.062)),1.-smoothstep(.034,.060,abs(z-.190))); s*=smoothstep(-.24,-.12,x); b=mix(vec3(.30,.292,.27),vec3(.045,.043,.043),s*up*.92); b=mix(vec3(.13,.125,.12),b,up); b*=.72+.5*grain; gloss=.35; }
    else if(kind==1){ b=metalC; metal=.92; float dots=step(.86,h(floor(m.xz*vec2(20.,24.))+3.)); b*=1.-.45*dots*up; b=mix(b,vec3(.03,.05,.05),(1.-up)*.45); }
    else { float s=max(1.-smoothstep(.034,.056,z),1.-smoothstep(.030,.052,abs(z-.165))); s=max(s,(1.-smoothstep(.010,.024,abs(z-.085)))*.55); s=max(s,(1.-smoothstep(.02,.04,abs(z-.285)))*.8); b=mix(vec3(.50,.485,.40),vec3(.030),s*up); b=mix(vec3(.19,.185,.17),b,up); b*=.76+.45*grain; gloss=.18; }
    b*=1.-.55*up*(1.-smoothstep(.006,.022,abs(x-.26+z*.10))); // 가슴을 가로지르는 골
  } else if(part==1){ if(kind==1){ b=metalC; metal=.92; } else { b=kind==0?vec3(.20,.195,.185):vec3(.44,.43,.375); b*=.7+.5*grain; b*=mix(1.,.25,(1.-smoothstep(.02,.06,z))*float(kind==2)); } b*=.6+.4*smoothstep(-.31,-.24,m.x)*smoothstep(-.1,-.15,m.x)+.2; }
  else if(part==2){ // 배
    float u=w.x, seg=min(min(abs(u-.26),abs(u-.49)),min(abs(u-.70),abs(u-.88))), a=w.y; // a: 등 가운데 0, 옆으로 갈수록 1
    if(kind==0){ b=mix(vec3(.075,.07,.062),vec3(.47,.345,.19),smoothstep(.06,.30,a+.12*(ns(m.xz*9.)-.5))*smoothstep(.80,.35,u)); b=mix(b,vec3(.27,.255,.22),.6*ns(m.xz*12.+4.)); b*=1.-.4*(1.-smoothstep(.0,.035,seg)); gloss=.5; sharp=24.; }
    else if(kind==1){ b=metalC*mix(vec3(1.),vec3(.7,1.05,1.25),.5); metal=.85; b*=1.-.6*(1.-smoothstep(.0,.03,seg)); }
    else { float row=floor(u*7.+.3), c=sin((a*3.1416*2.+row*1.57)*2.2+.5), shift=.55*(N.x-N.y*.4); float chk=smoothstep(-.18,.18,c+shift); b=mix(vec3(.07),vec3(.50,.49,.44),chk); b*=mix(.25,1.,smoothstep(.015,.05,a)); b=mix(b,vec3(.34,.07,.03),smoothstep(.93,.99,u)); b*=.8+.35*grain; b*=1.-.45*(1.-smoothstep(.0,.025,seg)); gloss=.4; }
  } else if(part==3){ // 얼굴: 은빛(쉬파리는 금빛)에 이마 가운데 검은 띠
    vec3 pale=kind==2?vec3(.66,.56,.30):kind==1?vec3(.62,.61,.58):vec3(.50,.47,.40); b=mix(vec3(.03),pale,smoothstep(.018,.036,z)*smoothstep(.60,.74,m.x)); if(m.y<.02&&m.x>.8) b=mix(pale*.85,vec3(.10,.08,.07),smoothstep(-.06,-.22,m.y)*.6); b*=.8+.3*grain; gloss=.25; }
  else if(part==4){ // 겹눈
    b=kind==2?vec3(.40,.070,.026):kind==1?vec3(.235,.052,.030):vec3(.150,.042,.030); vec2 c=w*vec2(34.,46.); c.x+=.5*mod(floor(c.y),2.); b*=.82+.36*smoothstep(.55,.15,length(fract(c)-.5)); b*=.55+.65*f; b+=b*vec3(1.2,.5,.4)*pow(1.-f,2.)*.5; gloss=1.05; sharp=70.; }
  else if(part==5){ b=kind==2?vec3(.70,.69,.63):vec3(.60,.55,.42); gloss=.2; }
  else { b=vec3(.022,.020,.019); if(part==6){ b=kind==0?vec3(.045,.034,.026):vec3(.024,.023,.025); gloss=.55; sharp=22.; } else gloss=.12; if(part==7) N=normalize(vec3(N.xy*.2,1.)); }
  float d=max(0.,(dot(N,L)+.25)/1.25), hemi=.5+.5*(N.y*.6+N.z*.5), sp=pow(max(0.,dot(N,normalize(L+E))),sharp), fr=pow(1.-f,4.);
  vec3 c=b*(.34*hemi+.98*d)*(1.-metal)+b*sky(R)*metal*1.35+(1.-metal)*(sky(R)*(.035+fr*.16)*gloss+vec3(sp*gloss*.6))+metal*vec3(sp*.35);
  c*=mix(1.,.55,smoothstep(-.05,-.35,m.y)*float(part<3)); // 몸 아래쪽 그늘
  o=vec4(c*room*bright,1.); }`;
// 날개: 막, 시맥, 주름을 미리 계산한 그림(손으로 이은 시맥)을 쓴다
const WV = `#version 300 es
in vec3 q; uniform mat3 view; uniform vec3 at, ax, az; uniform float fan, side; uniform vec2 arc; out vec2 w; out vec3 n; out float u;
void main(){ float s=q.x, c=mix(-.07,.40,q.y); w=vec2(q.x,q.y); u=q.z; vec3 X=ax, Z=az;
  if(fan>.5){ float t=mix(arc.x,arc.y,q.z); X=normalize(vec3(cos(t),.05-.16*side+.08*sin(q.z*3.14)*side*-1.,sin(t)*side)); Z=normalize(vec3(-X.z*side,0.,X.x*side)); c=.02; }
  vec3 Y=normalize(cross(Z,X))*side, p=at+(X*s+Z*c+Y*(.05*sin(s*2.6)-.18*(c-.12)*(c-.12)))*1.62; n=view*normalize(Y+X*.10*cos(s*9.)+Z*.35*(c-.12)); vec3 P=view*p; gl_Position=vec4(P.xy/1.95,-P.z*.2,1.); }`;
const WF = `#version 300 es
precision highp float; in vec2 w; in vec3 n; in float u; out vec4 o; uniform sampler2D tex; uniform float fan, now, seed;${LIGHT}
void main(){
  if(fan>.5){ // 빠르게 치는 날개는 한 장면 안에서 부채꼴로 흐려진다. 되돌아오는 양 끝에서 조금 짙다.
    float r=w.x, e=abs(u*2.-1.), dwell=(.60+.36*smoothstep(.25,.72,e))*(1.-smoothstep(.70,1.,e)), a=smoothstep(.0,.08,r)*(1.-smoothstep(.70,1.,r)); a*=dwell*(.80+.35*sin(u*9.+now*7.+seed)*.5); float base=1.-smoothstep(.0,.35,r); vec3 c=mix(vec3(.36,.35,.335),vec3(.16,.13,.10),base*.7)*(.65+.5*max(0.,abs(n.z)));
    a=min(.62,a*.86); o=vec4(c*room*bright*a,a); return; }
  vec4 t=texture(tex,w); if(t.g<.02) discard; vec3 N=normalize(n); N.xy+=(t.b-.5)*.22; N=normalize(N); if(N.z<0.) N=-N; vec3 E=vec3(0,0,1), R=reflect(-E,N); float f=max(0.,N.z), root=1.-smoothstep(.02,.34,w.x);
  vec3 film=.5+.5*cos(6.283*(vec3(0.,.33,.67)+w.x*1.3+w.y*1.1+f*1.6)); vec3 tint=mix(vec3(.17,.155,.135),kind==0?vec3(.42,.27,.10):vec3(.14,.11,.08),root*.85);
  float a=mix(mix(.27,.46,root),.86,t.r); vec3 c=mix(tint,vec3(.045,.032,.024),t.r); float d=max(0.,(dot(N,L)+.4)/1.4); c*=.45+.85*d;
  float sheen=pow(max(0.,dot(N,normalize(L+E))),14.); vec3 g=(mix(vec3(1.),film*1.5,.08)*sheen*.20+sky(R)*mix(vec3(1.),film*1.4,.10)*(.03+.16*pow(1.-f,3.)))*(1.-.6*t.r);
  a=clamp(a+dot(g,vec3(.25)),0.,1.); o=vec4((c*a+g)*room*bright,a)*t.g; o.a=a*t.g; }`;

// ── 날개 그림 ── (s: 뿌리 0 ~ 끝 1, c: 앞 가장자리에서 뒤로)
const EDGE = [[0, .0], [.1, -.018], [.3, -.043], [.5, -.05], [.68, -.036], [.82, .002], [.92, .055], [.98, .112], [1, .16], [.985, .205], [.94, .253], [.85, .30], [.72, .337], [.57, .358], [.44, .355], [.35, .333], [.29, .298], [.26, .284], [.215, .298], [.15, .295], [.09, .245], [.045, .16], [.01, .07]];
const VEINS = [[[0, .008], [.1, -.012], [.3, -.036], [.5, -.043], [.68, -.030], [.82, .008], [.92, .060], [.98, .116], [.995, .150]], [[.02, .02], [.16, .0], [.3, -.018], [.42, -.040]], [[.02, .03], [.2, .016], [.4, .0], [.58, -.034]], [[.16, .036], [.34, .044], [.55, .034], [.72, .024], [.865, .026]], [[.16, .040], [.32, .080], [.55, .112], [.78, .130], [.975, .136]], [[.03, .05], [.18, .105], [.34, .158], [.55, .203], [.70, .222], [.765, .220], [.80, .196], [.85, .165], [.955, .150]], [[.42, .096], [.435, .178]], [[.665, .218], [.60, .298]], [[.06, .07], [.2, .15], [.36, .218], [.5, .266], [.64, .322]], [[.21, .114], [.215, .156]], [[.05, .08], [.18, .185], [.33, .280]]];
function smooth(P, n = 6) { const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n; o.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } } o.push(P[P.length - 1]); return o; }
function wingTexture(gl) {
  const W = 320, H = 152, D = new Uint8Array(W * H * 4), edge = smooth([...EDGE, EDGE[0]], 4), veins = VEINS.map((v, i) => [smooth(v, 4), i === 0 ? .0075 : i < 3 ? .0052 : i < 6 ? .0044 : .0034]);
  const far = (L, x, y) => { let m = 1; for (let i = 0; i < L.length - 1; i++) { const [ax, ay] = L[i], dx = L[i + 1][0] - ax, dy = L[i + 1][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); m = Math.min(m, Math.hypot(x - ax - dx * t, y - ay - dy * t)); } return m; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = i / (W - 1), y = -.07 + .47 * j / (H - 1); let inside = false; for (let a = 0, b = edge.length - 1; a < edge.length; b = a++) if ((edge[a][1] > y) !== (edge[b][1] > y) && x < (edge[b][0] - edge[a][0]) * (y - edge[a][1]) / (edge[b][1] - edge[a][1]) + edge[a][0]) inside = !inside;
    const e = far(edge, x, y), mask = inside ? Math.min(1, .5 + e / .008) : Math.max(0, .5 - e / .008); if (!mask) continue; let v = 0, near = 1; for (const [L, r] of veins) { const d = far(L, x, y), thin = r * (1.5 - .7 * x); near = Math.min(near, d); v = Math.max(v, Math.min(1, Math.max(0, 1.35 - d / thin))); } v = Math.max(v, .5 * Math.max(0, 1 - e / .005));
    const k = (j * W + i) * 4; D[k] = v * 255; D[k + 1] = mask * 255; D[k + 2] = 127 + 70 * Math.sin(near * 60) * Math.min(1, near * 30) + 25 * Math.sin(x * 17 + y * 11); D[k + 3] = 255;
  }
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, D); gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t;
}

// ── 몸 ──
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
/** 앞뒤로 길쭉한 덩어리. u: 앞 0 ~ 뒤 1, a: 둘레 각(0 = 등) */
const SHAPE = {
  chest: (u, a) => { const e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), 2.7)), 1 / 2.1), g = 1 - .035 * bump(u, .47, .035), c = Math.cos(a), s = Math.sin(a); return [.67 - .87 * u, .03 + (c > 0 ? .335 : .30) * e * c * g, .345 * e * Math.sign(s) * Math.pow(Math.abs(s), .92) * g * (1 - .10 * (1 - u))]; },
  belly: (u, a) => { const e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * Math.pow(u, .80) - 1), 2.3)), .5), g = 1 - .022 * (bump(u, .26, .016) + bump(u, .49, .016) + bump(u, .70, .016) + bump(u, .88, .014)), c = Math.cos(a); return [-.03 - .94 * u, .02 - .07 * u + (c > 0 ? .275 : .25) * e * c * g, .372 * e * Math.sin(a) * g]; },
  plate: (u, a) => { const e = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)); return [-.05 - .27 * u, .185 + .125 * e * Math.cos(a) - .05 * u, .215 * e * Math.sin(a) * (1.12 - .5 * u)]; },
  face: (u, a) => { const e = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)); return [.990 - .36 * u, .020 + .285 * e * Math.cos(a), .30 * e * Math.sin(a)]; },
  neck: (u, a) => [.74 - .16 * u, .02 + .15 * Math.cos(a), .16 * Math.sin(a)],
};
const eye = q => (u, a) => { const t = u * Math.PI, x = Math.cos(t), r = Math.sin(t), p = [.182 * r * Math.cos(a), .262 * x, .158 * r * Math.sin(a)], y = .20, c = Math.cos(y), s = Math.sin(y); return [.800 + p[0] - .10 * Math.max(0, p[2]), .045 + p[1] * c, q * (.182 - p[1] * s * .55 + p[2])]; };
const flap = q => (u, a) => { const t = u * Math.PI; return [-.10 + .15 * Math.cos(t), .165 + .028 * Math.sin(t) * Math.cos(a), q * (.265 + .115 * Math.sin(t) * Math.sin(a))]; };
function build() {
  const Q = [], I = [], put = (p, n, part, t, bone = 0, seg = 0) => { if (bone === 1) p = [.655 + (p[0] - .66) * .90, .035 + (p[1] - .04) * .90, p[2] * .92]; Q.push(...p, ...n, part, ...t, bone, seg); return Q.length / 13 - 1; };
  const surf = (f, part, nu, nv, bone = 0, flip = 1) => { const base = Q.length / 13; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = Math.min(.997, Math.max(.003, i / nu)), a = j / nv * 2 * Math.PI, p = f(u, a), d = .003, A = f(Math.min(1, u + d), a), B = f(Math.max(0, u - d), a), C = f(u, a + d), D = f(u, a - d); let n = norm(cr([0, 1, 2].map(k => C[k] - D[k]), [0, 1, 2].map(k => A[k] - B[k]))); const mid = f(.5, 0), low = f(.5, Math.PI), o = [0, 1, 2].map(k => p[k] - (mid[k] + low[k]) / 2); if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = n.map(v => -v); const back = a > Math.PI ? 2 * Math.PI - a : a; put(p, n, part, [part === 4 ? a / 6.283 : u, part === 4 ? u : back / Math.PI, 0, 0], bone); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const k = base + i * (nv + 1) + j; I.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1); } };
  surf(SHAPE.chest, 0, 26, 30); surf(SHAPE.plate, 1, 10, 16); surf(SHAPE.belly, 2, 30, 26, 2); surf(SHAPE.neck, 9, 2, 10); surf(SHAPE.face, 3, 14, 24, 1); for (const q of [-1, 1]) { surf(eye(q), 4, 18, 22, 1); surf(flap(q), 5, 8, 10); }
  // 다리, 더듬이, 주둥이: 마디마다 대롱 하나
  for (let s = 0; s < SEGS; s++) { const nv = 7, base = Q.length / 13, rings = [[0, -.7, .35], [0, 0, 1], [.25, 0, 1], [.5, 0, 1], [.75, 0, 1], [1, 0, 1], [1, .7, .35]]; for (const [t, z] of rings) for (let j = 0; j <= nv; j++) put([t, j / nv * 6.2832, z], [0, 0, 0], 6, [0, 0, 0, 0], 0, s); for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < nv; j++) { const k = base + i * (nv + 1) + j; I.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1); } }
  // 털
  let r = 7; const rand = () => (r = (r * 16807) % 2147483647) / 2147483647, hair = (p, d, len, bone = 0) => { d = norm(d); const k = [[0, -1], [0, 1], [.5, -1], [.5, 1], [1, 0]].map(([t, s]) => put(p, d, 7, [len, 0, t, s], bone)); I.push(k[0], k[1], k[2], k[1], k[3], k[2], k[2], k[3], k[4]); };
  const on = (f, u, a, len, back, bone) => { const p = f(u, a), c = f(.5, 0), l = f(.5, Math.PI), n = norm([p[0] - (c[0] + l[0]) / 2, (p[1] - (c[1] + l[1]) / 2) * 1.3, p[2] * 1.3]); hair(p, [n[0] * .5 - back, n[1], n[2]], len, bone); };
  for (const q of [-1, 1]) { for (const u of [.16, .30, .44, .58, .72, .86]) { on(SHAPE.chest, u, q * .42, .15 + .06 * u, .7); on(SHAPE.chest, u, q * .92, .13 + .05 * u, .6); } for (const u of [.25, .4, .55, .7, .85]) on(SHAPE.chest, u, q * 1.35, .19, .5); for (const [u, a] of [[.55, 1.5], [.75, 1.2], [.92, .8], [.97, .3]]) on(SHAPE.plate, u, q * a, .27, 1.1); for (const u of [.02, .05]) on(SHAPE.face, .72, q * (.18 + u * 4), .15, .3, 1); hair([.9, -.17, q * .10], [1, -.5, -q * .3], .13, 1); hair([.88, -.19, q * .13], [.7, -1, q * .2], .09, 1); }
  for (let i = 0; i < 170; i++) on(SHAPE.chest, .06 + .88 * rand(), (rand() - .5) * 5, .025 + .03 * rand(), .9); for (let i = 0; i < 210; i++) { const u = .1 + .88 * rand(); on(SHAPE.belly, u, (rand() - .5) * 5.4, .03 + .035 * rand() + .04 * u, 1.4, 2); }
  for (const u of [.70, .88]) for (let j = 0; j < 13; j++) on(SHAPE.belly, u, (j / 12 - .5) * 4.2, u > .8 ? .15 : .10, 1.5, 2); for (let j = 0; j < 12; j++) on(SHAPE.belly, .97, j / 12 * 6.28, .12, 1.7, 2); for (let i = 0; i < 50; i++) on(SHAPE.face, .75 + .2 * rand(), rand() * 6.28, .05, .9, 1);
  for (let leg = 0; leg < 6; leg++) for (const [part, n, len] of [[1, 7, .075], [2, 9, .07], [3, 5, .035]]) for (let i = 0; i < n; i++) { const t = (i + .5 + rand() * .5) / (n + .5), an = rand() * 6.28, k = [[0, -1], [0, 1], [1, 0]].map(([h, s]) => put([t, an, 0], [0, 0, 0], 8, [len * (.7 + .6 * rand()), 0, h, s], 0, leg * 5 + part)); I.push(...k); }
  return [new Float32Array(Q), new Uint16Array(I)];
}
const rot = (a, b, c) => { const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]; // Z(c) · X(b) · Y(a)
  const y = [[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]], x = [[1, 0, 0], [0, cb, -sb], [0, sb, cb]], z = [[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]], mul = (A, B) => A.map(r => B[0].map((_, j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j])); return mul(z, mul(x, y)); };
const HIP = [[.44, -.20, .15], [.20, -.24, .19], [-.03, -.20, .19]], FOOT = [[.99, GROUND, .56], [.06, GROUND, 1.03], [-.92, GROUND, .80]], AIR = [[.72, -.44, .19], [.02, -.56, .46], [-.80, -.52, .25]];
export class FlyModel {
  constructor(gl, res = RES) {
    this.res = res;
    this.gl = gl; this.body = program(gl, V, F, ['q', 'a1', 'a2', 'a3']); this.wing = program(gl, WV, WF, ['q']); this.tex = wingTexture(gl); const [Q, I] = build(); this.count = I.length;
    const vao = (data, idx, sizes) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); const step = sizes.reduce((x, y) => x + y) * 4; let at = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, step, at); at += n * 4; }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null); return a; };
    this.vao = vao(Q, I, [3, 4, 4, 2]); const grid = (n, m, f) => { const P = [], K = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { P.push(...f(i / n, j / m)); if (i < n && j < m) { const k = i * (m + 1) + j; K.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1); } } return [vao(new Float32Array(P), new Uint16Array(K), [3]), K.length]; };
    this.sheet = grid(12, 6, (a, b) => [a, b, 0]); this.fan = grid(8, 28, (a, b) => [a, 0, b]); this.SA = new Float32Array(SEGS * 4); this.SB = new Float32Array(SEGS * 4);
    this.texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.texture); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, res, res); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.out = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.out); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    this.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)); for (const [f, a] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, f, res, res); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r); }
  }
  seg(i, a, b, r0, r1) { this.SA.set([...a, r0], i * 4); this.SB.set([...b, r1], i * 4); }
  /** 다리 여섯 개의 자세. 걸을 때는 세 다리씩 번갈아 딛고, 딛은 발은 바닥에 붙어 있다. */
  pose(s, t) {
    const air = s.legs, step = s.gait || 0, G = s.groom || 0;
    for (let side = 0; side < 2; side++) for (let i = 0; i < 3; i++) {
      const q = side ? 1 : -1, hip = [HIP[i][0], HIP[i][1], HIP[i][2] * q], rest = [FOOT[i][0], FOOT[i][1], FOOT[i][2] * q], fly = [AIR[i][0], AIR[i][1], AIR[i][2] * q]; let foot = lerp(rest, fly, air);
      if (s.walk > .02) { let u = step + ((i + side) % 2) * .5 + i * .04; u -= Math.floor(u); const st = .17 * s.walk; if (u < .6) foot[0] += st * (1 - 2 * u / .6); else { const e = (u - .6) / .4; foot[0] += st * (-1 + 2 * e * e * (3 - 2 * e)); foot[1] += .15 * s.walk * Math.sin(Math.PI * e); } }
      if (s.rub > .01) { const m = Math.sin(t * 27) * .075 * q; let to = null; if (G === 0 && i === 0) to = [1.13 + m, -.27 + .02 * Math.sin(t * 13), q * .022]; else if (G === 1 && i === 0) { const c = Math.sin(t * 15); to = [1.02 - .06 * c, .06 + .15 * c, q * (.20 + .05 * c)]; } else if (G === 2 && i === 2) to = [-1.10 + m, -.30, q * .028]; if (to) foot = lerp(foot, to, s.rub); }
      if (s.kick > .02) { const w = t * (15 + i * 4) + i * 2.1 + side * 2.6; foot = [foot[0] + .17 * s.kick * Math.sin(w), foot[1] + .22 * s.kick * Math.sin(w * 1.27 + 1), foot[2] + .16 * q * s.kick * Math.sin(w * .83 + 2)]; }
      const reach = Math.hypot(foot[0] - hip[0], foot[2] - hip[2]), knee = lerp(hip, foot, .40), high = .40 - .13 * Math.min(1.3, reach) - .12 * air; knee[1] = hip[1] * .55 + foot[1] * .1 + high; knee[2] += q * .07; const ankle = lerp(knee, foot, .57); ankle[1] -= .055 * (1 - air); const mid = lerp(ankle, foot, .5), end = [...foot]; mid[1] -= .012;
      const k = (side * 3 + i) * 5; const stem = lerp(hip, knee, .16); stem[1] -= .045; this.seg(k, [hip[0], hip[1] + .06, hip[2] * .85], stem, .062, .044); this.seg(k + 1, stem, knee, .036, .034); this.seg(k + 2, knee, ankle, .030, .024); this.seg(k + 3, ankle, mid, .021, .017); this.seg(k + 4, mid, end, .017, .021);
    }
    const dab = s.dab || 0; this.seg(30, [.86, -.15, 0], [.885, -.24 - .07 * dab, 0], .058, .045); this.seg(31, [.885, -.24 - .07 * dab, 0], [.91, -.285 - .16 * dab, 0], .040, .062);
  }
  /** s: kind, yaw(머리 방향), pitch(내려다보는 각), roll, wing(0 접음~1 날갯짓), legs(0 딛음~1 늘어뜨림), rub와 groom(다리 비비기), walk와 gait(걸음), kick(버둥거림), nod(고개), dab(주둥이) */
  draw(s, room, bright, sun, now) {
    const gl = this.gl, R = rot(s.yaw, s.pitch, s.roll), t = now / 1000, L = norm([sun[0], -sun[1] + .25, .85]); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms); gl.viewport(0, 0, this.res, this.res); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const set = ({ p, u }) => { gl.useProgram(p); gl.uniformMatrix3fv(u('view'), true, R.flat()); gl.uniform3fv(u('room'), room); gl.uniform1f(u('bright'), bright); gl.uniform3fv(u('L'), L); gl.uniform1i(u('kind'), s.kind || 0); return u; };
    this.pose(s, t); let u = set(this.body); const nod = s.nod || [0, 0], k = s.kick * .12 * Math.sin(t * 23); gl.uniformMatrix3fv(u('headR'), true, rot(nod[0], nod[1], 0).flat()); gl.uniformMatrix3fv(u('tailR'), true, rot(k, 0, k * .6 + .02 * Math.sin(t * 2.3)).flat()); gl.uniform4fv(u('SA[0]'), this.SA); gl.uniform4fv(u('SB[0]'), this.SB); gl.uniform1f(u('hairy'), [.72, 1, 1.1][s.kind || 0]);
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); u = set(this.wing); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u('tex'), 0); gl.uniform1f(u('now'), t % 100); const beat = s.wing > .32, open = beat ? 0 : s.wing;
    for (const q of R[2][2] > 0 ? [-1, 1] : [1, -1]) { gl.uniform1f(u('side'), q); gl.uniform3f(u('at'), .20, .235, q * .245); gl.uniform1f(u('seed'), q * 2);
      if (beat) { gl.uniform1f(u('fan'), 1); gl.uniform2f(u('arc'), 1.0 - .35 * s.wing, 1.95 + .72 * s.wing); gl.bindVertexArray(this.fan[0]); gl.drawElements(gl.TRIANGLES, this.fan[1], gl.UNSIGNED_SHORT, 0); }
      else { const a = [.33, .30, .42][s.kind || 0] + open * 2.4 + (s.flick || 0) * .22, x = norm([-Math.cos(a), .035 + open * .3, Math.sin(a) * q]), z0 = norm([-Math.sin(a), .10, -Math.cos(a) * q]); gl.uniform1f(u('fan'), 0); gl.uniform3fv(u('ax'), x); gl.uniform3fv(u('az'), z0); gl.bindVertexArray(this.sheet[0]); gl.drawElements(gl.TRIANGLES, this.sheet[1], gl.UNSIGNED_SHORT, 0); } }
    gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.out); gl.blitFramebuffer(0, 0, this.res, this.res, 0, 0, this.res, this.res, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindTexture(gl.TEXTURE_2D, this.texture); gl.generateMipmap(gl.TEXTURE_2D); // 멀어져 작게 그릴 때 자글거리지 않게
  }
}
