"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

const DIDACTIC_QUOTES = [
  "Tejiendo saberes ancestrales con los hilos de los mayores Awá...",
  "Afilando los lápices virtuales para el próximo gran taller de clase...",
  "Sembrando semillas de conocimiento en la parcela agroambiental del IETABA...",
  "Sintonizando la energía de Katsa Su (La Gran Tierra) para el aula...",
  "Ordenando las 10 preguntas premium del taller para que sean súper divertidas...",
  "Preparando la guía bilingüe (Awapit - Español) para conectar corazones...",
  "Cargando el radar de competencias para balancear tus saberes curriculares...",
  "Organizando las bitácoras de nivelación (¡nadie se queda atrás hoy!)..."
];

export default function DidacticLoader({ showSubtitle = true }: { size?: number; showSubtitle?: boolean }) {
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const interval = setInterval(() => {
      // Smooth fade transition between quotes
      setVisible(false);
      setTimeout(() => {
        setQuoteIndex((prev) => (prev + 1) % DIDACTIC_QUOTES.length);
        setVisible(true);
      }, 400);
    }, 4500);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-col items-center justify-center p-8 text-center space-y-6 max-w-sm mx-auto">
      {/* Dynamic Animated Logo Spinner */}
      <div className="relative flex items-center justify-center w-24 h-24">
        <div className="absolute inset-0 rounded-full bg-primary/10 animate-ping" style={{ animationDuration: "2.4s" }} />
        <div className="absolute inset-0 border-[3px] border-transparent border-t-primary border-r-amber-500 rounded-full animate-spin" style={{ animationDuration: "1.4s" }} />
        <div className="absolute inset-2 border-2 border-transparent border-b-emerald-500 border-l-sky-500 rounded-full animate-spin" style={{ animationDuration: "2.2s", animationDirection: "reverse" }} />
        <div className="w-16 h-16 bg-white rounded-2xl border border-slate-100 flex items-center justify-center p-2 shadow-xl relative z-10">
          <Image src="/logo.png" alt="Logo IETABA" width={64} height={64} className="w-full h-full object-contain animate-pulse" priority />
        </div>
      </div>

      {/* Floating text messages */}
      <div className="space-y-2">
        <h5 className="text-[9px] font-black uppercase tracking-[0.25em] text-amber-500 animate-pulse">Sincronizando Aula Virtual</h5>
        {showSubtitle && (
          <div className="h-12 flex items-center justify-center">
            <p className={`text-[10px] font-bold text-slate-500 leading-relaxed uppercase tracking-wider transition-all duration-300 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'}`}>
              &ldquo;{DIDACTIC_QUOTES[quoteIndex]}&rdquo;
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
