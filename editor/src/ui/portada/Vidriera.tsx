/** Una pared blanca y la luz que cae en ella por una vidriera con los colores de MCM. */
import { useEffect, useRef } from 'react';
import type { Sesion } from '../../sesion';
import { Formulario } from './Formulario';
import { encender } from './luz';
import './portada.css';
import { usePortada } from './usePortada';

const FRAGMENTO = `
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
}`;

export function Vidriera({ sesion }: { sesion: Sesion }) {
  const e = usePortada(sesion, 750);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const vivo = useRef({ meta: 0, lleno: 0, sale: 0, va: '' as string, t: 0, x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 });
  useEffect(() => { vivo.current.meta = e.lleno; vivo.current.va = e.va; }, [e.lleno, e.va]);
  useEffect(() => {
    if (!lienzo.current) return;
    const v = vivo.current;
    return encender(lienzo.current, FRAGMENTO, Math.min(devicePixelRatio, 1.5), (t) => {
      const dt = Math.min(0.05, t - v.t);
      v.t = t;
      v.lleno += (v.meta - v.lleno) * Math.min(1, dt * 3);
      v.rx += (v.x - v.rx) * Math.min(1, dt * 2);
      v.ry += (v.y - v.ry) * Math.min(1, dt * 2);
      if (v.va === 'bien') v.sale = Math.min(1, v.sale + dt / 0.7);
      return { t: t + 4, raton: [v.rx, v.ry], lleno: v.lleno, sale: v.sale, largo: innerWidth < 820 ? 1.15 : 2.6 };
    }).parar;
  }, []);
  return (
    <main className="portada" data-va={e.va} onPointerMove={(x) => { if (x.pointerType === 'mouse') { vivo.current.x = x.clientX / innerWidth; vivo.current.y = x.clientY / innerHeight; } }}>
      <canvas ref={lienzo} aria-hidden="true" />
      <Formulario e={e} />
    </main>
  );
}
