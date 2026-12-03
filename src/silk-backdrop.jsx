import React, { Component, lazy, Suspense, useEffect, useRef, useState } from "react";

const MeltGradient = lazy(() => import("./untitled-blend.jsx"));

class GradientFallback extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function SilkBackdrop({ paused = false }) {
  const backdrop = useRef(null);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    // Phones, touch devices and reduced-motion users never download the engine.
    const eligible = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let observer;
    const update = () => {
      observer?.disconnect();
      if (!eligible.matches || navigator.connection?.saveData) {
        setAnimate(false);
        return;
      }
      observer = new IntersectionObserver(([entry]) => {
        setAnimate(entry.isIntersecting);
      }, { rootMargin: "240px" });
      observer.observe(backdrop.current);
    };
    update();
    eligible.addEventListener("change", update);
    return () => { observer?.disconnect(); eligible.removeEventListener("change", update); };
  }, []);
  return <>
    <div className="silk-backdrop" ref={backdrop} aria-hidden="true">
      {animate && <GradientFallback onFailure={() => setAnimate(false)}><Suspense fallback={null}>
        <MeltGradient speed={8} paused={paused} style={{ width: "100%", height: "100%", aspectRatio: "auto" }} />
      </Suspense></GradientFallback>}
    </div>
  </>;
}
