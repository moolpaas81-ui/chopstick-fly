// 카메라 장면 + 젓가락 + 파리를 한 번에 합성한다. 손가락이 앞에 있어야 할 곳은 카메라 화소를 다시 덮어 그린다.
import { R_FINGER, project } from './hand.js';
import { FlyModel, FLY_PX, RES } from './flymodel.js';

const VERT = `#version 300 es
in vec2 q; out vec2 uv; uniform sampler2D cam; uniform vec2 size; uniform vec3 pick[18]; flat out vec3 tone[18];
void main(){ uv=q; for(int i=0;i<18;i++) tone[i]=pick[i].z<0.?vec3(-9.):textureLod(cam,pick[i].xy/size,pick[i].z).rgb;
  // 손끝 관절이 배경 위에 잘못 찍혔으면 그 색은 살색으로 쓰지 않는다 (앞 5개는 손바닥 쪽이라 믿을 수 있다)
  for(int i=5;i<10;i++){ float s=9., b=9.; for(int j=0;j<5;j++) s=min(s,distance(tone[i],tone[j])); for(int j=10;j<18;j++) b=min(b,distance(tone[i],tone[j])); if(b<s*.8) tone[i]=vec3(-9.); }
  gl_Position=vec4(q*2.-1.,0.,1.); }`;
const FRAG = `#version 300 es
precision highp float;
const bool DBG=false;
in vec2 uv; flat in vec3 tone[18]; out vec4 color; // tone: 앞 10개는 이 손의 살색, 뒤 8개는 손 바로 바깥 배경색
uniform sampler2D cam, fly; uniform vec2 size; uniform vec4 crop; // crop: 화면에 보이는 영상 영역(왼쪽, 위, 폭, 높이)
uniform float on, palm, grain, px; uniform vec3 room; uniform float bright; uniform vec2 sun;
uniform vec4 tail[2], tip[2]; uniform vec2 rad[2];   // tail/tip: x, y, 깊이, 배율
uniform vec4 J[21]; uniform float jr[21];            // 관절: x, y, 깊이, 배율 / 굵기(화소)
uniform vec4 flyAt; uniform vec4 flyShade; uniform float flyHeld, flyBehind, flyFan;
uniform vec4 leafAt, leafAx; uniform float leafLit; uniform int leafKind; uniform bool leafIn; // 떨어지는 잎: 자리와 크기, 가로축과 세로축, 0 진달래 꽃잎 1 은행잎
uniform vec4 box; uniform int kind; uniform float time; // kind: 0 꺾은 나뭇가지, 1 옻칠, 2 은, 3 황금

vec3 shot(vec2 p, float l){ return textureLod(cam, p/size, l).rgb; }
float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }

struct Near { float d; vec2 c; float r; float z; };
void seg(inout Near n, vec2 p, int a, int b){
  vec2 A=J[a].xy, B=J[b].xy, v=B-A; float t=clamp(dot(p-A,v)/max(dot(v,v),1.),0.,1.); vec2 c=A+v*t; float r=mix(jr[a],jr[b],t), d=length(p-c)/r;
  if(d<n.d){ n.d=d; n.c=c; n.r=r; n.z=mix(J[a].z,J[b].z,t); }
}
// 관절로 어림한 손가락 테두리를 실제 화소 색으로 다듬는다. 관절 위치가 조금 틀려도 색이 분명히 배경이면 비켜 가고, 분명히 살이면 덮는다.
float skinness; // -1 배경 ~ 1 살
void look(vec2 p){
  vec3 c=shot(p,.7), s=tone[0], b=vec3(-9.); float ds=1e3, db=1e3;
  for(int i=0;i<10;i++){ float d=distance(c,tone[i]); if(d<ds){ ds=d; s=tone[i]; } }
  for(int i=10;i<18;i++){ float d=distance(c,tone[i]); if(d<db){ db=d; b=tone[i]; } }
  skinness=db>5.?0.:smoothstep(.05,.18,distance(s,b))*clamp((db/(ds+db+.015)-.5)*2.6,-1.,1.);
}
float matte(Near n){ if(n.d>1.65) return 0.; return smoothstep(-.12,.12,(1.04-n.d)*.95+skinness*1.2)*smoothstep(1.65,1.4,n.d); }
struct Hit { float a; vec3 col; float z; float s; float side; float out_; float r; };
// 나뭇가지의 휘어짐(굵기 단위). 손가락에 닿는 자리(.528)와 집는 끝(1)에서는 0이라 손과 끝의 위치는 다른 젓가락과 똑같다.
float bow(int i, float s){ if(kind!=0) return 0.; float a=s<.528?s/.528:(s-.528)/.472, m=sin(3.1416*a); m*=m; return i==0?(s<.528?-1.15*m:.62*m+.35*sin(6.283*a)*m):(s<.528?.95*m+.5*sin(6.283*a)*m:.40*m-.4*sin(6.283*a)*m); }
float knot(int i, float s){ vec4 k=i==0?vec4(.13,.31,.66,.80):vec4(.08,.24,.42,.73); vec4 e=(vec4(s)-k)/vec4(.013,.017,.011,.012); e=exp(-e*e); return max(max(e.x,e.y),max(e.z,e.w)); }
void twig(int i, float s, float k, float up, float grainy, out vec3 base, out float gloss){ // 껍질, 마디, 칼로 깎아 낸 끝, 꺾인 자리의 속살
  float ang=k*1.4+float(i)*5., ridge=noise(vec2(ang*7.+noise(vec2(s*30.,ang*2.))*1.5,s*34.)), crack=smoothstep(.56,.74,noise(vec2(ang*9.,s*13.+float(i)*7.)));
  vec3 bark=mix(vec3(.20,.135,.085),vec3(.47,.36,.25),ridge*.75+grainy*.25); bark=mix(bark,vec3(.085,.055,.035),crack*.75);
  bark=mix(bark,vec3(.52,.55,.42),.6*smoothstep(.66,.8,noise(vec2(s*24.+float(i)*13.,ang*3.)))); // 마른 이끼
  vec3 wood=mix(vec3(.74,.58,.36),vec3(.93,.80,.57),noise(vec2(ang*10.,s*7.)))*(.93+.07*grainy);
  float n=knot(i,s); bark*=1.-.35*n; float cut=(i==0?.845:.875)+.035*(noise(vec2(ang*3.,float(i)))-.5)*2., whittled=smoothstep(cut-.004,cut+.004,s), green=smoothstep(cut-.018,cut-.004,s)*(1.-whittled);
  base=mix(bark,vec3(.42,.46,.20),green*.8); base=mix(base,wood*(.86+.14*step(.0,sin(ang*3.+s*40.))),whittled);
  float snapAt=.018+.022*noise(vec2(ang*6.,float(i)*3.)); base=mix(base,wood*1.05*(.75+.35*noise(vec2(ang*16.,2.))),1.-smoothstep(snapAt-.004,snapAt+.004,s)); gloss=.04+.06*whittled; }
Hit stick(int i, vec2 p){
  Hit h; vec2 A=tail[i].xy, B=tip[i].xy, v=B-A; float L=max(length(v),1.); vec2 u=v/L, nrm=vec2(-u.y,u.x);
  float along=dot(p-A,u), t=clamp(along/L,0.,1.), r=mix(rad[i].x,rad[i].y,t), s0=clamp((t/tip[i].z)/mix(1./tail[i].z,1./tip[i].z,t),0.,1.), across=dot(p-A,nrm)-bow(i,s0)*rad[i].x, over=max(max(-along,along-L),0.);
  if(kind==0){ float bump=knot(i,s0)*.20+(noise(vec2(s0*38.,float(i)*5.+sign(across)))-.5)*.22; r*=1.+bump*smoothstep(1.,.8,s0); if(along<rad[i].x*1.2) over=max(over,rad[i].x*(.9*noise(vec2(across/r*3.+7.,float(i)*4.)))-along); }
  float d=length(vec2(across,over)), tipcut=0.; h.out_=d-r;
  if(kind==0){ // 곁가지를 꺾어 낸 그루터기 하나씩
    float at=i==0?.31:.24, sd=i==0?1.:-1.; vec2 q=vec2(along-L*at,across*sd), v2=normalize(vec2(.75,1.)); float len=rad[i].x*2.3, e=clamp(dot(q,v2),0.,len), stub=length(q-v2*e)-rad[i].x*mix(.62,.42,e/len); if(s0<.45&&stub<h.out_){ h.out_=stub; r=rad[i].x*mix(.62,.42,e/len); vec2 g=q-v2*e; across=dot(g,vec2(-v2.y,v2.x))*sd; tipcut=smoothstep(len*.93,len,dot(q,v2)); } } h.r=r; h.a=smoothstep(px*.75,-px*.75,h.out_); h.side=across/r;
  float iz=mix(1./tail[i].z,1./tip[i].z,t); h.z=1./iz; h.s=(t/tip[i].z)/iz; h.col=vec3(0.);
  if(h.a<=0.) return h;
  float k=clamp(across/r,-1.,1.), up=sqrt(max(0.,1.-k*k)); vec3 N=normalize(vec3(nrm*k,up));
  float s=h.s; vec3 base; float gloss;
  // 뒤쪽은 옻칠, 가운데는 놋쇠 띠, 앞쪽은 대나무
  float grainy=noise(vec2(s*22.+float(i)*9.,k*3.+float(i)*4.))*.6+noise(vec2(s*90.,k*9.))*.4;
  vec3 lacquer=mix(vec3(.30,.035,.03),vec3(.42,.06,.04),grainy), bamboo=mix(vec3(.66,.44,.22),vec3(.86,.65,.38),grainy), brass=vec3(.60,.42,.17);
  if(kind==0) { twig(i,s,k,up,grainy,base,gloss); base=mix(base,vec3(.86,.72,.48),tipcut); } else if(kind>=2){
    bool au=kind==3; vec3 deep=au?vec3(.50,.25,.03):vec3(.20,.22,.26), mid_=au?vec3(.96,.66,.15):vec3(.66,.69,.73), hi=au?vec3(1.,.93,.58):vec3(.98,.99,1.);
    float e=k*.5+.5+.03*sin(s*21.+float(i)); base=mix(deep,mid_,smoothstep(.02,.38,e)); base=mix(base,hi,smoothstep(.40,.50,e)*(1.-smoothstep(.54,.66,e))); base=mix(base,deep*1.25,smoothstep(.70,.80,e)*(1.-smoothstep(.86,.96,e))*.8); gloss=1.;
    if(s<.40&&s>.03){ float a=k*1.35, cutline; if(au){ vec2 q=vec2(s*62.,a*2.2+1.); q.x+=.5*mod(floor(q.y),2.); vec2 c2=fract(q)-vec2(.15,.5); cutline=smoothstep(.12,.0,abs(length(c2*vec2(1.,.9))-.55)); } // 용 비늘
      else { cutline=smoothstep(.16,.02,abs(fract(s*34.+a*.55)-.5))*.6+smoothstep(.16,.02,abs(fract(s*34.-a*.55)-.5))*.6; } base*=1.-.55*min(cutline,1.); }
    float band=max(1.-step(.012,abs(s-.415)),1.-step(.012,s-.018)); if(band>.5){ base=au?vec3(.40,.03,.03)*(.5+.6*up):vec3(.055,.09,.19)*(.5+.8*up); }
    if(abs(s-.432)<.0035||abs(s-.398)<.0035) base=hi*.9;
  } else {
  float w=.004; bool ring=(abs(s-.36)<.011)||(abs(s-.395)<.0035)||(s<.014);
  if(ring){ base=brass; gloss=1.; } else if(s<.40){ base=lacquer; gloss=.85; } else { base=bamboo; gloss=.28; float node=exp(-pow((s-.66)/.006,2.)); base*=1.-.35*node; base*=1.-.18*smoothstep(.93,1.,s); } }
  vec3 Lt=normalize(vec3(sun,.95)); float dif=max(0.,dot(N,Lt)), wrap=max(0.,(dot(N,Lt)+.35)/1.35);
  vec3 H=normalize(Lt+vec3(0,0,1)); float sp=pow(max(0.,dot(N,H)),mix(14.,70.,gloss));
  vec3 mirror=shot(clamp(p+N.xy*size.x*.3,vec2(4.),size-4.),6.); // 방이 비친 빛
  float fres=pow(1.-up,3.);
  h.col=base*(room*(.22+.98*wrap)*bright)+mirror*(fres*.5*gloss+gloss*.07)+room*bright*sp*mix(.10,.62,gloss);
  if(kind>=2){ h.col+=mirror*base*.35; float glint=pow(max(0.,1.-abs(fract(time*.22+float(i)*.07)*1.9-.4-s)*16.),2.)*up; h.col+=(kind==3?vec3(1.,.85,.45):vec3(.8,.87,1.))*glint*.55*max(.45,bright); }
  h.col*=mix(.55,1.,smoothstep(0.,.42,up)); // 둥근 면의 어두운 가장자리
  return h;
}
vec4 leaf(vec2 p){
  vec2 d=(p-leafAt.xy)/leafAt.z; if(dot(d,d)>1.7) return vec4(0.); float det=leafAx.x*leafAx.w-leafAx.y*leafAx.z; det=(det<0.?-1.:1.)*max(abs(det),.12);
  vec2 q=vec2(leafAx.w*d.x-leafAx.z*d.y,-leafAx.y*d.x+leafAx.x*d.y)/det; float e=1.6*px/leafAt.z/sqrt(abs(det)), a; vec3 k;
  if(leafKind==0){ // 진달래: 끝이 넓고 물결진 분홍 꽃잎, 안쪽에 자줏빛 반점
    float y=q.y*.5+.5, w=.78*pow(max(0.,sin(3.1416*pow(clamp(y,0.,1.),.72))),.62)+.05*sin(q.y*9.+1.), rim=1.-smoothstep(.9,1.02,q.y*q.y+.05*sin(q.x*14.)); a=smoothstep(-e,e,w-abs(q.x+.06*sin(q.y*2.5)))*rim;
    k=mix(vec3(.90,.36,.62),vec3(1.,.70,.84),smoothstep(-.7,.7,-q.y+.35*abs(q.x))); k=mix(k,vec3(1.,.88,.93),.5*smoothstep(.25,.6,abs(q.x)));
    float vein=smoothstep(.05,.0,abs(q.x+.06*sin(q.y*2.5)))+.5*smoothstep(.04,.0,abs(abs(q.x)-.2-.12*(1.-y))); k*=1.-.12*vein; vec2 s=q*vec2(9.,8.), id=floor(s); float dot_=step(.62,hash(id))*smoothstep(.36,.2,length(fract(s)-.5))*smoothstep(-.1,.35,q.y)*smoothstep(.42,.1,abs(q.x)); k=mix(k,vec3(.55,.05,.28),dot_*.7);
  } else { // 은행잎: 가운데가 갈라진 부채꼴과 가는 잎자루
    vec2 o=q-vec2(0.,.42); float r=length(o), t=atan(o.x,-o.y), R=1.28-.10*t*t+.035*sin(t*13.)+.02*sin(t*29.+1.)-.42*exp(-t*t*160.); a=smoothstep(-e,e,R-r)*smoothstep(-e,e,(1.12-abs(t))*r+.02);
    float bend=.10*sin((q.y-.42)*3.), stem=smoothstep(.055+e,.03,abs(q.x-bend))*step(.38,q.y)*step(q.y,1.12); k=mix(vec3(.93,.66,.09),vec3(1.,.83,.22),smoothstep(.2,1.1,r)); k*=1.-.05*smoothstep(.6,1.,sin(t*46.))*smoothstep(.25,.6,r); k=mix(k,vec3(.70,.62,.16),.35*smoothstep(.35,.0,r)); k=mix(k,vec3(.72,.60,.20),stem*(1.-a)); a=max(a,stem);
  }
  k*=room*max(bright,.72)*leafLit*1.04*(1.+.16*dot(q,-sun)); return vec4(k,1.)*a*leafAt.w;
}
void main(){
  vec2 p=crop.xy+vec2(uv.x,1.-uv.y)*crop.zw; vec3 c=texture(cam,p/size).rgb; bool draw=false;
  bool inBox=on>.01&&all(greaterThan(p,box.xy))&&all(lessThan(p,box.zw));
  vec2 f=(p-flyAt.xy)/flyAt.z; bool inFly=flyAt.w>.01&&all(lessThan(abs(f),vec2(.5)));
  float hand=0., thumb=0., index=0.; Near nt,ni,nh; nt.d=ni.d=nh.d=99.; Hit a,b; a.a=b.a=0.; a.out_=b.out_=1e4; float nearest=1e4;
  bool inLeaf=leafAt.w>.01&&all(lessThan(abs(p-leafAt.xy),vec2(leafAt.z*1.35))); vec4 G=inLeaf?leaf(p):vec4(0.);
  if(inBox||(inFly&&on>.01)){
    a=stick(0,p); b=stick(1,p); nearest=min(a.out_/a.r,b.out_/b.r);
    if(nearest<9.||inFly){
      seg(nt,p,2,3); seg(nt,p,3,4); seg(ni,p,5,6); seg(ni,p,6,7); seg(ni,p,7,8);
      seg(nh,p,0,1); seg(nh,p,1,2); seg(nh,p,0,5); seg(nh,p,0,9); seg(nh,p,0,13); seg(nh,p,0,17); seg(nh,p,5,9); seg(nh,p,9,13); seg(nh,p,13,17); seg(nh,p,1,5); seg(nh,p,2,5);
      seg(nh,p,9,10); seg(nh,p,10,11); seg(nh,p,11,12); seg(nh,p,13,14); seg(nh,p,14,15); seg(nh,p,15,16); seg(nh,p,17,18); seg(nh,p,18,19); seg(nh,p,19,20);
      look(p); thumb=matte(nt); index=matte(ni); hand=max(max(thumb,index),matte(nh));
    }
  }
  // 그림자: 손 위에는 바짝 붙은 진한 그림자, 뒤 배경에는 멀리 퍼진 옅은 그림자
  if(inBox){
    vec2 away=-normalize(sun+vec2(.001)); Hit q; float s1=0., s2=0.;
    for(int i=0;i<2;i++){
      vec2 A=tail[i].xy,v=tip[i].xy-A; float L=length(v),t; vec2 e;
      vec2 side=vec2(-v.y,v.x)/max(L,1.)*rad[i].x; e=p-away*rad[i].x*.9-A; t=clamp(dot(e,v)/(L*L),0.,1.); e-=side*bow(i,t); float r=mix(rad[i].x,rad[i].y,t); s1=max(s1,1.-smoothstep(r*.3,r*2.1,length(e-v*t)));
      e=p-away*rad[i].x*5.-A; t=clamp(dot(e,v)/(L*L),0.,1.); e-=side*bow(i,t); r=mix(rad[i].x,rad[i].y,t); s2=max(s2,1.-smoothstep(0.,r*3.+rad[i].x*1.6,length(e-v*t)));
    }
    float tailOver=1.-palm; c*=1.-on*(hand*s1*.5*tailOver+(1.-hand)*s2*.17);
  }
  if(flyShade.w>.01){ vec2 e=(p-flyShade.xy)/flyShade.z; e.y*=1.7; c*=1.-flyShade.w*exp(-dot(e,e)*2.2)*(1.-hand*on); }
  vec4 F=vec4(0.); if(inFly){ F=texture(fly,vec2(f.x+.5,.5-f.y),.45)*flyAt.w; F.rgb*=1.+(fract(sin(dot(floor(p),vec2(12.9898,78.233)))*43758.5)-.5)*.10; }
  // 어두운 배경에서는 파리 둘레에 옅은 빛을 둘러 묻히지 않게 한다. 밝은 배경에서는 저절로 사라진다.
  if(inFly&&flyAt.w>.01){ vec2 g=vec2(f.x+.5,.5-f.y); float dark=1.-smoothstep(.22,.62,dot(shot(flyAt.xy,clamp(log2(flyAt.z*.45),0.,7.)),vec3(.3,.59,.11))); dark=max(dark,.55*(1.-smoothstep(.12,.45,dot(shot(p,2.5),vec3(.3,.59,.11)))));
    float rim=max(smoothstep(.25,.95,textureLod(fly,g,2.).a),smoothstep(.12,.62,textureLod(fly,g,3.2).a)), halo=textureLod(fly,g,4.).a*(1.-.6*flyFan); float edge=min(length(max(abs(f)-.36,0.))/.14,1.), lit=clamp(rim*.75+halo*.5,0.,1.)*(1.-edge)*dark*flyAt.w*(1.-hand*on*(1.-flyHeld)); c=mix(c,vec3(1.,.93,.74),lit*.74); F.rgb*=1.+.55*dark; }
  if(flyHeld<.5&&inFly){ float hide=flyBehind*hand*on; c=c*(1.-F.a*(1.-hide))+F.rgb*(1.-hide); }
  if(leafAt.w>.01){ vec2 e=p-leafAt.xy-vec2(.5,1.5)*leafAt.z; c*=1.-.13*leafAt.w*exp(-dot(e,e)/(leafAt.z*leafAt.z)*2.6)*(1.-hand*on); }
  if(inLeaf&&!leafIn) c=c*(1.-G.a)+G.rgb;
  for(int i=1;i>=0;i--){
    Hit h=a; if(i==1) h=b;
    if(on>.01&&h.a>0.){
      // 살을 누른 쪽은 손가락이 앞, 등 뒤로 돌아간 손가락은 젓가락이 앞
      float s=h.s, frontT=thumb*smoothstep(-.007,.002,h.z-nt.z+.007), frontI=index*smoothstep(-.007,.002,h.z-ni.z+.007);
      float back=smoothstep(.47,.40,s); // 손등 위로 지나는 뒷부분
      frontI*=1.-back*(1.-palm); frontT*=1.-back*(1.-palm)*.6;
      float cover=max(max(frontT,frontI),hand*palm*smoothstep(.55,.48,s));
      float touch=max((1.-smoothstep(.9,1.75,nt.d))*step(.44,s),(1.-smoothstep(.9,1.75,ni.d))*step(.44,s)), lay=hand*back*(1.-palm);
      vec3 k=h.col*(1.-.5*touch*(1.-cover))*(1.-.3*lay*smoothstep(.2,1.,dot(vec2(h.side),vec2(1.))*sign(sun.x)));
      k*=1.+(hash(floor(p)+grain)-.5)*.07; // 카메라 잡음과 비슷한 결
      c=mix(c,k,h.a*(1.-cover)*on);
    }
    if(i==1&&flyHeld>.5&&inFly) c=c*(1.-F.a)+F.rgb;
    if(i==1&&leafIn&&inLeaf) c=c*(1.-G.a)+G.rgb;
  }
  if(DBG) c=mix(c,vec3(index,thumb,matte(nh)),.7);
  color=vec4(c,1.);
}`;

export function program(gl, vs, fs, names = ['q']) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('셰이더 오류 ' + gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
  names.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('셰이더 연결 오류 ' + gl.getProgramInfoLog(p));
  const cache = {}; return { p, u: n => cache[n] ??= gl.getUniformLocation(p, n) };
}
const SLOTS = 8;
export class View {
  constructor(canvas, lite) { // lite: 느린 폰에서 파리 그림을 작게
    this.most = 1080; // 그리는 화면의 긴 변(화소). 느린 폰에서는 줄인다
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'default' }); if (!gl) throw new Error('이 브라우저는 WebGL2를 지원하지 않습니다');
    this.kind = 1; this.canvas = canvas; this.prog = program(gl, VERT, FRAG); this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.fly = new FlyModel(gl, lite ? 208 : RES); this.slots = Array.from({ length: SLOTS }, () => ({ tex: gl.createTexture(), t: -1, w: 0, h: 0, M: null })); this.next = 0;
    for (const s of this.slots) { gl.bindTexture(gl.TEXTURE_2D, s.tex); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  }
  /** 카메라 장면을 보관한다. 손 인식 결과가 나온 뒤 같은 장면과 함께 그려야 손과 젓가락이 어긋나지 않는다. */
  store(src, t, w, h, M) { const gl = this.gl, s = this.slots[this.next]; this.next = (this.next + 1) % SLOTS; gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); Object.assign(s, { t, w, h, M: [...M], mip: false }); return s; }
  pick(t) { let best = null, old = null; for (const s of this.slots) if (s.t >= 0) { if (s.t <= t && (!best || s.t > best.t)) best = s; if (!old || s.t < old.t) old = s; } return best || old; }
  clear() { for (const s of this.slots) s.t = -1; }
  resize() { const c = this.canvas, k = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k), m = Math.min(1, this.most / Math.max(w, h)); if (c.width !== Math.round(w * m) || c.height !== Math.round(h * m)) { c.width = Math.round(w * m); c.height = Math.round(h * m); } }
  /** 화면을 꽉 채우도록 잘라 보이는 영상 영역 */
  crop(s) { const a = this.canvas.clientWidth / this.canvas.clientHeight || 1, v = s.w / s.h, w = a > v ? s.w : s.h * a, h = a > v ? s.w / a : s.h; return [(s.w - w) / 2, (s.h - h) / 2, w, h]; }
  draw(s, pose, fly, light, now, leaf) {
    const gl = this.gl, { u, p } = this.prog, crop = this.crop(s), k = crop[2] / this.canvas.clientWidth, tint = light.mean, lum = Math.max(.04, tint[0] * .3 + tint[1] * .59 + tint[2] * .11);
    const room = tint.map(v => 1 + (v / lum - 1) * .55), bright = Math.min(1.12, Math.max(.3, .34 + light.high * .78)), sun = light.dir;
    if (fly && fly.alpha > .01) this.fly.draw(fly, room, bright, sun, now);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(p); gl.bindVertexArray(this.quad);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.fly.texture); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, s.tex); if (!s.mip) { gl.generateMipmap(gl.TEXTURE_2D); s.mip = true; }
    gl.uniform1i(u('cam'), 0); gl.uniform1i(u('fly'), 1); gl.uniform2f(u('size'), s.w, s.h); gl.uniform4fv(u('crop'), crop); gl.uniform1f(u('px'), Math.max(1, crop[2] / this.canvas.width)); gl.uniform3fv(u('room'), room); gl.uniform1f(u('bright'), bright); gl.uniform2fv(u('sun'), sun); gl.uniform1f(u('grain'), now % 97); gl.uniform1i(u('kind'), this.kind); gl.uniform1f(u('time'), now / 1000 % 1000);
    gl.uniform1f(u('on'), pose?.alpha || 0);
    if (pose) {
      const T = [], E = [], R = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const q of pose.px) { T.push(...q.tail); E.push(...q.tip); R.push(q.r0, q.r1); for (const c of [q.tail, q.tip]) { x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]); } }
      const m = Math.max(...R) * 9; gl.uniform4f(u('box'), x0 - m, y0 - m, x1 + m, y1 + m);
      gl.uniform4fv(u('tail[0]'), T); gl.uniform4fv(u('tip[0]'), E); gl.uniform2fv(u('rad[0]'), R); gl.uniform4fv(u('J[0]'), pose.joints); gl.uniform1fv(u('jr[0]'), pose.radii); gl.uniform3fv(u('pick[0]'), pose.pick); gl.uniform1f(u('palm'), pose.palmed);
    }
    if (fly && fly.alpha > .01) { gl.uniform4f(u('flyAt'), fly.x, fly.y, fly.size * k * FLY_PX, fly.alpha); gl.uniform4f(u('flyShade'), fly.sx, fly.sy, fly.sr * k, fly.shade * fly.alpha); gl.uniform1f(u('flyHeld'), fly.held ? 1 : 0); gl.uniform1f(u('flyBehind'), fly.behind); gl.uniform1f(u('flyFan'), fly.wing > .32 ? 1 : 0); }
    else { gl.uniform4f(u('flyAt'), 0, 0, 1, 0); gl.uniform4f(u('flyShade'), 0, 0, 1, 0); }
    if (leaf) { gl.uniform4f(u('leafAt'), leaf.x, leaf.y, leaf.r, leaf.alpha); gl.uniform4fv(u('leafAx'), leaf.axes); gl.uniform1f(u('leafLit'), leaf.lit); gl.uniform1i(u('leafKind'), leaf.kind); gl.uniform1i(u('leafIn'), leaf.held ? 1 : 0); } else gl.uniform4f(u('leafAt'), 0, 0, 1, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
const THICK = [.024, .015, .0125, .0105, .0085, .0125, .0092, .0082, .0068, .0125, .0095, .0084, .007, .012, .009, .008, .0066, .0115, .008, .007, .006];
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [0, 9], [0, 13], [0, 17], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17], [2, 5]];
/** 3차원 젓가락과 손을 영상 화소로 옮긴다 */
export function flatten(g, STICK, w, h) {
  const px = [g.a, g.b].map(q => { const T = project(q.tail, w, h), E = project(q.tip, w, h), C = project(q.contact, w, h); return { tail: T, tip: E, contact: C, r0: STICK.tail * Math.min(T[3], C[3] * 1.22), r1: STICK.tip * E[3] }; });
  const joints = new Float32Array(84), radii = new Float32Array(21); for (let i = 0; i < 21; i++) { const q = project([g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]], w, h); joints.set(q, i * 4); radii[i] = THICK[i] * q[3]; }
  // 살색과 배경색을 읽을 자리: 배경은 모든 손가락에서 충분히 떨어진 점만 쓴다
  const at = i => [joints[i * 4], joints[i * 4 + 1]], half = (i, j) => [(at(i)[0] + at(j)[0]) / 2, (at(i)[1] + at(j)[1]) / 2], pick = new Float32Array(54).fill(-1), lod = r => Math.max(0, Math.log2(r * .45)), inside = q => q[0] > 3 && q[1] > 3 && q[0] < w - 3 && q[1] < h - 3;
  [half(2, 3), half(0, 9), half(5, 2), half(5, 6), half(0, 5), half(3, 4), at(4), half(6, 7), half(7, 8), at(8)].forEach((q, i) => { if (inside(q)) pick.set([...q, lod(radii[8])], i * 3); });
  const clear = q => { for (const [a, b] of BONES) { const A = at(a), B = at(b), v = [B[0] - A[0], B[1] - A[1]], t = Math.max(0, Math.min(1, ((q[0] - A[0]) * v[0] + (q[1] - A[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 + 1e-6))), r = radii[a] + (radii[b] - radii[a]) * t; if (Math.hypot(q[0] - A[0] - v[0] * t, q[1] - A[1] - v[1] * t) < r * 2) return false; } return true; };
  const spots = []; for (const i of [8, 4, 7, 3, 6]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, c = at(i), q = [c[0] + Math.cos(a) * radii[i] * 2.7, c[1] + Math.sin(a) * radii[i] * 2.7]; if (inside(q) && clear(q)) spots.push(q); }
  for (let i = 0; i < 8 && spots.length; i++) { const q = spots[Math.floor(i * spots.length / 8)]; pick.set([...q, lod(radii[8])], (10 + i) * 3); }
  const x = Math.min(1, Math.max(0, (g.palm - .3) / .3)); return { px, joints, radii, pick, palmed: x * x * (3 - 2 * x) };
}
