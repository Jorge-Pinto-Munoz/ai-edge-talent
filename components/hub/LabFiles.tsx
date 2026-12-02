"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteLabFile, labFileUrl, registerLabFile, requestLabUpload } from "@/lib/hub/actions";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { Icon } from "@/components/site/Icon";
import { simOk } from "@/components/journey/simulation";

export type LabFile = { id: string; name: string; size_bytes: number | null; kind: string; created_at: string; uploaded_by: string | null };

const size = (b: number | null) => (b === null ? "" : b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * Archivos de un proyecto: descarga con URL firmada; subida si `canUpload`.
 * `final`: muestra y sube solo la presentación final del Showcase; si no, los avances del AI Lab.
 */
export function LabFiles({ projectId, files: all, canUpload, deleteAll, myId, final = false, empty, simulate = false }: { projectId: string; files: LabFile[]; canUpload: boolean; deleteAll?: boolean; myId?: string; final?: boolean; empty?: string; simulate?: boolean }) {
  // Vista previa: los archivos "subidos" quedan solo en pantalla (no se suben ni se registran).
  const [simFiles, setSimFiles] = useState<LabFile[]>([]);
  const files = [...all, ...simFiles].filter((f) => (f.kind === "FINAL") === final);
  const canDelete = (f: LabFile) => Boolean(deleteAll || (myId && f.uploaded_by === myId));
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const download = async (f: LabFile) => {
    setErr(null);
    if (f.id.startsWith("sim-")) { setErr("Simulación: este archivo no se subió."); return; }
    const r = await labFileUrl(f.id);
    if (r.ok && r.data) window.location.href = r.data.url; // la URL trae Content-Disposition: attachment
    else setErr(r.message);
  };

  return (
    <div className="lab-files">
      {files.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}><small>{empty ?? (final ? "Aún no hay presentación final." : "Aún no hay archivos de avance.")}</small></p>
      ) : (
        <ul>
          {files.map((f) => (
            <li key={f.id}>
              <Icon name={f.kind === "OTHER" ? "book" : "presentation"} size={18} />
              <button type="button" className="file-link" onClick={() => download(f)} title="Descargar">
                {f.name}
              </button>
              <small className="muted">{size(f.size_bytes)}</small>
              {canDelete(f) && (
                <button type="button" className="icon-btn" aria-label={`Quitar ${f.name}`} disabled={busy} onClick={async () => { setBusy(true); const r = await deleteLabFile(f.id); setBusy(false); if (!r.ok) setErr(r.message); router.refresh(); }}>
                  <Icon name="close" size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canUpload && (
        <label className="btn ghost small" style={{ display: "inline-flex", gap: 6, cursor: busy ? "wait" : "pointer", marginTop: 8 }}>
          <Icon name="plus" size={16} /> {busy ? "Subiendo…" : final ? "Subir presentación final (PPT o PDF)" : "Subir avance (PPT, PDF, imágenes, video…)"}
          <input
            type="file"
            hidden
            disabled={busy}
            accept={final ? ".ppt,.pptx,.pdf,.key,.odp" : ".ppt,.pptx,.pdf,.key,.odp,.doc,.docx,.xlsx,.png,.jpg,.mp4,.zip"}
            onChange={async (e) => {
              const list = Array.from(e.target.files ?? []);
              e.target.value = "";
              setErr(null);
              if (simulate) {
                setSimFiles((x) => [...x, ...list.map((f, i) => ({ id: `sim-${Date.now()}-${i}`, name: f.name, size_bytes: f.size, kind: final ? "FINAL" : "PRESENTATION", created_at: new Date().toISOString(), uploaded_by: null }))]);
                setErr(simOk(`${list.length} archivo(s) subido(s).`));
                return;
              }
              setBusy(true);
              for (const f of list) {
                const r = await requestLabUpload(projectId, f.name, f.size);
                if (!r.ok || !r.data) { setErr(r.message); continue; }
                const { error } = await supabaseBrowser().storage.from("lab").uploadToSignedUrl(r.data.path, r.data.token, f, { contentType: f.type || undefined });
                if (error) { setErr(`No se pudo subir ${f.name}.`); continue; }
                const reg = await registerLabFile(projectId, { path: r.data.path, name: f.name, size: f.size }, final);
                if (!reg.ok) setErr(reg.message);
              }
              setBusy(false);
              router.refresh();
            }}
          />
        </label>
      )}
      {err && <p className={err.startsWith("Simulación") ? "ok-text" : "error"} style={{ marginTop: 6 }}>{err}</p>}
    </div>
  );
}
