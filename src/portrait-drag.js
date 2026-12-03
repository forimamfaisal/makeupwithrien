import { useEffect } from "react";

export default function usePortraitDrag(rail) {
  useEffect(() => {
    const list = rail.current;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = navigator.connection;
    let pointer;
    let coast;
    let generation = 0;
    let dragged = false;

    function stopCoast() {
      generation++;
      coast?.stop();
      coast = undefined;
      if (!pointer) delete list.dataset.mouseScroll;
    }

    function press(event) {
      if (pointer) return;
      dragged = false;
      if (event.pointerType !== "mouse" || event.button !== 0 || !event.target.closest("li") || list.scrollWidth <= list.clientWidth) {
        stopCoast();
        return;
      }
      pointer = {
        id: event.pointerId,
        x: event.clientX,
        left: list.scrollLeft,
        samples: [{ x: event.clientX, time: event.timeStamp }],
      };
      stopCoast();
      window.addEventListener("pointermove", track);
    }

    function track(event) {
      if (pointer?.id !== event.pointerId) return;
      const offset = pointer.x - event.clientX;
      if (!dragged) {
        if (Math.abs(offset) < 5) return;
        list.setPointerCapture(event.pointerId);
        list.dataset.mouseScroll = "drag";
        dragged = true;
      }
      event.preventDefault();
      list.scrollLeft = pointer.left + offset;
      pointer.samples = pointer.samples.filter(({ time }) => event.timeStamp - time < 100);
      pointer.samples.push({ x: event.clientX, time: event.timeStamp });
    }

    function release(event) {
      if (pointer?.id !== event.pointerId) return;
      window.removeEventListener("pointermove", track);
      const { samples } = pointer;
      pointer = undefined;
      if (!dragged || event.type !== "pointerup") {
        stopCoast();
        return;
      }

      const from = list.scrollLeft;
      const first = samples.find(({ time }) => event.timeStamp - time < 100);
      const last = samples.at(-1);
      const velocity = first && first !== last
        ? Math.max(-2400, Math.min(2400, (first.x - last.x) * 1000 / Math.max(1, last.time - first.time)))
        : 0;
      const animateRelease = !reducedMotion.matches && !connection?.saveData;
      const projected = from + (animateRelease ? velocity * 0.2 : 0);
      const max = list.scrollWidth - list.clientWidth;
      const start = list.firstElementChild.offsetLeft;
      const target = Array.from(list.children).reduce((nearest, item) => {
        const snap = Math.min(max, item.offsetLeft - start);
        return Math.abs(snap - projected) < Math.abs(nearest - projected) ? snap : nearest;
      }, 0);

      function finish() {
        list.scrollLeft = target;
        stopCoast();
      }
      if (!animateRelease || Math.abs(target - from) <= 1) {
        finish();
        return;
      }
      list.dataset.mouseScroll = "coast";
      const current = ++generation;
      import("motion").then(({ animate }) => {
        if (current !== generation) return;
        coast = animate(from, target, {
          type: "spring", velocity, stiffness: 320, damping: 42, restDelta: 0.5,
          onUpdate: (left) => { list.scrollLeft = left; },
          onComplete: finish,
        });
      }).catch(() => { if (current === generation) finish(); });
    }

    function interrupt() {
      if (!pointer && list.dataset.mouseScroll) stopCoast();
    }

    function suppressClick(event) {
      if (!dragged || !event.detail) return;
      dragged = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    list.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    list.addEventListener("lostpointercapture", release);
    list.addEventListener("click", suppressClick, true);
    list.addEventListener("wheel", interrupt, { passive: true });
    list.addEventListener("keydown", interrupt);
    reducedMotion.addEventListener("change", interrupt);
    connection?.addEventListener("change", interrupt);
    return () => {
      pointer = undefined;
      stopCoast();
      list.removeEventListener("pointerdown", press);
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      list.removeEventListener("lostpointercapture", release);
      list.removeEventListener("click", suppressClick, true);
      list.removeEventListener("wheel", interrupt);
      list.removeEventListener("keydown", interrupt);
      reducedMotion.removeEventListener("change", interrupt);
      connection?.removeEventListener("change", interrupt);
    };
  }, [rail]);
}
