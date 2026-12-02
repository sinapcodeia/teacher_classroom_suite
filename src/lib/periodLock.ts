/**
 * periodLock.ts — Fuente única de verdad para el bloqueo de períodos y cierre anual.
 *
 * Regla institucional:
 *  - Si un período está marcado como "closed" en `masterData.periodStatus`,
 *    no se pueden modificar ni agregar calificaciones en ese período.
 *  - Si el período final ("p3") está cerrado, el Año Escolar está finalizado:
 *    toda la operación docente de aula (realizar clase, asistencia, actividades,
 *    notas de sesión y edición de calificaciones) queda en Modo Solo Lectura.
 */

export interface PeriodLockMasterData {
  activePeriod?: string;
  periodStatus?: Record<string, "open" | "closed">;
}

export function isPeriodClosed(
  masterData: PeriodLockMasterData | null | undefined,
  periodId: string | null | undefined
): boolean {
  if (!masterData?.periodStatus || !periodId) return false;
  return masterData.periodStatus[periodId] === "closed";
}

export function isYearClosed(
  masterData: PeriodLockMasterData | null | undefined
): boolean {
  if (!masterData?.periodStatus) return false;
  return masterData.periodStatus.p3 === "closed";
}

export function isActivePeriodLocked(
  masterData: PeriodLockMasterData | null | undefined
): boolean {
  if (!masterData) return false;
  if (isYearClosed(masterData)) return true;
  const active = masterData.activePeriod || "p1";
  return isPeriodClosed(masterData, active);
}

export interface PeriodLockBannerInfo {
  locked: boolean;
  isYearEnded: boolean;
  title: string;
  description: string;
}

export function getPeriodLockBanner(
  masterData: PeriodLockMasterData | null | undefined,
  targetPeriodId?: string
): PeriodLockBannerInfo {
  const yearEnded = isYearClosed(masterData);
  const periodToCheck = targetPeriodId || masterData?.activePeriod || "p1";
  const periodEnded = isPeriodClosed(masterData, periodToCheck);

  if (yearEnded) {
    return {
      locked: true,
      isYearEnded: true,
      title: "Año Escolar Finalizado (Período Final Cerrado) · Modo Solo Lectura",
      description:
        "El período final (P3) fue cerrado oficialmente. No es posible realizar clases, registrar asistencia ni modificar o agregar calificaciones. Puedes consultar históricos y exportar boletines o reportes.",
    };
  }

  if (periodEnded) {
    const label = periodToCheck.toUpperCase();
    return {
      locked: true,
      isYearEnded: false,
      title: `Período ${label} Cerrado · Modo Solo Lectura`,
      description: `El período ${label} se encuentra cerrado oficialmente y no admite modificaciones ni nuevos registros.`,
    };
  }

  return {
    locked: false,
    isYearEnded: false,
    title: "",
    description: "",
  };
}
