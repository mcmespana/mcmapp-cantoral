import{Lt as e,St as t,b as n,gt as r,ht as i,mi as a,nr as o,tr as s,yt as c}from"./index-Cz_9aZe8.js";import{n as l,t as u}from"./eye-B9-HfwJI.js";var d=a(),f=n();function p({e}){let[t,n]=d.useState(!1),{invitado:r,sesion:i}=e;return f.jsxs(`form`,{className:`pf`,onSubmit:e.manda,"data-va":e.va,children:[f.jsx(`h1`,{children:r?`Hola, ${r.nombre}`:`Editor del cantoral`}),r?f.jsx(`input`,{type:`text`,name:`username`,autoComplete:`username`,value:e.usuario,readOnly:!0,hidden:!0}):f.jsxs(`label`,{children:[f.jsx(`span`,{children:`Usuario o correo`}),f.jsx(`input`,{ref:e.quien,type:`text`,name:`username`,value:e.usuario,onChange:t=>e.setUsuario(t.target.value),autoComplete:`username`,autoCapitalize:`none`,autoCorrect:`off`,spellCheck:!1,enterKeyHint:`next`})]}),f.jsxs(`div`,{className:`pf-clave`,children:[f.jsxs(`label`,{children:[f.jsx(`span`,{children:r?`Elige una contraseña`:`Contraseña`}),f.jsx(`input`,{ref:e.con,type:t?`text`:`password`,name:`password`,"aria-describedby":`pf-dicho`,value:e.clave,onChange:t=>e.escribe(t.target.value),autoComplete:r?`new-password`:`current-password`,autoCapitalize:`none`,spellCheck:!1,enterKeyHint:`go`})]}),f.jsx(`button`,{type:`button`,"aria-label":`Ver la contraseña`,"aria-pressed":t,onClick:()=>{n(!t),e.con.current?.focus()},children:t?f.jsx(l,{size:20}):f.jsx(u,{size:20})})]}),f.jsx(`p`,{id:`pf-dicho`,role:`alert`,children:e.dicho}),f.jsx(`button`,{type:`submit`,className:`pf-entra`,"aria-busy":e.va===`mirando`,children:e.va===`mirando`?`Entrando…`:`Entrar`}),i.google&&f.jsx(`a`,{href:e.google,children:`Entrar con Google`}),r&&!e.dicho&&f.jsxs(`p`,{className:`pf-nota`,children:[`Ocho letras o más. Tu usuario es `,r.usuario,`.`]}),i.prueba&&f.jsx(`p`,{className:`pf-nota`,children:`Es una prueba: entra con lo que quieras, o sin nada.`})]})}var m=`attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`,h=()=>matchMedia(`(prefers-reduced-motion: reduce)`).matches,g={"sin-cuenta":`Ese correo no tiene acceso. Pídeselo a quien lleve el cantoral.`,google:`Google no ha contestado bien. Prueba otra vez.`,cancelado:`Has cerrado la ventana de Google.`},_=`
precision highp float;
uniform vec2 caja, raton; uniform float finura, t, lleno, sale, largo;
float azar(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
float ruido(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(azar(i),azar(i+vec2(1,0)),f.x), mix(azar(i+vec2(0,1)),azar(i+vec2(1,1)),f.x), f.y); }
// De arriba abajo, del azul de la mañana al rojo de la tarde.
vec3 cristal(float k){
  k = clamp(k, 0., 1.);
  vec3 c = mix(vec3(.10,.14,.66), vec3(.07,.40,.90), smoothstep(.0,.17,k));
  c = mix(c, vec3(.10,.72,.88), smoothstep(.17,.32,k));
  c = mix(c, vec3(.36,.80,.52), smoothstep(.32,.44,k));
  c = mix(c, vec3(1.,.81,.12), smoothstep(.44,.56,k));
  c = mix(c, vec3(1.,.49,.10), smoothstep(.56,.70,k));
  c = mix(c, vec3(.93,.16,.25), smoothstep(.70,.85,k));
  return mix(c, vec3(.66,.07,.47), smoothstep(.85,1.,k));
}
// Lo que deja pasar la vidriera en un punto suyo: arcos dentro de arcos, partidos por el plomo.
vec4 ventana(vec2 v){
  float hueco = floor(v.x/2.45 + .5);
  if(hueco < 0.) return vec4(0.);
  v.x -= hueco*2.45;
  float m = v.y > 0. ? length(v) : abs(v.x);
  if(m > 1. || v.y < -largo) return vec4(0.);
  float anillo = floor(m*5.);
  float borde = abs(fract(m*5.) - .5);
  if(borde > .5 - .045) return vec4(0.);
  float trozo, corte;
  if(v.y > 0. && anillo > .5){
    float n = 3. + anillo; float a = atan(v.y, v.x)/3.14159*n + anillo*.37;
    trozo = floor(a) + 20.; corte = (.5 - abs(fract(a) - .5))*3.14159*m/n;
  } else {
    float alto = .34 + .13*mod(anillo*2.3 + 1., 3.);
    float y = v.y/alto + anillo*.41 + (v.x > 0. ? .5 : 0.);
    trozo = floor(y) + (v.x > 0. && anillo > .5 ? 57. : 0.); corte = (.5 - abs(fract(y) - .5))*alto;
    if(anillo < .5 && v.y > 0.) corte = 1.;
  }
  if(corte < .011) return vec4(0.);
  float s = azar(vec2(trozo*1.7 + hueco*31., anillo*5.3 + 2.));
  float k = (1. - v.y)/(1. + largo) + (s - .5)*.24 + (anillo - 2.)*.035;
  vec3 c = cristal(k);
  if(s > .95) c = vec3(.99,.95,.86);
  return vec4(c*(.90 + .2*azar(vec2(s*91., trozo))), 1.);
}
void main(){
  vec2 p = vec2(gl_FragCoord.x, caja.y*finura - gl_FragCoord.y)/finura;
  bool alta = caja.x < 820.;
  float u = alta ? caja.x*.40 : min(caja.y*.34, caja.x*.21);
  vec2 c = alta ? vec2(caja.x*.60, caja.y*.17) : vec2(caja.x*.755, caja.y*.33);
  c += vec2(sin(t*.05), cos(t*.041))*u*.10 + (raton - .5)*u*.10;
  vec2 q = (p - c)/u;
  q.y = -q.y;
  // El sol entra de lado: la figura cae torcida y se estira hacia abajo.
  vec2 v = vec2(q.x - q.y*.52, q.y*.80 + q.x*.10);
  float lejos = clamp(.55 - v.y*.26 + v.x*.08, .08, 1.6);
  float blando = (.012 + .050*lejos)*(1. - .4*lleno);
  float giro = ign(gl_FragCoord.xy)*6.28318;
  vec4 suma = vec4(0.);
  for(int i=0;i<20;i++){
    float k = (float(i)+.5)/20.; float a = giro + float(i)*2.39996;
    suma += ventana(v + sqrt(k)*blando*vec2(cos(a), sin(a)));
  }
  suma /= 20.;
  // Unas ramas, fuera, que se mueven con el aire.
  float hojas = ruido(v*vec2(2.2,2.8) + vec2(t*.10, sin(t*.23)*.25))*.62 + ruido(v*5.6 + vec2(sin(t*.31)*.4, t*.07))*.38;
  float pasa = mix(.56, 1.04, smoothstep(.24,.60,hojas));
  pasa = mix(pasa, 1.05, lleno*.7);
  float yeso = (ruido(p*.045) - .5)*.012 + (ruido(p*.35) - .5)*.010;
  vec3 pared = mix(vec3(.915,.915,.940), vec3(.835,.840,.885), smoothstep(0., 1.2, length((p/caja - vec2(.66,.36))*vec2(1.,.8))));
  pared += vec3(.075,.06,.035)*exp(-length(q)*.75);           // lo que rebota
  vec3 col = pared*(1. - suma.a*.84*pasa) + suma.rgb*pasa*.93;
  col = max(col, pared*mix(vec3(1.), suma.rgb/max(suma.a,.001), suma.a*pasa*.9)*.72);
  col += yeso;
  col = mix(col, vec3(1.,.985,.95), smoothstep(0.,1.,sale));
  col += (ign(gl_FragCoord.xy + 7.) - .5)/200.;
  gl_FragColor = vec4(col, 1.);
}`;function v({sesion:n}){let a=function(n,a){let{sitio:l,resto:u}=e(),f=l===`invitacion`?u:``,[p,m]=d.useState(null),[_,v]=d.useState(t),[y,b]=d.useState(``),[x,S]=d.useState(``),[C,w]=d.useState(()=>g[new URLSearchParams(location.search).get(`fallo`)??``]??``),T=d.useRef(null),E=d.useRef(null);d.useEffect(()=>{f&&!n.prueba&&o(`/api/acceso/invitacion?c=${encodeURIComponent(f)}`).then(e=>{m(e),v(e.usuario)},e=>w(e.message))},[f,n.prueba]),d.useEffect(()=>{matchMedia(`(pointer: fine)`).matches&&(_?E:T).current?.focus()},[p]);let D=e=>{e&&s(`usuario`,e.usuario),S(`bien`),setTimeout(()=>{new URLSearchParams(location.search).get(`ir`)===`/`&&e?location.href=`/`:((location.search||f)&&history.replaceState(null,``,location.pathname+(f?``:location.hash)),f&&dispatchEvent(new HashChangeEvent(`hashchange`)),c(e))},h()?0:a)};return{sesion:n,invitado:p,usuario:_,setUsuario:v,clave:y,escribe:e=>{b(e),(!f||p)&&w(``)},va:x,dicho:C,quien:T,con:E,manda:e=>{if(e.preventDefault(),x!==`mirando`&&x!==`bien`){if(n.prueba)return D(null);if(!_.trim())return T.current?.focus();if(!y)return E.current?.focus();S(`mirando`),w(``),(f&&p?r(f,y):i(_,y)).then(D,e=>{S(`mal`),w(e.message),E.current?.select(),setTimeout(()=>S(e=>e===`mal`?``:e),700)})}},google:`/api/acceso/google/ir?${new URLSearchParams({...f&&p?{c:f}:{},...new URLSearchParams(location.search).get(`ir`)===`/`?{ir:`/`}:{}})}`,lleno:x===`bien`?1:(Math.min(_.length,3)/3+Math.min(y.length,8)/8)/2}}(n,750),l=d.useRef(null),u=d.useRef({meta:0,lleno:0,sale:0,va:``,t:0,x:.5,y:.5,rx:.5,ry:.5});return d.useEffect(()=>{u.current.meta=a.lleno,u.current.va=a.va},[a.lleno,a.va]),d.useEffect(()=>{if(!l.current)return;let e=u.current;return function(e,t,n,r){let i=e.getContext(`webgl`,{antialias:!1,alpha:!1,powerPreference:`low-power`});if(!i)return{parar:()=>{}};let a=i.createProgram();for(let[e,n]of[[i.VERTEX_SHADER,m],[i.FRAGMENT_SHADER,t]]){let t=i.createShader(e);if(!t)return{parar:()=>{}};if(i.shaderSource(t,n),i.compileShader(t),!i.getShaderParameter(t,i.COMPILE_STATUS))return console.error(i.getShaderInfoLog(t)),{parar:()=>{}};i.attachShader(a,t)}i.linkProgram(a),i.useProgram(a),i.bindBuffer(i.ARRAY_BUFFER,i.createBuffer()),i.bufferData(i.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),i.STATIC_DRAW);let o=i.getAttribLocation(a,`p`);i.enableVertexAttribArray(o),i.vertexAttribPointer(o,2,i.FLOAT,!1,0,0);let s=new Map,c=e=>(s.has(e)||s.set(e,i.getUniformLocation(a,e)),s.get(e)??null),l=0,u=h(),d=t=>{let a=e.clientWidth,o=e.clientHeight,[s,f]=[Math.max(1,Math.round(a*n)),Math.max(1,Math.round(o*n))];(e.width!==s||e.height!==f)&&(e.width=s,e.height=f,i.viewport(0,0,s,f)),i.uniform2f(c(`caja`),a,o),i.uniform1f(c(`finura`),n);for(let[e,n]of Object.entries(r(u?0:t/1e3,a,o)))typeof n==`number`?i.uniform1f(c(e),n):e===`colores[0]`?i.uniform3fv(c(e),n):e.endsWith(`[0]`)?i.uniform1fv(c(e),n):i.uniform2f(c(e),n[0]??0,n[1]??0);i.drawArrays(i.TRIANGLES,0,3),l=requestAnimationFrame(d)};return l=requestAnimationFrame(d),{parar:()=>{cancelAnimationFrame(l),i.getExtension(`WEBGL_lose_context`)?.loseContext()}}}(l.current,_,Math.min(devicePixelRatio,1.5),t=>{let n=Math.min(.05,t-e.t);return e.t=t,e.lleno+=(e.meta-e.lleno)*Math.min(1,n*3),e.rx+=(e.x-e.rx)*Math.min(1,n*2),e.ry+=(e.y-e.ry)*Math.min(1,n*2),e.va===`bien`&&(e.sale=Math.min(1,e.sale+n/.7)),{t:t+4,raton:[e.rx,e.ry],lleno:e.lleno,sale:e.sale,largo:innerWidth<820?1.15:2.6}}).parar},[]),f.jsxs(`main`,{className:`portada`,"data-va":a.va,onPointerMove:e=>{e.pointerType===`mouse`&&(u.current.x=e.clientX/innerWidth,u.current.y=e.clientY/innerHeight)},children:[f.jsx(`canvas`,{ref:l,"aria-hidden":`true`}),f.jsx(p,{e:a})]})}export{v as Portada};