// Éditeur visuel : active le mode brouillon de Next (la page se rend avec les brouillons Sanity) puis ouvre la page.
// Protégé par middleware.ts (session /admin). Chemin vérifié contre la liste des pages du site, jamais une URL libre.
import { draftMode } from "next/headers";
import { NextResponse } from "next/server";
import { PAGES_EDITABLES } from "@/lib/edition";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const chemin = u.searchParams.get("chemin") ?? "/";
  if (!PAGES_EDITABLES.some((p) => p.chemin === chemin)) return NextResponse.json({ erreur: "Page inconnue" }, { status: 400 });
  (await draftMode()).enable();
  return NextResponse.redirect(new URL(chemin, u.origin));
}

// Quitter l'éditeur : l'administrateur revoit le site publié en naviguant
export async function DELETE() {
  (await draftMode()).disable();
  return NextResponse.json({ ok: true });
}
