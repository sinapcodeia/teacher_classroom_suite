"use client";

import React, { useState, useCallback, useEffect, useMemo } from "react";
import TopAppBar from "@/components/layout/TopAppBar";
import BottomNavBar from "@/components/layout/BottomNavBar";
import RoleGuard from "@/components/shared/RoleGuard";
import { useApp, ScheduleBlock } from "@/context/AppContext";
import { printStudentsByCourse, printStudentsByGrade, printAttendanceSheet, printWeeklySchedule } from "@/lib/printService";
import {
  User, Calendar, Printer, Save, Plus, Trash2, ChevronRight,
  AlertTriangle, Sun, CheckCircle2, Loader2, Database, Trash,
  Download, Upload, X
} from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import DatabaseBackup from "@/components/shared/DatabaseBackup";
import { normalizeGrade, matchStudentCourse } from "@/lib/constants";
import { parseSpreadsheetFileToObjects, SPREADSHEET_ACCEPT } from "@/lib/spreadsheetUtils";
import {
  downloadScheduleTemplate,
  downloadScheduleNoveltiesCSV,
  parseAndValidateScheduleCSV,
  ScheduleValidationIssue,
} from "@/lib/scheduleTemplate";

// ── CONSTANTS ──────────────────────────────────────────────────────────────────
const DAYS = ["LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES"] as const;
type DayType = typeof DAYS[number];

const SLOTS_MANANA = [
  { start: "07:30", end: "08:30" },
  { start: "08:30", end: "09:30" },
  { start: "09:30", end: "10:30" },
  // 10:30–11:00 DESCANSO
  { start: "11:00", end: "11:50" },
  { start: "11:50", end: "12:40" },
  { start: "12:40", end: "13:30" },
];

const BLOCK_COLORS = [
  "bg-blue-100 text-blue-900 border-blue-200",
  "bg-emerald-100 text-emerald-900 border-emerald-200",
  "bg-amber-100 text-amber-900 border-amber-200",
  "bg-purple-100 text-purple-900 border-purple-200",
  "bg-rose-100 text-rose-900 border-rose-200",
  "bg-cyan-100 text-cyan-900 border-cyan-200",
  "bg-lime-100 text-lime-900 border-lime-200",
  "bg-orange-100 text-orange-900 border-orange-200",
];

type Tab = "perfil" | "horario" | "impresion" | "sistema";
type Jornada = "MAÑANA";

function TabBtn({ id, active, label, icon: Icon, onClick }: { id: Tab; active: Tab; label: string; icon: React.ElementType; onClick: (t: Tab) => void }) {
  const isActive = id === active;
  return (
    <button onClick={() => onClick(id)} className={`flex items-center gap-2 px-5 py-3 rounded-2xl text-[11px] font-black uppercase tracking-widest transition-all ${isActive ? "bg-blue-600 text-white shadow-md" : "text-gray-500 hover:bg-gray-100"}`}>
      <Icon size={15} />{label}
    </button>
  );
}

// ── COLLISION CHECKER ──────────────────────────────────────────────────────────
interface CollisionResult {
  hasCollision: boolean;
  conflictWith?: string;
  conflictInfo?: string;
}

async function checkCollision(
  day: DayType,
  startTime: string,
  course: string,
  currentUserId: string
): Promise<CollisionResult> {
  try {
    const usersSnap = await getDocs(collection(db, "users"));
    for (const userDoc of usersSnap.docs) {
      if (userDoc.id === currentUserId) continue;
      const data = userDoc.data();
      const schedule: ScheduleBlock[] = data.weeklySchedule || [];
      const conflict = schedule.find(
        b => b.day === day && b.startTime === startTime && b.course === course
      );
      if (conflict) {
        const teacherName = data.name || data.firstName || "Otro docente";
        return {
          hasCollision: true,
          conflictWith: teacherName,
          conflictInfo: `${conflict.subject} · ${conflict.course}`,
        };
      }
    }
    return { hasCollision: false };
  } catch {
    return { hasCollision: false };
  }
}

// ── SCHEDULE GRID ──────────────────────────────────────────────────────────────
function ScheduleGrid({
  blocks,
  jornada,
  masterData,
  userId,
  onAdd,
  onRemove,
}: {
  blocks: ScheduleBlock[];
  jornada: Jornada;
  masterData: { subjects: string[]; grades: string[]; courses: string[] };
  userId: string;
  onAdd: (block: Omit<ScheduleBlock, "id">) => void;
  onRemove: (id: string) => void;
}) {
  const slots = SLOTS_MANANA; // Only MAÑANA for now (can extend for TARDE)
  const [editing, setEditing] = useState<{ day: DayType; start: string; end: string } | null>(null);
  const [form, setForm] = useState({
    subject: masterData.subjects[0] || "",
    grade: masterData.grades[0] || "",
    course: masterData.courses[0] || "",
  });
  const [checking, setChecking] = useState(false);
  const [collision, setCollision] = useState<CollisionResult | null>(null);

  const blockAt = (day: DayType, start: string) =>
    blocks.find(b => b.day === day && b.startTime === start);

  function openSlot(day: DayType, slot: typeof slots[number]) {
    if (blockAt(day, slot.start)) return;
    setEditing({ day, start: slot.start, end: slot.end });
    setForm({
      subject: masterData.subjects[0] || "",
      grade: masterData.grades[0] || "",
      course: masterData.courses[0] || "",
    });
    setCollision(null);
  }

  async function handleAdd() {
    if (!editing || !form.subject || !form.course) return;
    setChecking(true);
    setCollision(null);

    const result = await checkCollision(editing.day, editing.start, form.course, userId);
    setChecking(false);

    if (result.hasCollision) {
      setCollision(result);
      return;
    }

    const colorIndex = masterData.subjects.indexOf(form.subject);
    const color = BLOCK_COLORS[colorIndex % BLOCK_COLORS.length] || BLOCK_COLORS[0];

    onAdd({
      day: editing.day,
      startTime: editing.start,
      endTime: editing.end,
      subject: form.subject,
      grade: form.grade,
      course: form.course,
      color,
    });
    setEditing(null);
  }

  return (
    <div>
      {/* Jornada badge */}
      <div className="flex items-center gap-2 mb-4">
        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-full">
          <Sun size={12} className="text-amber-500" />
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-700">Jornada {jornada}</span>
        </div>
        <span className="text-[10px] text-gray-400 font-medium">07:30 a.m. – 01:30 p.m.</span>
      </div>

      {/* Grid */}
      <div className="overflow-x-auto rounded-2xl border border-gray-100">
        <table className="w-full border-collapse min-w-[560px] text-xs">
          <thead>
            <tr>
              <th className="p-2 bg-gray-50 text-gray-400 font-black text-[9px] uppercase tracking-widest w-[90px]">Hora</th>
              {DAYS.map(d => <th key={d} className="p-2 bg-gray-50 text-gray-600 font-black text-[9px] uppercase tracking-widest">{d}</th>)}
            </tr>
          </thead>
          <tbody>
            {slots.map(slot => (
              <React.Fragment key={slot.start}>
                {slot.start === "11:00" && (
                  <tr>
                    <td className="p-1.5 text-center text-[9px] font-black text-amber-600 bg-amber-50 border-t border-amber-100">🔴 10:30–11:00</td>
                    {DAYS.map(d => <td key={d} className="p-1.5 bg-amber-50 border-t border-l border-amber-100 text-center text-[9px] font-bold text-amber-500">DESCANSO</td>)}
                  </tr>
                )}
                <tr>
                  <td className="p-1.5 text-center text-[9px] font-bold text-gray-400 bg-gray-50 border-t border-gray-100 whitespace-nowrap">
                    {slot.start}–{slot.end}
                  </td>
                  {DAYS.map(day => {
                    const b = blockAt(day, slot.start);
                    return (
                      <td key={day} className="p-1 border-t border-l border-gray-100">
                        {b ? (
                          <div className={`rounded-xl p-2 text-[10px] font-black flex items-start justify-between border ${b.color}`}>
                            <div>
                              <div>{b.subject}</div>
                              <div className="opacity-60 font-medium text-[9px]">{b.course}</div>
                            </div>
                            <button onClick={() => onRemove(b.id)} className="opacity-50 hover:opacity-100 transition-opacity">
                              <Trash2 size={9} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => openSlot(day, slot)}
                            className="w-full h-10 rounded-xl border-2 border-dashed border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-all flex items-center justify-center text-gray-300 hover:text-blue-400"
                          >
                            <Plus size={14} />
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[10px] text-gray-400 mt-3">{blocks.length} clase(s) configurada(s)</p>

      {/* Modal agregar clase */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(4,12,26,0.7)", backdropFilter: "blur(8px)" }}>
          <div className="bg-white rounded-3xl p-8 w-full max-w-sm shadow-2xl">
            <h4 className="text-sm font-black uppercase mb-1 text-gray-800">Agregar Clase</h4>
            <p className="text-[10px] text-gray-400 mb-6 font-semibold uppercase tracking-widest">{editing.day} · {editing.start} – {editing.end}</p>

            {/* Collision Alert */}
            {collision?.hasCollision && (
              <div className="mb-5 p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3">
                <AlertTriangle size={16} className="text-red-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-[11px] font-black text-red-700 uppercase">⚠ Colisión de Horario Detectada</p>
                  <p className="text-[11px] text-red-600 mt-1">
                    <strong>{collision.conflictWith}</strong> ya tiene asignado el curso <strong>{form.course}</strong> en esta franja.
                  </p>
                  <p className="text-[10px] text-red-400 mt-1">Escoge otro curso o franja horaria.</p>
                </div>
              </div>
            )}

            <div className="space-y-4">
              {/* Materia */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1.5">Materia</label>
                <select
                  value={form.subject}
                  onChange={e => { setForm(f => ({ ...f, subject: e.target.value })); setCollision(null); }}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold focus:outline-none focus:border-blue-400 bg-white"
                >
                  {masterData.subjects.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              {/* Grado */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1.5">Grado</label>
                <select
                  value={form.grade}
                  onChange={e => { setForm(f => ({ ...f, grade: e.target.value })); setCollision(null); }}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold focus:outline-none focus:border-blue-400 bg-white"
                >
                  {masterData.grades.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>

              {/* Curso */}
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-1.5">Grupo / Curso</label>
                <select
                  value={form.course}
                  onChange={e => { setForm(f => ({ ...f, course: e.target.value })); setCollision(null); }}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm font-semibold focus:outline-none focus:border-blue-400 bg-white"
                >
                  {masterData.courses.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div className="flex gap-3 mt-6">
              <button onClick={() => { setEditing(null); setCollision(null); }}
                className="flex-1 py-3 rounded-2xl border border-gray-200 text-[11px] font-black uppercase text-gray-500 hover:bg-gray-50">
                Cancelar
              </button>
              <button
                onClick={handleAdd}
                disabled={!form.subject || !form.course || checking}
                className="flex-1 py-3 rounded-2xl bg-blue-600 text-white text-[11px] font-black uppercase disabled:opacity-40 flex items-center justify-center gap-2"
              >
                {checking ? (
                  <><span className="animate-spin border-2 border-white border-t-transparent rounded-full w-3 h-3" />Validando...</>
                ) : (
                  <><CheckCircle2 size={14} />Agregar</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── MAIN PAGE ──────────────────────────────────────────────────────────────────
export default function ConfiguracionPage() {
  const { user, profile, updateProfile, students, masterData, myStudents, agendaNotes, curriculum, subjects } = useApp();
  const [tab, setTab] = useState<Tab>("perfil");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Estado para carga estandarizada de Horario CSV
  const [scheduleImportPreview, setScheduleImportPreview] = useState<{
    validBlocks: ScheduleBlock[];
    issues: ScheduleValidationIssue[];
    collisions: { block: ScheduleBlock; conflictWith: string }[];
  } | null>(null);
  const [isValidatingScheduleCSV, setIsValidatingScheduleCSV] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isOnboarding = !profile.isProfileComplete || !profile.weeklySchedule || profile.weeklySchedule.length === 0;

  // Perfil
  const [firstName, setFirstName] = useState(profile.firstName || "");
  const [lastName, setLastName] = useState(profile.lastName || "");
  const [phone, setPhone] = useState(profile.phone || "");

  // Horario
  const [blocks, setBlocks] = useState<ScheduleBlock[]>(profile.weeklySchedule || []);
  const [jornada] = useState<Jornada>("MAÑANA");

  // Impresión (Modular: soporta modo un solo docente con/sin horario y modo institución)
  const isDocente = (profile.role === "DOCENTE" || profile.role === "DOCENTE_DIRECTOR") && !profile.isSuperAdmin;
  const isPureDocente = profile.role === "DOCENTE" && !profile.isSuperAdmin;

  const normalizeCourseOption = useCallback((raw: string) => {
    const upper = String(raw || "").trim().toUpperCase();
    const match = upper.match(/[-._]([A-Z0-9]+)$/);
    return match ? match[1] : upper;
  }, []);

  const getCurrentIsoWeek = () => {
    const now = new Date();
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
  };

  const printGradesList = useMemo(() => {
    const fromStudents = [...new Set(students.filter(s => s.isActive !== false).map(s => normalizeGrade(s.grado)))].filter(Boolean);
    if (isDocente) {
      const fromBlocks = blocks.map(b => normalizeGrade(b.grade)).filter(Boolean);
      const fromProfile = (profile.teachingGrades || []).map(g => normalizeGrade(g)).filter(Boolean);
      const fromDirector = profile.directorGrado ? [normalizeGrade(profile.directorGrado)] : [];
      const merged = [...new Set([...fromBlocks, ...fromProfile, ...fromDirector])];
      if (merged.length > 0) return merged.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    const base = fromStudents.length > 0 ? fromStudents : (masterData.grades || []).map(g => normalizeGrade(g));
    return [...new Set(base)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [isDocente, blocks, profile.teachingGrades, profile.directorGrado, masterData.grades, students]);

  const [printGrade, setPrintGrade] = useState("");
  const [printCourse, setPrintCourse] = useState("");
  const [printAttGrade, setPrintAttGrade] = useState("");
  const [printAttCourse, setPrintAttCourse] = useState("");
  const [printSubject, setPrintSubject] = useState("");
  const [printWeek, setPrintWeek] = useState(getCurrentIsoWeek);

  const getCoursesForGrade = useCallback(
    (targetGrade: string) => {
      const normG = normalizeGrade(targetGrade);
      const fromStudents = students
        .filter(s => s.isActive !== false && (!targetGrade || normalizeGrade(s.grado) === normG))
        .map(s => normalizeCourseOption(s.curso))
        .filter(Boolean);

      if (isDocente && blocks.length > 0) {
        const fromBlocks = blocks
          .filter(b => !targetGrade || normalizeGrade(b.grade) === normG)
          .map(b => normalizeCourseOption(b.course))
          .filter(Boolean);
        if (profile.directorCurso && (!targetGrade || normalizeGrade(profile.directorGrado) === normG)) {
          fromBlocks.push(normalizeCourseOption(profile.directorCurso));
        }
        const uniqueBlocks = [...new Set(fromBlocks)].filter(Boolean);
        if (uniqueBlocks.length > 0) {
          return uniqueBlocks.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        }
      }

      const fallback = fromStudents.length > 0
        ? fromStudents
        : (masterData.courses || []).map(c => normalizeCourseOption(c));

      return [...new Set(fallback)].filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    },
    [students, blocks, isDocente, profile.directorCurso, profile.directorGrado, masterData.courses, normalizeCourseOption]
  );

  const printCoursesList = useMemo(() => getCoursesForGrade(printGrade), [getCoursesForGrade, printGrade]);
  const printAttCoursesList = useMemo(() => getCoursesForGrade(printAttGrade), [getCoursesForGrade, printAttGrade]);

  const printSubjectsList = useMemo(() => {
    if (isDocente && blocks.length > 0) {
      const normG = normalizeGrade(printAttGrade);
      const fromSelectedGrade = [...new Set(
        blocks
          .filter(b =>
            (!printAttGrade || normalizeGrade(b.grade) === normG) &&
            (!printAttCourse || printAttCourse === "TODOS" || matchStudentCourse(b.course, printAttCourse, b.grade, printAttGrade))
          )
          .map(b => b.subject)
          .filter(Boolean)
      )];
      if (fromSelectedGrade.length > 0) return fromSelectedGrade;

      const fromBlocks = [...new Set(blocks.map(b => b.subject).filter(Boolean))];
      if (fromBlocks.length > 0) return fromBlocks;
    }
    if (isDocente && profile.teachingSubjectsList && profile.teachingSubjectsList.length > 0) {
      return profile.teachingSubjectsList;
    }
    return masterData.subjects || [];
  }, [isDocente, blocks, profile.teachingSubjectsList, masterData.subjects, printAttGrade, printAttCourse]);

  useEffect(() => {
    if (printGradesList.length > 0 && (!printGrade || !printGradesList.includes(printGrade))) {
      setPrintGrade(printGradesList[0]);
    }
    if (printGradesList.length > 0 && (!printAttGrade || !printGradesList.includes(printAttGrade))) {
      setPrintAttGrade(printGradesList[0]);
    }
  }, [printGradesList, printGrade, printAttGrade]);

  useEffect(() => {
    if (printCoursesList.length > 0 && (!printCourse || !printCoursesList.includes(printCourse))) {
      setPrintCourse(printCoursesList[0]);
    }
  }, [printCoursesList, printCourse]);

  useEffect(() => {
    if (printAttCoursesList.length > 0 && (!printAttCourse || (printAttCourse !== "TODOS" && !printAttCoursesList.includes(printAttCourse)))) {
      setPrintAttCourse(printAttCoursesList[0]);
    }
  }, [printAttCoursesList, printAttCourse]);

  useEffect(() => {
    if (printSubjectsList.length > 0 && (!printSubject || !printSubjectsList.includes(printSubject))) {
      setPrintSubject(printSubjectsList[0]);
    }
  }, [printSubjectsList, printSubject]);

  const teacherName = `${firstName} ${lastName}`.trim() || profile.name;

  const addBlock = useCallback((block: Omit<ScheduleBlock, "id">) => {
    setBlocks(prev => [...prev, { id: `b-${Date.now()}`, ...block }]);
  }, []);

  const removeBlock = useCallback((id: string) => {
    setBlocks(prev => prev.filter(b => b.id !== id));
  }, []);

  const handleScheduleCSVUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (e.target) e.target.value = "";
    setIsValidatingScheduleCSV(true);

    try {
      const rows = await parseSpreadsheetFileToObjects(file);
      const parsed = parseAndValidateScheduleCSV(rows, masterData.subjects);
      const collisions: { block: ScheduleBlock; conflictWith: string }[] = [];

      for (const blk of parsed.validBlocks) {
        const check = await checkCollision(blk.day, blk.startTime, blk.course, user?.uid || "");
        if (check.hasCollision && check.conflictWith) {
          collisions.push({ block: blk, conflictWith: check.conflictWith });
        }
      }

      setScheduleImportPreview({
        validBlocks: parsed.validBlocks,
        issues: parsed.issues,
        collisions,
      });
    } catch (err) {
      console.error("Error leyendo horario Excel/CSV:", err);
      alert("No se pudo leer el archivo de horario. Sube un archivo Excel (.xlsx) o CSV válido.");
    } finally {
      setIsValidatingScheduleCSV(false);
    }
  };

  if (!mounted) return (
    <div className="min-h-screen bg-surface-container-lowest flex items-center justify-center">
      <Loader2 className="w-12 h-12 text-primary animate-spin" />
    </div>
  );

  async function save() {
    setSaving(true);
    const teachingGrades    = [...new Set(blocks.map(b => normalizeGrade(b.grade)))];
    const teachingCourses   = [...new Set(blocks.map(b => {
      if (!b.course) return normalizeGrade(b.grade || "");
      if (b.course.includes("-")) return b.course;
      const cleanG = normalizeGrade(b.grade || "").replace("°", "").trim();
      return cleanG ? (cleanG + "-" + b.course) : b.course;
    }))].filter(Boolean);
    const teachingSubjectsList = [...new Set(blocks.map(b => (b.subject || "").toUpperCase()))];
    await updateProfile({
      firstName, lastName, phone,
      teachingGrades, teachingCourses, teachingSubjectsList,
      weeklySchedule: blocks,
      isProfileComplete: firstName.trim().length > 0 && lastName.trim().length > 0 && blocks.length > 0,
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  const handleClearStorage = () => {
    if (confirm("¿Estás seguro de que deseas vaciar la caché local? Esto cerrará tu sesión temporalmente para recargar los datos frescos.")) {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function(registrations) {
          for(const registration of registrations) {
            registration.unregister();
          }
        });
      }
      localStorage.clear();
      sessionStorage.clear();
      window.location.href = '/';
    }
  };

  return (
    <RoleGuard>
      <div className="flex flex-col min-h-screen" style={{ background: "#f8faff" }}>
        <TopAppBar />
        <main className="pt-20 pb-32 px-4 md:px-8 max-w-5xl mx-auto w-full">

          {/* Header + Onboarding Banner */}
          <div className="mt-8 mb-8">
            <h1 className="text-2xl font-black uppercase tracking-tighter italic text-gray-900">Mi Configuración</h1>
            <p className="text-xs text-gray-400 mt-1">Perfil docente · Horario · Impresión</p>
          </div>

          {/* ⚠️ Banner obligatorio de configuración */}
          {isOnboarding && (
            <div className="mb-6 p-5 rounded-2xl border-2 border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shrink-0">
                <Calendar size={18} className="text-white" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-black text-blue-800 uppercase tracking-wide">¡Configura tu horario para continuar!</p>
                <p className="text-xs text-blue-600 mt-1 leading-relaxed">
                  Antes de acceder al sistema, debes completar tu perfil y registrar al menos una clase en tu malla horaria.
                  Los datos se toman del catálogo institucional — sin texto libre.
                </p>
              </div>
              <button onClick={() => setTab("horario")}
                className="shrink-0 px-4 py-2 bg-blue-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-700 transition-colors flex items-center gap-1.5">
                Ir a Horario <ChevronRight size={12} />
              </button>
            </div>
          )}

          {/* Tabs */}
          <div className="flex flex-wrap gap-2 mb-6 p-1.5 bg-white rounded-2xl border border-gray-100 shadow-sm w-fit">
            <TabBtn id="perfil"    active={tab} label="Perfil"     icon={User}     onClick={setTab} />
            {!profile.isSuperAdmin && <TabBtn id="horario"  active={tab} label="Horario"   icon={Calendar} onClick={setTab} />}
            <TabBtn id="impresion" active={tab} label="Impresión"  icon={Printer}  onClick={setTab} />
            <TabBtn id="sistema"   active={tab} label="Sistema"    icon={Database} onClick={setTab} />
          </div>

          <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-sm">

            {/* ── PERFIL ── */}
            {tab === "perfil" && (
              <div className="space-y-5 max-w-xl">
                <h2 className="text-sm font-black uppercase tracking-widest text-gray-700 mb-6">Datos Personales</h2>
                {[
                  { label: "Primer Nombre", val: firstName, set: setFirstName, ph: "ANTONIO" },
                  { label: "Apellidos",     val: lastName,  set: setLastName,  ph: "RODRÍGUEZ BURGOS" },
                  { label: "Celular",       val: phone,     set: setPhone,     ph: "+57 300 000 0000" },
                ].map(f => (
                  <div key={f.label}>
                    <label className="text-[10px] font-black uppercase tracking-widest text-gray-400 block mb-2">{f.label}</label>
                    <input
                      value={f.val}
                      onChange={e => f.set(e.target.value)}
                      placeholder={f.ph}
                      className="w-full border border-gray-200 rounded-2xl px-5 py-4 font-semibold text-sm focus:outline-none focus:border-blue-400 uppercase"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* ── HORARIO ── */}
            {tab === "horario" && !profile.isSuperAdmin && (
              <div>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-sm font-black uppercase tracking-widest text-gray-700">Malla Horaria Semanal</h2>
                    <div className="flex items-center gap-2 mt-1">
                      <Sun size={14} className="text-amber-500" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-gray-500">IETABA · 7:30 – 13:30 (Descanso 10:30 – 11:00)</span>
                    </div>
                  </div>

                  {/* Barra de Formatos Estandarizados de Horario CSV */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadScheduleTemplate("example")}
                      title="Descargar formato estandarizado con bloques de ejemplo"
                      className="flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-emerald-100 transition-all"
                    >
                      <Download size={14} /> Formato Ejemplo
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadScheduleTemplate("blank")}
                      title="Descargar malla semanal en blanco con todas las franjas listas para llenar"
                      className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all"
                    >
                      <Download size={14} /> Formato en Blanco
                    </button>
                    {blocks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => downloadScheduleTemplate("current", blocks)}
                        title="Exportar mi horario configurado a Excel (.xlsx)"
                        className="flex items-center gap-1.5 px-3.5 py-2.5 bg-white text-blue-700 border border-blue-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-50 transition-all"
                      >
                        <Download size={14} /> Exportar Actual
                      </button>
                    )}
                    <label className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-700 transition-all cursor-pointer shadow-md">
                      {isValidatingScheduleCSV ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                      <span>Subir Horario Excel</span>
                      <input
                        type="file"
                        accept={SPREADSHEET_ACCEPT}
                        className="hidden"
                        onChange={handleScheduleCSVUpload}
                      />
                    </label>
                  </div>
                </div>

                <ScheduleGrid
                  blocks={blocks}
                  jornada={jornada}
                  masterData={masterData}
                  userId={user?.uid || ""}
                  onAdd={addBlock}
                  onRemove={removeBlock}
                />

                {/* Modal de Validación y Vista Previa de Horario CSV */}
                {scheduleImportPreview && (
                  <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md">
                    <div className="bg-white rounded-3xl max-w-2xl w-full p-6 md:p-8 shadow-2xl space-y-5 max-h-[90vh] flex flex-col border border-slate-100">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-4 shrink-0">
                        <div>
                          <span className="text-[9px] font-black uppercase tracking-widest bg-blue-50 text-blue-600 px-2.5 py-1 rounded-full">
                            Formato Estandarizado de Horario
                          </span>
                          <h3 className="text-xl font-black uppercase italic text-slate-900 mt-1">
                            Validación de Malla Horaria Excel
                          </h3>
                        </div>
                        <button
                          onClick={() => setScheduleImportPreview(null)}
                          className="w-9 h-9 rounded-full bg-slate-100 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center"
                        >
                          <X size={18} />
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto space-y-4 pr-1 min-h-0">
                        <div className="grid grid-cols-3 gap-3">
                          <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl text-center">
                            <span className="text-[9px] font-black uppercase text-blue-700 block">Clases Válidas</span>
                            <span className="text-lg font-black text-blue-950">{scheduleImportPreview.validBlocks.length}</span>
                          </div>
                          <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-center">
                            <span className="text-[9px] font-black uppercase text-amber-700 block">Observaciones Archivo</span>
                            <span className="text-lg font-black text-amber-950">{scheduleImportPreview.issues.length}</span>
                          </div>
                          <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-center">
                            <span className="text-[9px] font-black uppercase text-rose-700 block">Choques Salón</span>
                            <span className="text-lg font-black text-rose-950">{scheduleImportPreview.collisions.length}</span>
                          </div>
                        </div>

                        {(scheduleImportPreview.issues.length > 0 || scheduleImportPreview.collisions.length > 0) && (
                          <div className="p-4 bg-rose-50 border-2 border-rose-300 rounded-2xl text-xs text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <span className="inline-block text-[9px] font-black uppercase tracking-widest bg-rose-600 text-white px-2.5 py-0.5 rounded-full mb-1">
                                Regla de Gobernanza Institucional · Carga Bloqueada
                              </span>
                              <p className="font-black uppercase text-xs text-rose-900">
                                No se cargará ningún bloque horario hasta corregir las novedades o choques reportados.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                downloadScheduleNoveltiesCSV(
                                  scheduleImportPreview.issues,
                                  scheduleImportPreview.collisions
                                )
                              }
                              className="shrink-0 flex items-center gap-1.5 px-3.5 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all"
                            >
                              <Download size={13} /> Descargar Novedades Excel
                            </button>
                          </div>
                        )}

                        {scheduleImportPreview.collisions.length > 0 && (
                          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-900 space-y-1">
                            <p className="font-black uppercase text-[10px] tracking-wider">
                              ⚠ Choques detectados con otros docentes:
                            </p>
                            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                              {scheduleImportPreview.collisions.map((c, idx) => (
                                <li key={idx}>
                                  <strong>{c.block.day} ({c.block.startTime})</strong> · Curso <strong>{c.block.course}</strong> ya asignado a <strong>{c.conflictWith}</strong>.
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {scheduleImportPreview.issues.length > 0 && (
                          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-900 space-y-1">
                            <p className="font-black uppercase text-[10px] tracking-wider">
                              ✕ Novedades encontradas en el archivo Excel/CSV:
                            </p>
                            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                              {scheduleImportPreview.issues.map((iss, idx) => (
                                <li key={idx}>
                                  <strong>Fila #{iss.rowNumber}</strong> ({iss.day} {iss.slot} · Campo <code>{iss.field}</code>): {iss.message}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {scheduleImportPreview.validBlocks.length > 0 && scheduleImportPreview.issues.length === 0 && scheduleImportPreview.collisions.length === 0 ? (
                          <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-56 overflow-y-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead className="bg-slate-100 font-black uppercase text-[10px] text-slate-600 sticky top-0">
                                <tr>
                                  <th className="p-2.5">Día</th>
                                  <th className="p-2.5">Franja</th>
                                  <th className="p-2.5">Asignatura</th>
                                  <th className="p-2.5 text-center">Grado / Curso</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {scheduleImportPreview.validBlocks.map((b, idx) => (
                                  <tr key={idx} className="hover:bg-slate-50">
                                    <td className="p-2.5 font-black text-slate-800">{b.day}</td>
                                    <td className="p-2.5 font-mono text-slate-600">{b.startTime} – {b.endTime}</td>
                                    <td className="p-2.5 font-bold text-blue-700">{b.subject}</td>
                                    <td className="p-2.5 text-center font-bold text-slate-700">{b.grade} · {b.course}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : scheduleImportPreview.issues.length === 0 && scheduleImportPreview.collisions.length === 0 ? (
                          <div className="py-8 text-center text-xs font-bold uppercase text-slate-400">
                            No se encontraron bloques de clase válidos en el archivo.
                          </div>
                        ) : null}
                      </div>

                      <div className="flex justify-end gap-3 pt-4 border-t border-slate-100 shrink-0">
                        <button
                          type="button"
                          onClick={() => setScheduleImportPreview(null)}
                          className="px-5 py-3 rounded-xl border border-slate-200 text-slate-600 text-[10px] font-black uppercase tracking-widest hover:bg-slate-50"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={
                            scheduleImportPreview.validBlocks.length === 0 ||
                            scheduleImportPreview.issues.length > 0 ||
                            scheduleImportPreview.collisions.length > 0
                          }
                          onClick={() => {
                            if (
                              scheduleImportPreview.issues.length > 0 ||
                              scheduleImportPreview.collisions.length > 0
                            ) {
                              return;
                            }
                            setBlocks(scheduleImportPreview.validBlocks);
                            setScheduleImportPreview(null);
                          }}
                          className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black uppercase tracking-widest disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-blue-600/20"
                        >
                          {scheduleImportPreview.issues.length > 0 || scheduleImportPreview.collisions.length > 0
                            ? "Bloqueado hasta Corregir Novedades"
                            : `Cargar en Malla (${scheduleImportPreview.validBlocks.length} clases)`}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── IMPRESIÓN ── */}
            {tab === "impresion" && (
              <div className="space-y-6">
                <h2 className="text-sm font-black uppercase tracking-widest text-gray-700">Imprimir Listados</h2>

                {isDocente && printCoursesList.length === 0 && (
                  <div className="p-5 rounded-2xl border border-amber-200 bg-amber-50/50 text-amber-850 flex items-start gap-3">
                    <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-black uppercase tracking-wider text-amber-900">Malla Horaria Requerida</p>
                      <p className="text-xs text-amber-700 mt-1 leading-relaxed">
                        Debes configurar tu horario en la pestaña <strong>&quot;Horario&quot;</strong> para registrar tus cursos asignados antes de poder generar o imprimir planillas académicas.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Por Curso */}
                  <div className="p-6 rounded-2xl border border-gray-100 bg-gray-50">
                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3">Listado por Grado y Curso</p>
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <select value={printGrade} onChange={e => setPrintGrade(e.target.value)} disabled={printGradesList.length === 0} className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold focus:outline-none bg-white disabled:opacity-50">
                        {printGradesList.map(g => <option key={g} value={g}>Grado {g}</option>)}
                      </select>
                      <select value={printCourse} onChange={e => setPrintCourse(e.target.value)} disabled={printCoursesList.length === 0} className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold focus:outline-none bg-white disabled:opacity-50">
                        {printCoursesList.map(c => <option key={c} value={c}>Curso {c}</option>)}
                      </select>
                    </div>
                    <button 
                      onClick={() => printStudentsByCourse(students as Parameters<typeof printStudentsByCourse>[0], printCourse, teacherName, printGrade)}
                      disabled={printCoursesList.length === 0 || printGradesList.length === 0}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-blue-600 text-white rounded-xl text-[11px] font-black uppercase disabled:opacity-40 disabled:pointer-events-none transition-all">
                      <Printer size={14} /> Imprimir
                    </button>
                  </div>
                  {/* Por Grado - Administradores y Directores de Grupo */}
                  {!isPureDocente && (
                    <div className="p-6 rounded-2xl border border-gray-100 bg-gray-50">
                      <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3">Listado por Grado</p>
                      <select value={printGrade} onChange={e => setPrintGrade(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm mb-3 font-semibold focus:outline-none bg-white">
                        {printGradesList.map(g => <option key={g}>{g}</option>)}
                      </select>
                      <button onClick={() => printStudentsByGrade(students as Parameters<typeof printStudentsByGrade>[0], printGrade, teacherName)}
                        className="w-full flex items-center justify-center gap-2 py-3 bg-purple-600 text-white rounded-xl text-[11px] font-black uppercase">
                        <Printer size={14} /> Imprimir
                      </button>
                    </div>
                  )}
                  {/* Planilla Asistencia Semanal */}
                  <div className="p-6 rounded-2xl border border-gray-100 bg-gray-50">
                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3">Planilla Semanal de Asistencia (Lun – Vie)</p>
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      <select value={printAttGrade} onChange={e => setPrintAttGrade(e.target.value)} disabled={printGradesList.length === 0} className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold focus:outline-none bg-white disabled:opacity-50" aria-label="Grado para planilla de asistencia">
                        {printGradesList.map(g => <option key={g} value={g}>Grado {g}</option>)}
                      </select>
                      <select value={printAttCourse} onChange={e => setPrintAttCourse(e.target.value)} disabled={printAttCoursesList.length === 0} className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold focus:outline-none bg-white disabled:opacity-50" aria-label="Curso para planilla de asistencia">
                        {printAttCoursesList.map(c => <option key={c} value={c}>Curso {c}</option>)}
                        {printAttCoursesList.length > 1 && <option value="TODOS">Todos los cursos</option>}
                      </select>
                    </div>
                    <select value={printSubject} onChange={e => setPrintSubject(e.target.value)} disabled={printSubjectsList.length === 0} className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm mb-2 font-semibold focus:outline-none bg-white disabled:opacity-50" aria-label="Materia para planilla de asistencia">
                      {printSubjectsList.map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <div className="mb-3">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">Semana a imprimir</label>
                      <input
                        type="week"
                        value={printWeek}
                        onChange={e => setPrintWeek(e.target.value)}
                        className="w-full border border-gray-200 rounded-xl px-4 py-2 text-sm font-semibold focus:outline-none bg-white"
                      />
                    </div>
                    <button 
                      onClick={() => printAttendanceSheet(students as Parameters<typeof printAttendanceSheet>[0], printAttCourse, teacherName, printSubject, printWeek, printAttGrade)}
                      disabled={printAttCoursesList.length === 0 || printSubjectsList.length === 0 || printGradesList.length === 0}
                      className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-600 text-white rounded-xl text-[11px] font-black uppercase disabled:opacity-40 disabled:pointer-events-none transition-all">
                      <Printer size={14} /> Imprimir Planilla Semanal
                    </button>
                  </div>
                  {/* Mi Horario Semanal */}
                  {!profile.isSuperAdmin && (
                    <div className="p-6 rounded-2xl border border-gray-100 bg-gray-50">
                      <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-3">Mi Horario Semanal</p>
                      <p className="text-xs text-gray-400 mb-4">{blocks.length} clases configuradas en el horario actual.</p>
                      <button onClick={() => printWeeklySchedule(blocks, teacherName)}
                        className="w-full flex items-center justify-center gap-2 py-3 bg-amber-600 text-white rounded-xl text-[11px] font-black uppercase">
                        <Printer size={14} /> Imprimir Horario
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── SISTEMA Y BACKUP ── */}
            {tab === "sistema" && (
              <div className="animate-in fade-in zoom-in-95 duration-300">
                <div className="mb-8 border-b border-gray-100 pb-4">
                  <h2 className="text-xl font-black uppercase tracking-tighter text-gray-900 flex items-center gap-2">
                    <Database className="text-rose-500" /> Sistema
                  </h2>
                  <p className="text-xs text-gray-400 mt-1">Gestión de Memoria y Respaldo Local</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Backup */}
                  <div className="p-6 rounded-3xl border border-gray-100 bg-gray-50 flex flex-col justify-between">
                    <div>
                      <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mb-4">
                        <Save size={24} />
                      </div>
                      <h3 className="text-sm font-black uppercase tracking-widest text-gray-900 mb-2">Copia de Seguridad (Backup)</h3>
                      <p className="text-xs text-gray-500 leading-relaxed mb-6">
                        Descarga toda la base de datos de tus estudiantes, notas, currículo, bitácora y configuración a tu dispositivo en formato JSON seguro.
                      </p>
                    </div>
                    <DatabaseBackup backupData={{ profile, students: myStudents, agendaNotes, curriculum, subjects, masterData }} />
                  </div>

                  {/* Limpieza */}
                  <div className="p-6 rounded-3xl border border-rose-100 bg-rose-50/30 flex flex-col justify-between">
                    <div>
                      <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mb-4">
                        <Trash size={24} />
                      </div>
                      <h3 className="text-sm font-black uppercase tracking-widest text-rose-900 mb-2">Limpieza de Memoria Local</h3>
                      <p className="text-xs text-rose-700/70 leading-relaxed mb-6">
                        Si experimentas errores de carga o problemas de sincronización en esta máquina, puedes forzar el borrado de la caché local.
                      </p>
                    </div>
                    <button 
                      onClick={handleClearStorage}
                      className="flex items-center justify-center gap-2 bg-white border-2 border-rose-200 hover:bg-rose-50 text-rose-700 px-5 py-3 rounded-xl font-bold shadow-sm transition-all"
                    >
                      <Trash2 className="w-4 h-4" /> Vaciar Caché Local
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Save button */}
            {tab !== "impresion" && (
              <div className="mt-8 pt-6 border-t border-gray-100 flex justify-end">
                <button
                  onClick={save}
                  disabled={saving}
                  className="flex items-center gap-2 px-8 py-4 rounded-2xl text-[11px] font-black uppercase tracking-widest transition-all disabled:opacity-60"
                  style={{ background: saved ? "#10b981" : "#1a56db", color: "#fff", boxShadow: "0 8px 24px rgba(26,86,219,0.25)" }}
                >
                  {saving ? "Guardando..." : saved ? <><CheckCircle2 size={15} /> Guardado</> : <><Save size={15} /> Guardar Cambios</>}
                  {!saving && !saved && <ChevronRight size={15} />}
                </button>
              </div>
            )}
          </div>
        </main>
        <BottomNavBar />
      </div>
    </RoleGuard>
  );
}
