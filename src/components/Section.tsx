"use client";

import { usePathname } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { SectionArt } from "@/components/SectionArt";
import { sectionFor } from "@/lib/sections";

/**
 * The signed-in shell, tinted with the colour of the page being shown. Panels, the brand
 * mark and the banner all read --sec and --sec-soft, so moving between pages changes the
 * whole room's colour while the ink and layout stay the same.
 */
export function SectionScope({ children }: { children: ReactNode }) {
  const section = sectionFor(usePathname());
  const style = { "--sec": section.color, "--sec-soft": section.soft } as CSSProperties;
  return (
    <div className="app" data-section={section.key} style={style}>
      {children}
    </div>
  );
}

/** The page banner's picture: the emblem of the section the page belongs to. */
export function BannerArt() {
  const section = sectionFor(usePathname());
  return (
    <div className="banner-art" style={{ background: section.soft }}>
      <SectionArt art={section.key} color={section.color} />
    </div>
  );
}
