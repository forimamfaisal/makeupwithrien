import React from "react";
import { OrbitHero, type OrbitHeroProps } from "@/components/ui/orbit-cards-hero";
import portrait from "./orbit-demo-portrait.webp";

export default function Demo(props: OrbitHeroProps) {
  return <OrbitHero brand="Mindly" titleLine1="A clearer mind" titleLine2="for a brighter you."
    subtitle={"Capture ideas, organize your thoughts,\nand stay focused."}
    primaryCta="See the reference" primaryHref="https://21st.dev/@floodesign/components/orbit-cards-hero"
    secondaryCta="See Rien's version" secondaryHref="/?hero=orbit"
    labels={["Focus", "Ideas", "Plan", "Notes"]} detailPhotos={[]}
    portraitSrc={portrait} portraitAlt="Stock portrait from Unsplash" ringSeconds={46} {...props} />;
}
