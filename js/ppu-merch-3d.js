/* Patriot Peptides USA · Design studio, 360 view (Dec 27 2026, Jeff: "realistic apparel… not cartoon looking", "just make it a plain one…
   360 view that I can just change the colors and drag images on it").
   Each item in img/merch3d/ is a real cloth shape: it was draped over a body form with cloth physics and lit with soft studio lights ahead of time.
   This file colors it, adds the fabric, ribbing and stitching, and lays the artwork on from the front, back, left and right. Plain WebGL2, no library. */
(() => {
  "use strict";
  // rib: 1 collar, 2 bottom, 4 cuffs. two: what the second color changes. area: where new art lands [x, y, width] on a 1000 board, per side
  const T = (id, name, o) => ({ id, name, file: id, rib: 1, pitch: 0, ...o });
  const front = [500, 400, 300], back = [500, 380, 360], sleeve = [500, 200, 110];
  const ITEMS = [
    T("cap", "Curved bill hat", { hat: 1, near: 1.45, pitch: 9, two: "Bill", areas: { front: [500, 470, 300], back: [500, 330, 150], left: [560, 480, 180], right: [440, 480, 180] } }),
    T("flat", "Flat bill snapback", { hat: 1, near: 1.45, pitch: 12, two: "Bill", areas: { front: [500, 470, 300], back: [500, 330, 150], left: [560, 480, 180], right: [440, 480, 180] } }),
    T("trucker", "Trucker hat", { file: "cap", hat: 1, mesh: 1, near: 1.45, pitch: 9, two: "Mesh and bill", areas: { front: [500, 470, 300], back: [500, 330, 150], left: [560, 480, 180], right: [440, 480, 180] } }),
    T("beanie", "Beanie", { hat: 1, pitch: 5, two: "Cuff", areas: { front: [500, 690, 260], back: [500, 690, 260], left: [500, 690, 200], right: [500, 690, 200] } }),
    T("tee", "Men's T-shirt", { two: "Collar", areas: { front, back, left: sleeve, right: sleeve } }),
    T("wtee", "Women's T-shirt", { two: "Collar", areas: { front: [500, 420, 260], back: [500, 380, 300], left: [500, 175, 80], right: [500, 175, 80] } }),
    T("long", "Long sleeve shirt", { rib: 5, two: "Collar and cuffs", areas: { front, back, left: [500, 330, 90], right: [500, 330, 90] } }),
    T("tank", "Men's tank top", { two: "Trim", areas: { front: [500, 440, 280], back: [500, 400, 300], left: [500, 560, 160], right: [500, 560, 160] } }),
    T("wtank", "Women's tank top", { two: "Trim", areas: { front: [500, 440, 230], back: [500, 400, 260], left: [500, 560, 140], right: [500, 560, 140] } }),
    T("crew", "Sweatshirt", { rib: 7, two: "Collar, cuffs and bottom", areas: { front, back, left: [500, 330, 90], right: [500, 330, 90] } }),
    T("hoodie", "Hoodie", { rib: 6, two: "Strings", areas: { front: [500, 500, 270], back: [500, 520, 340], left: [500, 480, 90], right: [500, 480, 90] } }),
    T("zip", "Zip-up hoodie", { file: "hoodie", rib: 6, zip: 1, two: "Strings", areas: { front: [580, 500, 90], back: [500, 520, 340], left: [500, 480, 90], right: [500, 480, 90] } })
  ];
  const byId = Object.fromEntries(ITEMS.map(i => [i.id, i])), SIDES = ["front", "right", "back", "left"], YAW = { front: 0, right: 90, back: 180, left: 270 }, BASE = document.currentScript?.src.replace(/js\/[^/]*$/, "") || "", VER = "1";

  const files = {};
  async function gunzip(buf) { const s = new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))); return s.arrayBuffer(); }
  const load = f => files[f] || (files[f] = (async () => { const r = await fetch(`${BASE}img/merch3d/${f}.bin?v=${VER}`); if (!r.ok) throw new Error("shape " + r.status); let b = await r.arrayBuffer(); const h = new Uint8Array(b, 0, 2); if (h[0] === 0x1f && h[1] === 0x8b) b = await gunzip(b); const [, n, m] = new Uint32Array(b, 0, 3); return { n, m, half: new Float32Array(b, 12, 1)[0], v: new Uint8Array(b, 16, n * 20), i: new Uint16Array(b, 16 + n * 20, m) }; })().catch(e => { delete files[f]; throw e; }));

  const VS = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in float l;layout(location=2) in vec3 n;layout(location=3) in vec4 a;layout(location=4) in vec2 b;layout(location=5) in vec2 c;
uniform mat3 V;uniform float half_;uniform vec2 zoom;out vec3 P;out vec3 N;out vec3 E;out float L;out vec4 A;out float K;out vec2 C;flat out int kind;
void main(){P=p*half_*1.0238;N=n;E=V*n;L=l;A=a*.085;K=b.x*.085;C=c;kind=int(b.y*255.+.5);vec3 q=V*p*1.0238;gl_Position=vec4(q.xy*zoom.x,-q.z*.5,1.);}`;
  const FS = `#version 300 es
precision highp float;in vec3 P;in vec3 N;in vec3 E;in float L;in vec4 A;in float K;in vec2 C;flat in int kind;out vec4 O;
uniform vec3 c1;uniform vec3 c2;uniform int rib;uniform int hat;uniform int mesh;uniform int zip;uniform int hood;uniform float half_;uniform mat3 S[4];uniform sampler2D art[4];uniform int has[4];uniform vec4 zipBox;
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float line(float d,float at,float w){float f=fwidth(d)+1e-6;return (1.-smoothstep(w*.5,w*.5+f*1.2,abs(d-at)))*min(1.,w/f*1.1);}
float dash(float t,float len){float x=t/len,f=fwidth(x);return mix(smoothstep(.16,.3,abs(fract(x)-.5)*1.+.16),.8,clamp(f*2.,0.,1.));}
float wave(float x){float f=fwidth(x);return cos(x)*clamp(1.4-f*.6,0.,1.);}
void main(){
 bool inside=!gl_FrontFacing;float shade=pow(L*L/.62,1.18);float ang=atan(C.y,C.x);vec3 e=normalize(E);if(inside)e=-e;float nv=clamp(e.z,0.,1.);
 vec3 col=c1;float d=1.;float th=0.;float fuzz=.05;float rows=0.;
 float R=hat==1?.088:(A.z<.08?.08:.19);float along=ang*R;
 if(kind==0){
  if(hat==1){ bool frontP=abs(ang)<1.0472;
   if(mesh==1&&!frontP){col=c2;vec2 g=vec2(ang*.09,P.z)*430.;g.x+=floor(g.y)*.5;vec2 q=abs(fract(g)-.5);float o=max(q.x,q.y*1.02);float f=fwidth(g.y);if(f<.75&&!inside&&A.x>.006&&A.y>.012&&A.w>.0045){if(o<.27)discard;d*=.86+.3*smoothstep(.27,.4,o);}else d*=.8;}
   float sm=(mesh==1&&abs(ang)<.6)?.085:A.w; d*=1.-.5*line(sm,0.,.0012)-.14*(1.-smoothstep(0.,.004,sm));th+=line(sm,.0042,.0009)*dash(P.z+P.y*.4,.0032);
   th+=line(A.y,.009,.0008)*dash(along,.0032)+line(A.x,.005,.0008)*dash(along,.0032);d*=1.-.35*(1.-smoothstep(0.,.0018,A.x));
   d*=.97+.05*wave((P.x+P.z)*5200.)*wave((P.z-P.x)*1900.);
  } else {
   float g=0.;
   if((rib&1)==1&&A.x<.018){col=c2;d*=.93+.09*wave(ang*190.);}
   if((rib&2)==2&&A.y<.062&&A.z>.08){col=(rib==7)?c2:c1;d*=.9+.14*wave(ang*230.);}
   if((rib&4)==4&&A.z<.062){col=(rib==6)?c1:c2;d*=.9+.14*wave(ang*64.);}
   if((rib&1)==1){g=max(g,line(A.x,.018,.0016));th+=line(A.x,.0222,.0009)*dash(along,.0036);d*=1.-.12*smoothstep(.004,0.,abs(A.x-.0195));}
   if((rib&2)==2)g=max(g,line(A.y,.062,.0018));else if(A.z>.08){th+=line(A.y,.0195,.0009)*dash(along,.0036)+line(A.y,.0245,.0009)*dash(along,.0036);g=max(g,.4*line(A.y,.0275,.002));}
   if((rib&4)==4)g=max(g,line(A.z,.062,.0018));else{th+=line(A.z,.0195,.0009)*dash(along,.0036)+line(A.z,.0235,.0009)*dash(along,.0036);}
   if(hood==1){th+=line(A.x,.020,.0009)*dash(P.z,.0036);d*=1.-.1*smoothstep(.003,0.,abs(A.x-.021));}
   d*=1.-.2*(1.-smoothstep(.001,.0065,A.w));
   g=max(g,line(K,.0022,.0022)*.8);th+=line(K,.0075,.0009)*dash(P.x+P.z,.0036);
   if(A.x<.003||A.y<.003&&A.z>.08||A.z<.003)d*=.86;
   d*=1.-.55*g;
   if(zip==1&&N.y<-.1&&P.z<zipBox.x){float x=abs(P.x);if(x<.0032){float t=step(.45,fract(P.z/.0032+(P.x>0.?.5:0.)));col=vec3(.30,.31,.33)*(.45+.75*t);d=1.;}else if(x<.011){d*=.84;th+=line(x,.0135,.001);}d*=1.-.4*line(x,.011,.0016);th+=line(x,.0145,.0009)*dash(P.z,.0036);}
  }
 }
 else if(kind==1){col=mesh==1?c2:c1;}
 else if(kind==2){col=c1;d*=.86+.2*wave(P.x*4000.+P.z*4000.);}
 else if(kind==3){col=c1*.8;float x=fract(P.x/.0125)-.5;float q=length(vec2(x*.0125,P.z-zipBox.y));d*=1.-.45*line(q,.0032,.0012);fuzz=0.;}
 else if(kind==4){col=vec3(.03);d=.8;}
 else if(kind==5||kind==6){col=c2;float s=0.;for(int i=0;i<8;i++)s+=line(A.y,.0055+float(i)*.0066,.0008);th+=s*dash(P.x,.0032)*step(.006,A.y);d*=1.-.06*s;if(kind==6)d*=.8;d*=.97+.05*wave((P.x+P.y)*5200.)*wave((P.y-P.x)*1900.);}
 else if(kind==7||kind==8){if(kind==8)col=c2;float w=ang*42.,k=P.z*640.;vec2 q=vec2(fract(ang*42./6.2832*2.)-.5,0.);d*=(.84+.18*wave(ang*42.))*(.96+.05*wave(k+abs(q.x)*7.));fuzz=.09;}
 else if(kind==9){col=c2;d*=.86+.2*wave(P.z*2600.+atan(E.x,E.z)*2.);if(c1==c2)d*=1.05;}
 // fabric grain
 float px=length(fwidth(P));float gr=noise(P*1500.)*.6+noise(P*620.)*.4-.5;d*=1.+gr*.13*clamp(1.5-px*900.,.35,1.);
 vec4 ar=vec4(0.);
 if(!inside&&(kind==0||kind==5||kind==7||kind==8||kind==3))for(int i=0;i<4;i++){if(has[i]==0)continue;vec3 q=S[i]*P/half_;vec2 uv=vec2(.5+q.x*.48,.5-q.y*.48);float w=smoothstep(.04,.2,normalize(S[i]*N).z);vec4 t=vec4(0.);if(i==0)t=texture(art[0],uv);else if(i==1)t=texture(art[1],uv);else if(i==2)t=texture(art[2],uv);else t=texture(art[3],uv);t*=w;ar=ar*(1.-t.a)+t;}
 vec3 al=ar.a>0.?pow(clamp(ar.rgb/ar.a,0.,1.),vec3(2.2)):vec3(0.);
 float ls=dot(col,vec3(.3,.6,.1));vec3 thc=mix(col*1.25+.03,col*.72,smoothstep(.25,.6,ls));col=mix(col,thc,clamp(th,0.,1.)*.75);
 if(inside){shade=.42*mix(.7,1.,L);d*=.9;}
 vec3 base=mix(col*d,al*mix(1.,d,.45),ar.a);
 float sh=shade;vec3 o=base*sh*.96;
 float fr=pow(1.-nv,2.6);o+=(col*.55+.018)*fr*fuzz*6.*sh*(1.-ar.a*.7);
 float sp=pow(max(0.,dot(e,normalize(vec3(-.32,.42,.86)))),7.);o+=vec3(.012+.02*ls)*sp*sh*sh;
 o=o/(1.+max(vec3(0.),o-.82)*.6);
 O=vec4(pow(clamp(o,0.,1.),vec3(1./2.2)),1.);}`;

  const lin = h => [1, 3, 5].map(i => Math.max(.0045, Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)));
  // turn left and right by yaw, tip toward you by pitch. The shape is stored with the front facing -y and up +z
  function view(yaw, pitch) { const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), C = Math.cos(b), Z = Math.sin(b); const r = [[c, -s, 0], [0, 0, 1], [-s, -c, 0]]; r[0] = [c, -s, 0]; const up = [0, 0, 1], out = [-s, -c, 0]; return [r[0], up.map((v, i) => v * C - out[i] * Z), out.map((v, i) => v * C + up[i] * Z)]; }
  const m3 = r => [r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]];

  function create(canvas, size) {
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true }); if (!gl) return null; if (size) canvas.width = canvas.height = size;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); gl.useProgram(pr); gl.enable(gl.DEPTH_TEST);
    const U = {}, u = k => U[k] || (U[k] = gl.getUniformLocation(pr, k)), G = {}, tex = [], has = [0, 0, 0, 0]; let cur = null, it = null, c1 = [1, 1, 1], c2 = [1, 1, 1];
    async function item(id) { const i = byId[id] || ITEMS[4]; let g = G[i.file];
      if (!g) { const d = await load(i.file); g = G[i.file] = { vao: gl.createVertexArray(), m: d.m, half: d.half }; gl.bindVertexArray(g.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d.v, gl.STATIC_DRAW); [[3, gl.SHORT, 0], [1, gl.UNSIGNED_SHORT, 6], [3, gl.BYTE, 8], [4, gl.UNSIGNED_BYTE, 12], [2, gl.UNSIGNED_BYTE, 16], [2, gl.BYTE, 18]].forEach(([n, t, o], k) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, t, true, 20, o); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.i, gl.STATIC_DRAW); }
      cur = g; it = i; }
    const colors = (a, b) => { c1 = lin(a); c2 = lin(b || a); };
    function art(side, cv) { const k = SIDES.indexOf(side); has[k] = cv ? 1 : 0; if (!cv) return; const n = !tex[k]; if (n) tex[k] = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, tex[k]); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D); for (const [a, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, a, v); }
    const near = yaw => { const k = it.near || 1, s = Math.abs(Math.sin(yaw * Math.PI / 180)); return k / (1 + (k - 1) * s); }; // caps sit closer from the front, and back up as the bill comes around
    function render(yaw = 0) {
      if (!cur) return; gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(pr);
      gl.uniformMatrix3fv(u("V"), false, m3(view(yaw, it.pitch))); gl.uniform1f(u("half_"), cur.half); gl.uniform2f(u("zoom"), .96 * near(yaw), 0); gl.uniform3fv(u("c1"), c1); gl.uniform3fv(u("c2"), c2); gl.uniform1i(u("rib"), it.rib); gl.uniform1i(u("hat"), it.hat ? 1 : 0); gl.uniform1i(u("mesh"), it.mesh ? 1 : 0); gl.uniform1i(u("zip"), it.zip ? 1 : 0); gl.uniform1i(u("hood"), it.file === "hoodie" ? 1 : 0); gl.uniform4f(u("zipBox"), cur.half * .36, -.0435, 0, 0);
      gl.uniformMatrix3fv(u("S[0]"), false, SIDES.flatMap(s => m3(view(YAW[s], it.pitch)).map(v => v * near(YAW[s])))); gl.uniform1iv(u("art[0]"), [0, 1, 2, 3]); gl.uniform1iv(u("has[0]"), has); has.forEach((h, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, tex[k] || null); });
      gl.bindVertexArray(cur.vao); gl.drawElements(gl.TRIANGLES, cur.m, gl.UNSIGNED_SHORT, 0);
    }
    return { item, colors, art, render, get cur() { return it; }, free: () => gl.getExtension("WEBGL_lose_context")?.loseContext() };
  }
  window.PPUMerch3D = { create, ITEMS, byId, SIDES, YAW };
})();
