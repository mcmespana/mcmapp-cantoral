/** Un canvas pintado por un sombreador, con sus variables. Sin WebGL se queda el fondo de CSS. */
export type Valor = number | number[];
export interface Luz { parar: () => void }

const VERTICE = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
export const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * `finura` son los píxeles de dibujo por píxel de CSS. `variables` se llama en cada
 * fotograma; los nombres acabados en «[0]» son listas de números.
 */
export function encender(lienzo: HTMLCanvasElement, fragmento: string, finura: number, variables: (t: number, ancho: number, alto: number) => Record<string, Valor>): Luz {
  const gl = lienzo.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return { parar: () => {} };
  const programa = gl.createProgram();
  for (const [tipo, codigo] of [[gl.VERTEX_SHADER, VERTICE], [gl.FRAGMENT_SHADER, fragmento]] as const) {
    const s = gl.createShader(tipo);
    if (!s) return { parar: () => {} };
    gl.shaderSource(s, codigo);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return { parar: () => {} }; }
    gl.attachShader(programa, s);
  }
  gl.linkProgram(programa);
  gl.useProgram(programa);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(programa, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const sitios = new Map<string, WebGLUniformLocation | null>();
  const sitio = (n: string) => { if (!sitios.has(n)) sitios.set(n, gl.getUniformLocation(programa, n)); return sitios.get(n) ?? null; };

  let cuadro = 0;
  const fijo = quieto();
  const pinta = (ms: number) => {
    const w = lienzo.clientWidth;
    const h = lienzo.clientHeight;
    const [W, H] = [Math.max(1, Math.round(w * finura)), Math.max(1, Math.round(h * finura))];
    if (lienzo.width !== W || lienzo.height !== H) { lienzo.width = W; lienzo.height = H; gl.viewport(0, 0, W, H); }
    gl.uniform2f(sitio('caja'), w, h);
    gl.uniform1f(sitio('finura'), finura);
    for (const [n, v] of Object.entries(variables(fijo ? 0 : ms / 1000, w, h))) {
      if (typeof v === 'number') gl.uniform1f(sitio(n), v);
      else if (n === 'colores[0]') gl.uniform3fv(sitio(n), v);
      else if (n.endsWith('[0]')) gl.uniform1fv(sitio(n), v);
      else gl.uniform2f(sitio(n), v[0] ?? 0, v[1] ?? 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    cuadro = requestAnimationFrame(pinta);
  };
  cuadro = requestAnimationFrame(pinta);
  return { parar: () => { cancelAnimationFrame(cuadro); gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
