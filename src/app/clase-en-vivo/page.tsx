"use client";
import { normalizeGrade } from "@/lib/constants";



import TopAppBar from "@/components/layout/TopAppBar";
import BottomNavBar from "@/components/layout/BottomNavBar";
import RoleGuard from "@/components/shared/RoleGuard";
import nextDynamic from "next/dynamic";

const AttendanceList = nextDynamic(() => import("@/components/live-class/AttendanceList"), { ssr: false });
const TopicSelector = nextDynamic(() => import("@/components/live-class/TopicSelector"), { ssr: false });
const SessionNotes = nextDynamic(() => import("@/components/live-class/SessionNotes"), { ssr: false });
const ActivityGrader = nextDynamic(() => import("@/components/live-class/ActivityGrader"), { ssr: false });
const EvaluatedActivitiesSummary = nextDynamic(() => import("@/components/live-class/EvaluatedActivitiesSummary"), { ssr: false });
const ClassInsights = nextDynamic(() => import("@/components/live-class/ClassInsights"), { ssr: false });
const GradebookManager = nextDynamic(() => import("@/components/live-class/GradebookManager"), { ssr: false });
const SessionReminders = nextDynamic(() => import("@/components/live-class/SessionReminders"), { ssr: false });
import { HardDrive, LayoutDashboard, LayoutGrid, FileSpreadsheet, GraduationCap, Layers, AlertCircle, ChevronRight, Lock } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { getPeriodLockBanner } from "@/lib/periodLock";
import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";

function LiveClassPageContent() {
  const { subjects, masterData, myStudents, studentsLoading, profile } = useApp();
  const searchParams = useSearchParams();
  const [mounted, setMounted] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [selectedGrado, setSelectedGrado] = useState("TODOS");
  const [selectedCurso, setSelectedCurso] = useState("TODOS");
  const [viewMode, setViewMode] = useState<"live" | "gradebook">("live");
  const [selectedActivityForGrading, setSelectedActivityForGrading] = useState<{ category: "sb" | "sbh" | "sr" | "cv" | "aut" | "rec"; slotIndex: number; title: string; ts: number } | null>(null);
  const [initialSyncDone, setInitialSyncDone] = useState(false);
  type DraftInfo = { key: string, type: "attendance" | "activity", grade: string, course: string, subject: string, date?: string, category?: string, slot?: number, count: number };
  const [drafts, setDrafts] = useState<DraftInfo[]>([]);
  const [showDraftsModal, setShowDraftsModal] = useState(false);
  const [draftsTick, setDraftsTick] = useState(0);

  const CATEGORY_LABELS: Record<string, string> = { sb: "Saber", sbh: "Saber Hacer", sr: "Saber Ser", cv: "Convivencia", aut: "Autoevaluación", rec: "Recuperación" };

  useEffect(() => {
    const checkDrafts = () => {
      try {
        const newDrafts: DraftInfo[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('draft_attendance_') || key.startsWith('draft_activity_'))) {
            const parts = key.split('_');
            const isAtt = key.startsWith('draft_attendance_');
            if (parts.length >= (isAtt ? 6 : 7)) {
              try {
                const raw = localStorage.getItem(key);
                if (raw) {
                  const parsed = JSON.parse(raw);
                  const hasItems = parsed && (
                    (parsed.grades && Object.values(parsed.grades).some((v: any) => v && v.toString().trim() !== "")) ||
                    (parsed.attendance && Object.values(parsed.attendance).some((v: any) => v && v.toString().trim() !== ""))
                  );
                  if (hasItems) {
                    const src = parsed.grades || parsed.attendance || {};
                    const count = Object.values(src).filter((v: any) => v && v.toString().trim() !== "").length;
                    if (isAtt) {
                      // draft_attendance_{fecha}_{materia}_{grado}_{curso}
                      newDrafts.push({ key, type: 'attendance', date: parts[2], subject: parts.slice(3, -2).join('_'), grade: parts[parts.length - 2], course: parts[parts.length - 1], count });
                    } else {
                      // draft_activity_{materia}_{grado}_{curso}_{categoria}_{slot}
                      newDrafts.push({ key, type: 'activity', subject: parts.slice(2, -4).join('_'), grade: parts[parts.length - 4], course: parts[parts.length - 3], category: parts[parts.length - 2], slot: Number(parts[parts.length - 1]), count });
                    }
                  } else {
                    localStorage.removeItem(key);
                  }
                }
              } catch (_) {}
            }
          }
        }
        setDrafts(newDrafts);
      } catch (_) {}
    };
    checkDrafts();
    const interval = setInterval(checkDrafts, 1500);
    window.addEventListener('storage', checkDrafts);
    window.addEventListener('focus', checkDrafts);
    return () => { clearInterval(interval); window.removeEventListener('storage', checkDrafts); window.removeEventListener('focus', checkDrafts); };
  }, [draftsTick]);

  const goToDraft = (d: DraftInfo) => {
    const matchedSub = subjects.find(s => s.id === d.subject || s.name.toUpperCase() === d.subject.toUpperCase());
    if (matchedSub) setSelectedSubject(matchedSub.id);
    if (d.grade) setSelectedGrado(d.grade === "TODOS" ? "TODOS" : normalizeGrade(d.grade));
    if (d.course) setSelectedCurso(d.course);
    setViewMode("live");
    if (d.type === 'activity' && d.category && !isNaN(d.slot as number)) {
      setTimeout(() => setSelectedActivityForGrading({ category: d.category as any, slotIndex: d.slot as number, title: CATEGORY_LABELS[d.category as string] || d.category as string, ts: Date.now() }), 300);
    }
    setShowDraftsModal(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const discardDraft = (d: DraftInfo) => {
    if (!window.confirm("¿Descartar este borrador? Los datos no guardados se perderán.")) return;
    localStorage.removeItem(d.key);
    setDrafts(prev => prev.filter(x => x.key !== d.key));
    setDraftsTick(t => t + 1);
  };

  const subjectLabel = (id: string) => subjects.find(s => s.id === id || s.name.toUpperCase() === id.toUpperCase())?.name || id;

  useEffect(() => {
    if (showDraftsModal && drafts.length === 0) setShowDraftsModal(false);
  }, [drafts.length, showDraftsModal]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (mounted && subjects.length > 0 && !initialSyncDone) {
      const urlSubject = searchParams.get("subject");
      const urlCurso = searchParams.get("curso");
      const urlGrado = searchParams.get("grado");

      if (urlSubject) {
        const found = subjects.find(s => s.name.toLowerCase() === urlSubject.toLowerCase());
        if (found) setSelectedSubject(found.id);
      } else {
        setSelectedSubject(subjects[0].id);
      }

      if (urlGrado) {
        setSelectedGrado(normalizeGrade(urlGrado));
      } else if (urlCurso && urlCurso.includes('-')) {
        const parts = urlCurso.split('-');
        setSelectedGrado(normalizeGrade(parts[0]));
      }

      if (urlCurso) {
        const parts = urlCurso.split('-');
        const actualCurso = parts.length > 1 ? parts[1] : urlCurso;
        setSelectedCurso(actualCurso);
      }

      if (searchParams.get("view") === "gradebook") {
        setViewMode("gradebook");
      }
      
      setInitialSyncDone(true);
    }
  }, [mounted, subjects, searchParams, initialSyncDone]);

  const hasSchedule = useMemo(() => {
    return profile && profile.weeklySchedule && profile.weeklySchedule.length > 0;
  }, [profile]);

  const filteredSubjects = useMemo(() => {
    if (!hasSchedule) return subjects;
    
    let result = subjects;
    if (selectedGrado !== "TODOS") {
      const subjectsInGrade = new Set(
        profile.weeklySchedule
          .filter(b => normalizeGrade(b.grade) === selectedGrado)
          .map(b => b.subject.toUpperCase())
      );
      result = subjects.filter(s => subjectsInGrade.has(s.name.toUpperCase()));
    } else {
      const subjectsInSchedule = new Set(
        profile.weeklySchedule.map(b => b.subject.toUpperCase())
      );
      result = subjects.filter(s => subjectsInSchedule.has(s.name.toUpperCase()));
    }
    return result.length > 0 ? result : subjects;
  }, [subjects, profile, selectedGrado, hasSchedule]);

  const gradeOptions = useMemo(() => {
    const allGrades = Array.from(new Set(myStudents.map(s => normalizeGrade(s.grado)))).sort();
    if (!hasSchedule) return allGrades;

    const currentSubName = subjects.find(s => s.id === selectedSubject)?.name;
    if (!currentSubName) return allGrades;

    const gradesForSubject = new Set(
      profile.weeklySchedule
        .filter(b => b.subject.toUpperCase() === currentSubName.toUpperCase())
        .map(b => normalizeGrade(b.grade))
    );

    const filtered = allGrades.filter(g => gradesForSubject.has(g));
    return filtered.length > 0 ? filtered : allGrades;
  }, [myStudents, subjects, selectedSubject, profile, hasSchedule]);

  const cursoOptions = useMemo(() => {
    let base = myStudents;
    if (selectedGrado !== "TODOS") {
      base = base.filter(s => normalizeGrade(s.grado) === selectedGrado);
    }
    const allCourses = Array.from(new Set(base.map(s => s.curso))).sort();
    if (!hasSchedule) return allCourses;

    const currentSubName = subjects.find(s => s.id === selectedSubject)?.name;
    if (!currentSubName) return allCourses;

    const coursesForSubAndGrade = new Set(
      profile.weeklySchedule
        .filter(b => {
          const matchSub = b.subject.toUpperCase() === currentSubName.toUpperCase();
          const matchGrade = selectedGrado === "TODOS" || normalizeGrade(b.grade) === selectedGrado;
          return matchSub && matchGrade;
        })
        .map(b => b.course.toString().trim().toUpperCase())
    );

    const filtered = allCourses.filter(c => coursesForSubAndGrade.has(c.toString().trim().toUpperCase()));
    return filtered.length > 0 ? filtered : allCourses;
  }, [myStudents, selectedGrado, subjects, selectedSubject, profile, hasSchedule]);

  useEffect(() => {
    if (initialSyncDone && gradeOptions.length > 0) {
      if (selectedGrado !== "TODOS" && !gradeOptions.includes(selectedGrado)) {
        setSelectedGrado(gradeOptions[0]);
        setSelectedCurso("TODOS");
      }
    }
  }, [gradeOptions, selectedGrado, initialSyncDone]);

  useEffect(() => {
    if (initialSyncDone && cursoOptions.length > 0) {
      if (selectedCurso !== "TODOS" && !cursoOptions.includes(selectedCurso)) {
        setSelectedCurso("TODOS");
      }
    }
  }, [cursoOptions, selectedCurso, initialSyncDone]);

  const currentSubjectName = subjects.find(s => s.id === selectedSubject)?.name || "MATERIA";
  const activePeriodId = useMemo(() => {
    if (currentSubjectName === "FÍSICA" && normalizeGrade(selectedGrado) === "6") return "p1";
    return masterData?.activePeriod || "p2";
  }, [currentSubjectName, selectedGrado, masterData?.activePeriod]);

  const currentClassStudents = useMemo(() => {
    return myStudents.filter(s => {
      const matchGrado = selectedGrado === "TODOS" || normalizeGrade(s.grado) === normalizeGrade(selectedGrado);
      const matchCurso = selectedCurso === "TODOS" || s.curso === selectedCurso || (s.curso && s.curso.endsWith("-" + selectedCurso));
      return matchGrado && matchCurso && s.isActive !== false;
    });
  }, [myStudents, selectedGrado, selectedCurso]);
  const normalizedGradeForCurriculum = normalizeGrade(selectedGrado === "TODOS" ? "1" : selectedGrado);
  const periodLock = useMemo(() => getPeriodLockBanner(masterData), [masterData]);

  if (!mounted) return null;

  return (
    <div className="flex flex-col min-h-screen bg-surface-container-lowest">
      <TopAppBar />
      
      <main className="pt-20 px-4 md:px-6 max-w-[1600px] mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-6 md:gap-8 pb-24 md:pb-8">
        
        {/* Filtros Globales de Aula */}
        <div className="lg:col-span-12 mb-2 animate-fade-in">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 bg-white p-6 md:p-8 rounded-3xl md:rounded-[3rem] border border-outline-variant shadow-2xl relative overflow-hidden mb-6 md:mb-8">
            <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full -translate-y-1/2 translate-x-1/2"></div>
            
            <div className="space-y-2 relative z-10">
              <label className="text-[9px] md:text-[10px] font-black text-primary uppercase tracking-widest ml-1 md:ml-2 flex items-center gap-2"><LayoutGrid size={14} /> Docente / Materia</label>
              <select value={selectedSubject} onChange={(e) => setSelectedSubject(e.target.value)} className="w-full h-12 md:h-14 bg-surface-container-low px-4 md:px-6 rounded-xl md:rounded-2xl border-2 border-outline-variant text-[10px] md:text-[11px] font-black uppercase outline-none focus:border-primary transition-all appearance-none cursor-pointer">
                {filteredSubjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>

            <div className="space-y-2 relative z-10">
              <label className="text-[9px] md:text-[10px] font-black text-secondary uppercase tracking-widest ml-1 md:ml-2 flex items-center gap-2"><GraduationCap size={14} /> Grado</label>
              <select value={selectedGrado} onChange={(e) => { setSelectedGrado(e.target.value); setSelectedCurso("TODOS"); }} className="w-full h-12 md:h-14 bg-surface-container-low px-4 md:px-6 rounded-xl md:rounded-2xl border-2 border-outline-variant text-[10px] md:text-[11px] font-black uppercase outline-none focus:border-secondary transition-all appearance-none cursor-pointer">
                <option value="TODOS">TODOS LOS GRADOS</option>
                {gradeOptions.map(g => <option key={g} value={g}>GRADO {g}</option>)}
              </select>
            </div>

            <div className="space-y-2 relative z-10">
              <label className="text-[9px] md:text-[10px] font-black text-orange-500 uppercase tracking-widest ml-1 md:ml-2 flex items-center gap-2"><Layers size={14} /> Curso</label>
              <select value={selectedCurso} onChange={(e) => setSelectedCurso(e.target.value)} className="w-full h-12 md:h-14 bg-surface-container-low px-4 md:px-6 rounded-xl md:rounded-2xl border-2 border-outline-variant text-[10px] md:text-[11px] font-black uppercase outline-none focus:border-orange-500 transition-all appearance-none cursor-pointer">
                <option value="TODOS">TODOS LOS CURSOS</option>
                {cursoOptions.map(c => <option key={c} value={c}>CURSO {c}</option>)}
              </select>
            </div>
          </div>

          {drafts.length > 0 && (
            <button 
              onClick={() => setShowDraftsModal(true)}
              className="w-full text-left mb-6 p-4 bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-300/40 rounded-2xl flex items-center justify-between gap-3 text-amber-900 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all animate-in fade-in cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-amber-500 text-white rounded-xl flex items-center justify-center font-black text-xs shrink-0 group-hover:animate-pulse shadow-sm">
                  {drafts.length}
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-wider">Borrador Pendiente</p>
                  <p className="text-[9px] font-bold opacity-80 uppercase">
                    Tienes {drafts.length} {drafts.length === 1 ? "registro sin guardar" : "registros sin guardar"}. <span className="underline decoration-amber-400 decoration-2 underline-offset-2">Toca aquí</span> para ver cuáles son y cerrarlos.
                  </p>
                </div>
              </div>
              <ChevronRight size={18} className="text-amber-500 opacity-50 group-hover:opacity-100 transition-opacity" />
            </button>
          )}

          <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center mb-6 gap-3">
            <Link href="/horario" className="flex items-center justify-center gap-2 text-on-surface-variant hover:text-primary transition-all group px-4 py-3 md:px-5 bg-white rounded-xl md:rounded-2xl border border-outline-variant/30 shadow-sm md:shadow-lg">
              <LayoutDashboard size={18} className="group-hover:-translate-x-1 transition-transform" />
              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest">Panel de Horario</span>
            </Link>
            <div className="flex items-stretch md:items-center gap-3">
              <button 
                onClick={() => setViewMode(v => v === "live" ? "gradebook" : "live")}
                className={`flex-1 flex items-center justify-center gap-2 md:gap-3 px-4 py-3 md:px-8 md:py-3 rounded-xl md:rounded-2xl font-black text-[9px] md:text-[10px] tracking-widest transition-all shadow-sm md:shadow-xl ${viewMode === "gradebook" ? "bg-primary text-white" : "bg-white text-on-surface-variant border border-outline-variant hover:bg-slate-50"}`}
              >
                <FileSpreadsheet size={18} />
                {viewMode === "live" ? "PLANILLA" : "EN VIVO"}
              </button>
            </div>
          </div>
        </div>

        {periodLock.locked && (
          <div className="mb-8 p-5 md:p-6 bg-rose-50 border-2 border-rose-200 rounded-3xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-md">
                <Lock size={20} />
              </div>
              <div>
                <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-rose-950">
                  {periodLock.title}
                </h2>
                <p className="text-xs text-rose-800 mt-1 leading-relaxed">
                  {periodLock.description}
                </p>
              </div>
            </div>
            <Link
              href="/reportes/calificaciones"
              className="px-5 py-3 bg-rose-700 hover:bg-rose-800 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest shrink-0 text-center transition-all shadow-md"
            >
              Ver Reportes y Boletines
            </Link>
          </div>
        )}

        {studentsLoading ? (
          <div className="lg:col-span-12 py-32 flex flex-col items-center gap-4">
             <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
             <p className="text-[10px] font-black uppercase tracking-[0.3em] text-primary animate-pulse">Sincronizando Aula...</p>
          </div>
        ) : myStudents.length === 0 && (
          <div className="lg:col-span-12 p-12 bg-amber-50 border-2 border-amber-200 rounded-[3rem] text-center space-y-4 animate-fade-in">
            <AlertCircle size={48} className="mx-auto text-amber-600" />
            <h3 className="text-xl font-black text-amber-900 uppercase">No tienes cursos asignados</h3>
            <p className="text-sm text-amber-800 font-medium max-w-md mx-auto italic">
              Para ver tu lista de estudiantes y tomar asistencia, primero debes configurar tus grados y cursos asignados en tu <strong>Perfil de Docente</strong>.
            </p>
            <Link href="/configuracion" className="inline-block px-8 py-4 bg-amber-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-amber-700 transition-all shadow-xl shadow-amber-200">
              CONFIGURAR MI PERFIL
            </Link>
          </div>
        )}

        {myStudents.length > 0 && (viewMode === "live" ? (
          <>
            <div className="lg:col-span-8 flex flex-col gap-8">
              <AttendanceList 
                subjectId={selectedSubject}
                grade={selectedGrado}
                course={selectedCurso}
                onRequestUnlockView={() => setViewMode("gradebook")}
                onSelectCourse={(g, c) => {
                  setSelectedGrado(g);
                  setSelectedCurso(c);
                }}
              />

              {/* Resumen Ejecutivo de Saberes y Actividades Evaluadas */}
              <EvaluatedActivitiesSummary
                students={currentClassStudents}
                subject={currentSubjectName}
                periodId={activePeriodId}
                grade={selectedGrado}
                course={selectedCurso}
                onSelectActivity={(category, slotIndex, title, inferredGrade, inferredCourse) => {
                  if (selectedGrado === "TODOS" && inferredGrade) {
                    setSelectedGrado(inferredGrade);
                  }
                  if (selectedCurso === "TODOS" && inferredCourse) {
                    setSelectedCurso(inferredCourse);
                  }
                  setSelectedActivityForGrading({ category, slotIndex, title, ts: Date.now() });
                }}
              />

              <div id="activity-grader-section">
                <ActivityGrader 
                  subject={currentSubjectName}
                  course={selectedCurso}
                  grade={selectedGrado}
                  externalSelection={selectedActivityForGrading}
                  onRequestUnlockView={() => setViewMode("gradebook")}
                />
              </div>
            </div>

            <aside className="lg:col-span-4 flex flex-col gap-8">
              <SessionReminders course={selectedCurso} subject={currentSubjectName} grade={selectedGrado} />
              <ClassInsights
                course={selectedCurso}
                subject={currentSubjectName}
                grade={selectedGrado}
                onApplyWorkshopTitle={(title) => {
                  setSelectedActivityForGrading({ category: "sbh", slotIndex: 0, title, ts: Date.now() });
                  setTimeout(() => {
                    const el = document.getElementById("activity-grader-section");
                    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                  }, 150);
                }}
              />
              <TopicSelector subjectId={currentSubjectName} grade={normalizedGradeForCurriculum} />
              <SessionNotes subject={currentSubjectName} course={selectedCurso} />
              
              <div className="p-8 bg-surface-container rounded-[3rem] border border-outline-variant relative overflow-hidden group shadow-2xl">
                <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:rotate-12 transition-transform duration-500">
                  <HardDrive size={100} />
                </div>
                <div className="flex items-center justify-between mb-6 relative z-10">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center shadow-lg">
                       <HardDrive size={24} className="text-on-surface" />
                    </div>
                    <span className="text-[12px] font-black text-on-surface uppercase tracking-widest">Sincronización</span>
                  </div>
                  <span className="text-[10px] text-emerald-600 font-black px-4 py-1.5 bg-emerald-50 rounded-full border border-emerald-100">PROTECCIÓN ACTIVA</span>
                </div>
                <div className="w-full bg-outline-variant h-4 rounded-full overflow-hidden relative z-10 shadow-inner">
                  <div className="bg-emerald-500 h-full w-[94%] rounded-full shadow-[0_0_15px_rgba(16,185,129,0.5)]"></div>
                </div>
                <p className="mt-8 text-xs text-on-surface-variant font-bold leading-relaxed relative z-10 opacity-70">
                  Respaldo automático local activo. Cada nota y asistencia se guarda instantáneamente.
                </p>
              </div>
            </aside>
          </>
        ) : (
          <div className="lg:col-span-12">
            <GradebookManager grade={selectedGrado} course={selectedCurso} subject={currentSubjectName} />
          </div>
        ))}
      </main>

      {showDraftsModal && (
        <div className="fixed inset-0 z-[100] flex items-end md:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 md:p-6 animate-in fade-in" onClick={() => setShowDraftsModal(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="drafts-modal-title" onClick={e => e.stopPropagation()} className="w-full md:max-w-lg max-h-[85vh] bg-white rounded-t-3xl md:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
            <div className="p-5 border-b border-amber-100 bg-gradient-to-r from-amber-50 to-orange-50 flex items-start justify-between gap-3">
              <div>
                <h2 id="drafts-modal-title" className="text-sm font-black uppercase tracking-wider text-amber-900">Clases sin guardar ({drafts.length})</h2>
                <p className="text-[11px] text-amber-800/80 mt-1">Toca una para abrirla y guardarla. El contador baja a medida que guardas.</p>
              </div>
              <button id="close-drafts-modal" onClick={() => setShowDraftsModal(false)} className="w-9 h-9 rounded-xl bg-white border border-amber-200 text-amber-800 font-black hover:bg-amber-100" aria-label="Cerrar">✕</button>
            </div>
            <ul className="overflow-y-auto divide-y divide-slate-100">
              {drafts.map(d => (
                <li key={d.key} className="p-4 flex items-center gap-3 hover:bg-amber-50/50 transition-colors">
                  <button onClick={() => goToDraft(d)} className="flex-1 text-left min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${d.type === 'attendance' ? 'bg-sky-100 text-sky-800' : 'bg-violet-100 text-violet-800'}`}>{d.type === 'attendance' ? 'Asistencia' : 'Calificación'}</span>
                      <span className="text-xs font-black uppercase text-slate-800 truncate">{subjectLabel(d.subject)}</span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-600 mt-1">
                      Grado {d.grade === "TODOS" ? "(todos)" : d.grade} · Curso {d.course === "TODOS" ? "(todos)" : d.course}
                      {d.type === 'activity' && d.category ? ` · ${CATEGORY_LABELS[d.category] || d.category} #${(d.slot ?? 0) + 1}` : ''}
                      {d.date ? ` · ${d.date}` : ''}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">{d.count} {d.count === 1 ? 'estudiante con datos' : 'estudiantes con datos'} pendientes</p>
                  </button>
                  <button onClick={() => goToDraft(d)} className="px-3 py-2 rounded-xl bg-amber-500 text-white text-[10px] font-black uppercase hover:bg-amber-600">Abrir</button>
                  <button onClick={() => discardDraft(d)} className="px-3 py-2 rounded-xl border border-slate-200 text-slate-500 text-[10px] font-black uppercase hover:bg-red-50 hover:text-red-600" title="Descartar borrador">Descartar</button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <BottomNavBar />
    </div>
  );
}

export default function LiveClassPage() {
  return (
    <RoleGuard allowedRoles={["RECTOR", "COORDINADOR", "BIENESTAR", "DOCENTE", "DOCENTE_DIRECTOR"]}>
      <Suspense fallback={
        <div className="flex flex-col min-h-screen bg-surface-container-lowest justify-center items-center">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <p className="mt-4 text-[10px] font-black uppercase tracking-[0.3em] text-primary">Cargando aula...</p>
        </div>
      }>
        <LiveClassPageContent />
      </Suspense>
    </RoleGuard>
  );
}


