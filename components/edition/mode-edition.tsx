"use client";
// Éditeur visuel, côté page : monté seulement en mode brouillon (layout) et seulement dans l'iframe de /admin.
// Le texte cliqué est retrouvé d'après sa valeur (contenu saisi dans /admin superposé au code, lib/cms-appliquer.ts) :
// aucune balise de la page n'est modifiée, le site public reste identique au pixel près.
// Les outils s'affichent en surimpression (position fixe) : rien ne décale la page.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CmsData } from "@/lib/cms-appliquer";
import { site } from "@/lib/site";
import { services, reviews, steps, faq } from "@/lib/content";
import { faqSections } from "@/lib/faq";
import { accueil, tarifsPage, legal } from "@/lib/textes";
import { cards } from "@/lib/services-cartes";

type Cible = {
  valeur: string; // texte ou adresse de la photo affichée
  id: string; // document Sanity publié
  champ: string; // champ de premier niveau
  nom: string; // libellé lisible
  image?: boolean;
  // Champ tableau : la nouvelle valeur remplace l'élément « index » (ou sa propriété « sous ») dans « base »
  tableau?: { base: unknown[]; index: number; sous?: string };
};

const norm = (s: string) =>
  s.replace(/[\s  ]+/g, " ").replace(/ ([?!:;»,.])/g, "$1").replace(/« /g, "«").replace(/[’]/g, "'").trim();
const ok = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const cleAleatoire = () => Math.random().toString(36).slice(2, 10);

// Toutes les cibles modifiables, avec la valeur affichée en ce moment (contenu de /admin ou texte du code)
function construireCibles(data: CmsData | null): Cible[] {
  const c: Cible[] = [];
  const A = accueil as unknown as Record<string, unknown>;
  for (const k of Object.keys(A)) {
    if (k === "atouts" || k === "chauffeurPhoto") continue;
    if (ok(A[k])) c.push({ valeur: A[k] as string, id: "pageAccueil", champ: k, nom: "Texte de l'accueil" });
  }
  accueil.atouts.forEach((v, i) => c.push({ valeur: v, id: "pageAccueil", champ: "atouts", nom: "Atout", tableau: { base: [...accueil.atouts], index: i } }));
  if (ok(accueil.chauffeurPhoto)) c.push({ valeur: accueil.chauffeurPhoto, id: "pageAccueil", champ: "chauffeurPhoto", nom: "Photo du chauffeur", image: true });
  const etapes = steps.map((s, i) => ({ _key: (data?.accueil?.etapes?.[i] as { _key?: string } | undefined)?._key ?? cleAleatoire(), titre: s.title, texte: s.text }));
  steps.forEach((s, i) => {
    c.push({ valeur: s.title, id: "pageAccueil", champ: "etapes", nom: "Titre d'étape", tableau: { base: etapes, index: i, sous: "titre" } });
    c.push({ valeur: s.text, id: "pageAccueil", champ: "etapes", nom: "Texte d'étape", tableau: { base: etapes, index: i, sous: "texte" } });
  });
  for (const [k, v] of Object.entries(tarifsPage)) if (ok(v)) c.push({ valeur: v, id: "pageTarifs", champ: k, nom: "Texte de la page Tarifs" });
  for (const [k, v] of Object.entries(legal)) if (ok(v)) c.push({ valeur: v, id: "infosLegales", champ: k, nom: "Information légale" });
  const reglages: [string, string][] = [["phoneDisplay", "telephone"], ["email", "email"], ["address", "adresse"], ["city", "ville"], ["hours", "horaires"], ["payment", "paiement"]];
  for (const [k, champ] of reglages) {
    const v = (site as unknown as Record<string, unknown>)[k];
    if (ok(v)) c.push({ valeur: v, id: "reglages", champ, nom: "Coordonnées" });
  }
  for (const s of services) {
    const id = data?.prestations?.find((p) => p.cle === s.id)?._id ?? `prestation-${s.id}`;
    c.push({ valeur: s.title, id, champ: "titre", nom: "Nom du service" });
    c.push({ valeur: s.tag, id, champ: "sousTitre", nom: "Sous-titre du service" });
    c.push({ valeur: s.text, id, champ: "texte", nom: "Texte du service" });
    c.push({ valeur: s.img, id, champ: "photo", nom: "Photo du service", image: true });
    const k = cards[s.id];
    if (!k) continue;
    c.push({ valeur: k.title, id, champ: "titre", nom: "Nom du service" });
    c.push({ valeur: k.caption, id, champ: "legende", nom: "Légende du service" });
    c.push({ valeur: k.description, id, champ: "description", nom: "Description du service" });
    c.push({ valeur: k.image, id, champ: "photo", nom: "Photo du service", image: true });
    k.highlights.forEach((h, i) => c.push({ valeur: h, id, champ: "pointsForts", nom: "Point fort", tableau: { base: [...k.highlights], index: i } }));
  }
  const avis = (data?.avis ?? []).filter((x) => ok(x.nom) && ok(x.texte));
  reviews.forEach((r, i) => {
    const id = avis[i]?._id;
    if (!id) return; // avis du code jamais importé : modifiable dans le formulaire « Avis »
    c.push({ valeur: r.name, id, champ: "nom", nom: "Nom du voyageur" });
    c.push({ valeur: r.text, id, champ: "texte", nom: "Texte de l'avis" });
  });
  const questions = [...faq, ...faqSections.flatMap((s) => s.items)];
  for (const q of questions) {
    const id = data?.questions?.find((x) => ok(x.q) && norm(x.q) === norm(q.q))?._id;
    if (!id) continue;
    c.push({ valeur: q.q, id, champ: "q", nom: "Question" });
    c.push({ valeur: q.a, id, champ: "a", nom: "Réponse" });
  }
  return c;
}

// Élément texte : son texte complet, ou un de ses morceaux de texte directs (titre suivi d'un mot en couleur)
function texteDe(el: Element, cibles: Cible[]): { cible: Cible; el: Element } | null {
  const plein = norm(el.textContent ?? "");
  if (plein) {
    const t = cibles.find((x) => !x.image && norm(x.valeur) === plein);
    if (t) return { cible: t, el };
  }
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType !== Node.TEXT_NODE) continue;
    const v = norm(n.textContent ?? "");
    if (!v) continue;
    const t = cibles.find((x) => !x.image && norm(x.valeur) === v);
    if (t) return { cible: t, el };
  }
  return null;
}

const memeImage = (src: string, valeur: string) => {
  try {
    const a = new URL(src, location.href), b = new URL(valeur, location.href);
    const brut = (u: URL) => (u.pathname === "/_next/image" ? decodeURIComponent(u.searchParams.get("url") ?? "") : u.pathname + u.search);
    return brut(a).split("?")[0] === brut(b).split("?")[0] || brut(a).split("?")[0] === b.pathname;
  } catch {
    return false;
  }
};

const visible = (e: Element) => e.getClientRects().length > 0;

function trouver(depart: Element | null, cibles: Cible[]): { cible: Cible; el: Element } | null {
  // Clic sur le bord d'un bouton ou d'une carte : le texte visible qu'il contient
  const texteDirect = depart ? Array.from(depart.childNodes).some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim()) : false;
  if (depart && !texteDirect && !depart.closest("[data-outil]") && depart.children.length && depart.querySelectorAll("*").length <= 12) {
    for (const e of Array.from(depart.querySelectorAll("*"))) {
      if (!visible(e) || e.children.length) continue;
      const t = texteDe(e, cibles);
      if (t) return t;
    }
  }
  let el = depart;
  for (let i = 0; el && i < 7; i++, el = el.parentElement) {
    if (el.closest("[data-outil]")) return null;
    if (el instanceof HTMLImageElement) {
      const t = cibles.find((x) => x.image && memeImage(el!.getAttribute("src") ?? "", x.valeur));
      if (t) return { cible: t, el };
    }
    const t = texteDe(el, cibles);
    if (t) {
      // Toujours l'élément le plus profond qui porte ce texte (même repère au survol et au clic)
      let e = t.el;
      for (;;) {
        const enfant = Array.from(e.children).find((x) => norm(x.textContent ?? "") === norm(t.cible.valeur));
        if (!enfant) break;
        e = enfant;
      }
      return { cible: t.cible, el: e };
    }
  }
  return null;
}

// Même texte affiché à plusieurs endroits pour des champs différents : le n-ième sur la page = le n-ième champ
function departager(el: Element, cible: Cible, cibles: Cible[]): Cible {
  const memes = cibles.filter((x) => !x.image && norm(x.valeur) === norm(cible.valeur));
  const distincts = memes.filter((x, i) => memes.findIndex((y) => y.id === x.id && y.champ === x.champ && y.tableau?.index === x.tableau?.index && y.tableau?.sous === x.tableau?.sous) === i);
  if (distincts.length < 2) return cible;
  const tous = Array.from(document.querySelectorAll("body *")).filter(
    (e) => !e.closest("[data-outil]") && visible(e) && norm(e.textContent ?? "") === norm(cible.valeur) && !Array.from(e.children).some((x) => norm(x.textContent ?? "") === norm(cible.valeur)),
  );
  const rang = tous.indexOf(el);
  return distincts[Math.min(Math.max(rang, 0), distincts.length - 1)];
}

type Ouvert = { cible: Cible; rect: DOMRect; texte: string; el: Element };

export function ModeEdition({ data }: { data: CmsData | null }) {
  const router = useRouter();
  const [actif, setActif] = useState(false);
  const [survol, setSurvol] = useState<DOMRect | null>(null);
  const [ouvert, setOuvert] = useState<Ouvert | null>(null);
  const [etat, setEtat] = useState<"" | "envoi" | "ok" | "erreur">("");
  const [message, setMessage] = useState("");
  const dataRef = useRef(data);
  dataRef.current = data;
  const passer = useRef(false); // clic « normal » demandé (ouvrir une question, une étape)

  useEffect(() => setActif(window.self !== window.top), []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 3500);
    return () => clearTimeout(t);
  }, [message]);

  const signaler = useCallback((type: string) => window.parent.postMessage({ type }, location.origin), []);

  useEffect(() => {
    if (!actif) return;
    document.documentElement.classList.add("mode-edition");
    const survoler = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const t = trouver(e.target as Element, construireCibles(dataRef.current));
      setSurvol(t ? t.el.getBoundingClientRect() : null);
    };
    const cliquer = (e: MouseEvent) => {
      const cible = e.target as Element;
      if (cible.closest("[data-outil]")) return;
      if (passer.current) { passer.current = false; return; }
      const cibles = construireCibles(dataRef.current);
      const t = trouver(cible, cibles);
      const lien = cible.closest("a, [type=submit]");
      if (t || lien) { e.preventDefault(); e.stopPropagation(); }
      if (!t) {
        if (lien) setMessage("Les liens sont désactivés pendant la modification. Choisissez une autre page dans la liste.");
        else if ((cible.textContent ?? "").trim() && !cible.closest("input, textarea, select, button, label")) setMessage("Ce texte fait partie de la mise en page : il n'est pas modifiable ici.");
        return;
      }
      const c = departager(t.el, t.cible, cibles);
      setMessage("");
      setEtat("");
      setOuvert({ cible: c, rect: t.el.getBoundingClientRect(), texte: c.image ? "" : c.valeur, el: t.el });
    };
    const bloquerEnvoi = (e: Event) => e.preventDefault();
    const fermerSurvol = () => setSurvol(null);
    document.addEventListener("pointermove", survoler, true);
    document.addEventListener("click", cliquer, true);
    document.addEventListener("submit", bloquerEnvoi, true);
    window.addEventListener("scroll", fermerSurvol, true);
    return () => {
      document.documentElement.classList.remove("mode-edition");
      document.removeEventListener("pointermove", survoler, true);
      document.removeEventListener("click", cliquer, true);
      document.removeEventListener("submit", bloquerEnvoi, true);
      window.removeEventListener("scroll", fermerSurvol, true);
    };
  }, [actif]);

  // La fenêtre suit l'élément quand la page défile
  useEffect(() => {
    if (!ouvert) return;
    const suivre = () => setOuvert((o) => (o ? { ...o, rect: o.el.getBoundingClientRect() } : o));
    window.addEventListener("scroll", suivre, true);
    window.addEventListener("resize", suivre);
    return () => { window.removeEventListener("scroll", suivre, true); window.removeEventListener("resize", suivre); };
  }, [ouvert?.el]); // eslint-disable-line react-hooks/exhaustive-deps

  const enregistrer = async (valeur: unknown) => {
    if (!ouvert) return;
    const { cible } = ouvert;
    let v = valeur;
    if (cible.tableau) {
      const base = cible.tableau.base.map((x) => (x && typeof x === "object" ? { ...(x as object) } : x));
      if (cible.tableau.sous) (base[cible.tableau.index] as Record<string, unknown>)[cible.tableau.sous] = valeur;
      else base[cible.tableau.index] = valeur;
      v = base;
    }
    setEtat("envoi");
    const r = await fetch("/api/admin/brouillon", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "modifier", id: cible.id, champ: cible.champ, valeur: v }) }).catch(() => null);
    if (!r?.ok) {
      setEtat("erreur");
      return;
    }
    setEtat("ok");
    setOuvert(null);
    setSurvol(null);
    signaler("edition-enregistre");
    router.refresh();
    setTimeout(() => setEtat((e) => (e === "ok" ? "" : e)), 2200);
  };

  const envoyerPhoto = async (f: File) => {
    setEtat("envoi");
    const fd = new FormData();
    fd.append("fichier", await reduire(f));
    const r = await fetch("/api/admin/upload", { method: "POST", body: fd }).catch(() => null);
    const j = r?.ok ? ((await r.json()) as { _id?: string; type?: string }) : null;
    if (!j?._id || j.type !== "image") {
      setEtat("erreur");
      return;
    }
    await enregistrer({ _type: "image", asset: { _type: "reference", _ref: j._id } });
  };

  const clicNormal = () => {
    if (!ouvert) return;
    const el = ouvert.el as HTMLElement;
    setOuvert(null);
    passer.current = true;
    el.click();
  };

  if (!actif) return null;

  const limite = ouvert && !ouvert.cible.image ? Math.max(30, Math.round(ouvert.cible.valeur.length * 1.5)) : 0;
  const multiLigne = ouvert ? ouvert.cible.valeur.length > 60 : false;
  const largeur = 380;
  const pos = ouvert
    ? {
        left: Math.min(Math.max(8, ouvert.rect.left), window.innerWidth - Math.min(largeur, window.innerWidth - 16) - 8),
        top: ouvert.rect.bottom + 10 + 260 < window.innerHeight ? ouvert.rect.bottom + 10 : Math.max(8, ouvert.rect.top - 270),
      }
    : null;

  return (
    <div data-outil="" style={{ position: "fixed", inset: 0, zIndex: 2147483000, pointerEvents: "none", fontFamily: "var(--font-poppins), system-ui, sans-serif" }}>
      {survol && !ouvert && (
        <div style={{ position: "fixed", left: survol.left - 4, top: survol.top - 4, width: survol.width + 8, height: survol.height + 8, outline: "2px dashed #e0a526", borderRadius: 8, background: "rgba(224,165,38,0.08)" }} />
      )}
      {ouvert && (
        <div style={{ position: "fixed", left: ouvert.rect.left - 4, top: ouvert.rect.top - 4, width: ouvert.rect.width + 8, height: ouvert.rect.height + 8, outline: "2px solid #e0a526", borderRadius: 8 }} />
      )}
      {ouvert && pos && (
        <div
          role="dialog"
          aria-label={`Modifier : ${ouvert.cible.nom}`}
          data-champ={`${ouvert.cible.id}:${ouvert.cible.champ}`}
          style={{ position: "fixed", left: pos.left, top: pos.top, width: `min(${largeur}px, calc(100vw - 16px))`, pointerEvents: "auto", background: "#fff", color: "#0f2a1a", borderRadius: 16, boxShadow: "0 18px 50px -12px rgba(0,0,0,0.45)", padding: 14, border: "1px solid rgba(10,70,36,0.15)" }}
        >
          <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: "#0a4624" }}>{ouvert.cible.nom}</p>
          {ouvert.cible.image ? (
            <div style={{ marginTop: 10 }}>
              <p style={{ margin: "0 0 10px", fontSize: 13, color: "#55645b" }}>Choisissez une photo depuis votre téléphone ou votre ordinateur (JPEG, PNG ou WebP).</p>
              <label style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 46, borderRadius: 12, background: "#0a4624", color: "#fff", fontWeight: 600, fontSize: 15, cursor: "pointer" }}>
                {etat === "envoi" ? "Envoi en cours…" : "Choisir une photo"}
                <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void envoyerPhoto(f); }} />
              </label>
            </div>
          ) : (
            <>
              <textarea
                autoFocus
                value={ouvert.texte}
                maxLength={limite}
                rows={multiLigne ? 5 : 2}
                onChange={(e) => setOuvert({ ...ouvert, texte: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setOuvert(null);
                  if (e.key === "Enter" && !e.shiftKey && !multiLigne) { e.preventDefault(); if (ouvert.texte.trim()) void enregistrer(ouvert.texte.trim()); }
                }}
                style={{ display: "block", width: "100%", marginTop: 8, padding: "10px 12px", border: "1.5px solid rgba(10,70,36,0.25)", borderRadius: 10, fontSize: 15, lineHeight: 1.45, resize: "vertical", fontFamily: "inherit", color: "#0f2a1a", outline: "none" }}
              />
              <p style={{ margin: "4px 0 0", fontSize: 12, color: "#55645b", textAlign: "right" }}>{ouvert.texte.length} / {limite}</p>
            </>
          )}
          {etat === "erreur" && <p style={{ margin: "8px 0 0", fontSize: 13, color: "#b42318" }}>L&apos;enregistrement n&apos;a pas abouti. Réessayez.</p>}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            {!ouvert.cible.image && (
              <button
                type="button"
                disabled={!ouvert.texte.trim() || etat === "envoi"}
                onClick={() => void enregistrer(ouvert.texte.trim())}
                style={{ flex: 1, height: 42, borderRadius: 10, border: 0, background: "#0a4624", color: "#fff", fontWeight: 600, fontSize: 15, cursor: "pointer", opacity: !ouvert.texte.trim() ? 0.5 : 1 }}
              >
                {etat === "envoi" ? "Enregistrement…" : "Valider"}
              </button>
            )}
            <button type="button" onClick={() => setOuvert(null)} style={{ flex: ouvert.cible.image ? 1 : "0 0 auto", height: 42, padding: "0 14px", borderRadius: 10, border: "1.5px solid rgba(10,70,36,0.25)", background: "#fff", color: "#0a4624", fontWeight: 600, fontSize: 15, cursor: "pointer" }}>
              Annuler
            </button>
          </div>
          {!ouvert.cible.image && !ouvert.el.closest("a") && (
            <button type="button" onClick={clicNormal} style={{ marginTop: 8, background: "none", border: 0, padding: 0, fontSize: 12.5, color: "#55645b", textDecoration: "underline", cursor: "pointer" }}>
              Ouvrir cet élément (par exemple pour voir une réponse)
            </button>
          )}
        </div>
      )}
      {(message || etat === "ok") && !ouvert && (
        <div style={{ position: "fixed", left: "50%", bottom: 18, transform: "translateX(-50%)", maxWidth: "calc(100vw - 24px)", pointerEvents: "auto", background: etat === "ok" ? "#0a4624" : "#0f2a1a", color: "#fff", borderRadius: 999, padding: "10px 18px", fontSize: 14, fontWeight: 500, boxShadow: "0 10px 30px -10px rgba(0,0,0,0.5)" }}>
          {etat === "ok" ? "Enregistré. Cliquez sur « Mettre en ligne » quand vous avez fini." : message}
        </div>
      )}
    </div>
  );
}

// Photo prise au téléphone : réduite à 2 400 px de large (envoi limité à 4 Mo)
async function reduire(f: File): Promise<File> {
  if (f.size < 1.5 * 1024 * 1024) return f;
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, 2400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
    return b ? new File([b], f.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : f;
  } catch {
    return f;
  }
}
