import { useEffect, useRef } from "react";

// The page background: a field of slow waves quantised through an 8x8 Bayer dither into chunky dots (4 px), in the ink colour only,
// strongest at the bottom and fading out toward the top so the content stays clean. Raw WebGL2, no library. It stops while the tab is
// hidden, draws one still frame under reduced motion and leaves the plain background when WebGL2 is not there.
const PX = 4;
const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform vec2 res; uniform float t; uniform vec3 ink; uniform float strength;
out vec4 o;
const int B[64] = int[64](0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21);
void main() {
  vec2 uv = gl_FragCoord.xy / res; uv.x *= res.x / res.y;
  float w = sin(uv.x * 5.0 + t * 0.45 + 1.6 * sin(uv.y * 4.0 - t * 0.3)) + 0.5 * sin(uv.x * 11.0 - t * 0.7 + 2.0 * sin(uv.y * 7.0 + t * 0.4));
  float shape = (0.5 + 0.33 * w) * pow(1.0 - gl_FragCoord.y / res.y, 1.6) * 1.15;
  ivec2 q = ivec2(mod(gl_FragCoord.xy, 8.0));
  float on = step(1.0, shape + float(B[q.y * 8 + q.x]) / 64.0), a = on * strength;
  o = vec4(ink * a, a);
}`;

// Any CSS colour to 0..1 rgb, through a one pixel 2d canvas, so oklch tokens work.
function rgb(css: string): [number, number, number] {
  const c = document.createElement("canvas"); c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = css; x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [(d[0] ?? 0) / 255, (d[1] ?? 0) / 255, (d[2] ?? 0) / 255];
}

export function WaveBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, gl = canvas?.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!canvas || !gl) return;
    const build = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, build(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, build(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const dark = matchMedia("(prefers-color-scheme: dark)"), still = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0, t0 = performance.now(), ink: [number, number, number] = [0, 0, 0];
    const isDark = () => { const a = document.documentElement.dataset.theme; return a ? a === "dark" : dark.matches; };
    const theme = () => { ink = rgb(getComputedStyle(document.documentElement).getPropertyValue("--ink").trim()); };
    const size = () => { canvas.width = Math.ceil(innerWidth / PX); canvas.height = Math.ceil(innerHeight / PX); gl.viewport(0, 0, canvas.width, canvas.height); };
    const resize = () => { size(); if (still.matches) draw(performance.now()); };
    const draw = (now: number) => {
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u("res"), canvas.width, canvas.height); gl.uniform1f(u("t"), still.matches ? 10 : (now - t0) / 1000);
      gl.uniform3f(u("ink"), ink[0], ink[1], ink[2]); gl.uniform1f(u("strength"), isDark() ? 0.028 : 0.04);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => { draw(now); raf = requestAnimationFrame(loop); };
    const run = () => { cancelAnimationFrame(raf); if (still.matches) draw(performance.now()); else if (!document.hidden) raf = requestAnimationFrame(loop); };
    const retheme = () => { theme(); run(); };
    const watch = new MutationObserver(retheme); watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    theme(); size(); run();
    addEventListener("resize", resize); document.addEventListener("visibilitychange", run);
    dark.addEventListener("change", retheme); still.addEventListener("change", run);
    return () => { watch.disconnect(); cancelAnimationFrame(raf); removeEventListener("resize", resize); document.removeEventListener("visibilitychange", run); dark.removeEventListener("change", retheme); still.removeEventListener("change", run); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" style={{ imageRendering: "pixelated" }} className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}
