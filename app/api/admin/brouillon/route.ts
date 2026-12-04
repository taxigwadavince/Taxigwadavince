// Éditeur visuel : brouillons Sanity (« drafts.<id> », jamais lisibles sans la clé du serveur, jamais montrés au public).
// GET : nombre de modifications non publiées. POST : modifier un champ, tout mettre en ligne, tout annuler.
import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { sanityMutate, sanityQuery } from "@/lib/sanity";
import { schemaDe } from "@/lib/admin-contenu";
import { nettoyer } from "@/lib/admin-nettoyer";
import { TYPES_EDITABLES } from "@/lib/edition";

export const dynamic = "force-dynamic";
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const non = (m: string, s = 400) => NextResponse.json({ erreur: m }, { status: s });
type Doc = Record<string, unknown> & { _id: string; _type: string };

// Champs système recalculés par Sanity
const sansSysteme = (d: Doc) => {
  const { _rev, _createdAt, _updatedAt, _originalId, ...reste } = d as Doc & Record<string, unknown>;
  void _rev; void _createdAt; void _updatedAt; void _originalId;
  return reste;
};

const brouillons = () => sanityQuery<Doc[]>(`*[_id in path("drafts.**") && _type in $types]`, { types: TYPES_EDITABLES });

function rafraichirSite() {
  revalidateTag("cms");
  revalidatePath("/", "layout");
}

export async function GET() {
  const d = await brouillons();
  if (!d) return non("Sanity indisponible", 502);
  return NextResponse.json({ nombre: d.length });
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { action?: string; id?: string; champ?: string; valeur?: unknown } | null;
  if (!b) return non("Requête invalide");

  if (b.action === "modifier") {
    if (!b.id || !ID.test(b.id) || !b.champ) return non("Requête invalide");
    const doc = await sanityQuery<Doc | null>(`*[_id == $id][0]`, { id: b.id });
    if (!doc || !TYPES_EDITABLES.includes(doc._type)) return non("Contenu introuvable", 404);
    const f = schemaDe(doc._type)?.fields.find((x) => x.name === b.champ);
    if (!f || f.readOnly || f.hidden || /ne pas modifier/i.test(`${f.title ?? ""} ${f.description ?? ""}`)) return non("Champ non modifiable");
    const x = nettoyer(f, b.valeur);
    const brouillon = `drafts.${b.id}`;
    const mutations: Record<string, unknown>[] = [
      // Premier changement : le brouillon part du document publié
      { createIfNotExists: { ...sansSysteme(doc), _id: brouillon } },
      { patch: { id: brouillon, ...(x === undefined ? { unset: [f.name] } : { set: { [f.name]: x } }) } },
    ];
    if (!(await sanityMutate(mutations))) return non("Enregistrement impossible", 502);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "publier" || b.action === "annuler") {
    const d = await brouillons();
    if (!d) return non("Sanity indisponible", 502);
    if (d.length) {
      const mutations = d.flatMap((x) => {
        const del = { delete: { id: x._id } };
        return b.action === "publier" ? [{ createOrReplace: { ...sansSysteme(x), _id: x._id.slice("drafts.".length) } }, del] : [del];
      });
      if (!(await sanityMutate(mutations))) return non(b.action === "publier" ? "Mise en ligne impossible" : "Annulation impossible", 502);
    }
    rafraichirSite();
    return NextResponse.json({ ok: true, nombre: d.length });
  }

  return non("Action inconnue");
}
