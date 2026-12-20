import React from "react";
import VitraPricing from "@/components/ui/vitra-glass-pricing";
import image from "../vitra-demo-backdrop.webp";

const settings = {
  defaultYearly: false,
  tilt: 11,
  water: true,
  currency: "$",
  ctaLabel: "Get Started",
  image,
};

export default function Demo(props: Partial<typeof settings> = {}) {
  const s = { ...settings, ...props };
  return <VitraPricing key={String(s.defaultYearly)} {...s} />;
}
