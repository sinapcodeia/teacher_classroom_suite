"use client";
import { normalizeGrade, parseFlexibleFloat, matchStudentCourse } from "@/lib/constants";

import { useState, useMemo, useEffect } from "react";
import { 
  CheckCircle, XCircle, Clock, Save, Filter, 
  GraduationCap, Cake, MessageSquare, Star, AlertTriangle, BellRing, AlertCircle, Lock
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { isActivePeriodLocked } from "@/lib/periodLock";
import StudentProfileModal from "@/components/shared/StudentProfileModal";
import PeriodLockedModal from "@/components/shared/PeriodLockedModal";

interface AttendanceListProps {
  subjectId: string;
  grade: string;
  course: string;
  onSelectCourse?: (grade: string, course: string) => void;
  onRequestUnlockView?: () => void;
}

export default function AttendanceList({ subjectId, grade, course, onSelectCourse, onRequestUnlockView }: AttendanceListProps) {
  const { myStudents, subjects, addGrade, saveDailyAttendance, addAgendaNote, agendaNotes, updateAgendaNote, masterData } = useApp();
  const isClassLocked = isActivePeriodLocked(masterData);
  const [showLockedModal, setShowLockedModal] = useState(false);
  const [isAlreadySaved, setIsAlreadySaved] = useState(false);
  const [existingNoteId, setExistingNoteId] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [attendance, setAttendance] = useState<Record<string, 'present' | 'absent' | 'late'>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showEndClassModal, setShowEndClassModal] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [showIdleWarning, setShowIdleWarning] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [endClassNote, setEndClassNote] = useState("");
  const [endClassType, setEndClassType] = useState<"TASK" | "NO_CLASS" | "GENERAL">("GENERAL");
  const [participationModal, setParticipationModal] = useState<{ studentId: string, name: string } | null>(null);
  const [partTitle, setPartTitle] = useState("Participación en Clase");
  const [partScore, setPartScore] = useState("5.0");
  const filteredStudents = useMemo(() => {
    return myStudents.filter(s => {
      if (s.isActive === false) return false;
      const matchGrado = grade === "TODOS" || normalizeGrade(s.grado) === normalizeGrade(grade);
      const matchCurso = matchStudentCourse(s.curso, course, s.grado, grade);
      return matchGrado && matchCurso;
    }).sort((a, b) => {
      const nameA = `${a.primerApellido || ""} ${a.segundoApellido || ""} ${a.primerNombre || ""} ${a.segundoNombre || ""}`.trim().toUpperCase();
      const nameB = `${b.primerApellido || ""} ${b.segundoApellido || ""} ${b.primerNombre || ""} ${b.segundoNombre || ""}`.trim().toUpperCase();
      return nameA.localeCompare(nameB);
    });
  }, [myStudents, grade, course]);

  const [isDraftRecovered, setIsDraftRecovered] = useState(false);

  const draftKey = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return `draft_attendance_${todayStr}_${subjectId}_${grade}_${course}`;
  }, [subjectId, grade, course]);

  const saveDraftLocally = (newAtt: Record<string, 'present' | 'absent' | 'late'>) => {
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        attendance: newAtt,
        updatedAt: new Date().toISOString()
      }));
    } catch (_) {}
  };

  const discardDraft = () => {
    try { localStorage.removeItem(draftKey); } catch (_) {}
    setIsDraftRecovered(false);
    setHasUnsavedChanges(false);
    const todayStr = new Date().toISOString().slice(0, 10);
    const loadedAttendance: Record<string, 'present' | 'absent' | 'late'> = {};
    filteredStudents.forEach(s => {
      const status = s.attendanceRecord?.[todayStr];
      if (status) loadedAttendance[s.id] = status as any;
    });
    setAttendance(loadedAttendance);
  };

  const playAlertSound = () => {
    try {
      const AudioContextClass = (window.AudioContext || (window as any).webkitAudioContext);
      if (!AudioContextClass) return;
      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.5);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 1);
      setTimeout(() => ctx.close(), 1500);
    } catch {
      console.warn("Audio no soportado o bloqueado por el navegador");
    }
  };

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    let timeout: NodeJS.Timeout;
    if (hasUnsavedChanges) {
      timeout = setTimeout(() => {
        setShowIdleWarning(true);
        playAlertSound();
      }, 120000); 
    }
    return () => clearTimeout(timeout);
  }, [hasUnsavedChanges, attendance]);

  const studentAttendanceKey = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return filteredStudents.map(s => `${s.id}:${s.attendanceRecord?.[todayStr] || ''}`).join(',');
  }, [filteredStudents]);

  // Efecto único para sincronizar sesión y asistencia
  useEffect(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const subjectName = subjects.find(s => s.id === subjectId)?.name || "";
    
    // 1. Verificar si hay una nota de agenda para esta clase hoy
    const existingNote = agendaNotes.find(n => 
      n.date === todayStr && 
      n.course === course && 
      n.subject === subjectName
    );

    if (existingNote) {
      setIsAlreadySaved(true);
      setExistingNoteId(existingNote.id);
      setEndClassNote(existingNote.content || "");
      setEndClassType(existingNote.type as any || "GENERAL");
    } else {
      setIsAlreadySaved(false);
      setExistingNoteId(null);
    }

    // 2. Cargar asistencia: priorizar BORRADOR LOCAL si existe
    try {
      const savedDraft = localStorage.getItem(draftKey);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed.attendance && Object.keys(parsed.attendance).length > 0) {
          setAttendance(parsed.attendance);
          setHasUnsavedChanges(true);
          setIsDraftRecovered(true);
          return;
        }
      }
    } catch (_) {}

    // Si no hay borrador, cargar de los registros oficiales
    setIsDraftRecovered(false);
    setHasUnsavedChanges(false);
    const loadedAttendance: Record<string, 'present' | 'absent' | 'late'> = {};
    let hasData = false;

    filteredStudents.forEach(s => {
      const status = s.attendanceRecord?.[todayStr];
      if (status) {
        loadedAttendance[s.id] = status as any;
        hasData = true;
      }
    });

    if (hasData) {
      setAttendance(loadedAttendance);
    } else {
      setAttendance({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Se sincroniza mediante studentAttendanceKey para evitar reinicios si filteredStudents cambia por campos distintos a asistencia
  }, [subjectId, course, studentAttendanceKey, agendaNotes, subjects, draftKey]);

  const handleStatusChange = (studentId: string, status: 'present' | 'absent' | 'late') => {
    if (isClassLocked) {
      setShowLockedModal(true);
      return;
    }
    setAttendance(prev => {
      const next = { ...prev, [studentId]: status };
      saveDraftLocally(next);
      return next;
    });
    setHasUnsavedChanges(true);
    setShowIdleWarning(false);
  };

  const sendWA = (student: any, type: 'absent' | 'birthday' | 'excellence') => {
    const phone = student.acudienteTelefono || "";
    if (!phone) return alert("Sin teléfono registrado.");
    
    let message = "";
    const subjectName = subjects.find(s => s.id === subjectId)?.name || "clase";

    if (type === 'absent') {
      message = `Hola, informamos desde IETABA que el estudiante ${student.primerNombre} ${student.primerApellido} no asistió hoy a la clase de ${subjectName}. Favor confirmar motivo.`;
    } else if (type === 'birthday') {
      message = `¡Hola! IETABA desea un feliz cumpleaños a ${student.primerNombre} ${student.primerApellido}. ¡Que tenga un día maravilloso! 🎂🎉`;
    } else if (type === 'excellence') {
      message = `¡Felicitaciones! IETABA reconoce la EXCELENCIA ACADÉMICA de ${student.primerNombre} ${student.primerApellido} por su excelente desempeño. ¡Sigan así! ⭐👏`;
    }

    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      {grade === "TODOS" || course === "TODOS" ? (
        <div className="bg-white border border-outline-variant rounded-[3rem] p-8 md:p-14 flex flex-col items-center justify-center text-center shadow-2xl space-y-6">
          <div className="w-20 h-20 bg-primary/10 text-primary rounded-[2rem] flex items-center justify-center">
            <Filter size={40} />
          </div>
          <div>
            <h3 className="text-xl font-black uppercase tracking-tighter italic text-on-surface mb-2">
              Selecciona un Curso para Iniciar
            </h3>
            <p className="text-[11px] font-bold text-on-surface-variant max-w-md mx-auto uppercase tracking-widest leading-relaxed">
              Toca cualquiera de tus cursos asignados aquí abajo (o en los filtros superiores) para abrir la asistencia y el calificador en vivo 360°:
            </p>
          </div>

          {/* Botones interactivos 360° de todos los cursos disponibles del docente */}
          <div className="flex flex-wrap items-center justify-center gap-3 max-w-2xl">
            {Array.from(
              new Map(
                myStudents
                  .filter(s => s.isActive !== false && (grade === "TODOS" || normalizeGrade(s.grado) === normalizeGrade(grade)))
                  .map(s => {
                    const g = normalizeGrade(s.grado);
                    const c = s.curso;
                    return [`${g}|${c}`, { grade: g, course: c }];
                  })
              ).values()
            )
              .sort((a, b) => a.grade.localeCompare(b.grade, undefined, { numeric: true }) || a.course.localeCompare(b.course))
              .map(pair => {
                const count = myStudents.filter(
                  s => s.isActive !== false && normalizeGrade(s.grado) === pair.grade && s.curso === pair.course
                ).length;
                return (
                  <button
                    key={`${pair.grade}-${pair.course}`}
                    type="button"
                    onClick={() => onSelectCourse && onSelectCourse(pair.grade, pair.course)}
                    className="px-5 py-3.5 rounded-2xl bg-surface-container-low hover:bg-primary hover:text-white border-2 border-outline-variant hover:border-primary text-on-surface font-black text-xs uppercase tracking-wider transition-all shadow-sm hover:shadow-xl hover:-translate-y-0.5 flex items-center gap-2.5 cursor-pointer group"
                  >
                    <GraduationCap size={16} className="text-primary group-hover:text-white transition-colors" />
                    <span>Grado {pair.grade}° · Curso {pair.course}</span>
                    <span className="px-2 py-0.5 rounded-full text-[9px] bg-primary/10 text-primary group-hover:bg-white/20 group-hover:text-white">
                      {count} est.
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      ) : (
      <>
        <div className="bg-white border border-outline-variant rounded-[3rem] overflow-hidden shadow-2xl no-print">
        <div className="bg-surface-container-low px-4 md:px-8 py-4 md:py-5 border-b border-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-4">
           <h3 className="text-[10px] md:text-[11px] font-black uppercase tracking-[0.2em] md:tracking-[0.3em] text-on-surface-variant text-center md:text-left">Panel de Control de Aula</h3>
           <div className="flex flex-row flex-wrap items-center justify-center gap-2 md:gap-3">
             <button disabled={isClassLocked} onClick={() => { if (isClassLocked) { setShowLockedModal(true); return; } const u = {...attendance}; filteredStudents.forEach(s => u[s.id] = 'present'); setAttendance(u); saveDraftLocally(u); setHasUnsavedChanges(true); }} className="flex-1 md:flex-none justify-center px-3 md:px-6 py-3 bg-secondary/10 text-secondary rounded-xl md:rounded-2xl font-black text-[9px] md:text-[10px] uppercase tracking-widest hover:bg-secondary hover:text-white transition-all flex items-center gap-2 disabled:opacity-40 disabled:pointer-events-none"><CheckCircle size={14} /> Todos Presentes</button>
             <button onClick={() => { if (isClassLocked) { setShowLockedModal(true); return; } setShowEndClassModal(true); }} className={`flex-1 md:flex-none justify-center px-3 md:px-8 py-3 text-white rounded-xl md:rounded-2xl font-black text-[9px] md:text-[10px] uppercase tracking-widest shadow-xl transition-all flex items-center gap-2 ${isClassLocked ? "bg-amber-500 hover:bg-amber-600" : "bg-primary hover:scale-105"}`}>{isClassLocked ? <Lock size={14} /> : <Save size={14} />} {isClassLocked ? "Desbloquear Período" : isAlreadySaved ? "Actualizar" : "Finalizar"}</button>
           </div>
        </div>

        {isDraftRecovered && (
          <div className="bg-gradient-to-r from-amber-500 to-orange-500 text-white px-8 py-3 flex flex-col md:flex-row items-center justify-between gap-3 shadow-lg animate-in fade-in">
            <div className="flex items-center gap-3">
              <AlertCircle size={20} className="shrink-0 animate-pulse" />
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider">Borrador de Asistencia Restaurado</p>
                <p className="text-[9px] font-bold opacity-90 uppercase">Tienes marcas de asistencia no guardadas previamente en esta clase. Se han recuperado tus datos.</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={discardDraft} className="px-3 py-1.5 bg-black/20 hover:bg-black/30 text-white rounded-xl text-[9px] font-black uppercase tracking-wider transition-all">
                Descartar Borrador
              </button>
              <button onClick={() => setShowEndClassModal(true)} className="px-4 py-1.5 bg-white text-orange-600 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all shadow-md">
                Guardar Asistencia
              </button>
            </div>
          </div>
        )}

        {isAlreadySaved && !isDraftRecovered && (
          <div className="bg-amber-50 border-b border-amber-100 px-8 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center">
                <AlertCircle size={16} />
              </div>
              <div>
                <p className="text-[10px] font-black text-amber-900 uppercase">Clase ya registrada</p>
                <p className="text-[9px] font-bold text-amber-700 uppercase">Puedes modificar los datos y guardar los cambios nuevamente.</p>
              </div>
            </div>
            <span className="text-[8px] font-black bg-amber-200/50 text-amber-800 px-2 py-1 rounded-md uppercase">Modo Edición</span>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-surface-container text-on-surface-variant text-[10px] font-black uppercase tracking-[0.2em] border-b border-outline-variant/30 text-center">
                <th className="px-8 py-5 text-left">Estudiante</th>
                <th className="px-8 py-5">Grado/Curso</th>
                <th className="px-8 py-5">Asistencia</th>
                <th className="px-8 py-5">Alertas Institucionales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/30">
              {filteredStudents.map((student) => {
                const status = attendance[student.id];
                const isBday = student.fechaNacimiento?.slice(5, 10) === new Date().toISOString().slice(5, 10);
                const isStar = student.avgGrade >= 4.5;
                
                // Cálculo de inasistencia recurrente
                const totalAbsences = student.attendanceRecord 
                  ? Object.values(student.attendanceRecord).filter(v => v === 'absent').length 
                  : 0;
                const isAtRisk = totalAbsences >= 3;
                
                // Alerta de rendimiento
                const isFailing = student.avgGrade > 0 && student.avgGrade < 3.0;

                return (
                  <tr key={student.id} className="hover:bg-surface-container-lowest transition-all group cursor-pointer" onClick={() => setSelectedStudent(student)}>
                    <td className="px-8 py-6">
                      <div className="flex items-center gap-4">
                        <div className="relative">
                           <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-xs border ${isFailing ? 'bg-rose-50 text-rose-600 border-rose-200' : 'bg-primary/5 text-primary border-primary/10'}`}>
                              {(student.primerApellido || "")[0] || ""}{(student.primerNombre || "")[0] || ""}
                           </div>
                           {isBday && <div className="absolute -top-2 -right-2 bg-secondary text-white p-1 rounded-full animate-bounce shadow-lg"><Cake size={12} /></div>}
                           {isStar && <div className="absolute -bottom-2 -right-2 bg-yellow-400 text-on-surface p-1 rounded-full shadow-lg"><Star size={12} /></div>}
                           {isAtRisk && <div className="absolute top-0 -left-2 bg-rose-600 text-white p-1 rounded-full animate-pulse shadow-lg" title="Inasistencia Recurrente"><AlertTriangle size={10} /></div>}
                        </div>
                        <div>
                          <p className={`text-[12px] font-black uppercase leading-tight ${isFailing ? 'text-rose-700' : 'text-on-surface'}`}>
                            {student.primerApellido || ""} {student.segundoApellido || ""}{student.primerApellido ? "," : ""} {student.primerNombre || ""} {student.segundoNombre || ""}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <p className="text-[9px] font-bold text-on-surface-variant uppercase opacity-60 tracking-tighter">ID: {student.nroDocumento}</p>
                            {student.grades && student.grades.length > 0 && (
                              <span className="text-[8px] font-black bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full border border-blue-100 uppercase">
                                {student.grades.length} {student.grades.length === 1 ? 'Actividad' : 'Actividades'}
                              </span>
                            )}
                            {(() => {
                              const partCount = student.grades ? student.grades.filter((g: any) => g.type === 'participation').length : 0;
                              const partBonus = Math.min(0.5, partCount * 0.10).toFixed(2);
                              return partCount > 0 ? (
                                <span className="text-[8px] font-black bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full border border-amber-200 uppercase flex items-center gap-1" title="Bono Salvavidas por Participación (+0.10 por cada una)">
                                  ⭐ {partCount} (+{partBonus} Bono)
                                </span>
                              ) : null;
                            })()}
                            {isFailing && <span className="text-[8px] font-black text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200 uppercase">Bajo Rendimiento</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-8 py-6 text-center">
                       <span className="text-[9px] font-black bg-surface-container px-3 py-1 rounded-lg uppercase">G: {normalizeGrade(student.grado)} | C: {student.curso}</span>
                    </td>
                    <td className="px-8 py-6">
                      <div className="flex justify-center gap-2">
                        <button onClick={(e) => { e.stopPropagation(); handleStatusChange(student.id, 'present'); }} className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${status === 'present' ? "bg-secondary text-white scale-110 shadow-lg shadow-secondary/30" : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"}`}><CheckCircle size={18} /></button>
                        <button onClick={(e) => { e.stopPropagation(); handleStatusChange(student.id, 'absent'); }} className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${status === 'absent' ? "bg-error text-white scale-110 shadow-lg shadow-error/30" : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"}`}><XCircle size={18} /></button>
                        <button onClick={(e) => { e.stopPropagation(); handleStatusChange(student.id, 'late'); }} className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${status === 'late' ? "bg-tertiary text-white scale-110 shadow-lg shadow-tertiary/30" : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"}`}><Clock size={18} /></button>
                      </div>
                    </td>
                    <td className="px-8 py-6">
                       <div className="flex flex-wrap gap-2 justify-center">
                        {isAtRisk && (
                          <div className="flex items-center gap-1.5 bg-rose-50 text-rose-700 px-3 py-1.5 rounded-xl border border-rose-200 text-[8px] font-black uppercase animate-in fade-in">
                            <AlertCircle size={12} /> {totalAbsences} Fallas
                          </div>
                        )}
                        {status === 'absent' && (
                          <button onClick={(e) => { e.stopPropagation(); sendWA(student, 'absent'); }} className="px-3 py-1.5 bg-green-600 text-white rounded-lg text-[8px] font-black uppercase flex items-center gap-1 hover:scale-105 transition-all shadow-md shadow-green-600/20"><MessageSquare size={12} /> Avisar Acudiente</button>
                        )}
                        {isBday && (
                          <button onClick={(e) => { e.stopPropagation(); sendWA(student, 'birthday'); }} className="px-3 py-1.5 bg-secondary text-white rounded-lg text-[8px] font-black uppercase flex items-center gap-1 hover:scale-105 transition-all shadow-md shadow-secondary/20"><Cake size={12} /> Felicitar</button>
                        )}
                        {isStar && (
                          <button onClick={(e) => { e.stopPropagation(); sendWA(student, 'excellence'); }} className="px-3 py-1.5 bg-yellow-500 text-on-surface rounded-lg text-[8px] font-black uppercase flex items-center gap-1 hover:scale-105 transition-all shadow-md shadow-yellow-500/20"><Star size={12} /> Excelencia</button>
                        )}
                        <button onClick={(e) => { e.stopPropagation(); if (isClassLocked) { setShowLockedModal(true); return; } setParticipationModal({ studentId: student.id, name: `${student.primerNombre} ${student.primerApellido}` }); }} className={`px-3 py-1.5 rounded-lg text-[8px] font-black uppercase flex items-center gap-1 transition-all shadow-md ${isClassLocked ? "bg-slate-200 text-slate-500 shadow-none" : "bg-blue-600 text-white hover:scale-105 shadow-blue-600/20"}`}>
                          + Participación
                        </button>
                       </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <StudentProfileModal student={selectedStudent} onClose={() => setSelectedStudent(null)} />
      
      {showConfirmModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowConfirmModal(false)} />
          <div className="relative bg-white w-full max-w-sm rounded-[2rem] p-8 shadow-2xl flex flex-col items-center z-10 text-center animate-in zoom-in-95 duration-200">
             <Save size={48} className="text-primary mb-4" />
             <h3 className="text-lg font-black uppercase tracking-tighter mb-2">Confirmar Guardado</h3>
             <p className="text-xs text-on-surface-variant font-bold mb-6">¿Estás seguro de que deseas guardar el registro de asistencia actual? Esta acción actualizará los reportes.</p>
             <div className="flex w-full gap-3">
               <button onClick={() => setShowConfirmModal(false)} className="flex-1 py-3 rounded-xl bg-surface-container text-[10px] font-black uppercase tracking-widest text-on-surface-variant hover:bg-surface-container-high transition-all">Cancelar</button>
               <button onClick={async () => {
                 setShowConfirmModal(false);
                 setIsSaving(true);
                 try {
                   const todayStr = new Date().toISOString().slice(0, 10);
                   await saveDailyAttendance(todayStr, attendance);
                   setHasUnsavedChanges(false);
                   setShowSuccessModal(true);
                 } catch (err) {
                   console.error(err);
                   alert("Error al guardar la asistencia");
                 } finally {
                   setIsSaving(false);
                 }
               }} className="flex-1 py-3 rounded-xl bg-primary text-white text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-all shadow-lg shadow-primary/30 flex justify-center items-center">
                 {isSaving ? "Guardando..." : "Confirmar"}
               </button>
             </div>
          </div>
        </div>
      )}

      {showEndClassModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowEndClassModal(false)} />
          <div className="relative bg-white w-full max-w-lg rounded-[2.5rem] p-8 shadow-2xl flex flex-col z-10 animate-in zoom-in-95 duration-200" style={{ border: "4px solid rgba(59,130,246,0.1)" }}>
             
             <div className="flex items-center gap-4 mb-6">
               <div className="w-14 h-14 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center">
                 <Save size={28} />
               </div>
               <div>
                 <h3 className="text-xl font-black uppercase tracking-tighter text-slate-800">Finalizar Clase</h3>
                 <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Guarda la asistencia y reporta tu gestión</p>
               </div>
             </div>

             <div className="space-y-4 mb-8">
               <div>
                 <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 block">¿Qué sucedió en la clase de hoy?</label>
                 <div className="grid grid-cols-3 gap-2">
                    <button onClick={() => setEndClassType("GENERAL")} className={`py-3 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${endClassType === 'GENERAL' ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>Normal</button>
                    <button onClick={() => setEndClassType("TASK")} className={`py-3 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${endClassType === 'TASK' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/30' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>Dejé Tarea</button>
                    <button onClick={() => setEndClassType("NO_CLASS")} className={`py-3 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${endClassType === 'NO_CLASS' ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>No hubo clase</button>
                 </div>
               </div>

               <div>
                 <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 block">Bitácora / Notas (Opcional)</label>
                 <textarea 
                   value={endClassNote} 
                   onChange={e => setEndClassNote(e.target.value)}
                   placeholder={endClassType === 'TASK' ? 'Ej: Resolver página 45 del libro...' : endClassType === 'NO_CLASS' ? 'Ej: Ausencia por reunión docente...' : 'Ej: Revisamos el taller de ecuaciones...'}
                   className="w-full h-24 bg-slate-50 px-4 py-3 rounded-2xl border border-slate-200 text-xs font-medium outline-none focus:ring-2 focus:ring-blue-500 resize-none" 
                 />
               </div>
             </div>

             <div className="flex w-full gap-3">
               <button onClick={() => setShowEndClassModal(false)} className="flex-1 py-4 rounded-2xl bg-slate-100 text-[11px] font-black uppercase tracking-widest text-slate-500 hover:bg-slate-200 transition-all">Volver</button>
             <button onClick={async () => {
                 setIsSaving(true);
                 try {
                   const todayStr = new Date().toISOString().slice(0, 10);
                   await saveDailyAttendance(todayStr, attendance);
                   
                   const noteData = {
                     date: todayStr,
                     course: course,
                     grade: grade,
                     subject: subjects.find(s => s.id === subjectId)?.name || "Clase",
                     type: endClassType,
                     content: endClassNote || (endClassType === 'NO_CLASS' ? 'Clase cancelada/no dictada' : 'Gestión de clase completada'),
                     isCompleted: false
                   };

                   if (existingNoteId) {
                     await updateAgendaNote(existingNoteId, noteData);
                   } else {
                     await addAgendaNote(noteData);
                   }

                   try { localStorage.removeItem(draftKey); } catch (_) {}
                   setIsDraftRecovered(false);
                   setHasUnsavedChanges(false);
                   setShowEndClassModal(false);
                   setShowSuccessModal(true);
                 } catch (err) {
                   console.error(err);
                   alert("Error al finalizar la clase");
                 } finally {
                   setIsSaving(false);
                 }
               }} className="flex-[2] py-4 rounded-2xl bg-blue-600 text-white text-[11px] font-black uppercase tracking-widest hover:scale-[1.02] transition-all shadow-xl shadow-blue-600/30 flex justify-center items-center gap-2">
                 {isSaving ? <span className="animate-pulse">Guardando Datos...</span> : <><CheckCircle size={16} /> {isAlreadySaved ? "Actualizar Cambios" : "Guardar y Finalizar"}</>}
               </button>
             </div>
          </div>
        </div>
      )}

      {showSuccessModal && (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 animate-in fade-in duration-300">
          <div className="absolute inset-0 bg-emerald-900/40 backdrop-blur-md" onClick={() => setShowSuccessModal(false)} />
          <div className="relative bg-white w-full max-w-sm rounded-[2.5rem] p-10 shadow-2xl flex flex-col items-center z-10 text-center animate-in zoom-in-95 duration-300">
             <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mb-6">
               <CheckCircle size={40} className="text-emerald-500" />
             </div>
             <h3 className="text-2xl font-black uppercase tracking-tighter text-slate-800 mb-2">¡Completado!</h3>
             <p className="text-xs text-slate-500 font-bold mb-8">La asistencia y la gestión de la clase han sido guardadas correctamente en la base de datos institucional.</p>
             <button onClick={() => setShowSuccessModal(false)} className="w-full py-4 rounded-2xl bg-emerald-500 text-white text-[11px] font-black uppercase tracking-widest hover:scale-105 transition-all shadow-xl shadow-emerald-500/30">Continuar</button>
          </div>
        </div>
      )}

      {showIdleWarning && (
        <div className="fixed inset-x-4 bottom-24 z-[150] flex justify-center pointer-events-none animate-in slide-in-from-bottom-10 fade-in duration-500">
          <div className="bg-rose-600 text-white px-6 py-4 rounded-3xl shadow-2xl flex items-center gap-4 pointer-events-auto border-4 border-rose-500/50">
            <BellRing size={24} className="animate-bounce" />
            <div>
              <p className="text-[13px] font-black uppercase tracking-tighter leading-tight">Clase Activa Sin Guardar</p>
              <p className="text-[10px] font-medium opacity-90">Recuerda presionar &quot;Finalizar Clase&quot; para guardar la asistencia.</p>
            </div>
            <button onClick={() => setShowIdleWarning(false)} className="ml-4 w-8 h-8 flex items-center justify-center bg-white/20 rounded-full hover:bg-white/30 transition-all">
               <XCircle size={16} />
            </button>
          </div>
        </div>
      )}

      {participationModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setParticipationModal(null)} />
          <div className="relative bg-white w-full max-w-sm rounded-[2rem] p-8 shadow-2xl flex flex-col items-center z-10 animate-in zoom-in-95 duration-200">
             <Star size={48} className="text-blue-500 mb-4" />
             <h3 className="text-lg font-black uppercase tracking-tighter mb-1 text-center">Registrar Participación</h3>
             <p className="text-xs text-on-surface-variant font-bold mb-6 text-center">{participationModal.name}</p>
             
             <div className="w-full space-y-4 mb-6">
                <div>
                   <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant mb-1 block">Motivo / Descripción</label>
                   <input type="text" value={partTitle} onChange={e => setPartTitle(e.target.value)} className="w-full bg-surface-container-low px-4 py-3 rounded-xl border border-outline-variant text-[11px] font-bold uppercase outline-none focus:ring-2 focus:ring-primary" />
                </div>
                <div>
                   <label className="text-[10px] font-black uppercase tracking-widest text-on-surface-variant mb-1 block">Calificación (0.0 - 5.0)</label>
                   <input type="number" step="0.1" min="0" max="5" value={partScore} onChange={e => setPartScore(e.target.value)} className="w-full bg-surface-container-low px-4 py-3 rounded-xl border border-outline-variant text-lg font-black text-center outline-none focus:ring-2 focus:ring-primary" />
                </div>
             </div>

             <div className="flex w-full gap-3">
               <button onClick={() => setParticipationModal(null)} className="flex-1 py-3 rounded-xl bg-surface-container text-[10px] font-black uppercase tracking-widest text-on-surface-variant hover:bg-surface-container-high transition-all">Cancelar</button>
                <button onClick={async () => {
                  setHasUnsavedChanges(true);
                  await addGrade(participationModal.studentId, {
                    title: partTitle,
                    score: parseFlexibleFloat(partScore),
                    type: 'participation',
                    date: new Date().toISOString()
                  });
                  setParticipationModal(null);
                  setPartTitle("Participación en Clase");
                  setPartScore("5.0");
                }} className="flex-1 py-3 rounded-xl bg-blue-500 text-white text-[10px] font-black uppercase tracking-widest hover:scale-105 transition-all shadow-lg shadow-blue-500/30">Guardar</button>
             </div>
          </div>
        </div>
      )}

      {/* Cierre del condicional de Grade===TODOS */}
      </>
      )}

      <PeriodLockedModal
        isOpen={showLockedModal}
        onClose={() => setShowLockedModal(false)}
        periodId={masterData?.activePeriod}
        onGoToGradebook={onRequestUnlockView}
      />

    </div>
  );
}
