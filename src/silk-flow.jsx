import React, { useEffect, useRef } from "react";

const untitled = {
  colors: [[211, 207, 199], [162, 32, 65], [234, 227, 217], [251, 251, 251]],
  scale: 0.4 + 0.48 * 1.2, distortion: 0.46, swirl: 0.09,
  speed: 8 / 100 * 1.2, startTime: 64.21409600001002,
};
const rose = {
  colors: [[255, 244, 232], [251, 201, 172], [231, 155, 167], [142, 90, 116]],
  scale: 0.4 + 0.52 * 1.2, distortion: 0.5, swirl: 0.08,
  speed: 26 / 100 * 1.2, startTime: 24.673543999999772,
};

// FLOW blends in RGB during motion and Oklab for the higher-resolution pause frame.
function toOklab(color) {
  const [r, g, b] = color.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
for (const recipe of [untitled, rose]) recipe.pausedColors = recipe.colors.map(toOklab);

function toRgb(lightness, a, b) {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((channel) => Math.round(255 * (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055)));
}

function smooth(value) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function paintFlow({ data, width, height }, recipe, time, paused, firstRow = 0, endRow = height) {
  const { colors, pausedColors, scale, distortion, swirl } = recipe;
  const stops = (paused ? pausedColors : colors).map((color, index) => {
    const phase = index * 0.37;
    return {
      x: 0.5 + 0.5 * Math.sin(time * (0.6 + index % 3 * 0.3) + phase),
      y: 0.5 + 0.5 * Math.cos(time * (0.8 + (index + 1) % 4 / 4) + phase * 1.5),
      color,
    };
  });
  let offset = firstRow * width * 4;
  for (let row = firstRow; row < endRow; row++) {
    const rowY = ((row + 0.5) / height - 0.5) / scale + 0.5;
    for (let column = 0; column < width; column++) {
      let u = ((column + 0.5) / width - 0.5) / scale + 0.5;
      let v = rowY;
      const radius = smooth(Math.hypot(u - 0.5, v - 0.5));
      for (let wave = 1; wave <= 2; wave++) {
        const amplitude = distortion * (1 - radius) / wave;
        u += amplitude * Math.sin(time + wave * 0.4 * smooth(v)) * Math.cos(0.2 * time + wave * 2.4 * smooth(v));
        v += amplitude * Math.cos(time + wave * 2 * smooth(u));
      }
      const angle = -3 * swirl * radius;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = cos * (u - 0.5) - sin * (v - 0.5) + 0.5;
      const y = sin * (u - 0.5) + cos * (v - 0.5) + 0.5;
      let red = 0, green = 0, blue = 0, total = 0;
      for (const stop of stops) {
        const squared = (x - stop.x) ** 2 + (y - stop.y) ** 2;
        const weight = 1 / ((paused ? squared ** 1.75 : squared * squared) + 0.0001);
        red += stop.color[0] * weight;
        green += stop.color[1] * weight;
        blue += stop.color[2] * weight;
        total += weight;
      }
      red /= total;
      green /= total;
      blue /= total;
      if (paused) [red, green, blue] = toRgb(red, green, blue);
      data[offset++] = red;
      data[offset++] = green;
      data[offset++] = blue;
      data[offset++] = 255;
    }
  }
}

let grain;
function grainTile() {
  if (grain) return grain;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 256;
  const context = tile.getContext("2d");
  const image = context.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = Math.round((Math.random() + Math.random()) / 2 * 255);
    image.data.fill(value, i, i + 3);
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  grain = tile.toDataURL();
  return grain;
}

export default function SilkFlow({ paused, roseGold }) {
  const recipe = roseGold ? rose : untitled;
  const canvas = useRef(null);
  const texture = useRef(null);
  const time = useRef(recipe.startTime);
  useEffect(() => {
    const node = canvas.current;
    const context = node.getContext("2d");
    if (!context) return;
    texture.current.style.backgroundImage = `url(${grainTile()})`;
    const image = paused ? context.createImageData(640, 420) : context.createImageData(240, 160);
    let visible = false;
    let frame;
    let previous;
    let row = 0;
    function draw(now) {
      if (paused) {
        // Keep the last frame visible while refining it without one long task.
        const end = Math.min(row + 32, image.height);
        paintFlow(image, recipe, time.current, true, row, end);
        row = end;
        if (row < image.height) {
          frame = requestAnimationFrame(draw);
          return;
        }
      } else {
        if (previous !== undefined) time.current += recipe.speed * Math.min(0.05, (now - previous) / 1000);
        previous = now;
        paintFlow(image, recipe, time.current, false);
      }
      if (node.width !== image.width) {
        node.width = image.width;
        node.height = image.height;
      }
      context.putImageData(image, 0, 0);
      if (!paused) frame = requestAnimationFrame(draw);
    }
    function update() {
      cancelAnimationFrame(frame);
      previous = undefined;
      if (visible && !document.hidden && row < image.height) frame = requestAnimationFrame(draw);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [paused, recipe]);

  return <>
    <canvas ref={canvas} style={{ display: "block", width: "100%", height: "100%" }} />
    <div ref={texture} style={{ position: "absolute", inset: 0, mixBlendMode: "overlay", opacity: 0.025, imageRendering: "pixelated" }} />
  </>;
}
