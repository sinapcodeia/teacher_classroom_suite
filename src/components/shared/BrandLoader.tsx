"use client";

import Image from "next/image";

interface BrandLoaderProps {
  label?: string;
  sublabel?: string;
  fullScreen?: boolean;
  compact?: boolean;
  dark?: boolean;
}

export default function BrandLoader({
  label = "Cargando EduManager",
  sublabel = "Sincronizando entorno institucional IETABA...",
  fullScreen = false,
  compact = false,
  dark = false,
}: BrandLoaderProps) {
  const ringBox = compact ? "w-20 h-20" : "w-28 h-28";
  const logoBox = compact ? "w-12 h-12" : "w-16 h-16";

  const content = (
    <div className="flex flex-col items-center justify-center gap-4 text-center select-none">
      <div className={`relative flex items-center justify-center ${ringBox}`}>
        {/* Halo pulsante suave */}
        <div className={`absolute inset-0 rounded-full animate-ping ${dark ? "bg-sky-400/15" : "bg-primary/10"}`} style={{ animationDuration: "2.2s" }} />
        {/* Anillo exterior orbital */}
        <div
          className={`absolute inset-0 rounded-full border-[3px] border-transparent animate-spin ${dark ? "border-t-sky-400 border-r-emerald-400" : "border-t-primary border-r-emerald-500"}`}
          style={{ animationDuration: "1.35s" }}
        />
        {/* Anillo interior contra-rotatorio */}
        <div
          className="absolute inset-2 rounded-full border-[2.5px] border-transparent border-b-amber-400 border-l-sky-400 animate-spin"
          style={{ animationDuration: "2.1s", animationDirection: "reverse" }}
        />
        {/* Núcleo con Logo institucional */}
        <div className={`${logoBox} rounded-2xl bg-white shadow-lg border border-slate-100 flex items-center justify-center p-2 relative z-10`}>
          <Image
            src="/logo.png"
            alt="Logo IETABA"
            width={64}
            height={64}
            className="w-full h-full object-contain animate-pulse"
            style={{ animationDuration: "2s" }}
            priority
          />
        </div>
      </div>

      <div className="space-y-1.5 max-w-xs">
        <p className={`text-[11px] font-black uppercase tracking-[0.22em] ${dark ? "text-sky-300" : "text-primary"}`}>
          {label}
        </p>
        {sublabel && (
          <p className={`text-[11px] font-medium leading-snug ${dark ? "text-slate-400" : "text-slate-500"}`}>
            {sublabel}
          </p>
        )}
      </div>
    </div>
  );

  if (fullScreen) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-surface-container-lowest px-6 py-12">
        {content}
      </div>
    );
  }

  return content;
}
