import React, { useEffect, useRef } from "react";
import { animate, cancelFrame, frame } from "motion";

const vertexSource = `#version 300 es
in vec2 aPos;
uniform vec2 uView;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uBend;
out vec2 vUv;
out float vShade;
void main() {
  vec2 p = uCenter + aPos * uSize;
  float nx = p.x / (uView.x * 0.5);
  float swell = exp(-pow(nx / 0.5, 2.0));
  float depth = uBend * (0.2 * swell - 0.2);
  p = uCenter + aPos * uSize / (1.0 - depth);
  gl_Position = vec4(p.x * 2.0 / uView.x, -p.y * 2.0 / uView.y, 0.0, 1.0);
  vUv = aPos + 0.5;
  vShade = 1.0 - max(0.0, -depth) * 0.75;
}`;

const fragmentSource = `#version 300 es
precision highp float;
uniform sampler2D uPhoto;
uniform vec2 uSize;
uniform vec2 uFit;
in vec2 vUv;
in float vShade;
out vec4 color;
void main() {
  float radius = 16.0;
  vec2 q = abs((vUv - 0.5) * uSize) - uSize * 0.5 + radius;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
  float alpha = 1.0 - smoothstep(-0.75, 0.75, d);
  vec2 uv = (vUv - 0.5) * uFit + 0.5;
  color = vec4(texture(uPhoto, uv).rgb * vShade * alpha, alpha);
}`;

function makeProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
    const shader = gl.createShader(type);
    if (!shader) break;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

const segments = 24;
const vertices = new Float32Array(Array.from({ length: segments + 1 }, (_, index) => {
  const x = index / segments - 0.5;
  return [x, -0.5, x, 0.5];
}).flat());

type Props = {
  rail: React.RefObject<HTMLUListElement | null>;
  onFailure: () => void;
};

export default function ArcGallery({ rail, onFailure }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const list = rail.current!;
    const context = canvas.getContext("webgl2", { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
    if (!context) return onFailure();
    const gl = context;
    const program = makeProgram(gl);
    if (!program) return onFailure();
    const buffer = gl.createBuffer();
    if (!buffer) {
      gl.deleteProgram(program);
      return onFailure();
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const view = uniform("uView"), center = uniform("uCenter"), size = uniform("uSize");
    const bendUniform = uniform("uBend"), fit = uniform("uFit");
    const phone = matchMedia("(width < 768px)");
    const cards = [...list.querySelectorAll("img")].map((image) => ({
      image, texture: gl.createTexture(), source: "", x: 0, y: 0, width: 0, height: 0,
    }));
    let width = 0, height = 0, bend = 0, visible = false;
    let lastScroll = list.scrollLeft, lastTime = 0, lastDraw = 0, slowFrames = 0;
    let uploadTimer: number | undefined;
    let settle: ReturnType<typeof animate> | undefined;
    let failed = false;

    function fail() {
      if (failed) return;
      failed = true;
      onFailure();
    }

    function draw() {
      if (!visible || document.hidden || failed || !width || !height) return;
      const now = performance.now();
      const elapsed = now - lastDraw;
      lastDraw = now;
      if (now - lastTime > 200 || elapsed >= 180) slowFrames = 0;
      else if (elapsed > 34) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames >= 5) return fail();
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(view, width, height);
      gl.uniform1f(bendUniform, bend * (phone.matches ? 0.32 : 0.78));
      const scroll = list.scrollLeft;
      for (const card of cards) {
        const { image, texture } = card;
        const x = card.x - scroll;
        if (!texture || !card.source || !card.width || x + card.width < -24 || x > width + 24) continue;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        if (!image.hasAttribute("data-arc-texture")) image.dataset.arcTexture = "";
        const aspect = image.naturalWidth / image.naturalHeight;
        const ratio = card.width / card.height;
        gl.uniform2f(center, x + (card.width - width) / 2, card.y + (card.height - height) / 2);
        gl.uniform2f(size, card.width, card.height);
        gl.uniform2f(fit, Math.min(1, ratio / aspect), Math.min(1, aspect / ratio));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, vertices.length / 2);
      }
    }

    function prepareTextures() {
      window.clearTimeout(uploadTimer);
      if (!visible || document.hidden || failed) return;
      uploadTimer = window.setTimeout(uploadNext, Math.max(0, 140 - (performance.now() - lastTime)));
    }

    function uploadNext() {
      if (!visible || document.hidden || failed) return;
      const scroll = list.scrollLeft;
      const card = cards.find(({ image, texture, source, x, width: cardWidth }) => (
        texture && source !== image.currentSrc && image.complete && image.naturalWidth &&
        x + cardWidth >= scroll - width && x <= scroll + 2 * width
      ));
      if (!card) return;
      const { image, texture } = card;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (gl.getError() !== gl.NO_ERROR) return fail();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      card.source = image.currentSrc;
      frame.render(draw);
      uploadTimer = window.setTimeout(uploadNext, 32);
    }

    function measure() {
      width = list.clientWidth;
      height = list.clientHeight;
      const dpr = Math.min(devicePixelRatio, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.height = `${height}px`;
      gl.viewport(0, 0, canvas.width, canvas.height);
      const bounds = list.getBoundingClientRect();
      for (const card of cards) {
        const rect = card.image.getBoundingClientRect();
        card.x = rect.left - bounds.left + list.scrollLeft;
        card.y = rect.top - bounds.top;
        card.width = rect.width;
        card.height = rect.height;
      }
      frame.render(draw);
      prepareTextures();
    }

    function scroll() {
      if (!visible || document.hidden) return;
      const now = performance.now();
      const x = list.scrollLeft;
      bend = Math.min(1, Math.abs(x - lastScroll) / Math.max(16, now - lastTime) * 0.8);
      lastTime = now;
      lastScroll = x;
      settle?.stop();
      settle = animate(bend, 0, {
        duration: 0.24, ease: "easeOut",
        onUpdate: (value) => { bend = value; frame.render(draw); },
      });
      frame.render(draw);
      prepareTextures();
    }

    const resize = new ResizeObserver(measure);
    resize.observe(list);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) {
        frame.render(draw);
        prepareTextures();
      } else settle?.stop();
    });
    visibility.observe(list);
    const onVisibility = () => {
      if (document.hidden) settle?.stop();
      else {
        frame.render(draw);
        prepareTextures();
      }
    };
    list.addEventListener("scroll", scroll, { passive: true });
    canvas.addEventListener("webglcontextlost", fail);
    document.addEventListener("visibilitychange", onVisibility);
    for (const { image } of cards) image.addEventListener("load", prepareTextures);
    return () => {
      cancelFrame(draw);
      settle?.stop();
      window.clearTimeout(uploadTimer);
      resize.disconnect();
      visibility.disconnect();
      list.removeEventListener("scroll", scroll);
      canvas.removeEventListener("webglcontextlost", fail);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const { image, texture } of cards) {
        image.removeEventListener("load", prepareTextures);
        delete image.dataset.arcTexture;
        gl.deleteTexture(texture);
      }
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [rail, onFailure]);
  return <canvas className="arc-gallery-canvas" ref={ref} aria-hidden="true" />;
}
