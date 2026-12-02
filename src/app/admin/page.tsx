"use client";
import {
  downloadStudentTemplate,
  downloadStudentNoveltiesCSV,
  parseAndValidateStudentsCSV,
  StudentRowValidationIssue,
} from "@/lib/studentTemplate";
import {
  downloadStaffTemplateExcel,
  downloadStaffNoveltiesExcel,
  isStructuredStaffRows,
  parseAndValidateStaffSpreadsheet,
  buildStaffFirestoreDoc,
  StaffValidationIssue,
} from "@/lib/staffTemplate";

import { useState, useRef, useEffect } from "react";
import { useApp, toTitleCase } from "@/context/AppContext";

import { parseSpreadsheetFileToObjects, downloadRowsAsExcel, SPREADSHEET_ACCEPT } from "@/lib/spreadsheetUtils";
import { 
  Users, Book, GraduationCap, ShieldCheck, 
  Trash2, Upload, ArrowLeft, CheckCircle, X, Baby, RotateCcw, Clock, FileDown,
  BarChart3, LayoutGrid, Key, ShieldAlert, Mail, UserPlus, Fingerprint, Plus, Loader2, Search, Pencil, Lock, Unlock
} from "lucide-react";
import Link from "next/link";
import RoleGuard from "@/components/shared/RoleGuard";
import StatisticsDashboard from "@/components/admin/StatisticsDashboard";
import { seedCurriculum } from "@/lib/seedCurriculum";

export default function AdminPage() {
  const { 
    masterData, updateMasterData, students, 
    profile, allUsers, refreshUsers, updateUserRole, createEmailUser,
    importStudents, removeStudent, removeMasterItem, updateStudent, updateMasterItem,
    togglePeriodStatus, setActivePeriod
  } = useApp();

  
  const [activeTab, setActiveTab] = useState<"teachers" | "subjects" | "grades" | "courses" | "students" | "stats" | "users">("stats");
  const [isImporting, setIsImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<any>(null);
  const [governanceIssues, setGovernanceIssues] = useState<StudentRowValidationIssue[] | null>(null);
  const [rawStaffIssues, setRawStaffIssues] = useState<StaffValidationIssue[] | null>(null);
  const [showAddUser, setShowAddUser] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null); // Estudiante u objeto maestro
  const [editValue, setEditValue] = useState("");
  const [newUser, setNewUser] = useState({ email: "", name: "", pass: "", role: "DOCENTE" as any });
  const [loading, setLoading] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [filterRole, setFilterRole] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [mounted, setMounted] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isSuperAdmin = profile.isSuperAdmin;

  useEffect(() => {
    if (activeTab === "users" && isSuperAdmin) {
      refreshUsers();
    }
  }, [activeTab, isSuperAdmin, refreshUsers]);

  // Activate a pending user: set status ACTIVE in Firestore
  const activateUser = async (uid: string, role: string) => {
    try {
      const { db } = await import("@/lib/firebase");
      const { doc, updateDoc } = await import("firebase/firestore");
      await updateDoc(doc(db, "users", uid), { status: "ACTIVE", role });
      await refreshUsers();
    } catch (err) {
      console.error("Error al activar usuario:", err);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Política de Seguridad Institucional (Grado Militar)
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
    if (!passwordRegex.test(newUser.pass)) {
      alert("⚠️ ERROR DE SEGURIDAD INSTITUCIONAL:\n\nLa contraseña debe tener al menos 8 caracteres, incluir una mayúscula y un número para garantizar la protección de datos.");
      return;
    }

    setLoading(true);
    try {
      await createEmailUser(newUser.email, newUser.pass, newUser.name, newUser.role);
      setShowAddUser(false);
      setNewUser({ email: "", name: "", pass: "", role: "DOCENTE" });
      alert("Usuario creado correctamente.");
    } catch (err: any) {
      alert("Error al crear usuario: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Eliminar ítem individual
  const removeItem = (id: string) => {
    if (activeTab === "students") {
      if (!confirm("¿Archivar este estudiante? El registro se conserva en la BD con estado inactivo.")) return;
      removeStudent(id);
    } else if (activeTab === "teachers" || activeTab === "subjects" || activeTab === "grades" || activeTab === "courses") {
      if (!confirm(`¿Confirmar eliminación del elemento "${id}" del listado?\n\nNo afecta registros de estudiantes.`)) return;
      removeMasterItem(activeTab, id);
    }
  };

  const handleEdit = (item: any) => {
    setEditingItem(item);
    if (typeof item === 'string') {
      setEditValue(item);
    }
  };

  const saveEdit = async () => {
    if (!editingItem) return;
    try {
      if (activeTab === "students") {
        await updateStudent(editingItem.id, editingItem);
      } else if (activeTab === "teachers" || activeTab === "subjects" || activeTab === "grades" || activeTab === "courses") {
        updateMasterItem(activeTab, typeof editingItem === 'string' ? editingItem : editingItem, editValue);
      }
      setEditingItem(null);
    } catch (_err) {
      alert("Error al guardar cambios");
    }
  };

  // Archivar masivo: SOLO disponible para estudiantes (isActive:false)
  // Para datos maestros está BLOQUEADO por seguridad
  const clearDatabase = () => {
    if (activeTab === "students") {
      if (!confirm("¿Archivar TODOS los estudiantes activos?\n\nTodos quedarán con estado INACTIVO pero SUS DATOS SE CONSERVAN en la base de datos.")) return;
      const archivados = students.map(s => ({ ...s, isActive: false }));
      archivados.forEach(s => removeStudent(s.id));
    } else {
      alert("⚠️ Por seguridad institucional, los datos maestros no se pueden borrar en masa.\n\nPuedes eliminar ítems individuales desde la lista.");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setRawStaffIssues(null);
    try {
      const rows = await parseSpreadsheetFileToObjects(file);

      if (activeTab === "students") {
        const { validRows, issues } = parseAndValidateStudentsCSV(rows, false);

        // REGLA DE GOBERNANZA INSTITUCIONAL: Si existe cualquier novedad/error, NO cargar nada
        if (issues.length > 0) {
          setIsImporting(false);
          setGovernanceIssues(issues);
          if (fileInputRef.current) fileInputRef.current.value = "";
          return;
        }

        const newStudents = validRows.map(st => ({
          ...st,
          avgGrade: 0,
          attendance: "100%",
          present: true,
          isActive: true,
        }));

        setIsImporting(false);
        if (newStudents.length === 0) {
          setGovernanceIssues([
            {
              rowNumber: 1,
              nroDocumento: "—",
              studentName: "Archivo sin datos",
              field: "ARCHIVO",
              level: "error",
              message: "No se encontraron filas de estudiantes válidas en el archivo.",
            },
          ]);
          if (fileInputRef.current) fileInputRef.current.value = "";
          return;
        }

        // Batch write to Firestore
        importStudents(newStudents).then(() => {
          setImportSummary({ count: newStudents.length, type: "Estudiantes" });
          
          // FEED MAESTRO: Limpiar y agregar solo grados y cursos válidos
          const uniqueGrades = Array.from(new Set(newStudents.map(s => s.grado))).filter(v => v);
          const uniqueCourses = Array.from(new Set(newStudents.map(s => s.curso))).filter(v => v);
          
          // Eliminar entradas mixtas previas (ej: "5-1") antes de guardar
          const cleanGrades = masterData.grades.filter(g => !g.includes("-"));
          const cleanCourses = masterData.courses.filter(c => !c.includes("-"));

          updateMasterData("grades", Array.from(new Set([...cleanGrades, ...uniqueGrades])));
          updateMasterData("courses", Array.from(new Set([...cleanCourses, ...uniqueCourses])));
          
        }).catch(err => {
          console.error("Error importando a Firestore:", err);
          setImportSummary({ count: newStudents.length, type: "Estudiantes (solo local)" });
        });
        if (fileInputRef.current) fileInputRef.current.value = "";
        return; 
      } else if (activeTab === "teachers" && isStructuredStaffRows(rows)) {
        const { validRows, issues, hasBlockingErrors } = parseAndValidateStaffSpreadsheet(rows);

        if (hasBlockingErrors) {
          setIsImporting(false);
          setRawStaffIssues(issues);
          setGovernanceIssues(
            issues.map(iss => ({
              rowNumber: iss.rowNumber,
              nroDocumento: iss.nroDocumento,
              studentName: iss.staffName,
              field: iss.field,
              level: iss.level,
              message: iss.message,
            }))
          );
          if (fileInputRef.current) fileInputRef.current.value = "";
          return;
        }

        const staffDocs = validRows.map(buildStaffFirestoreDoc);
        setIsImporting(false);

        if (staffDocs.length === 0) {
          const emptyIssue: StaffValidationIssue = {
            rowNumber: 1,
            nroDocumento: "—",
            staffName: "Archivo sin datos",
            field: "ARCHIVO",
            level: "error",
            message: "No se encontraron filas de docentes válidas en el archivo.",
          };
          setRawStaffIssues([emptyIssue]);
          setGovernanceIssues([
            {
              rowNumber: emptyIssue.rowNumber,
              nroDocumento: emptyIssue.nroDocumento,
              studentName: emptyIssue.staffName,
              field: emptyIssue.field,
              level: emptyIssue.level,
              message: emptyIssue.message,
            },
          ]);
          if (fileInputRef.current) fileInputRef.current.value = "";
          return;
        }

        // Sincronizar lista maestra de docentes (sin eliminar registros existentes)
        const mergedTeacherNames = Array.from(
          new Set([...masterData.teachers, ...staffDocs.map(d => d.name).filter(Boolean)])
        );
        updateMasterData("teachers", mergedTeacherNames);

        // Respaldo offline-first en localStorage["edu_directorio"]
        try {
          const cachedRaw = typeof window !== "undefined" ? localStorage.getItem("edu_directorio") : null;
          const cachedList: Array<Record<string, any>> = cachedRaw ? JSON.parse(cachedRaw) : [];
          const byUid = new Map<string, Record<string, any>>();
          if (Array.isArray(cachedList)) {
            cachedList.forEach(item => {
              if (item?.uid) byUid.set(String(item.uid), item);
            });
          }
          staffDocs.forEach(d => byUid.set(d.uid, d));
          if (typeof window !== "undefined") {
            localStorage.setItem("edu_directorio", JSON.stringify(Array.from(byUid.values())));
          }
        } catch (storageErr) {
          console.warn("No se pudo actualizar caché local edu_directorio:", storageErr);
        }

        // Persistir en Firestore /directorio en lotes con tolerancia offline
        try {
          const { db } = await import("@/lib/firebase");
          const { writeBatch, doc } = await import("firebase/firestore");
          const CHUNK_SIZE = 400;
          const batchCommits = async () => {
            for (let i = 0; i < staffDocs.length; i += CHUNK_SIZE) {
              const chunk = staffDocs.slice(i, i + CHUNK_SIZE);
              const batch = writeBatch(db);
              chunk.forEach(staffDoc => {
                batch.set(doc(db, "directorio", staffDoc.uid), staffDoc, { merge: true });
              });
              await batch.commit();
            }
          };

          const timeoutPromise = new Promise<"TIMEOUT">(resolve =>
            setTimeout(() => resolve("TIMEOUT"), 6000)
          );
          const raceResult = await Promise.race([
            batchCommits().then(() => "OK" as const),
            timeoutPromise,
          ]);

          setImportSummary({
            count: staffDocs.length,
            type:
              raceResult === "OK"
                ? "Docentes (Directorio)"
                : "Docentes (en cola / modo local)",
          });
        } catch (fsErr) {
          console.error("Error importando docentes a Firestore:", fsErr);
          setImportSummary({ count: staffDocs.length, type: "Docentes (solo local)" });
        }

        if (fileInputRef.current) fileInputRef.current.value = "";
        return;
      } else if (activeTab !== "stats" && activeTab !== "users") {
        // Importación de datos maestros (Materias, Grados, etc.)
        const names = rows.map(row => {
          const val = Array.isArray(row) ? row[0] : Object.values(row)[0];
          return toTitleCase((val || "").toString().trim());
        }).filter(n => n);
        
        updateMasterData(activeTab, Array.from(new Set([...masterData[activeTab], ...names])));
        setImportSummary({ count: names.length, type: activeTab });
      }
    } catch (err) {
      console.error("Error leyendo archivo Excel/CSV en consola master:", err);
      alert("No se pudo leer el archivo. Sube un archivo Excel (.xlsx) o CSV válido.");
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setTimeout(() => setImportSummary(null), 5000);
    }
  };

  const downloadImportGuide = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF();
    
    // Configuración de estilo
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(30, 41, 59); // slate-800
    doc.text("GUÍA DE IMPORTACIÓN MAESTRA", 20, 30);
    
    doc.setFontSize(12);
    doc.setTextColor(71, 85, 105); // slate-600
    doc.text("Institución Educativa Técnica Agroindustrial Bilingüe Awá - IETABA", 20, 38);
    
    doc.setDrawColor(200, 200, 200);
    doc.line(20, 45, 190, 45);

    // Sección Estudiantes
    doc.setFontSize(14);
    doc.setTextColor(37, 99, 235); // primary
    doc.text("1. IMPORTACIÓN DE ESTUDIANTES (Excel (.xlsx) o CSV)", 20, 60);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text("El archivo debe ser Excel (.xlsx) o CSV con las siguientes columnas estandarizadas SIMAT / IETABA:", 20, 68);
    
    const headers = ["GRADO", "CURSO IETABA", "TIPO DOC.", "NRO DOCUMENTO", "APELLIDO 1", "APELLIDO 2", "NOMBRE 1", "NOMBRE 2", "F. NACIM.", "GÉNERO"];
    doc.setFillColor(240, 240, 240);
    doc.rect(20, 75, 170, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(headers.join(" | "), 22, 80);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("- GRADO: Nivel académico (ej: '6°', '11°') y CURSO IETABA (ej: '1', '2')", 20, 90);
    doc.text("- NRO DOCUMENTO: Número de identificación sin puntos.", 20, 95);
    doc.text("- NOMBRES/APELLIDOS: Primer Apellido y Primer Nombre obligatorios.", 20, 100);
    doc.text("- F. NACIM.: Fecha de nacimiento (AAAA-MM-DD).", 20, 105);
    doc.text("- Opcionales CRM: ACUDIENTE NOMBRES, ACUDIENTE APELLIDOS, PARENTESCO, TELEFONO ACUDIENTE, VEREDA.", 20, 110);

    // Sección Otros Datos
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(37, 99, 235);
    doc.text("2. OTROS DATOS MAESTROS", 20, 125);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text("Para Materias, Docentes o Grados, suba un archivo Excel (.xlsx) o CSV con una sola columna con encabezado NOMBRE.", 20, 133);
    doc.text("- Cada fila representará un nuevo elemento en el catálogo.", 20, 138);

    // Recomendación de Almacenamiento
    doc.setFont("helvetica", "bold");
    doc.text("POLÍTICA DE DATOS:", 20, 160);
    doc.setFont("helvetica", "normal");
    doc.text("El sistema organiza la BD con la primera letra en Mayúscula para Nombres y Apellidos", 20, 165);
    doc.text("para garantizar la legibilidad en reportes oficiales y boletines.", 20, 170);

    doc.save("Guia_Importacion_IETABA.pdf");
  };

  const downloadTemplate = () => {
    if (activeTab === 'students') {
      downloadStudentTemplate(true);
      return;
    }

    if (activeTab === 'teachers') {
      downloadStaffTemplateExcel(true);
      return;
    }

    const sampleValue = activeTab === 'subjects' ? "MATEMÁTICAS" : "6°";
    const fileName = `Plantilla_${activeTab}_IETABA.xlsx`;
    downloadRowsAsExcel([{ NOMBRE: sampleValue }], fileName, `Plantilla ${activeTab}`, ["NOMBRE"]);
  };

  const getCurrentList = () => {
    if (activeTab === 'students') return students || [];
    if (activeTab === 'teachers') return masterData.teachers || [];
    if (activeTab === 'subjects') return masterData.subjects || [];
    if (activeTab === 'grades') return masterData.grades || [];
    if (activeTab === 'courses') return masterData.courses || [];
    return [];
  };

  const currentList = getCurrentList();

  if (!mounted) return (
    <div className="min-h-screen bg-surface-container-lowest flex items-center justify-center">
      <Loader2 className="w-12 h-12 text-primary animate-spin" />
    </div>
  );

  return (
    <RoleGuard allowedRoles={["RECTOR", "COORDINADOR"]}>
      <div className="min-h-screen bg-surface-container-lowest font-inter">
      <header className="bg-on-surface text-white p-8 md:px-16 shadow-[0_20px_50px_rgba(0,0,0,0.3)] relative overflow-hidden">
        {/* Background Decorative elements */}
        <div className="absolute top-0 right-0 p-12 opacity-5 rotate-12 scale-150 pointer-events-none"><ShieldCheck size={280} /></div>
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-primary/10 rounded-full blur-[100px] pointer-events-none" />
        
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-6 relative z-10">
          <div className="flex items-center gap-6">
            <Link href="/" className="p-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-[1.5rem] transition-all shadow-2xl backdrop-blur-md group">
              <ArrowLeft size={24} className="group-hover:-translate-x-1 transition-transform" />
            </Link>
            <div>
              <div className="flex items-center gap-3 mb-1">
                <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[10px] font-black opacity-40 uppercase tracking-[0.5em]">Sistema Operativo IETABA</span>
              </div>
              <h1 className="text-2xl md:text-4xl font-black tracking-tight uppercase leading-none">
                Consola <span className="text-primary-container">MASTER</span>
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
             {/* SuperAdmin Badge Premium */}
             {isSuperAdmin && (
                <div className="flex items-center gap-3 bg-white/5 border border-white/10 backdrop-blur-xl rounded-[1.5rem] px-6 py-3 shadow-2xl">
                  <div className="w-8 h-8 rounded-full bg-rose-500 flex items-center justify-center shadow-[0_0_15px_rgba(244,63,94,0.5)]">
                    <ShieldAlert size={16} className="text-white" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-white leading-none">Acceso Total</p>
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <div className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                      <p className="text-[8px] font-black text-rose-300 uppercase tracking-[0.2em]">Escudo Institucional Activo</p>
                    </div>
                  </div>
                </div>
             )}
             
             <div className="flex gap-3">
               {profile.role !== "DOCENTE" && activeTab !== "stats" && activeTab !== "users" && (
                 <button onClick={clearDatabase} className="px-6 py-4 bg-rose-600 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-2xl shadow-rose-900/40 hover:bg-rose-500 active:scale-95 transition-all flex items-center gap-2 border border-rose-400/20">
                   <RotateCcw size={16} /> <span className="hidden md:inline">Archivar Dataset</span>
                 </button>
               )}
               
               {activeTab !== "users" && activeTab !== "stats" && (
                 <>
                   <button onClick={downloadTemplate} className="px-6 py-4 bg-slate-700 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-2xl hover:bg-slate-600 active:scale-95 transition-all flex items-center gap-2 group border border-slate-500/20">
                     <FileDown size={16} /> Descargar Plantilla
                   </button>
                   <button onClick={downloadImportGuide} className="px-6 py-4 bg-amber-500 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-2xl hover:bg-amber-400 active:scale-95 transition-all flex items-center gap-2 group border border-amber-400/20">
                     <Clock size={16} /> Guía PDF
                   </button>
                   <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept={SPREADSHEET_ACCEPT} className="hidden" />
                   <button onClick={() => fileInputRef.current?.click()} disabled={isImporting} className="px-6 py-4 bg-white text-on-surface rounded-2xl font-black text-[10px] uppercase tracking-widest shadow-2xl hover:bg-surface-container-low active:scale-95 transition-all flex items-center gap-2 group disabled:opacity-50 disabled:pointer-events-none">
                     {isImporting ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} className="group-hover:-translate-y-1 transition-transform" />} Importar Excel <span className="hidden md:inline">Maestro</span>
                   </button>
                 </>
               )}
             </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 md:p-10 relative z-10">
        {importSummary && (
          <div className="mb-8 animate-fade-in-up">
            <div className="bg-secondary text-white px-10 py-6 rounded-[2.5rem] shadow-2xl flex items-center justify-between border border-white/20 premium-gradient">
               <div className="flex items-center gap-5">
                  <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center shadow-lg"><CheckCircle size={28} /></div>
                  <div>
                    <p className="font-black uppercase text-sm tracking-widest">Dataset Integrado</p>
                    <p className="text-[10px] font-bold opacity-70 uppercase tracking-widest mt-0.5">{importSummary.count} {importSummary.type} sincronizados con éxito.</p>
                  </div>
               </div>
               <button onClick={() => setImportSummary(null)} className="p-3 hover:bg-white/10 rounded-full transition-all"><X size={20}/></button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <aside className="lg:col-span-3">
            <div className="bg-white rounded-[2.5rem] p-5 shadow-xl border border-outline-variant/30 flex flex-col gap-2.5 sticky top-24">
              <p className="text-[9px] font-black uppercase tracking-[0.3em] text-slate-400 mb-2 px-4">Panel de Control</p>
              {[
                { id: "stats",    label: "Inteligencia", icon: BarChart3, color: "bg-blue-500" },
                { id: "users",    label: "Identidades",  icon: Key,        color: "bg-indigo-500", hidden: !isSuperAdmin },
                { id: "students", label: "Estudiantes", icon: Baby,       color: "bg-emerald-500" },
                { id: "grades",   label: "Grados",      icon: GraduationCap, color: "bg-amber-500" },
                { id: "courses",  label: "Cursos",      icon: LayoutGrid,    color: "bg-orange-500" },
                { id: "subjects", label: "Materias",    icon: Book,       color: "bg-purple-500" },
                { id: "teachers", label: "Docentes",    icon: Users,      color: "bg-rose-500" },
              ].filter(t => !t.hidden).map(tab => {
                const isActive = activeTab === tab.id;
                return (
                  <button 
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex items-center gap-5 px-6 py-5 rounded-[1.5rem] font-black text-[11px] uppercase tracking-widest transition-all duration-500 group relative overflow-hidden ${isActive ? 'bg-on-surface text-white shadow-2xl scale-[1.02]' : 'text-slate-500 hover:bg-slate-50 hover:pl-8'}`}
                  >
                    {isActive && <div className={`absolute left-0 top-0 w-1.5 h-full ${tab.color}`} />}
                    <tab.icon size={20} className={isActive ? 'text-white' : 'group-hover:scale-110 transition-transform'} />
                    <span>{tab.label}</span>
                    {isActive && <ArrowLeft size={16} className="ml-auto rotate-180 opacity-40" />}
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="lg:col-span-9 space-y-10 animate-fade-in-up">
            {activeTab === "stats" ? (
              <div className="space-y-8">
                <div id="control-periodos" className="bg-white rounded-[2.5rem] p-6 md:p-8 shadow-xl border border-outline-variant/30 space-y-5 scroll-mt-24">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-widest text-on-surface flex items-center gap-2">
                        <Lock size={16} className="text-primary" /> Control de Períodos Académicos y Cierre Anual
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Al cerrar el <strong>Periodo 3 (Final)</strong>, todo el sistema entra en modo solo lectura para docentes (sin clases, asistencia ni cambios de notas).
                      </p>
                    </div>
                    {masterData.periodStatus?.p3 === "closed" && (
                      <span className="px-3 py-1.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-black uppercase tracking-wider shrink-0 self-start">
                        Año Escolar Cerrado
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[
                      { id: "p1", label: "Periodo 1 · Maza T+T" },
                      { id: "p2", label: "Periodo 2 · Pas T+T" },
                      { id: "p3", label: "Periodo 3 · Kutña T+T (Final)" },
                    ].map(p => {
                      const isClosed = masterData.periodStatus?.[p.id] === "closed";
                      const isActive = masterData.activePeriod === p.id;
                      return (
                        <div key={p.id} className={`p-4 rounded-2xl border-2 flex flex-col justify-between gap-3 ${isClosed ? "bg-rose-50/50 border-rose-200" : isActive ? "bg-emerald-50/50 border-emerald-300" : "bg-slate-50 border-slate-200"}`}>
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-black text-on-surface">{p.label}</span>
                              {isActive && (
                                <span className="px-2 py-0.5 bg-emerald-600 text-white rounded-full text-[9px] font-black uppercase">Activo</span>
                              )}
                            </div>
                            <p className={`text-[11px] font-bold mt-1 ${isClosed ? "text-rose-700" : "text-emerald-700"}`}>
                              Estado: {isClosed ? "CERRADO (Solo Lectura)" : "ABIERTO"}
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const nextStatus = isClosed ? "open" : "closed";
                                const msg = nextStatus === "closed"
                                  ? `¿Confirmas CERRAR oficialmente ${p.label}?${p.id === "p3" ? " Esto cerrará el Año Escolar y bloqueará clases y calificaciones." : ""}`
                                  : `¿Confirmas REABRIR oficialmente ${p.label} para modificaciones?`;
                                if (window.confirm(msg)) {
                                  togglePeriodStatus(p.id, nextStatus);
                                }
                              }}
                              className={`flex-1 py-2 px-3 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${isClosed ? "bg-amber-500 hover:bg-amber-600 text-white" : "bg-rose-600 hover:bg-rose-700 text-white"}`}
                            >
                              {isClosed ? <Unlock size={12} /> : <Lock size={12} />}
                              {isClosed ? "Reabrir" : "Cerrar"}
                            </button>
                            {!isActive && !isClosed && (
                              <button
                                type="button"
                                onClick={() => setActivePeriod(p.id)}
                                className="py-2 px-3 rounded-xl bg-white border border-slate-200 hover:border-primary text-[10px] font-black uppercase text-slate-700"
                              >
                                Activar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <StatisticsDashboard />
              </div>
            ) : activeTab === "users" ? (
              <div className="bg-white rounded-[3.5rem] shadow-2xl border border-outline-variant/30 overflow-hidden min-h-[700px]">
                <div className="bg-on-surface text-white px-10 py-8 flex items-center justify-between">
                  <div className="flex items-center gap-5">
                    <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center text-primary-container"><Key size={28} /></div>
                    <div>
                       <h2 className="text-xl font-black uppercase italic tracking-tighter">Gestión de Identidad</h2>
                       <p className="text-[10px] font-bold opacity-40 uppercase tracking-[0.3em]">Directorio Activo IETABA</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setShowAddUser(true)}
                    className="flex items-center gap-2 bg-primary-container text-white px-6 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:scale-105 transition-all shadow-xl"
                  >
                    <Plus size={16} /> Nuevo Usuario
                  </button>
                </div>
                
                <div className="p-6 space-y-4">
                  <div className="flex flex-col md:flex-row gap-4 mb-8">
                    <div className="relative flex-1">
                      <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-on-surface-variant opacity-40" size={18} />
                      <input 
                        type="text" 
                        placeholder="BUSCAR POR NOMBRE O CORREO..."
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        className="w-full bg-surface-container px-14 py-5 rounded-3xl text-[11px] font-black uppercase outline-none border border-transparent focus:border-primary focus:bg-white transition-all shadow-inner"
                      />
                    </div>
                    <div className="flex gap-4">
                      <select 
                        value={filterRole}
                        onChange={(e) => setFilterRole(e.target.value)}
                        className="bg-surface-container px-6 py-5 rounded-3xl text-[10px] font-black uppercase outline-none border border-transparent focus:border-primary cursor-pointer shadow-inner"
                      >
                        <option value="ALL">TODOS LOS ROLES</option>
                        <option value="RECTOR">RECTORES</option>
                        <option value="COORDINADOR">COORDINADORES</option>
                        <option value="BIENESTAR">CONVIVENCIA</option>
                        <option value="DOCENTE">DOCENTES</option>
                      </select>
                      <select 
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="bg-surface-container px-6 py-5 rounded-3xl text-[10px] font-black uppercase outline-none border border-transparent focus:border-primary cursor-pointer shadow-inner"
                      >
                        <option value="ALL">TODOS LOS ESTADOS</option>
                        <option value="ACTIVE">ACTIVOS</option>
                        <option value="PENDING">PENDIENTES</option>
                      </select>
                    </div>
                  </div>

                  {/* Formulario para nuevo usuario */}
                  {showAddUser && (
                    <div className="bg-surface-container p-8 rounded-[2.5rem] border border-primary/20 mb-6 animate-fade-in-up">
                       <div className="flex justify-between items-center mb-6">
                          <h3 className="font-black uppercase text-[12px] tracking-widest text-primary">Crear Acceso Manual</h3>
                          <button onClick={() => setShowAddUser(false)} className="p-2 hover:bg-white/50 rounded-full"><X size={18}/></button>
                       </div>
                       <form onSubmit={handleCreateUser} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <input 
                            required
                            type="text" 
                            placeholder="NOMBRE COMPLETO" 
                            className="bg-white rounded-xl px-4 py-3 text-[11px] font-black uppercase outline-none border border-outline-variant focus:border-primary"
                            value={newUser.name}
                            onChange={(e) => setNewUser({...newUser, name: e.target.value})}
                          />
                          <input 
                            required
                            type="email" 
                            placeholder="CORREO ELECTRÓNICO" 
                            className="bg-white rounded-xl px-4 py-3 text-[11px] font-black uppercase outline-none border border-outline-variant focus:border-primary"
                            value={newUser.email}
                            onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                          />
                          <input 
                            required
                            type="password" 
                            placeholder="CONTRASEÑA TEMPORAL" 
                            className="bg-white rounded-xl px-4 py-3 text-[11px] font-black uppercase outline-none border border-outline-variant focus:border-primary"
                            value={newUser.pass}
                            onChange={(e) => setNewUser({...newUser, pass: e.target.value})}
                          />
                          <select 
                            className="bg-white rounded-xl px-4 py-3 text-[11px] font-black uppercase outline-none border border-outline-variant focus:border-primary"
                            value={newUser.role}
                            onChange={(e) => setNewUser({...newUser, role: e.target.value as any})}
                          >
                             <option value="DOCENTE">Docente de Asignatura</option>
                             <option value="DOCENTE_DIRECTOR">Docente Director de Grupo</option>
                             <option value="COORDINADOR">Coordinador</option>
                             <option value="RECTOR">Rector</option>
                             <option value="BIENESTAR">Bienestar</option>
                          </select>
                          <button 
                            type="submit" 
                            disabled={loading}
                            className="md:col-span-2 py-4 bg-on-surface text-white rounded-xl font-black text-[11px] uppercase tracking-widest hover:bg-primary transition-all shadow-xl flex items-center justify-center gap-2"
                          >
                            {loading ? <Loader2 size={16} className="animate-spin" /> : <><UserPlus size={16} /> Crear Cuenta Oficial</>}
                          </button>
                       </form>
                    </div>
                  )}

                  {allUsers
                    .filter(u => {
                      const matchesSearch = u.displayName?.toLowerCase().includes(userSearch.toLowerCase()) || 
                                          u.email.toLowerCase().includes(userSearch.toLowerCase());
                      const matchesRole = filterRole === "ALL" || u.role === filterRole;
                      const matchesStatus = filterStatus === "ALL" || u.status === filterStatus;
                      return matchesSearch && matchesRole && matchesStatus;
                    })
                    .map((user) => (
                    <div key={user.uid} className="bg-surface-container-low p-6 rounded-[2.5rem] flex flex-col md:flex-row items-center justify-between gap-6 border border-transparent hover:border-primary/20 hover:bg-white transition-all duration-500 group shadow-sm">
                      <div className="flex items-center gap-6">
                        <div className={`w-16 h-16 rounded-[1.5rem] ${user.status === 'PENDING' ? 'bg-amber-100 text-amber-700' : 'bg-primary/10 text-primary'} flex items-center justify-center font-black text-xl shrink-0 shadow-inner group-hover:scale-110 transition-transform`}>
                          {user.displayName?.charAt(0) || <Mail size={24} />}
                        </div>
                        <div>
                          <div className="flex items-center gap-3">
                            <p className="font-black text-on-surface tracking-tighter uppercase text-[15px] leading-tight">
                              {user.displayName || "Usuario sin nombre"}
                            </p>
                            {user.status === 'PENDING' && <span className="text-[8px] font-black bg-amber-500 text-white px-3 py-1 rounded-full animate-pulse tracking-widest uppercase">Pendiente</span>}
                            {user.isSuperAdmin && <span className="text-[8px] font-black bg-primary text-white px-3 py-1 rounded-full tracking-widest uppercase">Master</span>}
                          </div>
                          <p className="text-[11px] font-bold text-on-surface-variant opacity-40 tracking-widest mt-1.5 uppercase">{user.email}</p>
                          {user.lastLogin && (
                            <div className="flex items-center gap-1.5 mt-2 opacity-40 text-primary">
                              <Clock size={10} />
                              <p className="text-[8px] font-black uppercase tracking-tighter">
                                Conexión: {new Date(user.lastLogin).toLocaleString('es-ES', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' })}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        {/* Role: hide dropdown for SuperAdmin users */}
                        {user.isSuperAdmin ? (
                          <div className="flex items-center gap-2 bg-rose-50 border border-rose-200 rounded-xl px-4 py-2">
                            <ShieldAlert size={13} className="text-rose-500" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-rose-600">MASTER</span>
                          </div>
                        ) : (
                          <div className="bg-white px-4 py-2 rounded-xl border border-outline-variant/30 shadow-sm flex items-center gap-3">
                            <span className="text-[9px] font-black uppercase opacity-30">Rol:</span>
                            <select 
                              value={user.role}
                              onChange={(e) => updateUserRole(user.uid, e.target.value as any)}
                              className="bg-transparent text-[11px] font-black uppercase outline-none cursor-pointer text-primary"
                            >
                              <option value="RECTOR">Rector</option>
                              <option value="COORDINADOR">Coordinador</option>
                              <option value="BIENESTAR">Bienestar</option>
                              <option value="DOCENTE">Docente de Asignatura</option>
                              <option value="DOCENTE_DIRECTOR">Docente Director de Grupo</option>
                            </select>
                          </div>
                        )}
                        {user.status === 'PENDING' && !user.isSuperAdmin && (
                          <button 
                            onClick={() => activateUser(user.uid, user.role)}
                            className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 transition-all shadow-xl font-black text-[10px] uppercase tracking-widest"
                            title="Activar acceso"
                          >
                            <UserPlus size={16} /> Activar
                          </button>
                        )}
                        {user.status === 'ACTIVE' && !user.isSuperAdmin && (
                          <span className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 rounded-xl text-[9px] font-black uppercase">
                            <CheckCircle size={12}/> Activo
                          </span>
                        )}
                      </div>
                    </div>
                  ))}

                  {allUsers.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-48 text-on-surface-variant opacity-10">
                       <Fingerprint size={100} className="mb-6" />
                       <p className="font-black uppercase tracking-[0.6em] text-xl text-center">Buscando identidades...</p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-[3.5rem] shadow-2xl border border-outline-variant/30 overflow-hidden min-h-[700px]">
                <div className="bg-surface-container-low px-10 py-8 border-b border-outline-variant/30 flex items-center justify-between">
                  <span className="text-[12px] font-black uppercase tracking-[0.4em] text-on-surface-variant flex items-center gap-3">
                    <LayoutGrid size={18} /> {activeTab}
                  </span>
                  <span className="text-[10px] font-black text-white bg-on-surface px-6 py-2.5 rounded-full uppercase tracking-widest">{currentList.length} Entradas</span>
                  {activeTab === "subjects" && isSuperAdmin && (
                    <button 
                      onClick={async () => {
                        if(confirm("¿Sembrar datos de ejemplo de currículo?")) {
                          await seedCurriculum();
                          alert("Currículo sembrado.");
                        }
                      }}
                      className="ml-4 text-[10px] font-black text-white bg-primary px-6 py-2.5 rounded-full uppercase tracking-widest hover:bg-primary-container hover:text-on-primary-container transition-all"
                    >
                      Sembrar Currículo
                    </button>
                  )}
                </div>
                
                <div className="grid grid-cols-1 gap-px bg-outline-variant/10">
                  {currentList.map((item: any, i: number) => {
                    const isStudent = typeof item !== 'string';
                    const name = isStudent ? `${item.primerApellido} ${item.segundoApellido} ${item.primerNombre} ${item.segundoNombre}` : item;
                    
                    return (
                      <div key={isStudent ? item.id : i} className="bg-white p-8 flex items-center justify-between group hover:bg-surface-container-lowest transition-all duration-300">
                        <div className="flex items-center gap-8 overflow-hidden">
                          <div className="w-14 h-14 rounded-2xl bg-primary/5 text-primary flex items-center justify-center font-black text-sm shrink-0 border border-primary/10 group-hover:bg-primary group-hover:text-white transition-all">
                            {isStudent ? item.grado : i + 1}
                          </div>
                          <div>
                            <p className="font-black text-on-surface tracking-tighter uppercase text-[15px] leading-tight group-hover:text-primary transition-colors">{name}</p>
                            <div className="flex items-center gap-4 mt-2">
                              <p className="text-[10px] font-bold text-on-surface-variant opacity-40 tracking-widest uppercase">{isStudent ? `${item.tipoDocumento} ${item.nroDocumento}` : 'Registro del Sistema'}</p>
                              {isStudent && (
                                <div className="flex gap-2">
                                  <span className="text-[9px] font-black bg-secondary/10 text-secondary px-3 py-1 rounded-lg uppercase tracking-widest">Curso {item.curso}</span>
                                  <span className="text-[9px] font-black text-on-surface-variant/40 uppercase tracking-widest">{item.fechaNacimiento}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button 
                            onClick={() => handleEdit(item)}
                            className="p-3 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                            title="Editar"
                          >
                            <Pencil size={16} />
                          </button>
                          <button 
                            onClick={() => removeItem(isStudent ? item.id : item)}
                            className="p-3 bg-rose-50 text-rose-600 rounded-xl hover:bg-rose-600 hover:text-white transition-all shadow-sm"
                            title="Archivar/Eliminar"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {currentList.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-48 text-on-surface-variant opacity-10">
                     <Upload size={100} className="mb-6" />
                     <p className="font-black uppercase tracking-[0.6em] text-xl text-center">Cargar dataset maestro</p>
                  </div>
                )}
              </div>
            )}
          </div>
          {/* MODAL DE EDICIÓN UNIVERSAL */}
          {editingItem && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 backdrop-blur-xl bg-on-surface/40 animate-fade-in">
              <div className="bg-white w-full max-w-lg rounded-[3rem] shadow-2xl p-10 relative border border-white/20">
                <button onClick={() => setEditingItem(null)} className="absolute top-8 right-8 p-2 hover:bg-slate-100 rounded-full transition-all">
                  <X size={24} />
                </button>

                <h3 className="text-3xl font-black uppercase italic tracking-tighter text-on-surface mb-8">
                  Modificar {activeTab === 'students' ? 'Estudiante' : 'Elemento'}
                </h3>

                <div className="space-y-6">
                  {activeTab === 'students' ? (
                    <>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black uppercase text-slate-400">Nombres y Apellidos</label>
                        <div className="grid grid-cols-2 gap-4">
                           <input 
                             type="text" 
                             value={editingItem.primerNombre} 
                             onChange={(e) => setEditingItem({...editingItem, primerNombre: toTitleCase(e.target.value)})}
                             className="w-full bg-slate-50 border-none rounded-2xl p-4 font-bold focus:ring-2 ring-primary"
                             placeholder="Primer Nombre"
                           />
                           <input 
                             type="text" 
                             value={editingItem.primerApellido} 
                             onChange={(e) => setEditingItem({...editingItem, primerApellido: toTitleCase(e.target.value)})}
                             className="w-full bg-slate-50 border-none rounded-2xl p-4 font-bold focus:ring-2 ring-primary"
                             placeholder="Primer Apellido"
                           />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] font-black uppercase text-slate-400">Grado</label>
                          <input 
                             type="text" 
                             value={editingItem.grado} 
                             onChange={(e) => setEditingItem({...editingItem, grado: e.target.value.toUpperCase()})}
                             className="w-full bg-slate-50 border-none rounded-2xl p-4 font-bold focus:ring-2 ring-primary"
                           />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] font-black uppercase text-slate-400">Curso</label>
                          <input 
                             type="text" 
                             value={editingItem.curso} 
                             onChange={(e) => setEditingItem({...editingItem, curso: e.target.value.toUpperCase()})}
                             className="w-full bg-slate-50 border-none rounded-2xl p-4 font-bold focus:ring-2 ring-primary"
                           />
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-2">
                      <label className="text-[10px] font-black uppercase text-slate-400">Nombre / Valor</label>
                      <input 
                        type="text" 
                        value={editValue} 
                        onChange={(e) => setEditValue(e.target.value.toUpperCase())}
                        className="w-full bg-slate-50 border-none rounded-2xl p-5 text-lg font-black focus:ring-2 ring-primary"
                      />
                    </div>
                  )}
                </div>

                <div className="mt-10 flex gap-4">
                  <button 
                    onClick={() => setEditingItem(null)}
                    className="flex-1 py-5 rounded-[1.5rem] font-black text-xs uppercase tracking-widest bg-slate-100 text-slate-500 hover:bg-slate-200 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    onClick={saveEdit}
                    className="flex-1 py-5 rounded-[1.5rem] font-black text-xs uppercase tracking-widest bg-on-surface text-white hover:shadow-2xl transition-all"
                  >
                    Guardar Cambios
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MODAL DE REGLA DE GOBERNANZA INSTITUCIONAL (CARGA BLOQUEADA POR NOVEDADES) */}
          {governanceIssues && (
            <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 backdrop-blur-xl bg-slate-950/60">
              <div className="bg-white w-full max-w-3xl rounded-[2.5rem] shadow-2xl p-8 space-y-6 max-h-[90vh] flex flex-col border border-rose-200">
                <div className="flex items-start justify-between border-b border-slate-100 pb-4 shrink-0">
                  <div>
                    <span className="inline-block text-[9px] font-black uppercase tracking-widest bg-rose-600 text-white px-3 py-1 rounded-full">
                      Regla de Gobernanza Institucional · Carga Bloqueada
                    </span>
                    <h3 className="text-2xl font-black uppercase italic text-slate-900 mt-1.5">
                      Novedades Detectadas en el Formato ({governanceIssues.length})
                    </h3>
                    <p className="text-xs text-rose-700 font-semibold mt-0.5">
                      No se cargó ningún registro. Corrige las siguientes novedades en tu archivo Excel (.xlsx) o CSV y vuelve a subirlo.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setGovernanceIssues(null);
                      setRawStaffIssues(null);
                    }}
                    className="p-2 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 rounded-full transition-all"
                  >
                    <X size={20} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto border border-slate-200 rounded-2xl min-h-0">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 font-black uppercase text-[10px] text-slate-600 sticky top-0">
                      <tr>
                        <th className="p-3">Fila</th>
                        <th className="p-3">Documento</th>
                        <th className="p-3">{rawStaffIssues ? "Docente / Directivo" : "Estudiante"}</th>
                        <th className="p-3">Campo</th>
                        <th className="p-3">Detalle de la Novedad</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {governanceIssues.map((iss, idx) => (
                        <tr key={idx} className="hover:bg-rose-50/30">
                          <td className="p-3 font-mono font-bold text-slate-500">#{iss.rowNumber}</td>
                          <td className="p-3 font-mono font-bold text-slate-800">{iss.nroDocumento}</td>
                          <td className="p-3 font-semibold text-slate-800">{iss.studentName}</td>
                          <td className="p-3 font-black text-[10px] uppercase text-rose-700">{iss.field}</td>
                          <td className="p-3 font-bold text-rose-800">{iss.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-between items-center pt-3 border-t border-slate-100 shrink-0">
                  <button
                    onClick={() =>
                      rawStaffIssues
                        ? downloadStaffNoveltiesExcel(rawStaffIssues)
                        : downloadStudentNoveltiesCSV(governanceIssues)
                    }
                    className="flex items-center gap-2 px-5 py-3 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-[10px] font-black uppercase tracking-widest transition-all shadow-md"
                  >
                    <FileDown size={15} /> Descargar Reporte de Novedades Excel
                  </button>
                  <button
                    onClick={() => {
                      setGovernanceIssues(null);
                      setRawStaffIssues(null);
                    }}
                    className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all"
                  >
                    Entendido, Corregiré el Archivo
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        </main>
      </div>
    </RoleGuard>
  );
}
