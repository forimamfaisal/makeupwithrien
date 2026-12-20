/**
 * Vitra — Glass Pricing Section, adapted from the free component by Code and Chill.
 * https://codeandchill.store/components?utm_source=21st&utm_medium=code
 */
import React, { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { motion, useReducedMotion, useSpring } from "motion/react";
import { ArrowRight, Check } from "lucide-react";
import "./vitra-glass-pricing.css";

export const IMAGES = {
  backdrop: "https://cdn.21st.dev/assets/mirror/cb/cb44b7ad01493072e8a801ef7bb840fd0bcf7be3330e9b8ba84698de1dfb4d9d.webp",
};

export type VitraPlan = {
  id: string;
  name: string;
  monthly: number;
  yearly: number;
  features: string[];
  popular?: boolean;
};

export type VitraBilling = "monthly" | "yearly";

export type VitraPricingProps = {
  plans?: VitraPlan[];
  image?: string;
  defaultYearly?: boolean;
  defaultSelected?: string;
  currency?: string;
  ctaLabel?: string;
  tilt?: number;
  water?: boolean;
  onSelect?: (plan: VitraPlan, billing: VitraBilling) => void;
  onBillingChange?: (billing: VitraBilling) => void;
  className?: string;
};

export const DEFAULT_PLANS: VitraPlan[] = [
  {
    id: "free", name: "Free Plan", monthly: 0, yearly: 0,
    features: ["Send up to 2 transfers per month", "Basic transaction history", "Email support",
      "Limited currency support (USD, EUR, GBP)", "Basic security features"],
  },
  {
    id: "standard", name: "Standard Plan", monthly: 9.99, yearly: 7.99, popular: true,
    features: ["Unlimited transfers", "Transaction history with export options", "Priority email support",
      "Expanded currency support", "Advanced security features"],
  },
  {
    id: "pro", name: "Pro Plan", monthly: 19.99, yearly: 15.99,
    features: ["Unlimited transfers with priority processing", "Comprehensive transaction analytics",
      "24/7 priority support", "Full currency support", "Enhanced security features"],
  },
];

export function VitraGrid({ children, water = true, label }: {
  children: ReactNode;
  water?: boolean;
  label: string;
}) {
  const filterId = `vt-water-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const grid = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const row = grid.current;
    const popular = row?.querySelector<HTMLElement>(".is-popular");
    if (row && popular && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = popular.offsetLeft - (row.clientWidth - popular.offsetWidth) / 2;
    }
  }, []);
  return <>
    {water && (
      <svg className="vt-defs" aria-hidden="true" width="0" height="0">
        <filter id={filterId} colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.006 0.011" numOctaves={2} seed={7} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={32} xChannelSelector="R" yChannelSelector="G" />
          <feGaussianBlur stdDeviation={6} />
          <feColorMatrix type="saturate" values="1.2" />
        </filter>
      </svg>
    )}
    <ul ref={grid} className="vt-grid" aria-label={label}
      style={water ? { "--vt-water": `url(#${filterId})` } as CSSProperties : undefined}>
      {children}
    </ul>
  </>;
}

type CardProps = {
  name: string;
  amount: string;
  meta: string;
  popular?: boolean;
  selected?: boolean;
  tilt?: number;
  children: ReactNode;
  ctaLabel: string;
  ctaName: string;
  onSelect: React.MouseEventHandler<HTMLButtonElement>;
};

export function VitraCard({ name, amount, meta, popular, selected, tilt = 4, children,
  ctaLabel, ctaName, onSelect }: CardProps) {
  const reduce = useReducedMotion();
  const rx = useSpring(0, { stiffness: 120, damping: 20 });
  const ry = useSpring(0, { stiffness: 120, damping: 20 });
  const gx = useSpring(0, { stiffness: 260, damping: 30 });
  const gy = useSpring(0, { stiffness: 260, damping: 30 });
  const move = (event: React.PointerEvent<HTMLLIElement>) => {
    if (reduce || !tilt || event.pointerType !== "mouse" || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    ry.set((x / rect.width - 0.5) * tilt);
    rx.set((0.5 - y / rect.height) * tilt * 0.82);
    gx.set(x);
    gy.set(y);
  };
  const reset = () => {
    rx.set(0);
    ry.set(0);
  };
  return (
    <li className={`vt-slot${popular ? " is-popular" : ""}`} onPointerMove={move}
      onPointerLeave={reset} onPointerCancel={reset} onFocus={reset}>
      <motion.article className="vt-card" aria-label={name}
        style={reduce || !tilt ? undefined : { rotateX: rx, rotateY: ry, transformPerspective: 1100 }}>
        {!reduce && !!tilt && <motion.i className="vt-glare" aria-hidden="true" style={{ x: gx, y: gy }} />}
        {popular && <small className="vt-pop">Popular</small>}
        <h3>{name}</h3>
        <p className="vt-amount" aria-live="polite" aria-atomic="true"><strong key={amount}>{amount}</strong></p>
        <p className="vt-meta">{meta}</p>
        <hr />
        {children}
        <button type="button" className={`vt-cta${selected ? " is-on" : ""}`} aria-label={ctaName} onClick={onSelect}>
          {ctaLabel}
          <i aria-hidden="true"><ArrowRight size={18} /></i>
        </button>
      </motion.article>
    </li>
  );
}

export default function VitraPricing({
  plans = DEFAULT_PLANS, image = IMAGES.backdrop, defaultYearly = false, defaultSelected,
  currency = "$", ctaLabel = "Get Started", tilt = 11, water = true, onSelect, onBillingChange, className = "",
}: VitraPricingProps) {
  const [yearly, setYearly] = useState(defaultYearly);
  const [selected, setSelected] = useState(defaultSelected ?? plans.find(p => p.popular)?.id ?? plans[0]?.id);
  const [message, setMessage] = useState("");
  const save = Math.max(0, ...plans.filter(p => p.monthly > 0).map(p => Math.round((1 - p.yearly / p.monthly) * 100)));
  const money = (amount: number) => `${currency}${amount.toFixed(2)}`;
  return (
    <section className={`vt-stage vt-example ${className}`} aria-label="Pricing">
      <img className="vt-photo" src={image} alt="" draggable={false} />
      <VitraGrid water={water} label="Plans">
        {plans.map(plan => (
          <VitraCard key={plan.id} name={plan.name} tilt={tilt} popular={plan.popular} selected={selected === plan.id}
            amount={plan.monthly ? `${money(yearly ? plan.yearly : plan.monthly)}/m` : "Free"}
            meta={!plan.monthly ? "Free forever" : yearly ? `${money(plan.yearly * 12)} billed yearly` : "Billed monthly"}
            ctaLabel={ctaLabel} ctaName={`${ctaLabel} with the ${plan.name}`}
            onSelect={() => {
              setSelected(plan.id);
              setMessage(`${plan.name} selected.`);
              onSelect?.(plan, yearly ? "yearly" : "monthly");
            }}>
            <ul className="vt-feats">
              {plan.features.map(feature => <li key={feature}><Check size={16} aria-hidden="true" />{feature}</li>)}
            </ul>
          </VitraCard>
        ))}
      </VitraGrid>
      <button type="button" role="switch" aria-checked={yearly} className="vt-billing" onClick={() => {
        setYearly(!yearly);
        onBillingChange?.(yearly ? "monthly" : "yearly");
      }}>
        <i aria-hidden="true" /> Billed Yearly {yearly && save > 0 && <small>Save {save}%</small>}
      </button>
      <p className="sr-only" aria-live="polite">{message}</p>
    </section>
  );
}
