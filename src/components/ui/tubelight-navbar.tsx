import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
import { t } from "../../i18n.jsx";
import "./tubelight-navbar.css";

type NavItem = {
  name: string;
  url: string;
  icon: React.ComponentType<{ size: number; "aria-hidden": boolean }>;
};

type NavBarProps = {
  items: NavItem[];
  header: React.RefObject<HTMLElement | null>;
  onNavigate: React.MouseEventHandler<HTMLAnchorElement>;
};

const spring = { type: "spring", stiffness: 420, damping: 38 } as const;

export function NavBar({ items, header, onNavigate }: NavBarProps) {
  const nav = useRef<HTMLElement | null>(null);
  const [active, setActive] = useState(() => location.hash || items[0]?.url);
  const [canAnimate, setCanAnimate] = useState(false);

  useLayoutEffect(() => {
    const menu = nav.current;
    const app = menu?.parentElement;
    if (!menu || !app) return;
    const measure = () => app.style.setProperty("--tubelight-height", `${Math.ceil(menu.getBoundingClientRect().height)}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(menu, { box: "border-box" });
    measure();
    return () => {
      observer.disconnect();
      app.style.removeProperty("--tubelight-height");
    };
  }, []);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: no-preference)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    function updateMotion() {
      setCanAnimate(media.matches && !connection?.saveData && document.documentElement.dataset.input !== "keyboard");
    }
    const input = new MutationObserver(updateMotion);
    input.observe(document.documentElement, { attributes: true, attributeFilter: ["data-input"] });
    media.addEventListener("change", updateMotion);
    connection?.addEventListener("change", updateMotion);
    updateMotion();

    const sections = items.map(({ url }) => document.getElementById(url.slice(1)));
    let line = 0;
    function updateSection() {
      let current = items[0]?.url;
      sections.forEach((section, index) => {
        if (section && section.getBoundingClientRect().top <= line) current = items[index].url;
      });
      setActive(current);
    }
    function updateHash() {
      if (items.some(({ url }) => url === location.hash)) setActive(location.hash);
      else updateSection();
    }
    // A thin observation band below the header follows the active section without a scroll handler.
    let observer: IntersectionObserver;
    function observe() {
      observer?.disconnect();
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = sections[0] ? parseFloat(getComputedStyle(sections[0]).scrollMarginTop) || 0 : 0;
      const top = Math.round(Math.max((header.current?.getBoundingClientRect().bottom ?? 0), padding + margin));
      line = top + 2;
      observer = new IntersectionObserver(updateSection, {
        rootMargin: `-${top}px 0px -${Math.max(0, innerHeight - top - 2)}px`,
      });
      sections.forEach((section) => { if (section) observer.observe(section); });
      updateSection();
    }
    const resize = new ResizeObserver(observe);
    if (header.current) resize.observe(header.current);
    let scrollTimer: ReturnType<typeof setTimeout>;
    function settle() {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(updateSection, 120);
    }
    const hasScrollEnd = "onscrollend" in document;
    window.addEventListener("resize", observe);
    window.addEventListener("hashchange", updateHash);
    if (hasScrollEnd) document.addEventListener("scrollend", updateSection);
    else window.addEventListener("scroll", settle, { passive: true });
    observe();
    return () => {
      input.disconnect();
      resize.disconnect();
      observer.disconnect();
      media.removeEventListener("change", updateMotion);
      connection?.removeEventListener("change", updateMotion);
      window.removeEventListener("resize", observe);
      window.removeEventListener("hashchange", updateHash);
      document.removeEventListener("scrollend", updateSection);
      window.removeEventListener("scroll", settle);
      clearTimeout(scrollTimer);
    };
  }, [header, items]);

  return (
    <nav ref={nav} className="tubelight-nav" aria-label={t("Page sections")}>
      <LayoutGroup>
        {items.map(({ name, url, icon: Icon }) => (
          <a key={url} href={url} onClick={onNavigate} aria-current={active === url ? "location" : undefined}>
            {active === url && (
              <motion.span className="tubelight-lamp" aria-hidden="true" layoutId={canAnimate ? "lamp" : undefined}
                initial={false} transition={spring} />
            )}
            <Icon size={20} aria-hidden={true} />
            <span>{t(name)}</span>
          </a>
        ))}
      </LayoutGroup>
    </nav>
  );
}
