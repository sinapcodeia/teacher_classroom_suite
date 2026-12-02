"use client";

import { useEffect, useState, useRef } from "react";
import { usePathname } from "next/navigation";
import BrandLoader from "@/components/shared/BrandLoader";

export default function NavigationLoaderOverlay() {
  const pathname = usePathname();
  const [navigating, setNavigating] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPathRef = useRef(pathname);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      setNavigating(false);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [pathname]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const anchor = (e.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      const target = anchor.getAttribute("target");
      if (!href || target === "_blank" || href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto:") || href.startsWith("tel:")) {
        return;
      }
      const destPath = href.split("?")[0].split("#")[0];
      if (!destPath || destPath === pathname) return;

      setNavigating(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setNavigating(false);
      }, 2500);
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [pathname]);

  if (!navigating) return null;

  return (
    <div className="fixed inset-0 z-[200] bg-white/92 flex items-center justify-center p-6 animate-in fade-in duration-150">
      <BrandLoader
        label="Cargando módulo"
        sublabel="Preparando tus datos y el Tejido institucional..."
      />
    </div>
  );
}
