// Copyright (c) 2026 Kubai087. Licensed under the Kubai Icons License.
import React, { useEffect, useId, useMemo, useRef } from "react";

// Kubai Icons color derivation (tint rule matching engine.js)
const REF = [83, 147, 255];
const hex = (c) =>
  "#" +
  c
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
const rgb = (h) => {
  const clean = String(h || "#7a3028").replace("#", "");
  const full = clean.length === 3 ? clean.replace(/(.)/g, "$1$1") : clean;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
function tint(src, sel) {
  const s = rgb(src);
  return hex(
    [0, 1, 2].map((i) => {
      const amt = i === 2 ? (s[0] - REF[0]) / (255 - REF[0]) : (s[i] - REF[i]) / (255 - REF[i]);
      return amt >= 0 ? sel[i] + (255 - sel[i]) * amt : sel[i] * (1 + amt);
    }),
  );
}

// Kubai Icons motion curve: 460ms cubic-bezier(0.22, 1, 0.36, 1)
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const e = sx(t) - x;
      if (Math.abs(e) < 1e-5) break;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= e / d;
    }
    return sy(t);
  };
}

const EASE = bezier(0.22, 1, 0.36, 1);
const DUR = 460;

// Geometry helpers matching engine.js and melati-definition.js
const f = (n) => +n.toFixed(3);
const circ = (cx, cy, r) =>
  `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`;

function melatiCorolla(n, rTip, rVal, cheekW, cheekR, tipW) {
  const half = Math.PI / n;
  const rot = (x, y, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return `${f(x * c - y * s)} ${f(x * s + y * c)}`;
  };
  const vlx = -rVal * Math.sin(half);
  const vly = -rVal * Math.cos(half);
  let d = `M${rot(vlx, vly, 0)}`;
  for (let k = 0; k < n; k++) {
    const a = k * 2 * half;
    d +=
      `C${rot(-cheekW, -cheekR, a)} ${rot(-tipW, -rTip, a)} ${rot(0, -rTip, a)}` +
      `C${rot(tipW, -rTip, a)} ${rot(cheekW, -cheekR, a)} ${rot(-vlx, vly, a)}`;
  }
  return d + "Z";
}

const OUTER_PATH = melatiCorolla(6, 11.5, 7.6, 4.55, 9.1, 1.65);
const INNER_PATH = melatiCorolla(6, 8.6, 3.2, 2.55, 6.4, 1.15);
const HEART_PATH = circ(0, 0, 3.5);

function melatiTarget(active) {
  return {
    rot: active ? 30 : 0,
    s: active ? 1.05 : 1,
    cs: active ? 1.08 : 1,
    hs: active ? 0.94 : 1,
    dy: active ? -0.5 : 0,
  };
}

function interpState(from, to, t) {
  return {
    rot: from.rot + (to.rot - from.rot) * t,
    s: from.s + (to.s - from.s) * t,
    cs: from.cs + (to.cs - from.cs) * t,
    hs: from.hs + (to.hs - from.hs) * t,
    dy: from.dy + (to.dy - from.dy) * t,
  };
}

function formatTransforms(p) {
  return {
    bt: `translate(15.5 ${f(12.5 + p.dy)}) rotate(${f(p.rot)}) scale(${f(p.s)})`,
    ct: `translate(15.5 ${f(12.5 + p.dy)}) rotate(${f(p.rot)}) scale(${f(p.cs)})`,
    ht: `translate(15.5 ${f(12.5 + p.dy * 1.4)}) scale(${f(p.hs)})`,
  };
}

function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function BrandIcon({ active = false, size = 30, accent = "#7a3028", className = "" }) {
  const rawId = useId();
  const uid = `byr-melati-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const palette = useMemo(() => {
    const base = rgb(accent);
    const sh = rgb(tint("#8AB6FF", base));
    return {
      loS0: tint("#93BBFF", base),
      loS1: tint("#7FAEFF", base),
      upS0: tint("#CCDFFF", base),
      upS1: tint("#ADCBFF", base),
      edge: tint("#5393FF", base),
      shadowMatrix: `0 0 0 0 ${f(sh[0] / 255)} 0 0 0 0 ${f(sh[1] / 255)} 0 0 0 0 ${f(sh[2] / 255)} 0 0 0 0.21 0`,
    };
  }, [accent]);

  const backRef = useRef(null);
  const backORef = useRef(null);
  const petalsRef = useRef(null);
  const heartRef = useRef(null);
  const heartORef = useRef(null);

  const curRef = useRef(null);
  const initialTransformsRef = useRef(null);
  if (curRef.current === null) {
    curRef.current = melatiTarget(active);
    initialTransformsRef.current = formatTransforms(curRef.current);
  }
  const mountedRef = useRef(false);
  const rafRef = useRef(0);

  useEffect(() => {
    const apply = (state) => {
      const { bt, ct, ht } = formatTransforms(state);
      backRef.current?.setAttribute("transform", bt);
      backORef.current?.setAttribute("transform", bt);
      petalsRef.current?.setAttribute("transform", ct);
      heartRef.current?.setAttribute("transform", ht);
      heartORef.current?.setAttribute("transform", ht);
    };

    const to = melatiTarget(active);
    cancelAnimationFrame(rafRef.current);

    if (!mountedRef.current) {
      mountedRef.current = true;
      curRef.current = to;
      apply(to);
      return () => cancelAnimationFrame(rafRef.current);
    }

    if (prefersReducedMotion()) {
      curRef.current = to;
      apply(to);
      return () => cancelAnimationFrame(rafRef.current);
    }

    const from = { ...curRef.current };
    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / DUR);
      curRef.current = interpState(from, to, EASE(t));
      apply(curRef.current);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafRef.current);
  }, [active]);

  const init = initialTransformsRef.current;
  const height = f((size * 29) / 31);
  const loSId = `${uid}-loS`;
  const upSId = `${uid}-upS`;
  const shId = `${uid}-sh`;
  const hiId = `${uid}-hi`;
  const olBackId = `${uid}-ol-0`;
  const olHeartId = `${uid}-ol-1`;

  return (
    <svg
      className={className ? `brand-icon ${className}` : "brand-icon"}
      viewBox="0 -2 31 29"
      width={size}
      height={height}
      fill="none"
      overflow="visible"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={loSId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={palette.loS0} />
          <stop offset="1" stopColor={palette.loS1} />
        </linearGradient>
        <linearGradient id={upSId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={palette.upS0} />
          <stop offset="1" stopColor={palette.upS1} />
        </linearGradient>
        <filter
          id={shId}
          x="-40%"
          y="-40%"
          width="180%"
          height="190%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur in="SourceAlpha" stdDeviation="2" />
          <feOffset dy="2" result="o" />
          <feColorMatrix in="o" type="matrix" values={palette.shadowMatrix} />
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter
          id={hiId}
          x="-10%"
          y="-10%"
          width="120%"
          height="130%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="a"
          />
          <feOffset in="a" dy="0.7" />
          <feGaussianBlur stdDeviation="0.35" />
          <feComposite in2="a" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.5 0" />
          <feBlend in2="SourceGraphic" mode="overlay" />
        </filter>
        <mask id={olBackId} maskUnits="userSpaceOnUse" x="-40" y="-40" width="111" height="109">
          <rect x="-40" y="-40" width="111" height="109" fill="#fff" />
          <path fill="#000" fillRule="nonzero" d={OUTER_PATH} />
        </mask>
        <mask id={olHeartId} maskUnits="userSpaceOnUse" x="-40" y="-40" width="111" height="109">
          <rect x="-40" y="-40" width="111" height="109" fill="#fff" />
          <path fill="#000" fillRule="nonzero" d={HEART_PATH} />
        </mask>
      </defs>

      <g className="brand-icon-shadow" filter={`url(#${shId})`}>
        <g className="brand-icon-glow" filter={`url(#${hiId})`}>
          <g ref={backRef} transform={init.bt}>
            <path d={OUTER_PATH} fill={`url(#${loSId})`} />
          </g>
        </g>
      </g>
      <g ref={backORef} transform={init.bt}>
        <path
          d={OUTER_PATH}
          className="brand-icon-ol"
          fill="none"
          stroke={palette.edge}
          strokeWidth="2"
          strokeLinejoin="round"
          mask={`url(#${olBackId})`}
        />
      </g>
      <g ref={petalsRef} transform={init.ct}>
        <path d={INNER_PATH} fill="#fff" />
      </g>
      <g className="brand-icon-glow" filter={`url(#${hiId})`}>
        <g ref={heartRef} transform={init.ht}>
          <path d={HEART_PATH} fill={`url(#${upSId})`} />
        </g>
      </g>
      <g ref={heartORef} transform={init.ht}>
        <path
          d={HEART_PATH}
          className="brand-icon-ol"
          fill="none"
          stroke={palette.edge}
          strokeWidth="2"
          mask={`url(#${olHeartId})`}
        />
      </g>
    </svg>
  );
}
