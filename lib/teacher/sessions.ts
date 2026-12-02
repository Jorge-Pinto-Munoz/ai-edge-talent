import "server-only";
import { supabaseService } from "@/lib/supabase/server";
import { RE_SESSIONS, type Focus, type SessionFile } from "./sessions-rules";

export interface WaveSession {
  n: number;
  heldOn: string | null;
  startsAt: string | null;
  endsAt: string | null;
  title: string | null;
  studentNotes: string | null;
  nextClass: string | null;
  materials: SessionFile[];
  updatedAt: string | null;
  /** Solo admin y profesor. */
  adminComments: string | null;
  interventions: string | null;
  attendance: { candidateId: string; attended: boolean; focus: Focus; rating: number | null; note: string | null }[];
  checkins: { candidateId: string; note: string | null; at: string; percent: number | null }[];
}

/**
 * Las 4 sesiones de una Wave con todo lo que registró el profesor (lectura con la llave de servicio:
 * quien llama ya validó que es admin o profesor de la Wave, o recibe solo la parte pública).
 */
export async function waveSessions(waveId: string, opts: { private: boolean }): Promise<WaveSession[]> {
  const svc = supabaseService();
  const [{ data: rows }, { data: priv }, { data: att }, { data: chk }] = await Promise.all([
    svc.from("re_sessions").select("n, held_on, starts_at, ends_at, title, student_notes, next_class, materials, updated_at").eq("wave_id", waveId),
    opts.private ? svc.from("re_session_private").select("n, admin_comments, interventions").eq("wave_id", waveId) : Promise.resolve({ data: [] as { n: number; admin_comments: string | null; interventions: string | null }[] }),
    opts.private ? svc.from("re_session_attendance").select("n, candidate_id, attended, focus, rating, note").eq("wave_id", waveId) : Promise.resolve({ data: [] as { n: number; candidate_id: string; attended: boolean; focus: Focus; rating: number | null; note: string | null }[] }),
    svc.from("re_session_checkins").select("n, candidate_id, note, created_at, updated_at, progress_percent").eq("wave_id", waveId),
  ]);
  return RE_SESSIONS.map((n) => {
    const r = (rows ?? []).find((x) => x.n === n);
    return {
      n,
      heldOn: r?.held_on ?? null,
      startsAt: r?.starts_at?.slice(0, 5) ?? null,
      endsAt: r?.ends_at?.slice(0, 5) ?? null,
      title: r?.title ?? null,
      studentNotes: r?.student_notes ?? null,
      nextClass: r?.next_class ?? null,
      materials: ((r?.materials ?? []) as SessionFile[]).filter((m) => m?.path),
      updatedAt: r?.updated_at ?? null,
      adminComments: (priv ?? []).find((x) => x.n === n)?.admin_comments ?? null,
      interventions: (priv ?? []).find((x) => x.n === n)?.interventions ?? null,
      attendance: (att ?? []).filter((x) => x.n === n).map((x) => ({ candidateId: x.candidate_id, attended: x.attended, focus: x.focus as Focus, rating: x.rating ?? null, note: x.note })),
      checkins: (chk ?? []).filter((x) => x.n === n).map((x) => ({ candidateId: x.candidate_id, note: x.note, at: x.updated_at ?? x.created_at, percent: x.progress_percent ?? null })),
    };
  });
}

/** Lo que ve el profesional de cada sesión: lo público, su check-in y su asistencia (sin notas privadas). */
export interface MySession { n: number; heldOn: string | null; startsAt: string | null; endsAt: string | null; title: string | null; studentNotes: string | null; nextClass: string | null; materials: SessionFile[]; checkedInAt: string | null; checkinNote: string | null; checkinPercent: number | null; attended: boolean | null }
/** `content: false` (Role Enablement aún no habilitada): solo su check-in, sin notas ni material del AI Coach. */
export async function mySessions(waveId: string, candidateId: string, opts: { content: boolean } = { content: true }): Promise<MySession[]> {
  const svc = supabaseService();
  const [{ data: rows }, { data: att }, { data: chk }] = await Promise.all([
    opts.content ? svc.from("re_sessions").select("n, held_on, starts_at, ends_at, title, student_notes, next_class, materials").eq("wave_id", waveId) : Promise.resolve({ data: [] as { n: number; held_on: string | null; starts_at: string | null; ends_at: string | null; title: string | null; student_notes: string | null; next_class: string | null; materials: unknown }[] }),
    svc.from("re_session_attendance").select("n, attended").eq("wave_id", waveId).eq("candidate_id", candidateId),
    svc.from("re_session_checkins").select("n, created_at, note, progress_percent").eq("wave_id", waveId).eq("candidate_id", candidateId),
  ]);
  return RE_SESSIONS.map((n) => {
    const r = (rows ?? []).find((x) => x.n === n);
    return {
      n,
      heldOn: r?.held_on ?? null,
      startsAt: r?.starts_at?.slice(0, 5) ?? null,
      endsAt: r?.ends_at?.slice(0, 5) ?? null,
      title: r?.title ?? null,
      studentNotes: r?.student_notes ?? null,
      nextClass: r?.next_class ?? null,
      materials: ((r?.materials ?? []) as SessionFile[]).filter((m) => m?.path),
      checkedInAt: (chk ?? []).find((x) => x.n === n)?.created_at ?? null,
      checkinNote: (chk ?? []).find((x) => x.n === n)?.note ?? null,
      checkinPercent: (chk ?? []).find((x) => x.n === n)?.progress_percent ?? null,
      attended: (att ?? []).find((x) => x.n === n)?.attended ?? null,
    };
  });
}
