import { describe, expect, it } from "vitest";
import { attendanceMatch, cleanCheckin, cleanSelfProgress, cleanSession, type SessionInput } from "@/lib/teacher/sessions-rules";

const base: SessionInput = { waveId: "w", n: 1, heldOn: "2026-11-03", startsAt: "18:00", endsAt: "19:30", title: " Prompting ", studentNotes: " notas ", nextClass: "", adminComments: "", interventions: "", materials: [], attendance: [] };

describe("sesiones de Role Enablement", () => {
  it("son 4: semana 1 a 4", () => {
    expect(() => cleanSession({ ...base, n: 5 }, "2026-11-05")).toThrow(/4 sesiones/);
    expect(() => cleanSession({ ...base, n: 0 }, "2026-11-05")).toThrow();
    expect(cleanSession({ ...base, n: 4 }, "2026-11-05").title).toBe("Prompting");
  });
  it("la asistencia exige fecha y no puede ser futura", () => {
    const a = [{ candidateId: "c", attended: true, focus: "OK" as const, rating: 2, note: "" }];
    expect(() => cleanSession({ ...base, heldOn: "", attendance: a }, "2026-11-05")).toThrow(/fecha/);
    expect(() => cleanSession({ ...base, heldOn: "2026-11-09", attendance: a }, "2026-11-05")).toThrow(/día de la sesión/);
    expect(cleanSession({ ...base, attendance: a }, "2026-11-05").attendance).toHaveLength(1);
  });
  it("valida el horario y las estrellas (1 a 3)", () => {
    expect(() => cleanSession({ ...base, startsAt: "19:00", endsAt: "18:00" }, "2026-11-05")).toThrow(/término/);
    expect(() => cleanSession({ ...base, startsAt: "25:00" }, "2026-11-05")).toThrow(/horario/);
    expect(() => cleanSession({ ...base, attendance: [{ candidateId: "c", attended: true, focus: "OK", rating: 4, note: "" }] }, "2026-11-05")).toThrow(/estrellas/);
  });
  it("una sesión futura se puede programar con notas, sin asistencia", () => {
    expect(cleanSession({ ...base, heldOn: "2026-11-20" }, "2026-11-05").heldOn).toBe("2026-11-20");
  });
  it("cruza el check-in con la asistencia del profesor", () => {
    expect(attendanceMatch(true, true)).toBe("ok");
    expect(attendanceMatch(true, false)).toBe("attended-no-checkin");
    expect(attendanceMatch(false, true)).toBe("absent-checkin");
    expect(attendanceMatch(null, true)).toBe("checkin-only");
    expect(attendanceMatch(null, false)).toBe("pending");
  });
  it("valida el avance AI CERT reportado por el profesional", () => {
    expect(cleanSelfProgress({ course: "INTRO", tramo: 2, percent: 45, note: " ok " })).toEqual({ course: "INTRO", tramo: 2, percent: 45, note: "ok" });
    expect(() => cleanSelfProgress({ course: "X", tramo: 1, percent: 1, note: "" })).toThrow();
    expect(() => cleanSelfProgress({ course: "INTRO", tramo: 6, percent: 1, note: "" })).toThrow(/tramo/);
    expect(() => cleanSelfProgress({ course: "INTRO", tramo: 1, percent: 101, note: "" })).toThrow(/porcentaje/);
  });
});

describe("check-in con % de avance AI CERT", () => {
  it("exige un % entre 0 y 100 y recorta el comentario", () => {
    expect(cleanCheckin({ percent: "45", note: "  buena clase " })).toEqual({ percent: 45, note: "buena clase" });
    expect(cleanCheckin({ percent: 0 })).toEqual({ percent: 0, note: null });
    expect(() => cleanCheckin({ percent: "" })).toThrow(/avance/);
    expect(() => cleanCheckin({ percent: null })).toThrow(/avance/);
    expect(() => cleanCheckin({ percent: 120 })).toThrow(/avance/);
    expect(cleanCheckin({ percent: 10, note: "x".repeat(2000) }).note).toHaveLength(1000);
  });
});
