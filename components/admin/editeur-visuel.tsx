"use client";
// « Modifier mon site » : la vraie page dans une iframe (mode brouillon), à la vraie largeur puis réduite,
// comme l'éditeur de Yohan (skill edition-visuelle-site). Vincent clique sur un texte ou une photo pour le changer ;
// rien n'est public avant « Mettre en ligne ».
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { PAGES_EDITABLES } from "@/lib/edition";

const TAILLES = { ordinateur: { l: 1440, h: 900 }, telephone: { l: 390, h: 844 } } as const;
type Appareil = keyof typeof TAILLES;

export function EditeurVisuel({ signaler }: { signaler: (m: string) => void }) {
  const [chemin, setChemin] = useState<string>("/");
  const [appareil, setAppareil] = useState<Appareil>("ordinateur");
  const [nombre, setNombre] = useState(0);
  const [occupe, setOccupe] = useState(false);
  const [version, setVersion] = useState(0);
  const [boite, setBoite] = useState({ l: 0, h: 0 });
  const zone = useRef<HTMLDivElement>(null);

  useEffect(() => { if (window.innerWidth < 1024) setAppareil("telephone"); }, []);

  const compter = useCallback(async () => {
    const r = await fetch("/api/admin/brouillon", { cache: "no-store" }).catch(() => null);
    if (r?.status === 401) return window.location.replace("/admin/connexion");
    if (r?.ok) setNombre(((await r.json()) as { nombre: number }).nombre);
  }, []);
  useEffect(() => { void compter(); }, [compter]);

  // Messages de la page (même origine uniquement)
  useEffect(() => {
    const recevoir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if ((e.data as { type?: string })?.type === "edition-enregistre") void compter();
    };
    window.addEventListener("message", recevoir);
    return () => window.removeEventListener("message", recevoir);
  }, [compter]);

  // En quittant l'éditeur, le navigateur repasse sur le site publié
  useEffect(() => () => { void fetch("/api/admin/edition", { method: "DELETE", keepalive: true }); }, []);

  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoite({ l: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const t = TAILLES[appareil];
  const echelle = boite.l ? Math.min(1, boite.l / t.l, appareil === "telephone" ? boite.h / t.h : 1) : 0;
  const hauteurIframe = appareil === "ordinateur" ? Math.round(boite.h / (echelle || 1)) : t.h;

  async function action(a: "publier" | "annuler") {
    if (a === "annuler" && !window.confirm("Annuler toutes les modifications qui ne sont pas encore en ligne ?")) return;
    setOccupe(true);
    const r = await fetch("/api/admin/brouillon", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: a }) }).catch(() => null);
    setOccupe(false);
    if (!r?.ok) return signaler(a === "publier" ? "La mise en ligne n'a pas abouti, réessayez." : "L'annulation n'a pas abouti, réessayez.");
    signaler(a === "publier" ? "C'est en ligne : vos clients voient maintenant les changements." : "Modifications annulées.");
    setVersion((v) => v + 1);
    void compter();
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h1 className="font-display text-[1.7rem] font-bold text-encre sm:text-[2rem]">Modifier mon site</h1>
        <p className="mt-1 max-w-2xl font-sans text-[0.95rem] text-gris">
          Cliquez sur un texte ou une photo de la page pour le changer. Vos clients ne voient rien tant que vous n&apos;avez pas cliqué sur « Mettre en ligne ».
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">Page à modifier</span>
          <select
            value={chemin}
            onChange={(e) => setChemin(e.target.value)}
            className="h-11 cursor-pointer appearance-none rounded-full bg-white pr-10 pl-4 font-sans text-sm font-semibold text-vert ring-1 ring-vert/20"
          >
            {PAGES_EDITABLES.map((p) => <option key={p.chemin} value={p.chemin}>{p.titre}</option>)}
          </select>
          <Icon name="ph:caret-down-bold" className="pointer-events-none absolute top-1/2 right-4 size-3.5 -translate-y-1/2 text-vert" />
        </label>
        <div className="flex rounded-full bg-white p-1 ring-1 ring-vert/20" role="group" aria-label="Aperçu">
          {(["ordinateur", "telephone"] as const).map((a) => (
            <button
              key={a}
              onClick={() => setAppareil(a)}
              aria-pressed={appareil === a}
              className={cn("inline-flex h-9 items-center gap-2 rounded-full px-3.5 font-sans text-sm font-semibold transition-colors", appareil === a ? "bg-vert text-white" : "text-vert hover:bg-menthe")}
            >
              <Icon name={a === "ordinateur" ? "ph:desktop-bold" : "ph:device-mobile-bold"} className="size-4" />
              <span className="hidden sm:inline">{a === "ordinateur" ? "Ordinateur" : "Téléphone"}</span>
            </button>
          ))}
        </div>
        <button onClick={() => setVersion((v) => v + 1)} className="inline-flex h-11 items-center gap-2 rounded-full px-3 font-sans text-sm font-semibold text-vert hover:bg-menthe" aria-label="Recharger l'aperçu">
          <Icon name="ph:arrow-counter-clockwise-bold" className="size-4" />
          <span className="hidden sm:inline">Recharger</span>
        </button>
      </div>

      <div ref={zone} className="relative h-[calc(100dvh-16rem)] min-h-[26rem] overflow-hidden rounded-[20px] bg-vert-900/5 ring-1 ring-vert/15">
        {echelle > 0 && (
          <div className="absolute top-0 left-1/2" style={{ width: t.l * echelle, height: hauteurIframe * echelle, transform: "translateX(-50%)" }}>
            <iframe
              key={`${chemin}-${version}`}
              title="Aperçu de la page à modifier"
              src={`/api/admin/edition?chemin=${encodeURIComponent(chemin)}`}
              style={{ width: t.l, height: hauteurIframe, transform: `scale(${echelle})`, transformOrigin: "0 0", border: 0, background: "#fff" }}
              className={cn(appareil === "telephone" && "rounded-[18px]")}
            />
          </div>
        )}
      </div>

      <div className={cn("sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.5)]", nombre ? "bg-vert-900 text-white" : "bg-white text-gris ring-1 ring-vert/15")}>
        <p className="font-sans text-sm font-semibold">
          {nombre ? `${nombre} ${nombre > 1 ? "éléments modifiés" : "élément modifié"}, pas encore en ligne` : "Tout est en ligne"}
        </p>
        {nombre > 0 && (
          <div className="flex gap-2">
            <button disabled={occupe} onClick={() => void action("annuler")} className="h-10 rounded-full border border-white/30 px-4 font-sans text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50">
              Tout annuler
            </button>
            <button disabled={occupe} onClick={() => void action("publier")} className="h-10 rounded-full bg-soleil px-5 font-sans text-sm font-bold text-vert-900 disabled:opacity-50">
              {occupe ? "Un instant…" : "Mettre en ligne"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
