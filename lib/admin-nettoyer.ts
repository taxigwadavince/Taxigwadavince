// Filtre d'écriture commun (formulaires de /admin et éditeur visuel) : seuls les champs connus du schéma,
// au bon format, partent vers Sanity.
import type { Champ } from "@/lib/admin-contenu";

export const CLE = /^[A-Za-z0-9_-]{1,40}$/;
const REF_IMAGE = /^image-[a-f0-9]+-\d+x\d+-[a-z0-9]+$/;
const REF_FICHIER = /^file-[a-f0-9]+-[a-z0-9]+$/;
export const cle = () => Math.random().toString(36).slice(2, 10);
const vide = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// Nettoie une valeur selon son champ ; undefined = champ à vider
export function nettoyer(c: Champ, v: unknown): unknown {
  if (vide(v)) return undefined;
  switch (c.type) {
    case "string":
    case "text": {
      if (typeof v !== "string") return undefined;
      const s = v.slice(0, c.type === "text" ? 8000 : 600);
      const liste = c.options?.list?.map((x) => (typeof x === "string" ? x : x.value));
      if (liste && !liste.includes(s)) return undefined;
      return s.trim() ? s : undefined;
    }
    case "url":
      return typeof v === "string" && /^https:\/\/[^\s]{3,500}$/.test(v.trim()) ? v.trim() : undefined;
    case "number":
      return typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined;
    case "boolean":
      return typeof v === "boolean" ? v : undefined;
    case "date":
      return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
    case "image":
    case "file": {
      const o = v as { asset?: { _ref?: string } } & Record<string, unknown>;
      const ref = o?.asset?._ref;
      if (!ref || !(c.type === "image" ? REF_IMAGE : REF_FICHIER).test(ref)) return undefined;
      const out: Record<string, unknown> = { _type: c.type, asset: { _type: "reference", _ref: ref } };
      for (const f of c.fields ?? []) { const x = nettoyer(f, o[f.name]); if (x !== undefined) out[f.name] = x; }
      return out;
    }
    case "object": {
      const o = v as Record<string, unknown>;
      if (typeof o !== "object") return undefined;
      const out: Record<string, unknown> = {};
      for (const f of c.fields ?? []) { const x = nettoyer(f, o[f.name]); if (x !== undefined) out[f.name] = x; }
      return Object.keys(out).length ? out : undefined;
    }
    case "array": {
      if (!Array.isArray(v)) return undefined;
      const m = c.of?.[0];
      if (!m) return undefined;
      const items = v.slice(0, 60).map((it) => {
        if (m.type === "string" || m.type === "text") return nettoyer(m, it);
        const x = nettoyer({ ...m, type: m.type === "image" ? "image" : "object" }, it) as Record<string, unknown> | undefined;
        if (!x) return undefined;
        const k = (it as { _key?: string })?._key;
        return { _key: k && CLE.test(k) ? k : cle(), ...x };
      }).filter((x) => x !== undefined);
      return items.length ? items : undefined;
    }
    default:
      return undefined; // slug, datetime, reference : jamais modifiés ici
  }
}

