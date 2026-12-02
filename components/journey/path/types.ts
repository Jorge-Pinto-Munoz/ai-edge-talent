import type { JourneyPath } from "@/lib/journey/path";
import type { Layer } from "@/lib/journey/rules";
import type { LabFile } from "@/components/hub/LabFiles";
import type { CertStat } from "@/lib/aicert/stats";
import type { PulseDef } from "@/lib/pulse/definitions";
import type { Requirement, StageStatus } from "@/lib/journey/closure";

/** Todo lo que necesita el portal del profesional, ya serializable (lo arma el servidor). */
export interface JourneyView {
  myId: string;
  waveId: string;
  /** Pulso pendiente (uno a la vez); se activa solo al pasar de etapa. */
  pulse: PulseDef | null;
  /** El pulso de cierre de la etapa anterior está pendiente: es obligatorio y bloquea la etapa actual. */
  pulseGate: { prevStage: string; currentStage: string } | null;
  /** Pulso obligatorio que cierra la etapa actual, ya habilitado (requisitos cumplidos). */
  closing: { def: PulseDef; layer: Layer } | null;
  /** Estado de la etapa actual: progreso académico y cierre administrativo por separado. */
  stage: {
    layer: Layer;
    status: StageStatus;
    label: string;
    tone: string;
    requirements: Requirement[];
    byException: boolean;
    activities: { done: number; total: number } | null;
    pulse: { title: string; state: "locked" | "due" | "done" } | null;
  };
  stageStatuses: Record<Layer, StageStatus>;
  /** Mostrar una vez la explicación del cierre de etapas. */
  showStageRules: boolean;
  /** Avance AI CERT por tramos (lo actualiza el líder del programa). */
  aicert: { label: string; course: "INTRO" | "SPECIALIST"; tramo: number; percent: number; overall: number; introCourse: string | null; specialistCourse: string | null; examDate: string | null; updatedAt: string; selfReportedAt?: string | null } | null;
  /** Solo mientras la persona está en AI First Mindset: si la Wave ya abrió la etapa y cuándo abre. */
  /** Etapa actual: si su Wave ya la habilitó (antes de eso, el contenido no se ve) y cuándo abre. */
  stageGate: { layer: Layer; name: string; open: boolean; opensAt: string | null; firstCapsuleId: string | null } | null;
  firstName: string;
  subtitle: string;
  waveName: string;
  delivery: string | null;
  path: JourneyPath;
  capsules: Record<string, ModuleView>;
  /** Video público de cada etapa (sitio del programa). */
  stageVideos: Partial<Record<Layer, string>>;
  guides: Partial<Record<Layer, { title: string; summary: string | null; whatHappens: string | null; whatWeExpect: string | null; videoUrl: string | null; videoPath: string | null }>>;
  certifications: { id: string; attempt: number; result: string; status: string; reviewNote: string | null; filePath: string | null; createdAt: string }[];
  failedCerts: number;
  certStat: CertStat | null;
  /** Vista previa del admin: se ve igual, sin poder enviar nada. */
  preview?: { label: string; demo?: boolean; hiddenNote?: string } | null;
  submissions: { id: string; capsuleId: string; capsuleTitle: string; attempt: number; status: string; feedback: string | null; files: { name: string; path: string; size: number }[]; submittedAt: string }[];
  /** Tareas de la etapa actual sin entrega o con la última no aprobada (se entregan dentro de su cápsula). */
  pendingTasks: { capsuleId: string; title: string; required: boolean; due: string | null }[];
  /** Role Enablement: las 4 sesiones semanales (lo que publica el profesor + mi check-in y mi asistencia). */
  sessions: { n: number; heldOn: string | null; startsAt: string | null; endsAt: string | null; title: string | null; studentNotes: string | null; nextClass: string | null; materials: FileRef[]; checkedInAt: string | null; checkinNote: string | null; checkinPercent: number | null; attended: boolean | null }[];
  /** Hoy en Chile (YYYY-MM-DD). */
  today: string;
  /** Plantilla oficial de la presentación del Showcase. */
  showcaseTemplate: { name: string; path: string; size: number; updatedAt: string } | null;
  lab: {
    id: string;
    title: string;
    problem: string | null;
    solution: string | null;
    mode: "INDIVIDUAL" | "GROUP";
    teammates: number;
    status: string;
    showcaseDate: string | null;
    decision: string | null;
    showcaseNotes: string | null;
    files: LabFile[];
  } | null;
}

export type FileRef = { name: string; path: string; size: number };
/** Una cápsula vista como módulo desplegable: todo lo que el profesional necesita sin salir del camino. */
export interface ModuleView {
  n: number;
  title: string;
  description: string | null;
  durationMin: number | null;
  video: { url: string | null; path: string | null } | null;
  resources: FileRef[];
  extras: FileRef[];
  links: { title: string; url: string; kind: "video" | "podcast" | "link" }[];
  hasTask: boolean;
  /** Reto: hay plantilla que descargar, completar y subir. */
  challenge: boolean;
  taskPrompt: string | null;
  required: boolean;
  maxAttempts: number | null;
  usedAttempts: number;
  /** Plazo en ISO (fecha y hora); null = sin plazo. */
  due: string | null;
  formats: import("@/lib/journey/formats").FormatKey[];
  seen: boolean;
  /** Motivo por el que no puede entregar ahora (entrega en revisión, sin intentos…), o null. */
  blocked: string | null;
  submissions: { id: string; attempt: number; status: string; score: number | null; feedback: string | null; submittedAt: string; files: FileRef[] }[];
  /** Estado para la cabecera del módulo. */
  status: { tone: "ok" | "wait" | "bad" | "now" | "todo"; label: string };
  /** Mantiene compatibilidad con la hoja anterior. */
  hasVideo: boolean;
  feedback: string | null;
}
