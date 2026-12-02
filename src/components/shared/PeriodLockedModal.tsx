"use client";

import { Lock, Unlock, ShieldAlert, X, ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { getPeriodLockBanner } from "@/lib/periodLock";

interface PeriodLockedModalProps {
  isOpen: boolean;
  onClose: () => void;
  periodId?: string;
  /** Callback opcional cuando ya estamos en /clase-en-vivo y queremos ir a Planilla */
  onGoToGradebook?: () => void;
}

export default function PeriodLockedModal({
  isOpen,
  onClose,
  periodId,
  onGoToGradebook,
}: PeriodLockedModalProps) {
  const router = useRouter();
  const { masterData, profile } = useApp();

  if (!isOpen) return null;

  const lockInfo = getPeriodLockBanner(masterData, periodId);
  const isAdmin =
    profile.role === "RECTOR" ||
    profile.role === "COORDINADOR" ||
    profile.isSuperAdmin === true;

  const handleGoToUnlock = () => {
    onClose();
    if (isAdmin) {
      router.push("/admin#control-periodos");
      return;
    }
    if (!lockInfo.isYearEnded) {
      if (onGoToGradebook) {
        onGoToGradebook();
      } else {
        router.push("/clase-en-vivo?view=gradebook");
      }
      return;
    }
    // Si el año escolar (P3) cerró y no es admin, informar o ir a configuración/ayuda
    router.push("/clase-en-vivo?view=gradebook");
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="period-locked-title"
        onClick={e => e.stopPropagation()}
        className="w-full max-w-md bg-white rounded-[2rem] border border-rose-200 shadow-2xl overflow-hidden"
      >
        <div className="bg-gradient-to-r from-rose-600 to-rose-700 px-6 py-5 text-white flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Lock size={22} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-rose-100">
                Protección Académica SIEEE
              </p>
              <h3 id="period-locked-title" className="text-base font-black tracking-tight leading-snug">
                {lockInfo.isYearEnded ? "Año Escolar Cerrado" : "Período Académico Cerrado"}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all"
            aria-label="Cerrar"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-3">
            <ShieldAlert size={18} className="text-rose-600 shrink-0 mt-0.5" />
            <p className="text-xs text-rose-900 leading-relaxed font-medium">
              Para evitar contratiempos o cambios accidentales, este módulo está en{" "}
              <strong>Modo Solo Lectura</strong>. Para modificar, agregar o corregir alguna nota o asistencia,{" "}
              <strong>primero debes desbloquear el período</strong>.
            </p>
          </div>

          {!isAdmin && lockInfo.isYearEnded && (
            <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
              <strong>Nota institucional:</strong> El Período Final (P3) cerró el año lectivo. Si necesitas una corrección extraordinaria, solicita la reapertura a{" "}
              <strong>Rectoría o Coordinación Académica</strong> (en el menú de Control de Períodos).
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 px-4 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-[11px] font-black uppercase tracking-wider transition-all"
            >
              Entendido
            </button>
            <button
              type="button"
              onClick={handleGoToUnlock}
              className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black uppercase tracking-wider shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 transition-all"
            >
              <Unlock size={14} />
              {isAdmin ? "Ir al Menú de Desbloqueo" : lockInfo.isYearEnded ? "Ver Planilla / Estado" : "Ir a Desbloquear"}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
