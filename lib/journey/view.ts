import "server-only";
import { buildJourneyPath } from "@/lib/journey/path";
import { certifiedRate } from "@/lib/aicert/stats";
import { submissionGate, type Layer, type SubmissionStatus } from "@/lib/journey/rules";
import type { FileRef, JourneyView, ModuleView } from "@/components/journey/path/types";
import { dueIso, effectiveFormats } from "./formats";
import { chileToIso } from "@/lib/time/chile";
import type { myJourney } from "./queries";
import { overallProgress, progressLabel } from "@/lib/aicert/progress";
import { pulseDef } from "@/lib/pulse/definitions";
import { duePulses } from "@/lib/pulse/rules";
import { CLOSING_PULSE, STAGE_STATUS, closingLayerOf, stageRequirements, stageStatus, type StageStatus } from "./closure";
import { LAYERS, layerIndex } from "./rules";
import { supabaseService } from "@/lib/supabase/server";
import { mySessions } from "@/lib/teacher/sessions";
import { publicStageVideos } from "@/lib/site/stage-videos";
import { PUBLIC_SLUG } from "@/lib/data/stage-guide";
import { OPENABLE, stageLabel } from "./opening";
import { showcaseTemplate } from "@/lib/hub/template";
import { todayChile } from "@/lib/teacher/rules";

type Journey = NonNullable<Awaited<ReturnType<typeof myJourney>>>;

/** Arma la vista del portal del profesional (la misma para el profesional y para la vista previa del admin). */
export async function buildJourneyView(j: Journey, viewerId: string, preview: JourneyView["preview"] = null): Promise<JourneyView> {
  // La vista previa del admin lee con la llave del servidor (sin RLS): ocultamos lo mismo que la base le oculta al
  // profesional: los módulos de las etapas que su Wave aún no habilita.
  if (preview) {
    const closed: Layer[] = [];
    for (const l of OPENABLE) if (!(await stageOpen(j.candidate.wave_id, l))) closed.push(l);
    const hidden = j.capsules.filter((c) => closed.includes(c.layer as Layer) && c.published);
    if (hidden.length) {
      j = { ...j, capsules: j.capsules.filter((c) => !closed.includes(c.layer as Layer)) };
      const names = [...new Set(hidden.map((c) => stageLabel(c.layer as Layer)))].join(", ");
      preview = { ...preview, hiddenNote: `${hidden.length} módulo(s) de ${names} no se le muestran: esa etapa aún no está habilitada para su Wave. Habilítala en su etapa.` };
    }
  }
  // Role Enablement: las 4 sesiones del profesor (material, notas, check-in). AI Lab / Showcase: la plantilla oficial.
  const layerNow = j.candidate.journey_layer as Layer | null;
  // Sesiones: notas y material del AI Coach desde que Role Enablement está habilitada para su Wave;
  // el check-in con su % de avance AI CERT está disponible siempre que esté en Role Enablement.
  const reOpen = layerNow !== "ROLE_ENABLEMENT" || (await stageOpen(j.candidate.wave_id, "ROLE_ENABLEMENT"));
  const sessions = layerNow && ["ROLE_ENABLEMENT", "AI_LAB_SHOWCASE", "SHOWCASE", "CLOSURE"].includes(layerNow) ? await mySessions(j.candidate.wave_id, j.candidate.id, { content: reOpen }) : [];
  const template = layerNow && ["AI_LAB_SHOWCASE", "SHOWCASE", "CLOSURE"].includes(layerNow) ? await showcaseTemplate() : null;
  const today = todayChile();
  const labFinal = Boolean(j.lab?.lab_project_files.some((f) => f.kind === "FINAL"));
  const labDescribed = Boolean(j.lab?.problem?.trim() && j.lab?.solution?.trim());
  const path = buildJourneyPath({
    layer: j.candidate.journey_layer,
    capsules: j.capsules,
    completed: j.completed,
    submissions: j.submissions,
    certifications: j.certifications,
    lab: j.lab ? { status: j.lab.status, files: j.lab.lab_project_files.filter((f) => f.kind !== "FINAL").length, described: labDescribed, final: labFinal } : null,
    sessions: sessions.map((s) => ({ n: s.n, held: Boolean(s.heldOn && s.heldOn <= today), checkedIn: Boolean(s.checkedInAt), past: Boolean(s.heldOn && s.heldOn < today) })),
  });

  // Cierre de etapa: requisitos académicos (o excepción) → pulso de cierre → etapa cerrada.
  const layer = path.currentLayer;
  const reqInput = {
    capsules: j.capsules,
    submissions: j.submissions,
    certifications: j.certifications,
    labStatus: j.lab?.status ?? null,
    labDescribed,
    labFinal,
    byException: j.closures.some((c) => c.layer === layer && c.requirements_by_exception),
  };
  const req = stageRequirements(layer, reqInput);
  const dues = duePulses({ layer: j.candidate.journey_layer, layerSince: j.candidate.journey_layer_since, labStatus: j.lab?.status ?? null, answered: j.answeredPulses, requirementsMet: req.met });
  const closingKey = CLOSING_PULSE[layer];
  const closingDue = closingKey && dues.includes(closingKey) && j.candidate.journey_layer === layer ? closingKey : null;
  // Pulso de cierre de una etapa ya pasada (p. ej. avanzó sin responder el de Mindset): es obligatorio y bloquea la
  // etapa actual hasta responderlo. Va primero, antes que cualquier otro pulso.
  const prevClosing = dues.find((k) => { const l = closingLayerOf(k); return l !== null && layerIndex(l) < layerIndex(layer); }) ?? null;
  const otherDue = prevClosing ?? dues.find((k) => k !== closingDue) ?? null;
  const closureOf = (l: Layer) => j.closures.find((c) => c.layer === l);
  const started = (l: Layer) =>
    j.capsules.some((c) => c.layer === l && (j.completed.has(c.id) || j.submissions.some((s) => s.capsule_id === c.id))) ||
    (l === "ROLE_ENABLEMENT" && (j.certifications.length > 0 || Boolean(j.aicert))) ||
    ((l === "AI_LAB_SHOWCASE" || l === "SHOWCASE") && Boolean(j.lab));
  const statusOf = (l: Layer): StageStatus => {
    const met = closureOf(l)?.requirements_met_at;
    return stageStatus({
      ...reqInput,
      byException: Boolean(closureOf(l)?.requirements_by_exception),
      current: j.candidate.journey_layer,
      layer: l,
      answered: j.answeredPulses,
      started: started(l),
      closedAt: closureOf(l)?.closed_at ?? null,
      pulseWaitDays: met ? (Date.now() - new Date(met).getTime()) / 86_400_000 : null,
    });
  };
  const status = statusOf(layer);
  const stageCaps = j.capsules.filter((c) => c.layer === layer);
  const view: JourneyView = {
    myId: viewerId,
    waveId: j.candidate.wave_id,
    pulse: otherDue ? pulseDef(otherDue) : null,
    pulseGate: prevClosing ? { prevStage: stageLabel(closingLayerOf(prevClosing)!), currentStage: stageLabel(layer) } : null,
    closing: closingDue ? { def: pulseDef(closingDue)!, layer } : null,
    stage: {
      layer,
      status,
      label: STAGE_STATUS[status].label,
      tone: STAGE_STATUS[status].tone,
      requirements: req.items,
      byException: req.byException,
      activities: stageCaps.length ? { done: stageCaps.filter((c) => j.completed.has(c.id) || j.submissions.some((s) => s.capsule_id === c.id && s.status === "APPROVED")).length, total: stageCaps.length } : null,
      pulse: closingKey ? { title: pulseDef(closingKey)!.title, state: j.answeredPulses.includes(closingKey) ? "done" : req.met ? "due" : "locked" } : null,
    },
    stageStatuses: Object.fromEntries(LAYERS.map((l) => [l.id, statusOf(l.id)])) as Record<Layer, StageStatus>,
    showStageRules: !preview && !j.stageRulesAccepted && !path.notStarted,
    aicert: j.aicert
      ? {
          label: progressLabel(j.aicert),
          course: j.aicert.course,
          tramo: j.aicert.tramo,
          percent: j.aicert.percent,
          overall: overallProgress(j.aicert),
          introCourse: j.aicert.intro_course,
          specialistCourse: j.aicert.specialist_course,
          examDate: j.aicert.exam_date,
          updatedAt: j.aicert.updated_at,
          selfReportedAt: j.aicert.self_reported_at ?? null,
        }
      : null,
    preview,
    stageGate: await stageGate(j),
    firstName: j.candidate.full_name.split(" ")[0],
    subtitle: [j.candidate.role_title, j.candidate.client_name].filter(Boolean).join(" · "),
    waveName: j.wave?.name ?? "AI Edge Talent",
    delivery: j.candidate.delivery_owner,
    path,
    capsules: Object.fromEntries(j.capsules.map((c) => [c.id, moduleView(c, j)])),
    guides: Object.fromEntries(
      j.guides.map((g) => [g.layer as Layer, { title: g.title, summary: g.summary, whatHappens: g.what_happens, whatWeExpect: g.what_we_expect, videoUrl: g.video_url, videoPath: g.video_path }]),
    ),
    // Video público de cada etapa (el del sitio del programa), por si la Wave no cargó uno propio.
    stageVideos: await (async () => {
      const vids = await publicStageVideos();
      return Object.fromEntries(Object.entries(PUBLIC_SLUG).filter(([, slug]) => vids[slug!]).map(([l, slug]) => [l, vids[slug!]]));
    })(),
    certifications: j.certifications.map((c) => ({ id: c.id, attempt: c.attempt, result: c.result, status: c.status, reviewNote: c.review_note, filePath: c.file_path, createdAt: c.created_at })),
    certStat: await certifiedRate(),
    failedCerts: j.certifications.filter((c) => c.result === "FAILED" && c.status === "VERIFIED").length,
    // Tareas por entregar (sin entrega o con la última no aprobada): se entregan dentro de su cápsula.
    pendingTasks: j.capsules
      .filter((c) => c.task_prompt && c.layer === (j.candidate.journey_layer ?? "AI_MINDSET"))
      .filter((c) => {
        const last = j.submissions.filter((s) => s.capsule_id === c.id).sort((a, b) => b.attempt - a.attempt)[0];
        return !last || last.status === "NOT_APPROVED";
      })
      .sort((a, b) => a.position - b.position)
      .map((c) => ({ capsuleId: c.id, title: c.title, required: c.task_required, due: c.due_date })),
    submissions: [...j.submissions]
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
      .map((s) => ({
        id: s.id,
        capsuleId: s.capsule_id,
        capsuleTitle: j.capsules.find((c) => c.id === s.capsule_id)?.title ?? "Tarea",
        attempt: s.attempt,
        status: s.status,
        feedback: s.feedback,
        files: (s.files ?? []) as { name: string; path: string; size: number }[],
        submittedAt: s.submitted_at,
      })),
    lab: j.lab
      ? {
          id: j.lab.id,
          title: j.lab.title,
          problem: j.lab.problem,
          solution: j.lab.solution,
          mode: j.lab.mode,
          teammates: j.lab.teammates,
          status: j.lab.status,
          showcaseDate: j.lab.showcase_date,
          decision: j.lab.showcase_decision,
          showcaseNotes: j.lab.showcase_notes,
          files: j.lab.lab_project_files,
        }
      : null,
    sessions,
    today,
    showcaseTemplate: template,
  };

  return view;
}

/**
 * AI First Mindset por Wave: el contenido se habilita en la apertura que decide Administración (la base lo exige con
 * RLS). Antes de eso la persona ve su próxima etapa y la fecha del primer reto, sin poder abrirlo por URL.
 */
async function stageGate(j: Journey): Promise<JourneyView["stageGate"]> {
  const layer = (j.candidate.journey_layer ?? "AI_MINDSET") as Layer;
  if (!OPENABLE.includes(layer)) return null;
  const { data } = await supabaseService().from("wave_stage_openings").select("opens_at").eq("wave_id", j.candidate.wave_id).eq("layer", layer).maybeSingle();
  const opensAt = data?.opens_at ?? null;
  const open = Boolean(opensAt && new Date(opensAt).getTime() <= Date.now());
  const first = j.capsules.filter((c) => c.layer === layer).sort((a, b) => a.position - b.position)[0];
  const untouched = first ? !j.completed.has(first.id) && !j.submissions.some((s) => s.capsule_id === first.id) : false;
  return { layer, name: stageLabel(layer), open, opensAt, firstCapsuleId: open && first && untouched && layer === "AI_MINDSET" ? first.id : null };
}

/** Cápsula → módulo: contenido, plazo, formatos, entregas y estado. */
function moduleView(c: Journey["capsules"][number], j: Journey): ModuleView {
  const subs = j.submissions.filter((s) => s.capsule_id === c.id).sort((a, b) => b.attempt - a.attempt);
  const last = subs[0];
  const gate = submissionGate(subs.map((s) => s.status as SubmissionStatus), c.max_attempts);
  const seen = j.completed.has(c.id);
  const n = j.capsules.filter((x) => x.layer === c.layer).sort((a, b) => a.position - b.position).findIndex((x) => x.id === c.id) + 1;
  const status: ModuleView["status"] = last?.status === "APPROVED"
    ? { tone: "ok", label: "Aprobada" }
    : last?.status === "SUBMITTED" || last?.status === "HUMAN_REVIEW"
      ? { tone: "wait", label: last.attempt > 1 ? "Reintento entregado · en revisión" : "Entregada · en revisión" }
      : last?.status === "NOT_APPROVED"
        ? gate.allowed ? { tone: "bad", label: "Segunda oportunidad · ajusta y vuelve a entregar" } : { tone: "bad", label: "No aprobada · sin intentos" }
        : c.task_prompt
          ? seen ? { tone: "now", label: "Falta tu entrega" } : { tone: "todo", label: "Por comenzar" }
          : seen ? { tone: "ok", label: "Vista" } : { tone: "todo", label: "Por ver" };
  return {
    n,
    title: c.title,
    description: c.description,
    durationMin: c.duration_min,
    video: c.video_url || c.video_path ? { url: c.video_url, path: c.video_path } : null,
    resources: c.resources ?? [],
    extras: c.extras ?? [],
    links: c.links ?? [],
    hasTask: Boolean(c.task_prompt),
    challenge: Boolean(c.task_prompt) && (c.resources ?? []).length > 0,
    taskPrompt: c.task_prompt,
    required: c.task_required,
    maxAttempts: c.max_attempts,
    usedAttempts: subs.filter((s) => s.status === "NOT_APPROVED").length,
    due: dueIso(c.due_at, c.due_date, chileToIso),
    formats: effectiveFormats(c.submission_formats, c.resources ?? []),
    seen,
    blocked: gate.allowed ? null : gate.reason ?? "No puedes entregar ahora.",
    submissions: subs.map((s) => ({ id: s.id, attempt: s.attempt, status: s.status, score: s.score === null ? null : Number(s.score), feedback: s.feedback, submittedAt: s.submitted_at, files: (s.files ?? []) as FileRef[] })),
    status,
    hasVideo: Boolean(c.video_url || c.video_path),
    feedback: last?.feedback ?? null,
  };
}

async function stageOpen(waveId: string, layer: Layer): Promise<boolean> {
  const { data } = await supabaseService().from("wave_stage_openings").select("opens_at").eq("wave_id", waveId).eq("layer", layer).maybeSingle();
  return Boolean(data?.opens_at && new Date(data.opens_at).getTime() <= Date.now());
}
