"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Sparkles,
  Copy,
  Check,
  RefreshCw,
  Printer,
  Save,
  BookOpen,
  Users,
  HeartHandshake,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useApp } from "@/context/AppContext";
import { INSTITUTION_FULL_NAME, INSTITUTION_NAME, normalizeGrade } from "@/lib/constants";
import { calculateSubjectPeriodScore, PeriodId } from "@/lib/gradeUtils";
import {
  AWA_VALUATIONS,
  AwaValuationKey,
  ConceptLengthMode,
  ConceptSchoolContext,
  GeneratedConceptsMap,
  extractPeriodTejidoContext,
  generateHumanizedPeriodConcepts,
  mapScoreToAwaValuation,
} from "@/lib/awaConceptGenerator";

interface ConceptosGeneratorProps {
  activeCurriculum: any;
  grade: string;
  subject: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildDocId(grade: string, subject: string, period: 1 | 2 | 3): string {
  const cleanGrade = normalizeGrade(grade).replace(/[^a-zA-Z0-9]/g, "");
  const cleanSubj = (subject || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `${cleanGrade}__${cleanSubj}__P${period}`;
}

export default function ConceptosGenerator({
  activeCurriculum,
  grade,
  subject,
}: ConceptosGeneratorProps) {
  const { students, profile, user } = useApp();

  const [selectedPeriod, setSelectedPeriod] = useState<1 | 2 | 3>(1);
  const [onlyCompleted, setOnlyCompleted] = useState(false);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [lengthMode, setLengthMode] = useState<ConceptLengthMode>("sapred");
  const [schoolContext, setSchoolContext] = useState<ConceptSchoolContext>("awa_comunitario");
  const [variationSeed, setVariationSeed] = useState(0);

  const [concepts, setConcepts] = useState<GeneratedConceptsMap>({
    kuisha_wari: "",
    wari: "",
    pichin_wai: "",
    makas_wai: "",
  });
  const [hasSavedOverrides, setHasSavedOverrides] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showStudentsPreview, setShowStudentsPreview] = useState(false);

  const periodContext = useMemo(
    () => extractPeriodTejidoContext(activeCurriculum, selectedPeriod),
    [activeCurriculum, selectedPeriod]
  );

  const availablePeriodTopics = useMemo(() => {
    if (onlyCompleted && periodContext.completedTopics.length > 0) {
      return periodContext.completedTopics;
    }
    return periodContext.allTopics;
  }, [periodContext, onlyCompleted]);

  // Sincronizar temas seleccionados cuando cambia período, asignatura o filtro
  useEffect(() => {
    setSelectedTopics(availablePeriodTopics);
  }, [availablePeriodTopics, grade, subject, selectedPeriod]);

  const suggestedConcepts = useMemo(
    () =>
      generateHumanizedPeriodConcepts({
        context: periodContext,
        subject,
        grade,
        selectedTopics,
        onlyCompletedTopics: onlyCompleted,
        lengthMode,
        schoolContext,
        variationSeed,
      }),
    [periodContext, subject, grade, selectedTopics, onlyCompleted, lengthMode, schoolContext, variationSeed]
  );

  // Cargar conceptos guardados previamente en localStorage / Firestore si existen
  useEffect(() => {
    let cancelled = false;
    const docId = buildDocId(grade, subject, selectedPeriod);
    const localKey = `edu_concepts_${docId}`;

    const loadSaved = async () => {
      setHasSavedOverrides(false);
      setSaveMessage(null);

      try {
        const cachedRaw = typeof window !== "undefined" ? localStorage.getItem(localKey) : null;
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (parsed?.concepts && !cancelled) {
            setConcepts(parsed.concepts);
            setHasSavedOverrides(true);
            return;
          }
        }
      } catch {
        // Ignorar caché corrupto
      }

      if (user?.uid) {
        try {
          const snap = await getDoc(doc(db, "pedagogical_concepts", docId));
          if (snap.exists() && !cancelled) {
            const data = snap.data();
            if (data?.concepts) {
              setConcepts(data.concepts as GeneratedConceptsMap);
              setHasSavedOverrides(true);
              return;
            }
          }
        } catch (err) {
          console.warn("No se pudieron consultar conceptos guardados:", err);
        }
      }

      if (!cancelled) {
        setConcepts(suggestedConcepts);
      }
    };

    loadSaved();
    return () => {
      cancelled = true;
    };
    // Solo recargar desde storage/Firestore cuando cambia grado, materia o período
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grade, subject, selectedPeriod, user?.uid]);

  // Cuando no hay edición manual guardada, actualizar en vivo al cambiar parámetros
  useEffect(() => {
    if (!hasSavedOverrides) {
      setConcepts(suggestedConcepts);
    }
  }, [suggestedConcepts, hasSavedOverrides]);

  const handleToggleTopic = (topic: string) => {
    setHasSavedOverrides(false);
    setSelectedTopics(prev =>
      prev.includes(topic) ? prev.filter(t => t !== topic) : [...prev, topic]
    );
  };

  const handleRegenerateAll = () => {
    setHasSavedOverrides(false);
    setVariationSeed(v => v + 1);
  };

  const handleResetSingle = (key: AwaValuationKey) => {
    setConcepts(prev => ({ ...prev, [key]: suggestedConcepts[key] }));
  };

  const handleCopy = useCallback(async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(k => (k === key ? null : k)), 2000);
    } catch {
      // Fallback silencioso
    }
  }, []);

  const handleCopyAll = () => {
    const block = AWA_VALUATIONS.map(
      v => `[${v.label} — ${v.spanishLabel} (${v.rangeLabel})]\n${concepts[v.key]}`
    ).join("\n\n");
    handleCopy(block, "ALL");
  };

  const handleSaveConcepts = async () => {
    setIsSaving(true);
    setSaveMessage(null);
    const docId = buildDocId(grade, subject, selectedPeriod);
    const localKey = `edu_concepts_${docId}`;
    const payload = {
      grade: normalizeGrade(grade),
      subject,
      period: selectedPeriod,
      periodTitle: periodContext.periodTitle,
      topics: selectedTopics,
      lengthMode,
      schoolContext,
      concepts,
      updatedBy: profile?.email || profile?.name || "docente",
    };

    try {
      if (typeof window !== "undefined") {
        localStorage.setItem(localKey, JSON.stringify(payload));
      }
      if (user?.uid) {
        await setDoc(
          doc(db, "pedagogical_concepts", docId),
          { ...payload, updatedAt: serverTimestamp() },
          { merge: true }
        );
      }
      setHasSavedOverrides(true);
      setSaveMessage("Conceptos del período guardados correctamente.");
      setTimeout(() => setSaveMessage(null), 3500);
    } catch (err) {
      console.error("Error guardando conceptos:", err);
      setSaveMessage("Guardado en modo local (sin conexión a Firestore).");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrint = () => {
    const safeGrade = escapeHtml(grade);
    const safeSubject = escapeHtml(subject);
    const safePeriod = escapeHtml(periodContext.periodTitle);
    const safeTeacher = escapeHtml(profile?.name || "Docente de Área");
    const safeTopics =
      selectedTopics.length > 0
        ? selectedTopics.map(t => `<span class="topic-pill">${escapeHtml(t)}</span>`).join("")
        : `<span class="topic-pill">Saberes del Tejido del Período</span>`;

    const cardsHtml = AWA_VALUATIONS.map(
      v => `
      <div class="concept-card avoid-break">
        <div class="concept-head">
          <div>
            <span class="awa-title">${escapeHtml(v.label)}</span>
            <span class="awa-sub">· ${escapeHtml(v.spanishLabel)}</span>
          </div>
          <span class="range-badge">Escala ${escapeHtml(v.rangeLabel)}</span>
        </div>
        <p class="concept-body">${escapeHtml(concepts[v.key])}</p>
      </div>
    `
    ).join("");

    const html = `
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8">
        <title>${escapeHtml(`Conceptos_Tejido_${subject}_${grade}_P${selectedPeriod}`)}</title>
        <style>
          @page { size: letter; margin: 14mm; }
          body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 11px; line-height: 1.5; }
          .header { border-bottom: 3px solid #0d9488; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; }
          .inst { font-size: 10px; font-weight: 800; color: #0d9488; text-transform: uppercase; letter-spacing: 0.08em; }
          .title { font-size: 16px; font-weight: 900; color: #0f172a; margin: 2px 0; text-transform: uppercase; }
          .meta { font-size: 10px; color: #475569; }
          .topics-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 14px; }
          .topics-label { font-size: 9px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 6px; }
          .topic-pill { display: inline-block; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 999px; padding: 2px 9px; margin: 2px 4px 2px 0; font-size: 9.5px; font-weight: 600; color: #1e293b; }
          .concept-card { border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 12px 14px; margin-bottom: 11px; background: #ffffff; }
          .concept-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 8px; }
          .awa-title { font-size: 13px; font-weight: 900; color: #0f172a; }
          .awa-sub { font-size: 10px; font-weight: 700; color: #0d9488; margin-left: 4px; }
          .range-badge { font-size: 9.5px; font-weight: 800; background: #f1f5f9; color: #334155; padding: 2px 8px; border-radius: 999px; }
          .concept-body { margin: 0; font-size: 11px; color: #1e293b; text-align: justify; }
          .footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 9.5px; color: #64748b; }
          .avoid-break { page-break-inside: avoid; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="inst">${escapeHtml(INSTITUTION_FULL_NAME)} (${escapeHtml(INSTITUTION_NAME)})</div>
            <div class="title">Conceptos Humanizados del Tejido · ${safePeriod}</div>
            <div class="meta">Grado: <strong>${safeGrade}</strong> · Asignatura: <strong>${safeSubject}</strong> · Docente: <strong>${safeTeacher}</strong></div>
          </div>
          <div class="meta">Fecha: ${new Date().toLocaleDateString("es-CO")}</div>
        </div>
        <div class="topics-box">
          <div class="topics-label">Temas del Tejido considerados en el período</div>
          <div>${safeTopics}</div>
        </div>
        ${cardsHtml}
        <div class="footer">
          <span>Por la pervivencia e identidad del Pueblo Awá · Lenguaje Humanizado SIEEE</span>
          <span>${escapeHtml(INSTITUTION_NAME)} · El Diviso, Barbacoas, Nariño</span>
        </div>
        <script>window.onload = function() { window.print(); };</script>
      </body>
      </html>
    `;

    const w = window.open("", "_blank");
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    }
  };

  // Asignación automática de concepto por estudiante según su nota en el período y materia
  const studentAssignments = useMemo(() => {
    const targetGrade = normalizeGrade(grade);
    const pKey = (`p${selectedPeriod}`) as PeriodId;
    const subjLower = (subject || "").trim().toLowerCase();

    return students
      .filter(s => s.isActive !== false && normalizeGrade(s.grado) === targetGrade)
      .map(student => {
        const detailed = student.detailedGrades || {};
        const matchedEntry = Object.entries(detailed).find(
          ([k]) => k.trim().toLowerCase() === subjLower
        );
        const periodBlock = matchedEntry
          ? (matchedEntry[1] as any)?.[pKey] || (matchedEntry[1] as any)?.[String(selectedPeriod)]
          : null;
        const score = periodBlock ? calculateSubjectPeriodScore(periodBlock) : null;
        const valuation = mapScoreToAwaValuation(score);
        const fullName = [
          student.primerApellido,
          student.segundoApellido,
          student.primerNombre,
          student.segundoNombre,
        ]
          .filter(Boolean)
          .join(" ")
          .trim() || student.nroDocumento;
        return {
          id: student.id,
          name: fullName,
          course: student.curso || "",
          score,
          valuation,
          concept: valuation ? concepts[valuation.key] : "",
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [students, grade, subject, selectedPeriod, concepts]);

  return (
    <div className="space-y-6">
      {/* Cabecera del Generador de Conceptos */}
      <div className="bg-white border border-outline-variant/30 rounded-[2rem] p-6 md:p-8 shadow-xl space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-emerald-50 border border-emerald-200 rounded-full text-[10px] font-black uppercase tracking-widest text-emerald-700">
              <HeartHandshake size={13} />
              Colegio Indígena Awá · Lenguaje Humanizado
            </div>
            <h3 className="text-xl md:text-2xl font-black text-on-surface tracking-tight">
              Generar Conceptos por Período del Tejido
            </h3>
            <p className="text-xs text-slate-500 max-w-2xl">
              Redacta conceptos puntuales y cálidos acorde a los temas tratados en el Tejido de{" "}
              <strong className="text-on-surface">{subject}</strong> ({grade}) para cada valoración oficial:{" "}
              <strong>Kuisha Wari</strong>, <strong>Wari</strong>, <strong>Pichin Wai</strong> y{" "}
              <strong>Makas Wai</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleRegenerateAll}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 transition-all"
            >
              <RefreshCw size={14} />
              Variar Redacción
            </button>
            <button
              onClick={handleCopyAll}
              className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 transition-all"
            >
              {copiedKey === "ALL" ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              {copiedKey === "ALL" ? "Los 4 Copiados" : "Copiar Todos"}
            </button>
            <button
              onClick={handlePrint}
              className="px-4 py-2.5 bg-white border border-slate-200 hover:border-primary text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 transition-all"
            >
              <Printer size={14} />
              Imprimir
            </button>
            <button
              onClick={handleSaveConcepts}
              disabled={isSaving}
              className="px-4 py-2.5 bg-primary hover:opacity-90 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-2 shadow-md transition-all disabled:opacity-50"
            >
              <Save size={14} />
              {isSaving ? "Guardando..." : "Guardar Período"}
            </button>
          </div>
        </div>

        {saveMessage && (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold">
            <CheckCircle2 size={16} />
            {saveMessage}
          </div>
        )}

        {/* Controles de Período, Extensión y Contexto */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-100">
          {/* Selector de Período */}
          <div className="lg:col-span-5 space-y-2">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
              1. Período del Tejido
            </label>
            <div className="grid grid-cols-3 gap-2">
              {([1, 2, 3] as const).map(p => {
                const pCtx = extractPeriodTejidoContext(activeCurriculum, p);
                const isSelected = selectedPeriod === p;
                return (
                  <button
                    key={p}
                    onClick={() => setSelectedPeriod(p)}
                    className={`p-3 rounded-2xl border text-left transition-all ${
                      isSelected
                        ? "bg-on-surface text-white border-on-surface shadow-md"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    <div className="text-[10px] font-black uppercase tracking-wider">
                      Periodo {p}
                    </div>
                    <div className={`text-[9px] font-semibold truncate ${isSelected ? "text-emerald-300" : "text-slate-500"}`}>
                      {p === 1 ? "Maza T+T" : p === 2 ? "Pas T+T" : "Kutña T+T"}
                    </div>
                    <div className={`text-[9px] mt-1 ${isSelected ? "text-slate-300" : "text-slate-400"}`}>
                      {pCtx.allTopics.length} temas
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Estilo y Enfoque Awá */}
          <div className="lg:col-span-4 space-y-2">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
              2. Formato y Enfoque Humanizado
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setHasSavedOverrides(false);
                  setLengthMode("sapred");
                }}
                className={`px-3 py-2.5 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all ${
                  lengthMode === "sapred"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Puntual SAPRED
              </button>
              <button
                onClick={() => {
                  setHasSavedOverrides(false);
                  setLengthMode("ampliado");
                }}
                className={`px-3 py-2.5 rounded-xl border text-[10px] font-black uppercase tracking-wider transition-all ${
                  lengthMode === "ampliado"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                Integral Hilos
              </button>
            </div>
            <select
              value={schoolContext}
              onChange={e => {
                setHasSavedOverrides(false);
                setSchoolContext(e.target.value as ConceptSchoolContext);
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
            >
              <option value="awa_comunitario">Enfoque Awá Comunitario y Saberes Propios</option>
              <option value="awa_agroambiental">Enfoque Agroambiental y Cuidado de Katsa Su</option>
            </select>
          </div>

          {/* Filtro de temas tratados */}
          <div className="lg:col-span-3 space-y-2">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
              3. Temas a Incluir
            </label>
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyCompleted}
                  onChange={e => {
                    setHasSavedOverrides(false);
                    setOnlyCompleted(e.target.checked);
                  }}
                  className="rounded border-slate-300 text-primary"
                />
                Solo temas marcados cubiertos ({periodContext.completedTopics.length})
              </label>
              <p className="text-[10px] text-slate-500 leading-snug">
                {selectedTopics.length} de {periodContext.allTopics.length} temas activos para el concepto.
              </p>
            </div>
          </div>
        </div>

        {/* Chips interactivos de temas del tejido del período */}
        <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
              <BookOpen size={13} className="text-primary" />
              Temas tratados en el Tejido · {periodContext.periodTitle}
            </span>
            {periodContext.higras.length > 0 && (
              <span className="text-[10px] font-bold text-emerald-700">
                Higra: {periodContext.higras.join(" · ")}
              </span>
            )}
          </div>
          {periodContext.allTopics.length > 0 ? (
            <div className="flex flex-wrap gap-2 pt-1">
              {periodContext.allTopics.map(topic => {
                const active = selectedTopics.includes(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => handleToggleTopic(topic)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all ${
                      active
                        ? "bg-white border-emerald-400 text-emerald-800 shadow-sm"
                        : "bg-slate-100 border-slate-200 text-slate-400 line-through"
                    }`}
                  >
                    {topic}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-amber-700 font-semibold">
              Este período aún no tiene temas específicos cargados en el Tejido; los conceptos se redactaron con referencia general al área.
            </p>
          )}
        </div>
      </div>

      {/* Tarjetas de las 4 Valoraciones Awá */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {AWA_VALUATIONS.map(val => {
          const textValue = concepts[val.key] || "";
          const isEdited = textValue !== suggestedConcepts[val.key];
          return (
            <div
              key={val.key}
              className={`bg-white border-2 ${val.cardBorderClass} rounded-[2rem] p-6 shadow-lg flex flex-col justify-between space-y-4`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-lg font-black text-on-surface tracking-tight">
                        {val.label}
                      </h4>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${val.badgeClass}`}
                      >
                        {val.spanishLabel} · {val.rangeLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Concepto puntual humanizado para seleccionar en valoración{" "}
                      <strong className={val.accentTextClass}>{val.label}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isEdited && (
                      <button
                        type="button"
                        onClick={() => handleResetSingle(val.key)}
                        title="Restaurar redacción sugerida"
                        className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-all"
                      >
                        <RotateCcw size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(textValue, val.key)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all"
                    >
                      {copiedKey === val.key ? (
                        <>
                          <Check size={13} className="text-emerald-400" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy size={13} />
                          Copiar
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <textarea
                  value={textValue}
                  onChange={e =>
                    setConcepts(prev => ({ ...prev, [val.key]: e.target.value }))
                  }
                  rows={lengthMode === "ampliado" ? 5 : 4}
                  className="w-full p-4 bg-slate-50/70 border border-slate-200 rounded-2xl text-xs md:text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary resize-y"
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold">
                <span>{textValue.length} caracteres</span>
                <span>{isEdited ? "Editado manualmente" : "Generado desde el Tejido Awá"}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Asignación Sugerida por Estudiante (si hay estudiantes en el grado) */}
      <div className="bg-white border border-outline-variant/30 rounded-[2rem] p-6 shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users size={18} className="text-primary" />
            <div>
              <h4 className="text-sm font-black text-on-surface uppercase tracking-wide">
                Asignación Sugerida por Estudiante ({grade} · Periodo {selectedPeriod})
              </h4>
              <p className="text-[11px] text-slate-500">
                Cruza automáticamente la nota registrada en {subject} con la valoración Awá y su concepto correspondiente.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowStudentsPreview(v => !v)}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Sparkles size={13} className="text-primary" />
            {showStudentsPreview ? "Ocultar Listado" : `Ver ${studentAssignments.length} Estudiantes`}
          </button>
        </div>

        {showStudentsPreview && (
          studentAssignments.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No hay estudiantes activos registrados en {grade}.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Estudiante</th>
                    <th className="py-3 px-3">Curso</th>
                    <th className="py-3 px-3">Nota P{selectedPeriod}</th>
                    <th className="py-3 px-3">Valoración Awá</th>
                    <th className="py-3 px-4">Concepto Asignado</th>
                    <th className="py-3 px-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentAssignments.map(st => (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-bold text-slate-800 whitespace-nowrap">{st.name}</td>
                      <td className="py-2.5 px-3 text-slate-500">{st.course || "—"}</td>
                      <td className="py-2.5 px-3 font-black text-slate-700">
                        {st.score !== null ? st.score.toFixed(2) : "Sin nota"}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {st.valuation ? (
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${st.valuation.badgeClass}`}>
                            {st.valuation.label}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">Pendiente</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-600 max-w-md">
                        {st.concept ? st.concept : "Registra calificaciones en el período para asignar automáticamente."}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {st.concept && (
                          <button
                            type="button"
                            onClick={() => handleCopy(st.concept, `st-${st.id}`)}
                            className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            {copiedKey === `st-${st.id}` ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                            {copiedKey === `st-${st.id}` ? "Listo" : "Copiar"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
}
