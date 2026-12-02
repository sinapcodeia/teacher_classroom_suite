"use client";

import React, { createContext, useContext, useState, useEffect, useMemo } from "react";
import { auth, db, firebaseConfig } from "@/lib/firebase";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { 
  doc, getDoc, setDoc, collection, getDocs, updateDoc, 
  writeBatch, onSnapshot, query, where 
} from "firebase/firestore";
import {
  normalizeGrade,
  matchStudentCourse,
  SUPER_ADMIN_EMAILS,
  INSTITUTION_FULL_NAME,
} from "@/lib/constants";
import { DetailedGrades, calculateStudentAcademicSummary, defaultGroupKey, resolveGroupEvaluatedPeriods, hasDetailedData, PeriodId } from "@/lib/gradeUtils";



// ── FORMATEO DE TEXTO (Title Case) ─────────────────────────────────────────────
// Convierte "JUAN PEREZ" o "juan perez" → "Juan Perez"
export function toTitleCase(str: string | undefined | null): string {
  if (!str) return "";
  return str.toLowerCase().split(' ').map(word => {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}



// ── TYPES ────────────────────────────────────────────────────────────────────

export interface ScheduleBlock {
  id: string;
  day: "LUNES" | "MARTES" | "MIÉRCOLES" | "JUEVES" | "VIERNES";
  startTime: string;  // "07:30"
  endTime: string;    // "08:30"
  subject: string;
  grade: string;      // "5°", "6°"
  course: string;     // "5-1", "6A"
  color?: string;
}

export interface AgendaNote {
  id: string;
  date: string;
  course: string;
  subject: string;
  grade?: string;
  type: "TASK" | "NO_CLASS" | "GENERAL";
  content: string;
  isCompleted?: boolean;
}


export interface Subtopic {
  title: string;
  status: "pending" | "next" | "completed";
}

export interface Slide {
  id: string;
  type: "title" | "split" | "flipcard" | "quiz";
  title: string;
  content: string;
  imageUrl?: string; // Para las imágenes CGI Isométricas
  imagePrompt?: string; // Super Prompt de referencia
  quizOptions?: { text: string; isCorrect: boolean }[];
  flipContent?: string;
}

export interface Topic {
  id: string;
  title: string; // piankammuMi (Hilos del Saber - Núcleo Temático)
  date?: string;
  status: "covered" | "active" | "not_started";
  
  // Nuevos campos institucionales Awá
  tuhPutkamna?: string; // Higra del Conocimiento
  panapain?: string;    // Competencias Sabidurías: Saberes Propios
  nanpaskas?: string;   // Competencias Sabidurías: Saberes Interculturales
  katkinAizpa?: string; // Ayudas Pedagógicas
  satIshkit?: string;   // Metodología (Tejiendo Aprendo)
  hijosSaber?: string;  // Hilos del Saber combinados (compatibilidad)

  // Formato estandarizado v2: la Higra es el título; de ella salen los hilos
  ejes?: string[];          // Temas de la Higra del Conocimiento
  completedEjes?: string[]; // Temas de la Higra ya cubiertos en clase
  saber?: string;           // Hilo del Saber: SABER
  hacer?: string;           // Hilo del Saber: HACER
  ser?: string;             // Hilo del Saber: SER
  semanas?: string;         // No. de semanas del periodo
  
  // Novedad: Presentación Interactiva
  slides?: Slide[];
  
  objectives?: string[]; // (Mantenido por compatibilidad)
  subtopics?: Subtopic[]; // (Mantenido por compatibilidad)
}

export interface Unit {
  id: string;
  title: string; // Primer Periodo, Segundo Periodo, Tercer Periodo
  order: number;
  topics: Topic[];
}

export interface Curriculum {
  id: string;
  subjectId: string; // e.g., "TECNOLOGÍA"
  grade: string;
  objective?: string; // Objetivo general de la materia (del Tejido de Aprendizaje)
  units: Unit[]; // Serán siempre 3 periodos
}

export type Grade = {
  id: string;
  title: string;
  score: number;
  type: 'activity' | 'participation' | 'exam';
  date: string;
  periodId?: string;
  category?: keyof DetailedGrades;
  slotIndex?: number;
}









export interface Subject {
  id: string;
  name: string;
  courses: string;
  color: string;
}

export interface BehavioralRecord {
  id: string;
  date: string;
  periodId: string;
  type: "LEVE" | "GRAVE" | "GRAVISIMA" | "POSITIVA";
  category: "PUNTUALIDAD" | "RESPETO" | "MATERIALES" | "PARTICIPACION" | "CONVIVENCIA" | "UNIFORME" | "OTRO";
  title: string;
  description: string;
  studentDefense?: string;
  actionsTaken?: string;
  commitments?: string;
  teacherName: string;
  demeritPoints?: number;
  meritPoints?: number;
  targetDimension?: "CV" | "SR" | "NONE";
  appliedToGrades?: boolean;
  subject?: string;
  createdAt?: string;
}

export type ParentescoAcudiente = 
  | "MADRE" 
  | "PADRE" 
  | "ABUELO(A)" 
  | "TÍO(A)" 
  | "HERMANO(A)" 
  | "TUTOR LEGAL" 
  | "OTRO";

export type EstadoMatricula = 
  | "MATRICULADO"
  | "RETIRADO"
  | "DESERTOR"
  | "TRASLADADO"
  | "FALLECIDO"
  | "SUSPENDIDO";

export interface Student {
  id: string;
  nroDocumento: string;
  tipoDocumento: string;
  primerApellido: string;
  segundoApellido: string;
  primerNombre: string;
  segundoNombre: string;
  curso: string;
  grado: string;
  fechaNacimiento: string;
  genero: string;
  avgGrade: number;
  attendance: string;
  attendanceRecord?: Record<string, string>;
  present?: boolean;
  acudienteNombres?: string;
  acudienteApellidos?: string;
  acudienteParentesco?: ParentescoAcudiente;
  acudienteNombre?: string;
  acudienteTelefono?: string;
  acudienteTelefonoSec?: string;
  acudienteEmail?: string;
  acudienteVereda?: string;
  acudienteObservaciones?: string;
  acudienteUltimaActualizacion?: {
    fecha: string;
    docente: string;
  };
  isActive: boolean;
  grades?: Grade[];
  detailedGrades?: Record<string, Record<string, DetailedGrades>>; // subjectId -> periodId -> grades
  observations?: string;
  behavioralRecords?: BehavioralRecord[];
  estadoMatricula?: EstadoMatricula;
  motivoNovedad?: string;
  fechaNovedad?: string;
  docenteNovedad?: string;
  audit?: {
    createdBy: string;
    createdAt: string;
    updatedBy?: string;
    updatedAt?: string;
  }
}

// Legacy format kept for backward-compat on some views
export interface ScheduleEntry {
  day: string;
  time: string;
  subject: string;
  grade: string;
  group: string;
  color: string;
}

export interface SapredRoomMeta {
  codSeccion?: string;
  codAsignatura?: string;
}

export interface SapredSyncInfo {
  date: string;
  teacher: string;
  period: string;
  sheets: number;
  cells: number;
}

interface MasterData {
  subjects: string[];
  grades: string[];
  teachers: string[];
  courses: string[]; // Grupos específicos (ej: 8-1, 8-2)
  activePeriod: string;
  periodStatus: Record<string, "open" | "closed">;
  sapredOrder?: Record<string, string[]>;
  sapredMeta?: Record<string, SapredRoomMeta>;
  sapredLastSync?: SapredSyncInfo;
}

export interface TeacherProfile {
  // Identity
  name: string;          // Full display name (UPPERCASE)
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  photoURL?: string;

  // Institution
  institution: string;
  location: string;

  // Role & Status
  role: "RECTOR" | "COORDINADOR" | "BIENESTAR" | "DOCENTE" | "DOCENTE_DIRECTOR";
  isDirectorGrupo?: boolean;
  directorGrado?: string;
  directorCurso?: string;
  status: "ACTIVE" | "PENDING";
  isSuperAdmin?: boolean;
  acceptedTerms?: boolean;

  // Teaching config
  teachingGrades: string[];    // ["1°","2°","5°","6°"]
  teachingCourses: string[];   // ["5-1","5-2","6-3"]
  teachingSubjectsList: string[]; // ["TECNOLOGÍA","MATEMÁTICAS"]

  // Onboarding & Activity
  isProfileComplete: boolean;
  lastLogin?: string;

  // Weekly schedule (structured)
  weeklySchedule: ScheduleBlock[];
}

// Backward compat alias
export type Profile = TeacherProfile;

interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  role: Profile["role"];
  status: "ACTIVE" | "PENDING";
  isSuperAdmin?: boolean;
  lastLogin?: string;
}

interface AppContextType {
  // AUTH
  user: User | null;
  authLoading: boolean;
  logout: () => Promise<void>;
  // PROFILE
  profile: TeacherProfile;
  setProfile: (profile: TeacherProfile) => void;
  updateProfile: (updates: Partial<TeacherProfile>) => Promise<void>;
  // DATA
  subjects: Subject[];
  setSubjects: (s: Subject[]) => void;
  students: Student[];
  myStudents: Student[]; // Lista filtrada por gobernanza
  studentsLoading: boolean;
  setStudents: (students: Student[]) => void;
  addStudent: (student: Omit<Student, "id">) => Promise<void>;
  importStudents: (incoming: Omit<Student, "id">[], deleteIds?: string[]) => Promise<{ novelties: any[], notFound: string[] }>;
  removeStudent: (id: string) => Promise<void>;
  updateStudent: (id: string, updates: Partial<Student>) => Promise<void>;
   updateDetailedGrades: (studentId: string, subjectId: string, periodId: string, grades: DetailedGrades) => Promise<void>;
   importDetailedGrades: (subjectId: string, periodId: string, data: { studentId: string, detailed: DetailedGrades }[]) => Promise<void>;
   updateSingleDetailedGrade: (studentId: string, subjectId: string, periodId: string, category: keyof DetailedGrades, index: number, score: number | null) => Promise<void>;
  addGrade: (studentId: string, grade: Omit<Grade, "id">) => Promise<void>;
  addGradesBatch: (entries: { studentId: string; grade: Omit<Grade, "id"> }[]) => Promise<string[]>;
  masterData: MasterData;
  updateMasterData: (key: keyof MasterData, list: string[]) => void;
  updateMasterItem: (key: keyof MasterData, oldItem: string, newItem: string) => void;
  removeMasterItem: (key: keyof MasterData, item: string) => void;
  saveSapredOrder: (orders: Record<string, string[]>, meta?: Record<string, SapredRoomMeta>, syncInfo?: SapredSyncInfo) => void;
  addSubject: (subject: Omit<Subject, "id">) => void;
  updateSubject: (id: string, subject: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;
  schedule: ScheduleEntry[];
  setSchedule: (schedule: ScheduleEntry[]) => void;
  togglePeriodStatus: (periodId: string, status: "open" | "closed") => void;
  setActivePeriod: (periodId: string) => void;
  governanceStats: {
    birthdaysToday: Student[];
    birthdaysMonth: Student[];
    gender: { m: number; f: number; parity: number };
    extraedad: Student[];
    totalActive: number;
  };
  agendaNotes: AgendaNote[];
  addAgendaNote: (note: Omit<AgendaNote, "id">) => Promise<void>;
  updateAgendaNote: (id: string, updates: Partial<AgendaNote>) => Promise<void>;
  updateAgendaNotesBatch: (ids: string[], updates: Partial<AgendaNote>) => Promise<void>;
  deleteAgendaNotesBatch: (ids: string[]) => Promise<void>;
  clearAllAgendaNotes: () => Promise<void>;
  clearPendingTasks: () => Promise<void>;
  clearAllTasks: () => Promise<void>;
  addBehavioralRecord: (studentId: string, record: Omit<BehavioralRecord, "id">) => Promise<void>;
  deleteBehavioralRecord: (studentId: string, recordId: string) => Promise<void>;
  // USER MANAGEMENT
  allUsers: AppUser[];
  refreshUsers: () => Promise<void>;
  updateUserRole: (uid: string, role: Profile["role"]) => Promise<void>;
  createEmailUser: (email: string, pass: string, name: string, role: Profile["role"]) => Promise<void>;
  loginWithEmail: (email: string, pass: string) => Promise<void>;
  loginOffline: (emailToUse?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  acceptTerms: () => Promise<void>;
  saveDailyAttendance: (dateStr: string, records: Record<string, string>) => Promise<void>;
  isOnline: boolean;
  globalGradeFilter: string;
  setGlobalGradeFilter: (grade: string) => void;
  globalCursoFilter: string;
  setGlobalCursoFilter: (curso: string) => void;
  globalSubjectFilter: string;
  setGlobalSubjectFilter: (subjectId: string) => void;
  // CURRICULUM
  curriculum: Curriculum[];
  updateTopicStatus: (curriculumId: string, unitId: string, topicId: string, status: Topic["status"]) => Promise<void>;
  toggleTopicEje: (curriculumId: string, unitId: string, topicId: string, eje: string, allEjes?: string[]) => Promise<void>;
  updateTopicSlides: (curriculumId: string, unitId: string, topicId: string, slides: Slide[]) => Promise<void>;
  saveCurriculumLocal: (data: Curriculum) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const DEFAULT_PROFILE: TeacherProfile = {
  name: "USUARIO",
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
  institution: "INSTITUCIÓN EDUCATIVA INDÍGENA TÉCNICA AGROAMBIENTAL BILINGÜE AWÁ - IETABA",
  location: "EL DIVISO / NARIÑO",
  role: "DOCENTE",
  status: "PENDING",
  acceptedTerms: false,
  isSuperAdmin: false,
  teachingGrades: [],
  teachingCourses: [],
  teachingSubjectsList: [],
  isProfileComplete: false,
  weeklySchedule: [],
};

// ── SCHEDULE COLORS ───────────────────────────────────────────────────────────
const BLOCK_COLORS = [
  "bg-amber-100 text-amber-900 border-amber-200",
  "bg-sky-100 text-sky-900 border-sky-200",
  "bg-emerald-100 text-emerald-900 border-emerald-200",
  "bg-lime-100 text-lime-900 border-lime-200",
  "bg-purple-100 text-purple-900 border-purple-200",
  "bg-pink-100 text-pink-900 border-pink-200",
  "bg-orange-100 text-orange-900 border-orange-200",
  "bg-cyan-100 text-cyan-900 border-cyan-200",
];

/** Convert ScheduleBlock[] → legacy ScheduleEntry[] for backward compat */
function blocksToEntries(blocks: ScheduleBlock[]): ScheduleEntry[] {
  return blocks.map((b, i) => ({
    day: b.day,
    time: `${b.startTime} - ${b.endTime}`,
    subject: b.subject,
    grade: b.grade,
    group: b.course,
    color: b.color || BLOCK_COLORS[i % BLOCK_COLORS.length],
  }));
}

// ── DEFAULT SCHEDULE (Official IETABA - Jesus Antonio Rodriguez) ──────────────
const DEFAULT_SCHEDULE_BLOCKS: ScheduleBlock[] = [
  { id:"s1",  day:"LUNES",     startTime:"07:30", endTime:"08:30", subject:"TECNOLOGÍA",  grade:"8°", course:"3", color:"bg-blue-100 text-blue-900 border-blue-200" },
  { id:"s2",  day:"LUNES",     startTime:"08:30", endTime:"09:30", subject:"TECNOLOGÍA",  grade:"8°", course:"3", color:"bg-blue-100 text-blue-900 border-blue-200" },
  { id:"s3",  day:"LUNES",     startTime:"09:30", endTime:"10:30", subject:"MATEMÁTICAS", grade:"6°", course:"6", color:"bg-emerald-100 text-emerald-900 border-emerald-200" },
  { id:"s4",  day:"LUNES",     startTime:"11:00", endTime:"11:50", subject:"TECNOLOGÍA",  grade:"6°", course:"3", color:"bg-purple-100 text-purple-900 border-purple-200" },
  { id:"s5",  day:"LUNES",     startTime:"11:50", endTime:"12:40", subject:"TECNOLOGÍA",  grade:"6°", course:"6", color:"bg-blue-100 text-blue-900 border-blue-200" },
  
  { id:"s6",  day:"MARTES",    startTime:"07:30", endTime:"08:30", subject:"TECNOLOGÍA",  grade:"6°", course:"6", color:"bg-blue-100 text-blue-900 border-blue-200" },
  { id:"s7",  day:"MARTES",    startTime:"08:30", endTime:"09:30", subject:"TECNOLOGÍA",  grade:"6°", course:"6", color:"bg-blue-100 text-blue-900 border-blue-200" },
  { id:"s8",  day:"MARTES",    startTime:"09:30", endTime:"10:30", subject:"TECNOLOGÍA",  grade:"9°", course:"2", color:"bg-rose-100 text-rose-900 border-rose-200" },
  { id:"s9",  day:"MARTES",    startTime:"11:00", endTime:"11:50", subject:"TECNOLOGÍA",  grade:"9°", course:"4", color:"bg-rose-100 text-rose-900 border-rose-200" },
  { id:"s10", day:"MARTES",    startTime:"11:50", endTime:"12:40", subject:"MATEMÁTICAS", grade:"6°", course:"6", color:"bg-emerald-100 text-emerald-900 border-emerald-200" },

  { id:"s11", day:"MIÉRCOLES", startTime:"07:30", endTime:"08:30", subject:"TECNOLOGÍA",  grade:"7°", course:"4", color:"bg-cyan-100 text-cyan-900 border-cyan-200" },
  { id:"s12", day:"MIÉRCOLES", startTime:"08:30", endTime:"09:30", subject:"TECNOLOGÍA",  grade:"7°", course:"4", color:"bg-cyan-100 text-cyan-900 border-cyan-200" },
  { id:"s13", day:"MIÉRCOLES", startTime:"09:30", endTime:"10:30", subject:"TECNOLOGÍA",  grade:"6°", course:"3", color:"bg-purple-100 text-purple-900 border-purple-200" },
  { id:"s14", day:"MIÉRCOLES", startTime:"12:40", endTime:"13:30", subject:"MATEMÁTICAS", grade:"6°", course:"6", color:"bg-emerald-100 text-emerald-900 border-emerald-200" },

  { id:"s15", day:"JUEVES",    startTime:"07:30", endTime:"08:30", subject:"TECNOLOGÍA",  grade:"5°", course:"1", color:"bg-amber-100 text-amber-900 border-amber-200" },
  { id:"s15b",day:"JUEVES",    startTime:"08:30", endTime:"09:30", subject:"TECNOLOGÍA",  grade:"5°", course:"1", color:"bg-amber-100 text-amber-900 border-amber-200" },
  { id:"s16", day:"JUEVES",    startTime:"09:30", endTime:"10:30", subject:"MATEMÁTICAS", grade:"6°", course:"6", color:"bg-emerald-100 text-emerald-900 border-emerald-200" },
  { id:"s17", day:"JUEVES",    startTime:"11:00", endTime:"11:50", subject:"TECNOLOGÍA",  grade:"5°", course:"2", color:"bg-lime-100 text-lime-900 border-lime-200" },
  { id:"s18", day:"JUEVES",    startTime:"11:50", endTime:"12:40", subject:"TECNOLOGÍA",  grade:"5°", course:"2", color:"bg-lime-100 text-lime-900 border-lime-200" },

  { id:"s19", day:"VIERNES",   startTime:"07:30", endTime:"08:30", subject:"TECNOLOGÍA",  grade:"7°", course:"3", color:"bg-cyan-100 text-cyan-900 border-cyan-200" },
  { id:"s20", day:"VIERNES",   startTime:"08:30", endTime:"09:30", subject:"TECNOLOGÍA",  grade:"7°", course:"3", color:"bg-cyan-100 text-cyan-900 border-cyan-200" },
  { id:"s21", day:"VIERNES",   startTime:"09:30", endTime:"10:30", subject:"ÉTICA",       grade:"8°", course:"2", color:"bg-orange-100 text-orange-900 border-orange-200" },
  { id:"s22", day:"VIERNES",   startTime:"11:00", endTime:"11:50", subject:"FÍSICA",      grade:"6°", course:"6", color:"bg-rose-100 text-rose-900 border-rose-200" },
  { id:"s23", day:"VIERNES",   startTime:"11:50", endTime:"12:40", subject:"MATEMÁTICAS", grade:"6°", course:"6", color:"bg-emerald-100 text-emerald-900 border-emerald-200" },
  { id:"s24", day:"VIERNES",   startTime:"12:40", endTime:"13:30", subject:"FÍSICA",      grade:"7°", course:"2", color:"bg-rose-100 text-rose-900 border-rose-200" },
];

// ── PROVIDER ─────────────────────────────────────────────────────────────────

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [globalGradeFilter, setGlobalGradeFilterState] = useState<string>("TODOS");
  const [globalCursoFilter, setGlobalCursoFilterState] = useState<string>("TODOS");
  const [globalSubjectFilter, setGlobalSubjectFilterState] = useState<string>("TODOS");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedG = localStorage.getItem("edu_global_grade");
      const savedC = localStorage.getItem("edu_global_curso");
      if (savedG) setGlobalGradeFilterState(savedG);
      if (savedC) setGlobalCursoFilterState(savedC);
      const savedS = localStorage.getItem("edu_subject_filter");
      if (savedS) setGlobalSubjectFilterState(savedS);
    }
  }, []);

  const setGlobalGradeFilter = (grade: string) => {
    setGlobalGradeFilterState(grade);
    if (typeof window !== "undefined") {
      localStorage.setItem("edu_global_grade", grade);
    }
  };

  const setGlobalCursoFilter = (course: string) => {
    setGlobalCursoFilterState(course);
    if (typeof window !== "undefined") {
      localStorage.setItem("edu_global_curso", course);
    }
  };
  const setGlobalSubjectFilter = (subjectId: string) => {
    setGlobalSubjectFilterState(subjectId);
    if (typeof window !== "undefined") {
      localStorage.setItem("edu_subject_filter", subjectId);
    }
  };
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsOnline(navigator.onLine);
      const handleOnline = () => setIsOnline(true);
      const handleOffline = () => setIsOnline(false);
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);

      // Carga inmediata de sesión cacheada para acceso instantáneo (0ms lag)
      const cachedUserRaw = localStorage.getItem("offline_user");
      const cachedProfileRaw = localStorage.getItem("offline_profile");
      if (cachedUserRaw && cachedProfileRaw) {
        try {
          const cachedUser = JSON.parse(cachedUserRaw);
          const cachedProfile = JSON.parse(cachedProfileRaw);
          setUser(cachedUser);
          setProfile(cachedProfile);
          setSchedule(blocksToEntries(cachedProfile.weeklySchedule || []));
          setAuthLoading(false);
        } catch (e) {
          console.warn("Error parsing offline session on mount:", e);
        }
      }

      // Carga inmediata de colecciones cacheadas
      const cachedStudents = localStorage.getItem("edu_students");
      if (cachedStudents) {
        try {
          setStudents(JSON.parse(cachedStudents));
          setStudentsLoading(false);
        } catch { /* ignore */ }
      }

      const cachedAgenda = localStorage.getItem("edu_agendaNotes");
      if (cachedAgenda) {
        try {
          setAgendaNotes(JSON.parse(cachedAgenda));
        } catch { /* ignore */ }
      }

      const cachedCurriculum = localStorage.getItem("edu_curriculum");
      if (cachedCurriculum) {
        try {
          setCurriculum(JSON.parse(cachedCurriculum));
        } catch { /* ignore */ }
      }

      return () => {
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
      };
    }
  }, []);

  const [agendaNotes, setAgendaNotes] = useState<AgendaNote[]>([]);
  const [curriculum, setCurriculum] = useState<Curriculum[]>([]);
  const [profile, setProfile] = useState<TeacherProfile>(DEFAULT_PROFILE);
  const acceptedTermsRef = React.useRef(false);
  const [allUsers, setAllUsers] = useState<AppUser[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(true);

  const [masterData, setMasterData] = useState<MasterData>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem("edu_masterData");
        if (cached) {
          const parsed = JSON.parse(cached);
          return {
            subjects: parsed.subjects || ["TECNOLOGÍA", "MATEMÁTICAS", "FÍSICA", "ÉTICA"],
            grades: parsed.grades || ["PREESCOLAR", "1°", "2°", "3°", "4°", "5°", "6°", "7°", "8°", "9°", "10°", "11°"],
            teachers: parsed.teachers || ["ANTONIO RODRIGUEZ"],
            courses: parsed.courses || ["1", "2", "3", "4", "5", "6"],
            activePeriod: parsed.activePeriod || "p2",
            periodStatus: parsed.periodStatus || { p1: "closed", p2: "open", p3: "closed" }
          };
        }
      } catch (_) {}
    }
    return {
      subjects: ["TECNOLOGÍA", "MATEMÁTICAS", "FÍSICA", "ÉTICA"],
      grades: ["PREESCOLAR", "1°", "2°", "3°", "4°", "5°", "6°", "7°", "8°", "9°", "10°", "11°"],
      teachers: ["ANTONIO RODRIGUEZ"],
      courses: ["1", "2", "3", "4", "5", "6"],
      activePeriod: "p2",
      periodStatus: { p1: "closed", p2: "open", p3: "closed" }
    };
  });

  const [subjects, setSubjects] = useState<Subject[]>([
    { id: "sub-1", name: "TECNOLOGÍA",  courses: "1, 2, 3, 4, 5, 6", color: "bg-blue-500" },
    { id: "sub-2", name: "MATEMÁTICAS", courses: "6", color: "bg-green-500" },
    { id: "sub-3", name: "FÍSICA",      courses: "6, 2", color: "bg-orange-500" },
    { id: "sub-4", name: "ÉTICA",       courses: "2", color: "bg-yellow-500" },
  ]);

  const [rawStudents, setStudents] = useState<Student[]>([]);

  // 🎯 FUENTE ÚNICA DE VERDAD: `avgGrade` se recalcula EN VIVO desde las notas SIEEE
  // según el período activo (evita promedios congelados del último período editado).
  const students = React.useMemo(() => {
    const activeP = masterData.activePeriod || "p2";
    const groups = new Map<string, Student[]>();
    rawStudents.forEach(s => {
      const k = defaultGroupKey(s);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(s);
    });
    const evaluatedByGroup = new Map<string, PeriodId[]>();
    groups.forEach((members, k) => evaluatedByGroup.set(k, resolveGroupEvaluatedPeriods(members, activeP)));

    return rawStudents.map(s => {
      const hasSieee = !!s.detailedGrades && Object.values(s.detailedGrades).some(pm =>
        pm && Object.values(pm).some(b => hasDetailedData(b))
      );
      if (!hasSieee) return s;
      const summary = calculateStudentAcademicSummary(s, activeP, evaluatedByGroup.get(defaultGroupKey(s)));
      return summary.periodAvg === s.avgGrade ? s : { ...s, avgGrade: summary.periodAvg };
    });
  }, [rawStudents, masterData.activePeriod]);

  // 🛡️ Actualiza datos maestros y asegura persistencia inmediata en localStorage y Firestore
  const updateMasterDataAndCache = React.useCallback((updater: Partial<MasterData> | ((prev: MasterData) => MasterData)) => {
    setMasterData(prev => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("edu_masterData", JSON.stringify(next));
        } catch (e) {
          console.warn("Error guardando caché edu_masterData:", e);
        }
      }
      try {
        if (db) {
          setDoc(doc(db, "settings", "masterData"), next, { merge: true }).catch(err => {
            console.warn("Offline fallback para settings/masterData:", err);
          });
        }
      } catch (err) {
        console.warn("Error al persistir masterData en Firestore:", err);
      }
      return next;
    });
  }, []);

  const saveSapredOrder = React.useCallback((
    orders: Record<string, string[]>,
    meta?: Record<string, SapredRoomMeta>,
    syncInfo?: SapredSyncInfo
  ) => {
    updateMasterDataAndCache(prev => ({
      ...prev,
      sapredOrder: {
        ...(prev.sapredOrder || {}),
        ...orders,
      },
      sapredMeta: meta
        ? {
            ...(prev.sapredMeta || {}),
            ...meta,
          }
        : prev.sapredMeta,
      ...(syncInfo ? { sapredLastSync: syncInfo } : {}),
    }));
  }, [updateMasterDataAndCache]);


  // 🛡️ Actualiza estado de estudiantes y asegura persistencia inmediata en localStorage
  const updateStudentsAndCache = React.useCallback((updater: Student[] | ((prev: Student[]) => Student[])) => {
    setStudents(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("edu_students", JSON.stringify(next));
        } catch (e) {
          console.warn("Error guardando caché edu_students:", e);
        }
      }
      return next;
    });
  }, []);

  // 🛡️ Actualiza agenda y asegura persistencia inmediata en localStorage
  const updateAgendaAndCache = React.useCallback((updater: AgendaNote[] | ((prev: AgendaNote[]) => AgendaNote[])) => {
    setAgendaNotes(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("edu_agendaNotes", JSON.stringify(next));
        } catch (e) {
          console.warn("Error guardando caché edu_agendaNotes:", e);
        }
      }
      return next;
    });
  }, []);

  // ⚡ Sincronización Offline-First no bloqueante con Firestore (0ms offline, máx 1.8s en red lenta)
  const syncFirestoreNonBlocking = React.useCallback(async (promise: Promise<unknown>, label: string) => {
    const wrapped = promise.catch(err => {
      console.warn(`[Offline-First Sync] ${label} en cola local:`, err);
    });
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }
    await Promise.race([
      wrapped,
      new Promise<void>(resolve => setTimeout(resolve, 1800))
    ]);
  }, []);

  // ── GOBERNANZA DE DATOS (Governance) ─────────────────────────────────────────
  const myStudents = React.useMemo(() => {
    if (!profile || profile.isSuperAdmin || ["RECTOR", "COORDINADOR", "BIENESTAR"].includes(profile.role)) {
      return students;
    }
    // Unir cursos explícitos + cursos derivados del horario real del docente
    const scheduleRooms = (profile.weeklySchedule || []).map(b => `${normalizeGrade(b.grade).trim().toUpperCase()}-${(b.course || "").toString().trim().toUpperCase()}`);
    const rawCombinedCourses = Array.from(new Set([...(profile.teachingCourses || []), ...scheduleRooms])).filter(Boolean);

    return students.filter(s => {
      const gNormalized = normalizeGrade(s.grado).trim().toUpperCase();
      const sCurso = (s.curso || "").toString().trim().toUpperCase();
      const studentRoom = `${gNormalized}-${sCurso}`;
      
      const courseOnly = sCurso.includes('-') ? sCurso.split('-').pop()?.trim() : sCurso;
      const studentRoomAlt = `${gNormalized}-${courseOnly}`;
      
      const normalizedTeaching = rawCombinedCourses.map(tc => {
        const parts = tc.split('-');
        if (parts.length === 2) {
          const g = normalizeGrade(parts[0]).trim().toUpperCase();
          const c = parts[1].trim().toUpperCase();
          return `${g}-${c}`;
        }
        return tc.trim().toUpperCase();
      });

      const matchesRoom = normalizedTeaching.includes(studentRoom) || 
        normalizedTeaching.includes(studentRoomAlt) ||
        rawCombinedCourses.some(tc => {
          const parts = tc.split('-');
          const targetG = parts[0];
          const targetC = parts.length > 1 ? parts[1] : tc;
          return normalizeGrade(s.grado) === normalizeGrade(targetG) && matchStudentCourse(s.curso, targetC, s.grado, targetG);
        });
      
      // Si el docente tiene cursos explícitos o horario (ej: 6°-6, 7°-4, 8°-3), respetar la asignación exacta por salón
      if (rawCombinedCourses.length > 0) {
        return matchesRoom;
      }

      // Fallback solo cuando aún no hay cursos ni horario configurados
      const teacherGrades = (profile.teachingGrades || []).map(g => normalizeGrade(g).trim().toUpperCase());
      return teacherGrades.includes(gNormalized);
    });
  }, [students, profile]);

  // Schedule: derived from weeklySchedule in profile, with legacy fallback
  const [schedule, setSchedule] = useState<ScheduleEntry[]>(
    blocksToEntries(DEFAULT_SCHEDULE_BLOCKS)
  );

  // ── AUTH LISTENER ──────────────────────────────────────────────────────────
  useEffect(() => {
    let unsubs: Array<() => void> = [];

    // --- MOCK/SANDBOX AUTHENTICATION BYPASS SOLO PARA DESARROLLO LOCAL ---
    if (process.env.NODE_ENV === "development" && typeof window !== "undefined" && localStorage.getItem("demo_role")) {
      const demoRole = localStorage.getItem("demo_role");
      const email = demoRole === "superadmin" ? "sinapcodeia@gmail.com" : "docenciainformatica2025@gmail.com";
      const isSuperAdmin = demoRole === "superadmin";
      
      const mockUser = {
        uid: "mock-uid-12345",
        email,
        displayName: isSuperAdmin ? "SUPER ADMIN DEMO" : "DOCENTE DEMO",
        photoURL: null,
      };

      const derivedCourses = Array.from(new Set(DEFAULT_SCHEDULE_BLOCKS.map(b => `${normalizeGrade(b.grade)}-${b.course}`)));
      const derivedGrades = Array.from(new Set(DEFAULT_SCHEDULE_BLOCKS.map(b => normalizeGrade(b.grade))));

      const builtProfile: TeacherProfile = {
        ...DEFAULT_PROFILE,
        name: isSuperAdmin ? "RECTOR DE DEMOSTRACIÓN" : "DOCENTE DE DEMOSTRACIÓN",
        firstName: isSuperAdmin ? "RECTOR" : "DOCENTE",
        lastName: "DEMOSTRACIÓN",
        phone: "3000000000",
        email,
        photoURL: "",
        role: isSuperAdmin ? "RECTOR" : "DOCENTE",
        status: "ACTIVE",
        acceptedTerms: true,
        isSuperAdmin,
        teachingGrades: isSuperAdmin ? [] : derivedGrades,
        teachingCourses: isSuperAdmin ? [] : derivedCourses,
        teachingSubjectsList: isSuperAdmin ? [] : ["TECNOLOGÍA", "MATEMÁTICAS", "FÍSICA", "ÉTICA"],
        isProfileComplete: true,
        weeklySchedule: isSuperAdmin ? [] : DEFAULT_SCHEDULE_BLOCKS,
      };

      setUser(mockUser as any);
      setProfile(builtProfile);
      setSchedule(blocksToEntries(builtProfile.weeklySchedule));

      const unsubscribeStudents = onSnapshot(collection(db, "students"), (snap) => {
        const firestoreStudents = snap.docs.map(d => {
          const data = d.data();
          return {
            id: d.id,
            ...data,
            grado: normalizeGrade(data.grado as string),
            curso: (data.curso || "").toString().trim().toUpperCase(),
          } as Student;
        });
        setStudents(firestoreStudents);
        setStudentsLoading(false);
      }, (err) => {
        console.warn("Mock Mode: Could not fetch real-time students", err);
        setStudentsLoading(false);
      });
      unsubs.push(unsubscribeStudents);

      const unsubscribeAgenda = onSnapshot(collection(db, "agendaNotes"), (snap) => {
        const notes = snap.docs.map(d => ({ id: d.id, ...d.data() } as AgendaNote));
        setAgendaNotes(notes);
      }, (err) => {
        console.warn("Mock Mode: Could not fetch real-time agenda", err);
      });
      unsubs.push(unsubscribeAgenda);

      const unsubscribeCurriculum = onSnapshot(collection(db, "curriculum"), (snap) => {
        const items = snap.docs.map(d => ({ id: d.id, ...d.data() } as Curriculum));
        setCurriculum(items);
      }, (err) => {
        console.warn("Mock Mode: Could not fetch real-time curriculum", err);
      });
      unsubs.push(unsubscribeCurriculum);

      const unsubscribeMasterData = onSnapshot(doc(db, "settings", "masterData"), (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<MasterData>;
          setMasterData(prev => {
            const next = {
              ...prev,
              ...data,
              periodStatus: { ...prev.periodStatus, ...(data.periodStatus || {}) }
            };
            if (typeof window !== "undefined") {
              try { localStorage.setItem("edu_masterData", JSON.stringify(next)); } catch(_) {}
            }
            return next;
          });
        }
      }, (err) => {
        console.warn("Mock Mode: Could not fetch real-time masterData", err);
      });
      unsubs.push(unsubscribeMasterData);

      setAuthLoading(false);
      return () => {
        unsubs.forEach(unsub => unsub());
      };
    }
    // --- END MOCK/SANDBOX AUTHENTICATION BYPASS ---

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      // Limpiar suscripciones previas al cambiar de estado de autenticación
      unsubs.forEach(unsub => unsub());
      unsubs = [];

      if (firebaseUser) {
        const userDocRef = doc(db, "users", firebaseUser.uid);
        const isSuperAdmin = SUPER_ADMIN_EMAILS.includes(firebaseUser.email || "");

        // 1. Verificar existencia/actualizar en segundo plano de manera no bloqueante
        const checkAndCreateUser = async () => {
          try {
            const userDoc = await getDoc(userDocRef);
            if (!userDoc.exists()) {
              const newDoc = {
                role: isSuperAdmin ? "RECTOR" : "DOCENTE",
                email: firebaseUser.email,
                displayName: firebaseUser.displayName,
                isSuperAdmin,
                status: isSuperAdmin ? "ACTIVE" : "PENDING",
                acceptedTerms: false,
                isProfileComplete: isSuperAdmin ? true : false,
                firstName: "",
                lastName: "",
                phone: "",
                teachingGrades: [],
                teachingCourses: [],
                teachingSubjectsList: [],
                weeklySchedule: [],
                createdAt: new Date().toISOString(),
                lastLogin: new Date().toISOString(),
              };
              await setDoc(userDocRef, newDoc);
            } else {
              await updateDoc(userDocRef, { lastLogin: new Date().toISOString() });
            }
          } catch (e) {
            console.warn("Fallo no bloqueante en verificación de perfil (posiblemente offline):", e);
          }
        };
        checkAndCreateUser();

        // 2. Suscribir inmediatamente en tiempo real a todos los canales (carga instantánea desde caché local)
        const unsubscribeProfile = onSnapshot(userDocRef, (docSnap) => {
          if (!docSnap.exists()) {
            const tempProfile: TeacherProfile = {
              ...DEFAULT_PROFILE,
              name: (firebaseUser.displayName || "USUARIO").toUpperCase(),
              email: firebaseUser.email || "",
              role: isSuperAdmin ? "RECTOR" : "DOCENTE",
              status: isSuperAdmin ? "ACTIVE" : "PENDING",
              isSuperAdmin,
            };
            setProfile(tempProfile);
            return;
          }
          const savedData = docSnap.data() as Partial<TeacherProfile>;
          
          // ── AUTO-PATCH: docenciainformatica2025@gmail.com ──────────────────
          if (firebaseUser.email === "docenciainformatica2025@gmail.com") {
            const updates: any = {};
            
            if (!savedData.firstName) {
              savedData.firstName = "JESUS ANTONIO";
              updates.firstName = "JESUS ANTONIO";
            }
            if (!savedData.lastName) {
              savedData.lastName = "RODRIGUEZ";
              updates.lastName = "RODRIGUEZ";
            }
            
            if ((savedData.weeklySchedule?.length ?? 0) === 0) {
              const derivedCourses = Array.from(new Set(DEFAULT_SCHEDULE_BLOCKS.map(b => `${normalizeGrade(b.grade)}-${b.course}`)));
              const derivedGrades = Array.from(new Set(DEFAULT_SCHEDULE_BLOCKS.map(b => normalizeGrade(b.grade))));
              
              savedData.weeklySchedule = DEFAULT_SCHEDULE_BLOCKS;
              savedData.teachingCourses = derivedCourses;
              savedData.teachingGrades = derivedGrades;
              
              updates.weeklySchedule = DEFAULT_SCHEDULE_BLOCKS;
              updates.teachingCourses = derivedCourses;
              updates.teachingGrades = derivedGrades;
            }
            
            if (Object.keys(updates).length > 0) {
              savedData.isProfileComplete = true;
              updates.isProfileComplete = true;
              updateDoc(userDocRef, updates).catch(e => console.warn("Offline patch", e));
            }
          }

          const currentSchedule = isSuperAdmin ? [] : (savedData.weeklySchedule || []);
          let currentCourses = savedData.teachingCourses || [];
          let currentGrades = savedData.teachingGrades || [];
          
          if (currentCourses.length === 0 && currentSchedule.length > 0) {
            currentCourses = Array.from(new Set(currentSchedule.map((b: any) => `${normalizeGrade(b.grade)}-${b.course}`)));
          }
          if (currentGrades.length === 0 && currentSchedule.length > 0) {
            currentGrades = Array.from(new Set(currentSchedule.map((b: any) => normalizeGrade(b.grade))));
          }

          const builtProfile: TeacherProfile = {
            ...DEFAULT_PROFILE,
            name: (
              savedData.firstName && savedData.lastName
                ? `${savedData.firstName} ${savedData.lastName}`
                : firebaseUser.displayName || "USUARIO"
            ).toUpperCase(),
            firstName: savedData.firstName || "",
            lastName: savedData.lastName || "",
            phone: savedData.phone || "",
            email: firebaseUser.email || "",
            photoURL: firebaseUser.photoURL || "",
            role: (savedData.role as Profile["role"]) || "DOCENTE",
            status: (savedData.status as Profile["status"]) || "ACTIVE",
            // "once accepted, always accepted": evitar rebote a false usando ref estable sin stale closure
            acceptedTerms: savedData.acceptedTerms === true
              || (typeof window !== "undefined" && localStorage.getItem(`edu_terms_accepted_${firebaseUser.uid}`) === "true")
              || acceptedTermsRef.current
              || false,
            isSuperAdmin,
            teachingGrades: currentGrades,
            teachingCourses: currentCourses,
            teachingSubjectsList: savedData.teachingSubjectsList || [],
            isProfileComplete: isSuperAdmin ? true : (savedData.isProfileComplete || false),
            weeklySchedule: currentSchedule,
          };

          if (builtProfile.acceptedTerms) {
            acceptedTermsRef.current = true;
          }
          setProfile(builtProfile);

          if (typeof window !== "undefined") {
            localStorage.setItem("offline_user", JSON.stringify({
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName,
              photoURL: firebaseUser.photoURL
            }));
            localStorage.setItem("offline_profile", JSON.stringify(builtProfile));
            localStorage.setItem(`edu_profile_${firebaseUser.email?.toLowerCase()}`, JSON.stringify(builtProfile));
          }

          if (builtProfile.weeklySchedule && builtProfile.weeklySchedule.length > 0) {
            setSchedule(blocksToEntries(builtProfile.weeklySchedule));
          }
        }, (err) => {
          console.warn("Error en tiempo real (perfil):", err);
        });
        unsubs.push(unsubscribeProfile);

        // Estudiantes
        const studentsQuery = collection(db, "students");
        const unsubscribeStudents = onSnapshot(studentsQuery, (snap) => {
          const firestoreStudents = snap.docs.map(d => {
            const data = d.data();
            let computedAvg = data.avgGrade || 0;
            if (data.grades && data.grades.length > 0) {
              const validScores = data.grades.filter((g: any) => g.type !== 'participation').map((g: any) => g.score);
              const baseAvg = validScores.length > 0 ? validScores.reduce((a: number, b: number) => a + b, 0) / validScores.length : 0;
              const bonus = data.grades.filter((g: any) => g.type === 'participation').reduce((a: number, b: any) => a + (b.score * 0.02), 0);
              computedAvg = Number(Math.min(5.0, baseAvg + bonus).toFixed(1));
            }

            return {
              id: d.id,
              ...data,
              avgGrade: computedAvg,
              grado: normalizeGrade(data.grado as string),
              curso: (data.curso || "").toString().trim().toUpperCase(),
            } as Student;
          });
          if (firestoreStudents.length > 0 || !snap.metadata.fromCache) {
            setStudents(firestoreStudents);
            if (typeof window !== "undefined") {
              const win = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
              const persistStudents = () => {
                try { localStorage.setItem("edu_students", JSON.stringify(firestoreStudents)); } catch (_) {}
              };
              if (typeof win.requestIdleCallback === "function") {
                win.requestIdleCallback(persistStudents, { timeout: 1500 });
              } else {
                setTimeout(persistStudents, 350);
              }
            }
          }
          setStudentsLoading(false);
        }, (err) => {
          console.warn("Error en tiempo real (estudiantes):", err);
          setStudentsLoading(false);
        });
        unsubs.push(unsubscribeStudents);

        // Agenda
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
        const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().slice(0, 10);
        const agendaQuery = query(
          collection(db, "agendaNotes"),
          where("date", ">=", thirtyDaysAgoStr)
        );
        const unsubscribeAgenda = onSnapshot(agendaQuery, (snap) => {
          const notes = snap.docs.map(d => ({ id: d.id, ...d.data() } as AgendaNote));
          if (notes.length > 0 || !snap.metadata.fromCache) {
            setAgendaNotes(notes);
            if (typeof window !== "undefined") {
              try { localStorage.setItem("edu_agendaNotes", JSON.stringify(notes)); } catch (_) {}
            }
          }
        }, (err) => {
          console.warn("Error en tiempo real (agenda):", err);
        });
        unsubs.push(unsubscribeAgenda);

        // Currículo
        const unsubscribeCurriculum = onSnapshot(collection(db, "curriculum"), (snap) => {
          const items = snap.docs.map(d => ({ id: d.id, ...d.data() } as Curriculum));
          if (items.length > 0 || !snap.metadata.fromCache) {
            setCurriculum(items);
            if (typeof window !== "undefined") {
              try { localStorage.setItem("edu_curriculum", JSON.stringify(items)); } catch (_) {}
            }
          }
        }, (err) => {
          console.warn("Error en tiempo real (currículo):", err);
        });
        unsubs.push(unsubscribeCurriculum);

        const unsubscribeMaster = onSnapshot(doc(db, "settings", "masterData"), (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Partial<MasterData>;
            setMasterData(prev => {
              const next = {
                ...prev,
                ...data,
                periodStatus: { ...prev.periodStatus, ...(data.periodStatus || {}) }
              };
              if (typeof window !== "undefined") {
                try { localStorage.setItem("edu_masterData", JSON.stringify(next)); } catch(_) {}
              }
              return next;
            });
          }
        }, (err) => {
          console.warn("Error en tiempo real (settings/masterData):", err);
        });
        unsubs.push(unsubscribeMaster);

        // Carga de datos offline restantes al iniciar sesión
        if (typeof window !== "undefined") {
          const ls = localStorage.getItem("edu_students");
          if (ls) setStudents(JSON.parse(ls));
          const la = localStorage.getItem("edu_agendaNotes");
          if (la) setAgendaNotes(JSON.parse(la));
          const lc = localStorage.getItem("edu_curriculum");
          if (lc) setCurriculum(JSON.parse(lc));
          const lmd = localStorage.getItem("edu_masterData");
          if (lmd) setMasterData(JSON.parse(lmd));
          const lsub = localStorage.getItem("edu_subjects");
          if (lsub) setSubjects(JSON.parse(lsub));
        }

        setUser(firebaseUser);
      } else {
        // Si no hay firebaseUser pero tenemos sesión cacheada (útil si falla indexedDB o auth timeout)
        const hasOfflineUser = typeof window !== "undefined" ? localStorage.getItem("offline_user") : null;
        const hasOfflineProfile = typeof window !== "undefined" ? localStorage.getItem("offline_profile") : null;
        
        if (hasOfflineUser && hasOfflineProfile) {
          try {
            console.log("Restaurando sesión offline desde localStorage (Fallback de seguridad)");
            setUser(JSON.parse(hasOfflineUser));
            const offlineProfile = JSON.parse(hasOfflineProfile);
            setProfile(offlineProfile);
            if (offlineProfile.weeklySchedule && offlineProfile.weeklySchedule.length > 0) {
              setSchedule(blocksToEntries(offlineProfile.weeklySchedule));
            }
            if (typeof window !== "undefined") {
              const ls = localStorage.getItem("edu_students");
              if (ls) setStudents(JSON.parse(ls));
              const la = localStorage.getItem("edu_agendaNotes");
              if (la) setAgendaNotes(JSON.parse(la));
              const lc = localStorage.getItem("edu_curriculum");
              if (lc) setCurriculum(JSON.parse(lc));
              const lmd = localStorage.getItem("edu_masterData");
              if (lmd) setMasterData(JSON.parse(lmd));
              const lsub = localStorage.getItem("edu_subjects");
              if (lsub) setSubjects(JSON.parse(lsub));
            }
            setStudentsLoading(false);
            setAuthLoading(false);
            return;
          } catch (e) {
            console.error("Error al parsear usuario offline:", e);
          }
        }

        acceptedTermsRef.current = false;
        setUser(null);
        setProfile(DEFAULT_PROFILE);
        setSchedule(blocksToEntries(DEFAULT_SCHEDULE_BLOCKS));
      }

      setAuthLoading(false);
    });

    // SAFETY TIMEOUT: Salida ultrarrápida si Auth tarda más de 1.2s
    const safetyTimeout = setTimeout(() => {
      setAuthLoading(prev => {
        if (prev) console.log("Carga ultrarrápida: resolviendo sesión inmediatamente.");
        return false;
      });
    }, 300);

    return () => {
      unsubscribe();
      unsubs.forEach(unsub => unsub());
      clearTimeout(safetyTimeout);
    };
  }, []);

  // ── UPDATE PROFILE ─────────────────────────────────────────────────────────
  const updateProfile = async (updates: Partial<TeacherProfile>) => {
    if (!user) return;
    try {
      const merged: TeacherProfile = { ...profile, ...updates };

      if (updates.firstName !== undefined || updates.lastName !== undefined) {
        merged.name = toTitleCase(`${merged.firstName} ${merged.lastName}`) || merged.name;
      }

      // isProfileComplete = tiene nombre Y (tiene grados manuales OR tiene horario configurado)
      const hasSchedule = (merged.weeklySchedule || []).length > 0;
      const hasManualGrades = (merged.teachingGrades || []).length > 0;
      if (merged.firstName && merged.lastName && (hasManualGrades || hasSchedule)) {
        merged.isProfileComplete = true;
      }

      // Sincronizar teachingCourses y teachingGrades automáticamente desde el horario
      if (hasSchedule) {
        const scheduleCourses = [...new Set(merged.weeklySchedule.map(b => {
          if (!b.course) return normalizeGrade(b.grade || "");
          if (b.course.includes("-")) return b.course;
          const cleanG = normalizeGrade(b.grade || "").replace("°", "").trim();
          return cleanG ? `${cleanG}-${b.course}` : b.course;
        }))].filter(Boolean);
        const scheduleGrades  = [...new Set(merged.weeklySchedule.map(b => normalizeGrade(b.grade)))];
        const scheduleSubjects = [...new Set(merged.weeklySchedule.map(b => (b.subject || "").toUpperCase()))];
        if (!hasManualGrades || (merged.teachingCourses || []).length === 0) {
          merged.teachingCourses = scheduleCourses;
          merged.teachingGrades = scheduleGrades;
          merged.teachingSubjectsList = scheduleSubjects;
        }
      }

      if (updates.weeklySchedule) {
        setSchedule(blocksToEntries(updates.weeklySchedule));
      }

      setProfile(merged);

      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("offline_profile", JSON.stringify(merged));
          if (merged.email) {
            localStorage.setItem(`edu_profile_${merged.email.toLowerCase()}`, JSON.stringify(merged));
          }
        } catch (_) {}
      }

      if (user.uid && !user.uid.startsWith("offline-") && !user.uid.startsWith("mock-")) {
        await syncFirestoreNonBlocking(
          updateDoc(doc(db, "users", user.uid), {
            firstName: merged.firstName,
            lastName: merged.lastName,
            phone: merged.phone,
            teachingGrades: merged.teachingGrades,
            teachingCourses: merged.teachingCourses,
            teachingSubjectsList: merged.teachingSubjectsList,
            weeklySchedule: merged.weeklySchedule,
            isProfileComplete: merged.isProfileComplete,
            displayName: merged.name,
          }),
          "updateProfile"
        );
      }
    } catch (err) {
      console.error("Error al actualizar perfil:", err);
      throw err;
    }
  };

  // ── USER MANAGEMENT ───────────────────────────────────────────────────────
  const refreshUsers = React.useCallback(async () => {
    try {
      const usersSnap = await getDocs(collection(db, "users"));
      const usersList = usersSnap.docs.map(d => ({ uid: d.id, ...d.data() } as AppUser));
      setAllUsers(usersList);
    } catch (err) {
      console.error("Error al cargar usuarios:", err);
    }
  }, []);

  const loginOffline = async (emailToUse?: string) => {
    const targetEmail = (emailToUse || "docente.local@ietaba.edu.co").toLowerCase();
    
    // 1. Intentar restaurar sesión cacheada global
    const cachedUserRaw = typeof window !== "undefined" ? localStorage.getItem("offline_user") : null;
    const cachedProfileRaw = typeof window !== "undefined" ? localStorage.getItem("offline_profile") : null;
    
    if (cachedUserRaw && cachedProfileRaw) {
      try {
        const cachedUser = JSON.parse(cachedUserRaw);
        const cachedProfile = JSON.parse(cachedProfileRaw);
        setUser(cachedUser);
        setProfile(cachedProfile);
        if (cachedProfile.weeklySchedule && cachedProfile.weeklySchedule.length > 0) {
          setSchedule(blocksToEntries(cachedProfile.weeklySchedule));
        }
        if (typeof window !== "undefined") {
          const ls = localStorage.getItem("edu_students");
          if (ls) setStudents(JSON.parse(ls));
          const la = localStorage.getItem("edu_agendaNotes");
          if (la) setAgendaNotes(JSON.parse(la));
          const lc = localStorage.getItem("edu_curriculum");
          if (lc) setCurriculum(JSON.parse(lc));
          const lmd = localStorage.getItem("edu_masterData");
          if (lmd) setMasterData(JSON.parse(lmd));
          const lsub = localStorage.getItem("edu_subjects");
          if (lsub) setSubjects(JSON.parse(lsub));
        }
        setStudentsLoading(false);
        setAuthLoading(false);
        return;
      } catch (e) {
        console.warn("Error parseando usuario offline:", e);
      }
    }
    
    // 2. Si no hay caché global, buscar por email específico en este dispositivo
    const individualProfileRaw = typeof window !== "undefined" ? localStorage.getItem(`edu_profile_${targetEmail}`) : null;
    let profileData: Profile;
    const offlineUid = "offline-uid-123";
    if (individualProfileRaw) {
      profileData = JSON.parse(individualProfileRaw);
    } else if (process.env.NODE_ENV !== "development") {
      throw new Error(
        "No hay una sesión previa guardada en este dispositivo. Conéctate a internet para iniciar sesión por primera vez."
      );
    } else {
      profileData = {
        email: targetEmail,
        name: "Docente (Modo Local)",
        institution: INSTITUTION_FULL_NAME,
        role: "DOCENTE",
        status: "ACTIVE",
        acceptedTerms: true,
        isProfileComplete: true,
        firstName: "",
        lastName: "",
        phone: "",
        location: "",
        teachingGrades: [],
        teachingCourses: [],
        teachingSubjectsList: [],
        weeklySchedule: DEFAULT_SCHEDULE_BLOCKS
      } as Profile;
    }

    const offlineUser = {
      uid: offlineUid,
      email: profileData.email,
      displayName: profileData.name,
      photoURL: profileData.photoURL || ""
    };

    if (typeof window !== "undefined") {
      localStorage.setItem("offline_user", JSON.stringify(offlineUser));
      localStorage.setItem("offline_profile", JSON.stringify(profileData));
    }

    setUser(offlineUser as any);
    setProfile(profileData);
    setSchedule(blocksToEntries(profileData.weeklySchedule || []));
    if (typeof window !== "undefined") {
      const ls = localStorage.getItem("edu_students");
      if (ls) setStudents(JSON.parse(ls));
      const la = localStorage.getItem("edu_agendaNotes");
      if (la) setAgendaNotes(JSON.parse(la));
      const lc = localStorage.getItem("edu_curriculum");
      if (lc) setCurriculum(JSON.parse(lc));
      const lmd = localStorage.getItem("edu_masterData");
      if (lmd) setMasterData(JSON.parse(lmd));
      const lsub = localStorage.getItem("edu_subjects");
      if (lsub) setSubjects(JSON.parse(lsub));
    }
    setStudentsLoading(false);
    setAuthLoading(false);
  };

  const loginWithEmail = async (email: string, pass: string) => {
    if (typeof window !== "undefined" && !navigator.onLine) {
      await loginOffline(email);
      return;
    }

    try {
      const { signInWithEmailAndPassword } = await import("firebase/auth");
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (err: any) {
      if (err?.code === "auth/network-request-failed" || err?.message?.includes("network")) {
        console.warn("Fallo de red en Firebase. Activando Modo Local Offline...");
        await loginOffline(email);
        return;
      }
      throw err;
    }
  };

  const updateUserRole = async (uid: string, role: Profile["role"]) => {
    try {
      await updateDoc(doc(db, "users", uid), { role, status: "ACTIVE" });
      await refreshUsers();
    } catch (err) {
      console.error("Error al actualizar rol de usuario:", err);
    }
  };

  const createEmailUser = async (email: string, pass: string, name: string, role: Profile["role"]) => {
    const { initializeApp, deleteApp } = await import("firebase/app");
    const { getAuth, createUserWithEmailAndPassword, signOut: secondarySignOut } = await import("firebase/auth");
    // App secundaria efímera para registrar sin cerrar la sesión del administrador actual
    const secondaryApp = initializeApp(firebaseConfig, `user-creator-${Date.now()}`);
    const secondaryAuth = getAuth(secondaryApp);
    try {
      const res = await createUserWithEmailAndPassword(secondaryAuth, email, pass);
      await setDoc(doc(db, "users", res.user.uid), {
        email,
        displayName: name,
        role,
        status: "ACTIVE",
        acceptedTerms: false,
        isProfileComplete: false,
        firstName: "",
        lastName: "",
        teachingGrades: [],
        teachingCourses: [],
        teachingSubjectsList: [],
        weeklySchedule: [],
        createdAt: new Date().toISOString(),
      });
      await refreshUsers();
    } catch (err) {
      console.error("Error al crear usuario por email:", err);
      throw err;
    } finally {
      await secondarySignOut(secondaryAuth).catch(() => {});
      await deleteApp(secondaryApp).catch(() => {});
    }
  };


  const resetPassword = async (email: string) => {
    const { sendPasswordResetEmail } = await import("firebase/auth");
    await sendPasswordResetEmail(auth, email);
  };

  const acceptTerms = async () => {
    if (!user) return;
    acceptedTermsRef.current = true;
    
    // 1. Update local state immediately (optimistic UI — no wait for Firestore)
    setProfile(prev => ({ ...prev, acceptedTerms: true }));
    
    // 2. Persist to ALL localStorage keys (multi-layer fallback)
    try {
      const uid = user.uid;
      // Primary key: uid-based
      localStorage.setItem(`edu_terms_accepted_${uid}`, "true");
      // Secondary key: update the offline_profile cache so even a full cold reload works
      const offlineRaw = localStorage.getItem("offline_profile");
      if (offlineRaw) {
        const offlineProfile = JSON.parse(offlineRaw);
        offlineProfile.acceptedTerms = true;
        localStorage.setItem("offline_profile", JSON.stringify(offlineProfile));
      }
      // Tertiary key: email-based profile cache
      if (user.email) {
        const emailKey = `edu_profile_${user.email.toLowerCase()}`;
        const emailRaw = localStorage.getItem(emailKey);
        if (emailRaw) {
          const emailProfile = JSON.parse(emailRaw);
          emailProfile.acceptedTerms = true;
          localStorage.setItem(emailKey, JSON.stringify(emailProfile));
        }
      }
    } catch { /* localStorage unavailable — skip */ }
    
    // 3. Persist to Firestore (non-blocking — try updateDoc first, fallback to setDoc merge)
    try {
      await updateDoc(doc(db, "users", user.uid), { acceptedTerms: true });
    } catch (err) {
      console.warn("[acceptTerms] updateDoc failed, retrying with setDoc merge:", err);
      try {
        const { setDoc } = await import("firebase/firestore");
        await setDoc(doc(db, "users", user.uid), { acceptedTerms: true }, { merge: true });
      } catch (err2) {
        console.warn("[acceptTerms] setDoc merge also failed. Will rely on local cache.", err2);
      }
    }
  };

  // ── PERSISTENCIA LOCAL (Configuraciones y Caché de UI) ────────────────────
  useEffect(() => {
    const savedMasterData = localStorage.getItem("edu_masterData");
    const savedSubjects   = localStorage.getItem("edu_subjects");

    localStorage.removeItem("edu_schedule");
    const cachedStudents = localStorage.getItem("edu_students");
    if (cachedStudents) {
      try {
        const parsedStudents = JSON.parse(cachedStudents);
        if (parsedStudents && parsedStudents.length > 0) {
          setStudents(prev => prev.length === 0 ? parsedStudents : prev);
        }
      } catch { /* ignore */ }
    }
    
    if (savedMasterData) {
      try { 
        const parsed = JSON.parse(savedMasterData);
        setMasterData(prev => ({
          ...prev,
          subjects: parsed.subjects || prev.subjects,
          grades: parsed.grades || prev.grades,
          teachers: parsed.teachers || prev.teachers,
          courses: parsed.courses || prev.courses
        })); 
      } catch { /* ignore */ }
    }
    if (savedSubjects) try { setSubjects(JSON.parse(savedSubjects)); } catch { /* ignore */ }
  }, []);

  // ── PERSISTENCIA LOCAL CON DEBOUNCE ────────────────────────────────────────
  // Escritura diferida 400ms para evitar micro-freezes en dispositivos lentos (USB).
  // Si masterData o subjects cambian varias veces en ráfaga, solo escribe una vez.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem("edu_masterData", JSON.stringify(masterData));
        localStorage.setItem("edu_subjects", JSON.stringify(subjects));
      } catch (e) {
        console.warn("localStorage no disponible:", e);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [masterData, subjects]);

  // ── AUTO-SYNC STUDENTS DATA TO MASTER DATA ────────────────────────────────
  useEffect(() => {
    if (students.length === 0) return;
    
    // Extraer grados y cursos únicos desde la colección de estudiantes (normalizados)
    const uniqueGrades = Array.from(new Set(students.map(s => normalizeGrade(s.grado)))).filter(Boolean) as string[];
    const uniqueCourses = Array.from(new Set(students.map(s => s.curso?.toUpperCase()))).filter(Boolean) as string[];

    setMasterData(prev => {
      let changed = false;
      const newGradesList = [...prev.grades];
      const newCoursesList = [...prev.courses];

      for (const g of uniqueGrades) {
        if (!newGradesList.includes(g)) {
          newGradesList.push(g);
          changed = true;
        }
      }

      for (const c of uniqueCourses) {
        if (!newCoursesList.includes(c)) {
          newCoursesList.push(c);
          changed = true;
        }
      }

      if (changed) {
        // Filtrar entradas mixtas previas (ej: "5-1") para mantener limpieza
        const cleanGrades = Array.from(new Set([...prev.grades, ...newGradesList])).filter(g => !g.includes("-"));
        const cleanCourses = Array.from(new Set([...prev.courses, ...newCoursesList])).filter(c => !c.includes("-"));

        return {
          ...prev,
          grades: cleanGrades,
          courses: cleanCourses
        };
      }
      return prev;
    });
  }, [students]);

  // NOTA: El auto-reparador de currículo fue eliminado porque causaba un bucle de
  // sobreescritura en Firestore (se activaba en cada cambio de estado de curriculum,
  // borrando los estados covered/active marcados por el docente). Si se requiere
  // una reparación de datos, debe ejecutarse como operación manual de administración.

  const updateStudent = async (id: string, updates: Partial<Student>) => {
    try {
      updateStudentsAndCache(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
      await syncFirestoreNonBlocking(updateDoc(doc(db, "students", id), updates), "updateStudent");
    } catch (err) {
      console.error("Error al actualizar estudiante:", err);
    }
  };

  const updateMasterItem = (category: keyof MasterData, oldValue: string, newValue: string) => {
    updateMasterDataAndCache(prev => {
      let finalValue = newValue;
      if (category === "grades") finalValue = normalizeGrade(newValue);
      const current = prev[category];
      if (Array.isArray(current)) {
        const updated = current.map(item => item === oldValue ? finalValue : item);
        return { ...prev, [category]: updated };
      }
      return prev;
    });
  };

  const removeMasterItem = (key: keyof MasterData, itemToDelete: string) => {
    updateMasterDataAndCache(prev => {
      const current = prev[key];
      if (Array.isArray(current)) {
        return { ...prev, [key]: current.filter(item => item !== itemToDelete) };
      }
      return prev;
    });
  };

  // ── HELPERS ───────────────────────────────────────────────────────────────
  const logout = async () => {
    acceptedTermsRef.current = false;
    if (typeof window !== "undefined") {
      localStorage.removeItem("demo_role");
      localStorage.removeItem("offline_user");
      localStorage.removeItem("offline_profile");
      localStorage.removeItem("edu_students");
      localStorage.removeItem("edu_agendaNotes");
      localStorage.removeItem("edu_curriculum");
      localStorage.removeItem("edu_directorio");
      localStorage.removeItem("edu_masterData");
      localStorage.removeItem("edu_subjects");
      
      const keysToRemove = Object.keys(localStorage).filter(
        k => k.startsWith("edu_profile_") || k.startsWith("edu_terms_accepted_")
      );
      keysToRemove.forEach(k => localStorage.removeItem(k));
    }
    await signOut(auth);
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  /** Actualiza datos maestros (grados/materias/docentes).
   *  Estrategia: SOLO AGREGA elementos nuevos, nunca elimina los existentes.
   *  Si se pasa una lista vacía, se ignora para proteger la información.
   */
  const updateMasterData = (key: keyof MasterData, listaNueva: string[]) => {
    if (listaNueva.length === 0) return;
    updateMasterDataAndCache(prev => {
      let finalLista = listaNueva;
      if (key === "grades") {
        finalLista = listaNueva.map(g => normalizeGrade(g));
      }
      
      const current = prev[key];
      if (Array.isArray(current)) {
        const fusionada = Array.from(new Set([...current, ...finalLista]));
        return { ...prev, [key]: fusionada };
      }
      return prev;
    });
  };

  /** Elimina un elemento de datos maestros SOLO si se confirma explícitamente.
   *  Uso interno para borrados individuales desde la UI.
   */
  const togglePeriodStatus = (periodId: string, status: "open" | "closed") => {
    updateMasterDataAndCache(prev => ({
      ...prev,
      periodStatus: { ...prev.periodStatus, [periodId]: status }
    }));
  };

  const setActivePeriod = (periodId: string) => {
    updateMasterDataAndCache(prev => ({ ...prev, activePeriod: periodId }));
  };

  const addStudent = async (student: Omit<Student, "id">) => {
    try {
      const cleanDoc = String(student.nroDocumento || "").trim();
      const studentId = `st-${cleanDoc || Date.now()}`.replace(/\s+/g, "-");
      const withAudit: Student = {
        ...student,
        id: studentId,
        grado: normalizeGrade(student.grado),
        curso: (student.curso || "").toString().trim().toUpperCase(),
        audit: {
          createdBy: profile.name || "SISTEMA",
          createdAt: new Date().toISOString()
        }
      } as Student;
      updateStudentsAndCache(prev => {
        const mapa = new Map(prev.map(s => [s.id, s]));
        mapa.set(studentId, withAudit);
        return Array.from(mapa.values());
      });
      await syncFirestoreNonBlocking(setDoc(doc(db, "students", studentId), withAudit), "addStudent");
    } catch (err) {
      console.error("Error al añadir estudiante en Firestore:", err);
      throw err;
    }
  };

  /** Importa estudiantes a Firestore con estrategia de fusión (merge) y soporte de borrado:
   *  - Si el estudiante YA existe: actualiza solo los campos del CSV, conserva el resto
   *  - Si es NUEVO: lo crea
   *  - Si está en deleteIds: lo marca como inactivo (isActive: false)
   */
  const importStudents = async (incoming: any[], deleteIds: string[] = []) => {
    const LIMITE_LOTE = 400;
    const novelties: { student: string, oldRoom: string, newRoom: string }[] = [];
    const notFound: string[] = [];

    const conIds: Student[] = [];

    for (const s of incoming) {
      const studentId = `st-${s.nroDocumento}`.replace(/\s+/g, "-");
      const existing = students.find(ex => ex.id === studentId || ex.nroDocumento === s.nroDocumento);
      
      if (existing) {
        // Registrar novedad si cambia de salón
        if (normalizeGrade(existing.grado) !== normalizeGrade(s.grado) || existing.curso !== s.curso) {
          const nov = {
            student: `${existing.primerApellido} ${existing.primerNombre}`,
            document: existing.nroDocumento,
            oldRoom: `${existing.grado}-${existing.curso}`,
            newRoom: `${s.grado}-${s.curso}`
          };
          novelties.push(nov);

          // Crear TAREA automática para subsanar/atender el traslado
          addAgendaNote({
            date: new Date().toISOString().slice(0, 10),
            course: s.curso,
            subject: "GENERAL",
            type: "TASK",
            content: `[SUBSANAR] Confirmar traslado de alumno: ${nov.student} desde ${nov.oldRoom} hacia ${nov.newRoom}.`,
            isCompleted: false
          });
        }
        
        conIds.push({
          ...existing,
          grado: s.grado,
          curso: s.curso,
          isActive: true,
          audit: {
            createdBy: existing.audit?.createdBy || "SISTEMA",
            createdAt: existing.audit?.createdAt || new Date().toISOString(),
            updatedBy: profile.name || "SISTEMA",
            updatedAt: new Date().toISOString()
          }
        });
      } else if (s.primerNombre) {
        // Es un estudiante completamente nuevo (tiene nombre)
        conIds.push({
          ...s,
          id: studentId,
          isActive: true,
          avgGrade: s.avgGrade || 0,
          attendance: s.attendance || "100%",
          audit: {
            createdBy: profile.name || "SISTEMA",
            createdAt: new Date().toISOString()
          }
        });
      } else {
        // No existe y el docente no envió nombre (error de búsqueda)
        notFound.push(s.nroDocumento);
        
        // Crear TAREA automática para reporte de error de documento
        addAgendaNote({
          date: new Date().toISOString().slice(0, 10),
          course: s.curso || "SIN ASIGNAR",
          subject: "GENERAL",
          type: "TASK",
          content: `[ATENDER] Estudiante con Doc. ${s.nroDocumento} no encontrado en Base Maestra durante carga de salón ${s.grado}-${s.curso}.`,
          isCompleted: false
        });
      }
    }

    // Procesar bajas
    const deletesToApply: Student[] = [];
    for (const id of deleteIds) {
      const existing = students.find(ex => ex.id === id);
      if (existing) {
        deletesToApply.push({
          ...existing,
          isActive: false,
          audit: {
            ...existing.audit,
            updatedBy: profile.name || "SISTEMA",
            updatedAt: new Date().toISOString()
          }
        } as Student);
      }
    }

    updateStudentsAndCache(prev => {
      const mapa = new Map(prev.map(s => [s.id, s]));
      for (const nuevo of conIds) {
        const existente = mapa.get(nuevo.id);
        mapa.set(nuevo.id, existente ? { ...existente, ...nuevo } : nuevo);
      }
      for (const del of deletesToApply) {
        const existente = mapa.get(del.id);
        if (existente) {
          mapa.set(del.id, { ...existente, isActive: false, audit: del.audit });
        }
      }
      return Array.from(mapa.values());
    });

    const allOperations = [...conIds, ...deletesToApply];
    for (let i = 0; i < allOperations.length; i += LIMITE_LOTE) {
      const lote = writeBatch(db);
      const porcion = allOperations.slice(i, i + LIMITE_LOTE);
      for (const estudiante of porcion) {
        lote.set(doc(db, "students", estudiante.id), estudiante, { merge: true });
      }
      await syncFirestoreNonBlocking(lote.commit(), "importStudents batch");
    }
    return { novelties, notFound };
  };

  /** Mark a student as inactive in Firestore */
  const removeStudent = async (id: string) => {
    updateStudentsAndCache(prev => prev.map(s => s.id === id ? { ...s, isActive: false } : s));
    await syncFirestoreNonBlocking(updateDoc(doc(db, "students", id), { isActive: false }), "removeStudent");
  };

  const updateDetailedGrades = async (studentId: string, subjectId: string, periodId: string, detailed: DetailedGrades) => {
    try {
      const student = students.find(s => s.id === studentId);
      if (!student) return;

      const subjectGrades = student.detailedGrades?.[subjectId] || {};
      const newDetailedGrades = {
        ...(student.detailedGrades || {}),
        [subjectId]: {
          ...subjectGrades,
          [periodId]: detailed
        }
      };

      const tempStudent = { ...student, detailedGrades: newDetailedGrades };
      const summary = calculateStudentAcademicSummary(tempStudent, periodId);
      
      const firestoreUpdates = {
        [`detailedGrades.${subjectId}.${periodId}`]: detailed,
        avgGrade: summary.periodAvg 
      };

      updateStudentsAndCache(prev => prev.map(s => s.id === studentId ? { ...s, detailedGrades: newDetailedGrades, avgGrade: summary.periodAvg } : s));
      await syncFirestoreNonBlocking(updateDoc(doc(db, "students", studentId), firestoreUpdates), "updateDetailedGrades");
    } catch (err) {
      console.error("Error al actualizar notas detalladas:", err);
    }
  };

  /** Bulk update for detailed grades (Import strategy) */
  const importDetailedGrades = async (subjectId: string, periodId: string, data: { studentId: string, detailed: DetailedGrades }[]) => {
    try {
      const LIMITE_LOTE = 500;
      const allUpdates: { studentId: string; updates: any; firestoreUpdates: any; localUpdates: any }[] = [];

      for (const item of data) {
        const student = students.find(s => s.id === item.studentId);
        if (!student) continue;

        const subjectGrades = student.detailedGrades?.[subjectId] || {};
        const newDetailedGrades = {
          ...(student.detailedGrades || {}),
          [subjectId]: {
            ...subjectGrades,
            [periodId]: item.detailed
          }
        };

        const tempStudent = { ...student, detailedGrades: newDetailedGrades };
        const summary = calculateStudentAcademicSummary(tempStudent, periodId);
        const firestoreUpdates = { 
          [`detailedGrades.${subjectId}.${periodId}`]: item.detailed,
          avgGrade: summary.periodAvg 
        };
        const localUpdates = {
          detailedGrades: newDetailedGrades,
          avgGrade: summary.periodAvg
        };
        allUpdates.push({ studentId: item.studentId, updates: firestoreUpdates, firestoreUpdates, localUpdates });
      }

      // 1. Update local state & localStorage immediately (0ms offline-first)
      updateStudentsAndCache(prev => {
        const mapa = new Map(prev.map(s => [s.id, s]));
        for (const up of allUpdates) {
          const s = mapa.get(up.studentId);
          if (s) mapa.set(up.studentId, { ...s, ...up.localUpdates });
        }
        return Array.from(mapa.values());
      });

      // 2. Execute in batches non-blockingly when offline
      for (let i = 0; i < allUpdates.length; i += LIMITE_LOTE) {
        const batch = writeBatch(db);
        const chunk = allUpdates.slice(i, i + LIMITE_LOTE);
        for (const up of chunk) {
          batch.update(doc(db, "students", up.studentId), up.firestoreUpdates);
        }
        await syncFirestoreNonBlocking(batch.commit(), "importDetailedGrades batch");
      }
    } catch (err) {
      console.error("Error en importación masiva de notas:", err);
      throw err;
    }
  };

  const updateSingleDetailedGrade = async (studentId: string, subjectId: string, periodId: string, category: keyof DetailedGrades, index: number, score: number | null) => {
    try {
      const student = students.find(s => s.id === studentId);
      if (!student) return;

      // ── DEEP COPY SEGURO para no mutar el estado de React directamente ──
      const existingPeriodData = student.detailedGrades?.[subjectId]?.[periodId];
      const currentSubjectGrades: DetailedGrades = {
        sb:  existingPeriodData?.sb  ? [...existingPeriodData.sb]  : Array(8).fill(null),
        sbh: existingPeriodData?.sbh ? [...existingPeriodData.sbh] : Array(8).fill(null),
        sr:  existingPeriodData?.sr  ? [...existingPeriodData.sr]  : Array(5).fill(null),
        cv:  existingPeriodData?.cv  ? [...existingPeriodData.cv]  : Array(3).fill(null),
        aut: existingPeriodData?.aut !== undefined ? existingPeriodData.aut : null,
        rec: existingPeriodData?.rec !== undefined ? existingPeriodData.rec : null,
      };

      if (category === 'aut') {
        currentSubjectGrades.aut = score;
      } else if (category === 'rec') {
        currentSubjectGrades.rec = score;
      } else {
        // Asegurar que el array tiene suficiente longitud para el slot solicitado
        const arr = currentSubjectGrades[category] as (number | null)[];
        while (arr.length <= index) arr.push(null);
        arr[index] = score;
        currentSubjectGrades[category] = arr as any;
      }

      await updateDetailedGrades(studentId, subjectId, periodId, currentSubjectGrades);
    } catch (err) {
      console.error("Error al actualizar nota individual:", err);
      throw err;
    }
  };

  /**
   * Agrega o actualiza UNA nota en el historial de sesión de un estudiante.
   * Estrategia: optimistic update local inmediato + escritura a Firestore asíncrona.
   * Para guardar N notas de golpe (modo lista), usa addGradesBatch.
   */
  const addGrade = async (studentId: string, grade: Omit<Grade, "id">) => {
    try {
      const student = students.find(s => s.id === studentId);
      if (!student) return;

      const periodId = grade.periodId || masterData.activePeriod || "p1";

      // Formatear título
      let formattedTitle = grade.title;
      const match = grade.title.match(/^\[([^\]]+)\]\s*(.*)$/);
      if (match) {
        const [, subj, rest] = match;
        formattedTitle = `[${subj.toUpperCase()}] ${toTitleCase(rest)}`;
      } else {
        formattedTitle = toTitleCase(grade.title);
      }

      const currentGrades = student.grades || [];
      const newGrades = [...currentGrades];

      const existingIndex = newGrades.findIndex(g =>
        g.periodId === periodId && (
          (grade.category !== undefined && g.category === grade.category && g.slotIndex === grade.slotIndex) ||
          g.title?.toLowerCase() === formattedTitle.toLowerCase()
        )
      );

      if (existingIndex > -1) {
        newGrades[existingIndex] = {
          ...newGrades[existingIndex],
          score: grade.score,
          date: grade.date || new Date().toISOString(),
          type: grade.type,
          title: formattedTitle,
          category: grade.category,
          slotIndex: grade.slotIndex,
        };
      } else {
        newGrades.push({
          ...grade,
          periodId,
          title: formattedTitle,
          id: `grade-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        });
      }

      const validScores = newGrades.filter(g => g.type !== 'participation').map(g => g.score);
      let newAvg = validScores.length > 0
        ? validScores.reduce((a, b) => a + b, 0) / validScores.length
        : 0;
      // Bonificación por participación: +0.02 por nota (máx 5.0)
      const bonus = newGrades.filter(g => g.type === 'participation').reduce((a, b) => a + (b.score * 0.02), 0);
      newAvg = Math.min(5.0, newAvg + bonus);

      const updates = { grades: newGrades, avgGrade: Number(newAvg.toFixed(2)) };

      // 1. Optimistic update local + localStorage (instantáneo, sin esperar red)
      updateStudentsAndCache(prev => prev.map(s => s.id === studentId ? { ...s, ...updates } : s));

      // 2. Sincronizar a Firestore (no bloquea el flujo si falla u offline)
      await syncFirestoreNonBlocking(updateDoc(doc(db, "students", studentId), updates), "addGrade");
    } catch (err) {
      console.error("Error al añadir o actualizar nota:", err);
    }
  };

  /**
   * Guarda N notas en Firestore usando WriteBatch (máx 500 por lote).
   * Usar en modo lista cuando se califica a múltiples estudiantes a la vez.
   * Retorna un array de IDs de estudiantes actualizados correctamente.
   */
  const addGradesBatch = async (
    entries: { studentId: string; grade: Omit<Grade, "id"> }[]
  ): Promise<string[]> => {
    if (entries.length === 0) return [];
    const BATCH_SIZE = 490; // Firestore límite: 500 ops/batch, dejamos margen
    const successIds: string[] = [];

    // Preparar todas las actualizaciones en memoria primero
    const allUpdates: { studentId: string; updates: { grades: Grade[]; avgGrade: number } }[] = [];

    for (const { studentId, grade } of entries) {
      const student = students.find(s => s.id === studentId);
      if (!student) continue;

      const periodId = grade.periodId || masterData.activePeriod || "p1";

      let formattedTitle = grade.title;
      const match = grade.title.match(/^\[([^\]]+)\]\s*(.*)$/);
      if (match) {
        const [, subj, rest] = match;
        formattedTitle = `[${subj.toUpperCase()}] ${toTitleCase(rest)}`;
      } else {
        formattedTitle = toTitleCase(grade.title);
      }

      const currentGrades = student.grades || [];
      const newGrades = [...currentGrades];

      const existingIndex = newGrades.findIndex(g =>
        g.periodId === periodId && (
          (grade.category !== undefined && g.category === grade.category && g.slotIndex === grade.slotIndex) ||
          g.title?.toLowerCase() === formattedTitle.toLowerCase()
        )
      );

      if (existingIndex > -1) {
        newGrades[existingIndex] = {
          ...newGrades[existingIndex],
          score: grade.score,
          date: grade.date || new Date().toISOString(),
          type: grade.type,
          title: formattedTitle,
          category: grade.category,
          slotIndex: grade.slotIndex,
        };
      } else {
        newGrades.push({
          ...grade,
          periodId,
          title: formattedTitle,
          id: `grade-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        });
      }

      const validScores = newGrades.filter(g => g.type !== 'participation').map(g => g.score);
      let newAvg = validScores.length > 0
        ? validScores.reduce((a, b) => a + b, 0) / validScores.length
        : 0;
      const bonus = newGrades.filter(g => g.type === 'participation').reduce((a, b) => a + (b.score * 0.02), 0);
      newAvg = Math.min(5.0, newAvg + bonus);

      allUpdates.push({ studentId, updates: { grades: newGrades, avgGrade: Number(newAvg.toFixed(2)) } });
    }

    // Optimistic update masivo local + localStorage (instantáneo)
    updateStudentsAndCache(prev => {
      const map = new Map(prev.map(s => [s.id, s]));
      for (const { studentId, updates } of allUpdates) {
        const existing = map.get(studentId);
        if (existing) map.set(studentId, { ...existing, ...updates });
      }
      return Array.from(map.values());
    });

    // Escrituras por lotes a Firestore
    try {
      for (let i = 0; i < allUpdates.length; i += BATCH_SIZE) {
        const lote = writeBatch(db);
        const porcion = allUpdates.slice(i, i + BATCH_SIZE);
        for (const { studentId, updates } of porcion) {
          lote.update(doc(db, "students", studentId), updates);
          successIds.push(studentId);
        }
        await syncFirestoreNonBlocking(lote.commit(), "addGradesBatch");
      }
    } catch (err) {
      console.error("Error en batch de notas:", err);
    }

    return successIds;
  };

  const saveDailyAttendance = async (dateStr: string, records: Record<string, string>) => {
    try {
      const LIMITE_LOTE = 500;
      const updatesMap = new Map<string, Record<string, string>>();

      // 1. Preparar las actualizaciones
      students.forEach(s => {
        const status = records[s.id];
        if (!status) return;
        const updatedRecord = { ...(s.attendanceRecord || {}), [dateStr]: status };
        updatesMap.set(s.id, updatedRecord);
      });

      if (updatesMap.size === 0) return;

      // 1.5 Optimistic update local + localStorage (instantáneo, no requiere esperar red)
      updateStudentsAndCache(prev => {
        const map = new Map(prev.map(s => [s.id, s]));
        for (const [id, record] of updatesMap.entries()) {
          const s = map.get(id);
          if (s) map.set(id, { ...s, attendanceRecord: record });
        }
        return Array.from(map.values());
      });

      // 2. Ejecutar en lotes de Firestore sin bloquear si está offline
      const entries = Array.from(updatesMap.entries());
      for (let i = 0; i < entries.length; i += LIMITE_LOTE) {
        const batch = writeBatch(db);
        entries.slice(i, i + LIMITE_LOTE).forEach(([id, record]) => {
          batch.update(doc(db, "students", id), { attendanceRecord: record });
        });
        await syncFirestoreNonBlocking(batch.commit(), "saveDailyAttendance");
      }
    } catch (err) {
      console.error("Error al guardar asistencia masiva:", err);
      throw err;
    }
  };

  const addAgendaNote = async (note: Omit<AgendaNote, "id">) => {
    try {
      const newNote = { 
        ...note, 
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` 
      };
      updateAgendaAndCache(prev => [...prev, newNote as AgendaNote]);
      await syncFirestoreNonBlocking(setDoc(doc(db, "agendaNotes", newNote.id), newNote), "addAgendaNote");
    } catch (err) {
      console.error("Error al añadir nota a la agenda:", err);
    }
  };

  const updateAgendaNote = async (id: string, updates: Partial<AgendaNote>) => {
    try {
      updateAgendaAndCache(prev => prev.map(n => n.id === id ? { ...n, ...updates } : n));
      await syncFirestoreNonBlocking(updateDoc(doc(db, "agendaNotes", id), updates), "updateAgendaNote");
    } catch (err) {
      console.error("Error al actualizar nota de agenda:", err);
    }
  };

  const updateAgendaNotesBatch = async (ids: string[], updates: Partial<AgendaNote>) => {
    try {
      updateAgendaAndCache(prev => prev.map(n => ids.includes(n.id) ? { ...n, ...updates } : n));
      const batch = writeBatch(db);
      ids.forEach(id => {
        batch.update(doc(db, "agendaNotes", id), updates);
      });
      await syncFirestoreNonBlocking(batch.commit(), "updateAgendaNotesBatch");
    } catch (err) {
      console.error("Error al actualizar notas en lote:", err);
    }
  };

  const deleteAgendaNotesBatch = async (ids: string[]) => {
    try {
      updateAgendaAndCache(prev => prev.filter(n => !ids.includes(n.id)));
      const batch = writeBatch(db);
      ids.forEach(id => {
        batch.delete(doc(db, "agendaNotes", id));
      });
      await syncFirestoreNonBlocking(batch.commit(), "deleteAgendaNotesBatch");
    } catch (err) {
      console.error("Error al eliminar notas en lote:", err);
    }
  };

  const clearPendingTasks = async () => {
    try {
      const pendingTasks = agendaNotes.filter(n => n.type === "TASK" && !n.isCompleted);
      updateAgendaAndCache(prev => prev.filter(n => !(n.type === "TASK" && !n.isCompleted)));
      const batch = writeBatch(db);
      pendingTasks.forEach(note => {
        batch.delete(doc(db, "agendaNotes", note.id));
      });
      await syncFirestoreNonBlocking(batch.commit(), "clearPendingTasks");
    } catch (err) {
      console.error("Error al limpiar tareas pendientes:", err);
    }
  };

  const clearAllAgendaNotes = async () => {
    try {
      const currentNotes = [...agendaNotes];
      updateAgendaAndCache([]);
      const batch = writeBatch(db);
      currentNotes.forEach(note => {
        batch.delete(doc(db, "agendaNotes", note.id));
      });
      await syncFirestoreNonBlocking(batch.commit(), "clearAllAgendaNotes");
    } catch (err) {
      console.error("Error al limpiar agenda completa:", err);
    }
  };

  const clearAllTasks = async () => {
    try {
      const allTasks = agendaNotes.filter(n => n.type === "TASK");
      updateAgendaAndCache(prev => prev.filter(n => n.type !== "TASK"));
      const batch = writeBatch(db);
      allTasks.forEach(note => {
        batch.delete(doc(db, "agendaNotes", note.id));
      });
      await syncFirestoreNonBlocking(batch.commit(), "clearAllTasks");
    } catch (err) {
      console.error("Error al eliminar todas las tareas:", err);
    }
  };

  const addSubject = (subject: Omit<Subject, "id">) => {
    setSubjects(prev => [...prev, { ...subject, id: `sub-${Date.now()}` }]);
  };

  const updateSubject = (id: string, subject: Partial<Subject>) => {
    setSubjects(prev => prev.map(s => (s.id === id ? { ...s, ...subject } : s)));
  };

  const deleteSubject = (id: string) => {
    setSubjects(prev => prev.filter(s => s.id !== id));
  };
  const updateTopicStatus = async (curriculumId: string, unitId: string, topicId: string, status: Topic["status"]) => {
    try {
      const cur = curriculum.find(c => c.id === curriculumId);
      if (!cur) return;

      const todayStr = new Date().toLocaleDateString("es-CO");
      const newUnits = cur.units.map(u => {
        if (u.id === unitId) {
          return {
            ...u,
            topics: u.topics.map(t => {
              if (t.id !== topicId) return t;
              const nextCompleted = status === "covered"
                ? (Array.isArray(t.ejes) && t.ejes.length > 0 ? [...t.ejes] : t.completedEjes || [])
                : status === "not_started"
                  ? []
                  : (t.completedEjes || []);
              return {
                ...t,
                status,
                completedEjes: nextCompleted,
                date: status === "covered" ? todayStr : (status === "active" ? "En curso" : "Pendiente"),
              };
            })
          };
        }
        return u;
      });

      // Optimistic update for fluid local interaction
      setCurriculum(prev => {
        const next = prev.map(c => c.id === curriculumId ? { ...c, units: newUnits } : c);
        if (typeof window !== "undefined") {
          try { localStorage.setItem("edu_curriculum", JSON.stringify(next)); } catch (_) {}
        }
        return next;
      });

      await syncFirestoreNonBlocking(updateDoc(doc(db, "curriculum", curriculumId), { units: newUnits }), "updateTopicStatus");
    } catch (err) {
      console.error("Error al actualizar estado del tema:", err);
    }
  };

  const toggleTopicEje = async (curriculumId: string, unitId: string, topicId: string, eje: string, allEjes?: string[]) => {
    try {
      const cur = curriculum.find(c => c.id === curriculumId);
      if (!cur) return;

      const todayStr = new Date().toLocaleDateString("es-CO");
      const newUnits = cur.units.map(u => {
        if (u.id === unitId) {
          return {
            ...u,
            topics: u.topics.map(t => {
              if (t.id !== topicId) return t;
              const effectiveEjes = allEjes && allEjes.length > 0 ? allEjes : (t.ejes || []);
              const currentCompleted = t.status === "covered" && (!t.completedEjes || t.completedEjes.length === 0)
                ? [...effectiveEjes]
                : [...(t.completedEjes || [])];
              const exists = currentCompleted.includes(eje);
              const nextCompleted = exists
                ? currentCompleted.filter(x => x !== eje)
                : [...currentCompleted, eje];

              let nextStatus: Topic["status"] = "not_started";
              if (effectiveEjes.length > 0 && nextCompleted.length >= effectiveEjes.length) {
                nextStatus = "covered";
              } else if (nextCompleted.length > 0) {
                nextStatus = "active";
              }

              return {
                ...t,
                ejes: effectiveEjes.length > 0 ? effectiveEjes : t.ejes,
                completedEjes: nextCompleted,
                status: nextStatus,
                date: nextStatus === "covered" ? todayStr : nextStatus === "active" ? `Avance ${nextCompleted.length}/${effectiveEjes.length}` : "Pendiente",
              };
            })
          };
        }
        return u;
      });

      setCurriculum(prev => {
        const next = prev.map(c => c.id === curriculumId ? { ...c, units: newUnits } : c);
        if (typeof window !== "undefined") {
          try { localStorage.setItem("edu_curriculum", JSON.stringify(next)); } catch (_) {}
        }
        return next;
      });

      await syncFirestoreNonBlocking(updateDoc(doc(db, "curriculum", curriculumId), { units: newUnits }), "toggleTopicEje");
    } catch (err) {
      console.error("Error al actualizar tema de la Higra:", err);
    }
  };

  const updateTopicSlides = async (curriculumId: string, unitId: string, topicId: string, slides: Slide[]) => {
    try {
      const cur = curriculum.find(c => c.id === curriculumId);
      if (!cur) return;

      const newUnits = cur.units.map(u => {
        if (u.id === unitId) {
          return {
            ...u,
            topics: u.topics.map(t => t.id === topicId ? { ...t, slides } : t)
          };
        }
        return u;
      });

      // Optimistic local update + localStorage
      setCurriculum(prev => {
        const next = prev.map(c => c.id === curriculumId ? { ...c, units: newUnits } : c);
        if (typeof window !== "undefined") {
          try { localStorage.setItem("edu_curriculum", JSON.stringify(next)); } catch (_) {}
        }
        return next;
      });
      
      await syncFirestoreNonBlocking(updateDoc(doc(db, "curriculum", curriculumId), { units: newUnits }), "updateTopicSlides");
    } catch (err) {
      console.error("Error al guardar slides del tema:", err);
    }
  };

  const saveCurriculumLocal = (data: Curriculum) => {
    setCurriculum(prev => {
      const idx = prev.findIndex(c => c.id === data.id);
      const next = idx >= 0 ? prev.map(c => c.id === data.id ? data : c) : [...prev, data];
      if (typeof window !== "undefined") {
        try { localStorage.setItem("edu_curriculum", JSON.stringify(next)); } catch (_) {}
      }
      return next;
    });
  };

  
  const addBehavioralRecord = async (studentId: string, recordData: Omit<BehavioralRecord, "id">) => {
    const newRecord: BehavioralRecord = {
      id: "beh_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      createdAt: new Date().toISOString(),
      ...recordData,
    };

    const targetStudent = students.find(s => s.id === studentId);
    if (!targetStudent) return;

    const existingRecords = targetStudent.behavioralRecords || [];
    const updatedRecords = [newRecord, ...existingRecords];

    const updatedStudent: Student = {
      ...targetStudent,
      behavioralRecords: updatedRecords,
    };

    // Si se aplica afectación a nota de Ser o Convivencia
    if (recordData.appliedToGrades && recordData.subject && recordData.targetDimension && recordData.targetDimension !== "NONE") {
      const pId = recordData.periodId || masterData.activePeriod || "p1";
      const currentDetailed = targetStudent.detailedGrades?.[recordData.subject]?.[pId] || {
        sb: Array(8).fill(null),
        sbh: Array(8).fill(null),
        sr: Array(5).fill(null),
        cv: Array(3).fill(null),
        aut: null,
      };

      const dim = recordData.targetDimension.toLowerCase() as "cv" | "sr";
      const dimArray = [...(currentDetailed[dim] || [])];
      
      const points = recordData.type === "POSITIVA" ? (recordData.meritPoints || 0.5) : -(recordData.demeritPoints || 0.5);
      const currentScore = (dimArray[0] != null) ? dimArray[0] : 4.0;
      const newScore = Math.max(1.0, Math.min(5.0, Number((currentScore + points).toFixed(1))));
      dimArray[0] = newScore;

      const newDetailed = {
        ...currentDetailed,
        [dim]: dimArray,
      };

      updatedStudent.detailedGrades = {
        ...(targetStudent.detailedGrades || {}),
        [recordData.subject]: {
          ...(targetStudent.detailedGrades?.[recordData.subject] || {}),
          [pId]: newDetailed,
        },
      };
    }

    const newStudents = students.map(s => s.id === studentId ? updatedStudent : s);
    updateStudentsAndCache(newStudents);

    if (db) {
      await syncFirestoreNonBlocking(
        updateDoc(doc(db, "students", studentId), {
          behavioralRecords: updatedRecords,
          ...(updatedStudent.detailedGrades ? { detailedGrades: updatedStudent.detailedGrades } : {}),
        }),
        "addBehavioralRecord"
      );
    }
  };

  const deleteBehavioralRecord = async (studentId: string, recordId: string) => {
    const targetStudent = students.find(s => s.id === studentId);
    if (!targetStudent || !targetStudent.behavioralRecords) return;

    const updatedRecords = targetStudent.behavioralRecords.filter(r => r.id !== recordId);
    const updatedStudent: Student = {
      ...targetStudent,
      behavioralRecords: updatedRecords,
    };

    const newStudents = students.map(s => s.id === studentId ? updatedStudent : s);
    updateStudentsAndCache(newStudents);

    if (db) {
      await syncFirestoreNonBlocking(
        updateDoc(doc(db, "students", studentId), {
          behavioralRecords: updatedRecords,
        }),
        "deleteBehavioralRecord"
      );
    }
  };

  // --- ESTRATEGIA DE GOBERNANZA: KPIs DE POBLACIÓN Y CUMPLEAÑOS ---
  const governanceStats = useMemo(() => {
    // La gobernanza dicta que el docente solo ve sus alumnos, el admin ve todos
    const targetStudents = profile.isSuperAdmin ? students : myStudents;
    const active = targetStudents.filter(s => s.isActive !== false);
    
    const today = new Date();
    // Use local date parts to avoid UTC offset shifting the day in Colombia (UTC-5)
    const padZ = (n: number) => String(n).padStart(2, '0');
    const todayMD = `${padZ(today.getMonth() + 1)}-${padZ(today.getDate())}`; // MM-DD local
    const todayM  = padZ(today.getMonth() + 1); // MM local

    const birthdaysToday = active.filter(s => {
      if (!s.fechaNacimiento) return false;
      // Append T12:00:00 to force local noon, avoiding midnight UTC crossover
      const bDate = new Date(String(s.fechaNacimiento).slice(0, 10) + "T12:00:00");
      if (isNaN(bDate.getTime())) return false;
      const bMD = `${padZ(bDate.getMonth() + 1)}-${padZ(bDate.getDate())}`;
      return bMD === todayMD;
    });

    const birthdaysMonth = active.filter(s => {
      if (!s.fechaNacimiento) return false;
      const bDate = new Date(String(s.fechaNacimiento).slice(0, 10) + "T12:00:00");
      if (isNaN(bDate.getTime())) return false;
      return padZ(bDate.getMonth() + 1) === todayM;
    });

    // Análisis de Población (Piramidal)
    const gender = {
      m: active.filter(s => s.genero === "M").length,
      f: active.filter(s => s.genero === "F").length,
      parity: 0
    };
    gender.parity = active.length > 0 ? Math.round((Math.min(gender.m, gender.f) / Math.max(gender.m, gender.f)) * 100) : 0;

    // Extraedad: Análisis de riesgo pedagógico
    const extraedad = active.filter(s => {
      if (!s.fechaNacimiento) return false;
      const age = today.getFullYear() - new Date(s.fechaNacimiento).getFullYear();
      const gradeNum = parseInt(normalizeGrade(s.grado));
      if (isNaN(gradeNum)) return false;
      // Estándar: Grado + 6 o 7 años. Si tiene 2+ años de diferencia es extraedad.
      return age > (gradeNum + 8);
    });

    return {
      birthdaysToday,
      birthdaysMonth,
      gender,
      extraedad,
      totalActive: active.length
    };
  }, [students, myStudents, profile.isSuperAdmin]);

  return (
    <AppContext.Provider value={{
      user, authLoading, logout,
      profile, setProfile, updateProfile,
      subjects, setSubjects,
      students, myStudents, setStudents, addStudent, importStudents, removeStudent, updateStudent, updateDetailedGrades, importDetailedGrades, updateSingleDetailedGrade, addGrade, addGradesBatch, saveDailyAttendance,
    addBehavioralRecord,
    deleteBehavioralRecord,
      masterData, updateMasterData, updateMasterItem, removeMasterItem, saveSapredOrder, togglePeriodStatus, setActivePeriod,
      addSubject, updateSubject, deleteSubject,
      schedule, setSchedule,
      agendaNotes, addAgendaNote, updateAgendaNote, updateAgendaNotesBatch, deleteAgendaNotesBatch, clearAllAgendaNotes, clearPendingTasks, clearAllTasks,
      allUsers, refreshUsers, updateUserRole,
      createEmailUser, loginWithEmail, loginOffline, resetPassword, acceptTerms,
      curriculum, updateTopicStatus, toggleTopicEje, updateTopicSlides, saveCurriculumLocal,
      governanceStats,
      studentsLoading,
      isOnline,
      globalGradeFilter,
      setGlobalGradeFilter,
      globalCursoFilter,
      setGlobalCursoFilter,
      globalSubjectFilter,
      setGlobalSubjectFilter
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (context === undefined) throw new Error("useApp must be used within an AppProvider");
  return context;
}
