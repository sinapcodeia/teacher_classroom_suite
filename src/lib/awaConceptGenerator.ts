/**
 * awaConceptGenerator.ts — Generador de Conceptos Humanizados por Período
 * acorde al Tejido de Aprendizaje (Puyuaizpa Putkit Kamna) y a la escala
 * de valoración institucional del Colegio Indígena Awá (IETABA):
 *
 *   - Kuisha Wari (Desempeño Superior: 4.6 – 5.0)
 *   - Wari        (Desempeño Alto:     4.0 – 4.5)
 *   - Pichin Wai  (Desempeño Básico:   3.0 – 3.9)
 *   - Makas Wai   (Desempeño Bajo:     1.0 – 2.9)
 */

import { PERIOD_TITLES, normalizeTopicForDisplay } from "./tejidoTemplate";

export type AwaValuationKey = "kuisha_wari" | "wari" | "pichin_wai" | "makas_wai";

export interface AwaValuationMeta {
  key: AwaValuationKey;
  label: string;
  spanishLabel: string;
  rangeLabel: string;
  minScore: number;
  maxScore: number;
  badgeClass: string;
  cardBorderClass: string;
  accentTextClass: string;
}

export const AWA_VALUATIONS: AwaValuationMeta[] = [
  {
    key: "kuisha_wari",
    label: "Kuisha Wari",
    spanishLabel: "Desempeño Superior",
    rangeLabel: "4.6 – 5.0",
    minScore: 4.6,
    maxScore: 5.0,
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
    cardBorderClass: "border-emerald-200/90",
    accentTextClass: "text-emerald-700",
  },
  {
    key: "wari",
    label: "Wari",
    spanishLabel: "Desempeño Alto",
    rangeLabel: "4.0 – 4.5",
    minScore: 4.0,
    maxScore: 4.59,
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
    cardBorderClass: "border-sky-200/90",
    accentTextClass: "text-sky-700",
  },
  {
    key: "pichin_wai",
    label: "Pichin Wai",
    spanishLabel: "Desempeño Básico",
    rangeLabel: "3.0 – 3.9",
    minScore: 3.0,
    maxScore: 3.99,
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    cardBorderClass: "border-amber-200/90",
    accentTextClass: "text-amber-700",
  },
  {
    key: "makas_wai",
    label: "Makas Wai",
    spanishLabel: "Desempeño Bajo",
    rangeLabel: "1.0 – 2.9",
    minScore: 0,
    maxScore: 2.99,
    badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
    cardBorderClass: "border-rose-200/90",
    accentTextClass: "text-rose-700",
  },
];

export function mapScoreToAwaValuation(score: number | null | undefined): AwaValuationMeta | null {
  if (score === null || score === undefined || Number.isNaN(score)) return null;
  if (score >= 4.6) return AWA_VALUATIONS[0];
  if (score >= 4.0) return AWA_VALUATIONS[1];
  if (score >= 3.0) return AWA_VALUATIONS[2];
  return AWA_VALUATIONS[3];
}

export interface PeriodTejidoContext {
  period: 1 | 2 | 3;
  periodTitle: string;
  higras: string[];
  allTopics: string[];
  completedTopics: string[];
  saberItems: string[];
  hacerItems: string[];
  serItems: string[];
  panapainItems: string[];
  nanpaskasItems: string[];
}

function uniqueClean(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = (raw || "").replace(/\s+/g, " ").trim().replace(/[.;]+$/, "");
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Extrae del currículo activo toda la información del Tejido correspondiente
 * al período solicitado (1 = Maza T+T, 2 = Pas T+T, 3 = Kutña T+T).
 */
export function extractPeriodTejidoContext(
  curriculumDoc: any,
  period: 1 | 2 | 3
): PeriodTejidoContext {
  const units: any[] = Array.isArray(curriculumDoc?.units) ? curriculumDoc.units : [];
  const sortedUnits = [...units].sort((a, b) => (a.order || 0) - (b.order || 0));

  const targetUnit =
    sortedUnits.find(u => Number(u.order) === period) ||
    sortedUnits.find(u => new RegExp(`periodo\\s*${period}|^p${period}\\b`, "i").test(String(u.title || u.id || ""))) ||
    sortedUnits[period - 1];

  const periodTitle = targetUnit?.title || PERIOD_TITLES[period] || `Periodo ${period}`;
  const topics: any[] = Array.isArray(targetUnit?.topics) ? targetUnit.topics : [];

  const higras: string[] = [];
  const allTopics: string[] = [];
  const completedTopics: string[] = [];
  const saberItems: string[] = [];
  const hacerItems: string[] = [];
  const serItems: string[] = [];
  const panapainItems: string[] = [];
  const nanpaskasItems: string[] = [];

  for (const rawTopic of topics) {
    const norm = normalizeTopicForDisplay(rawTopic);
    if (norm.higra) higras.push(norm.higra);

    const ejes = norm.ejes.length > 0 ? norm.ejes : norm.higra ? [norm.higra] : [];
    allTopics.push(...ejes);

    if (rawTopic?.status === "covered") {
      completedTopics.push(...ejes);
    } else if (norm.completedEjes.length > 0) {
      completedTopics.push(...norm.completedEjes);
    }

    if (norm.saber) saberItems.push(norm.saber);
    if (norm.hacer) hacerItems.push(norm.hacer);
    if (norm.ser) serItems.push(norm.ser);
    if (norm.panapain) panapainItems.push(norm.panapain);
    if (norm.nanpaskas) nanpaskasItems.push(norm.nanpaskas);
  }

  return {
    period,
    periodTitle,
    higras: uniqueClean(higras),
    allTopics: uniqueClean(allTopics),
    completedTopics: uniqueClean(completedTopics),
    saberItems: uniqueClean(saberItems),
    hacerItems: uniqueClean(hacerItems),
    serItems: uniqueClean(serItems),
    panapainItems: uniqueClean(panapainItems),
    nanpaskasItems: uniqueClean(nanpaskasItems),
  };
}

/** Une una lista de temas en español natural ("a, b y c"). */
export function formatSpanishList(items: string[], maxItems = 4): string {
  const clean = uniqueClean(items).slice(0, maxItems);
  if (clean.length === 0) return "";
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} y ${clean[1]}`;
  return `${clean.slice(0, -1).join(", ")} y ${clean[clean.length - 1]}`;
}

function lowerFirst(text: string): string {
  if (!text) return "";
  // Mantener siglas o nombres propios en mayúscula si los primeros 2 caracteres son mayúsculas
  if (text.length >= 2 && text[0] === text[0].toUpperCase() && text[1] === text[1].toUpperCase()) {
    return text;
  }
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function cleanClause(text: string, maxLen = 140): string {
  const c = (text || "").replace(/\s+/g, " ").trim().replace(/[.;]+$/, "");
  if (!c) return "";
  if (c.length <= maxLen) return lowerFirst(c);
  const cut = c.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  return lowerFirst((lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim());
}

export type ConceptLengthMode = "sapred" | "ampliado";
export type ConceptSchoolContext = "awa_comunitario" | "awa_agroambiental";

export interface GenerateConceptsInput {
  context: PeriodTejidoContext;
  subject: string;
  grade: string;
  /** Lista explícita de temas seleccionados por el docente; si se omite usa los del contexto. */
  selectedTopics?: string[];
  onlyCompletedTopics?: boolean;
  lengthMode?: ConceptLengthMode;
  schoolContext?: ConceptSchoolContext;
  variationSeed?: number;
}

export type GeneratedConceptsMap = Record<AwaValuationKey, string>;

const PERIOD_SHORT_NAMES: Record<1 | 2 | 3, string> = {
  1: "primer período (Maza T+T)",
  2: "segundo período (Pas T+T)",
  3: "tercer período (Kutña T+T)",
};

/**
 * Genera los 4 conceptos institucionales Awá en lenguaje humanizado,
 * puntuales para los temas tratados en el tejido del período correspondiente.
 */
export function generateHumanizedPeriodConcepts(input: GenerateConceptsInput): GeneratedConceptsMap {
  const {
    context,
    subject,
    grade,
    selectedTopics,
    onlyCompletedTopics = false,
    lengthMode = "sapred",
    schoolContext = "awa_comunitario",
    variationSeed = 0,
  } = input;

  const subjectClean = (subject || "esta área").trim();
  const gradeClean = (grade || "").trim();
  const periodLabel = PERIOD_SHORT_NAMES[context.period];

  const baseTopics =
    selectedTopics && selectedTopics.length > 0
      ? uniqueClean(selectedTopics)
      : onlyCompletedTopics && context.completedTopics.length > 0
      ? context.completedTopics
      : context.allTopics;

  const hasTopics = baseTopics.length > 0;
  const topicsText = hasTopics
    ? formatSpanishList(baseTopics, lengthMode === "sapred" ? 4 : 6)
    : context.higras.length > 0
    ? formatSpanishList(context.higras, 3)
    : `los saberes propios del tejido de ${subjectClean}`;

  const higraRef =
    context.higras.length > 0
      ? ` dentro de la Higra "${context.higras[0]}"`
      : "";

  const saberSnippet = context.saberItems[0] ? cleanClause(context.saberItems[0], 110) : "";
  const hacerSnippet = context.hacerItems[0] ? cleanClause(context.hacerItems[0], 110) : "";
  const serSnippet = context.serItems[0] ? cleanClause(context.serItems[0], 100) : "";
  const panapainSnippet = context.panapainItems[0] ? cleanClause(context.panapainItems[0], 115) : "";

  const territorialTag =
    schoolContext === "awa_agroambiental"
      ? "el cuidado agroambiental de Katsa Su (nuestra Gran Tierra) y el buen vivir Awá"
      : "la armonía con Katsa Su, los saberes propios del resguardo y el buen vivir comunitario Awá";

  const v = Math.abs(variationSeed) % 2;

  // ── 1. KUISHA WARI (Superior) ──────────────────────────────────────────────
  const kuishaSapred =
    v === 0
      ? `Durante el ${periodLabel} en ${subjectClean}, el estudiante demostró una comprensión sobresaliente y reflexiva de ${topicsText}, articulando con calidez el saber escolar con ${territorialTag}. Su dedicación, respeto en la minga del conocimiento y capacidad para aplicar lo aprendido en la vida cotidiana honran su proceso formativo.`
      : `En el ${periodLabel} de ${subjectClean} (${gradeClean}), alcanzó un nivel Kuisha Wari al apropiarse con profundidad de ${topicsText}${higraRef}. Destacó por su escucha atenta, su aporte generoso al trabajo colectivo y su compromiso vivo con ${territorialTag}.`;

  const kuishaAmpliado = `${kuishaSapred}${
    saberSnippet || hacerSnippet
      ? ` Desde los Hilos del Saber y el Hacer evidenció claridad al ${saberSnippet || "interpretar los conceptos del período"}${hacerSnippet ? ` y al ${hacerSnippet}` : ""}.`
      : ""
  }${panapainSnippet ? ` Integró con sensibilidad la sabiduría propia (Pañapain) al ${panapainSnippet}.` : ""}`;

  // ── 2. WARI (Alto) ─────────────────────────────────────────────────────────
  const wariSapred =
    v === 0
      ? `En el ${periodLabel} de ${subjectClean}, el estudiante alcanzó buenos avances al comprender y poner en práctica ${topicsText}, participando con respeto y disposición en las actividades del tejido. Se valora su compromiso constante y se le anima a seguir profundizando su vínculo con ${territorialTag}.`
      : `Durante el ${periodLabel} en ${subjectClean}, logró una apropiación sólida de ${topicsText}${higraRef}, demostrando responsabilidad en sus trabajos y trato fraterno con sus compañeros. Con su entusiasmo puede seguir fortaleciendo el diálogo entre el aula y la comunidad Awá.`;

  const wariAmpliado = `${wariSapred}${
    hacerSnippet ? ` En la práctica logró ${hacerSnippet}.` : ""
  }${serSnippet ? ` En su caminar comunitario (Hilo Ser) mostró disposición para ${serSnippet}.` : ""}`;

  // ── 3. PICHIN WAI (Básico) ─────────────────────────────────────────────────
  const pichinSapred =
    v === 0
      ? `En el ${periodLabel} de ${subjectClean}, el estudiante avanzó en los aprendizajes esenciales sobre ${topicsText}, mostrando interés por participar en el tejido del aula. Con acompañamiento cercano y práctica continua fortalecerá la seguridad en sus saberes y su aporte a la comunidad.`
      : `Durante el ${periodLabel} en ${subjectClean}, alcanzó los logros fundamentales en torno a ${topicsText}${higraRef}. Se reconoce su esfuerzo paso a paso y se le invita a repasar con calma los ejercicios prácticos para afianzar su confianza y autonomía.`;

  const pichinAmpliado = `${pichinSapred}${
    saberSnippet ? ` Se recomienda reforzar de manera práctica el hilo del saber orientado a ${saberSnippet}.` : ""
  } El diálogo respetuoso en clase y el apoyo en casa serán clave para seguir tejiendo nuevos logros.`;

  // ── 4. MAKAS WAI (Bajo — lenguaje profundamente humanizado y no punitivo) ──
  const makasSapred =
    v === 0
      ? `En el ${periodLabel} de ${subjectClean}, el estudiante requirió mayor acompañamiento para apropiarse de ${topicsText}, por lo que aún se encuentra construyendo estas bases del tejido. Valoramos su presencia y ritmo personal, e invitamos a caminar juntos —familia, docente y estudiante— para fortalecer su aprendizaje con paciencia y afecto.`
      : `Durante el ${periodLabel} en ${subjectClean}, presentó retos para consolidar ${topicsText}${higraRef}. Reconociendo que cada estudiante tiene su propio tiempo en la minga del saber, acordaremos actividades de refuerzo cercanas y apoyo familiar para que recupere la confianza y avance con tranquilidad.`;

  const makasAmpliado = `${makasSapred}${
    hacerSnippet ? ` Resultará muy provechoso practicar paso a paso actividades orientadas a ${hacerSnippet}.` : ""
  } Desde el cuidado comunitario del IETABA, seguiremos acompañando su proceso para que descubra sus capacidades.`;

  return {
    kuisha_wari: lengthMode === "ampliado" ? kuishaAmpliado : kuishaSapred,
    wari: lengthMode === "ampliado" ? wariAmpliado : wariSapred,
    pichin_wai: lengthMode === "ampliado" ? pichinAmpliado : pichinSapred,
    makas_wai: lengthMode === "ampliado" ? makasAmpliado : makasSapred,
  };
}
