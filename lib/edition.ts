// Éditeur visuel de /admin : pages proposées et documents modifiables en cliquant sur la page.
export const PAGES_EDITABLES = [
  { chemin: "/", titre: "Accueil" },
  { chemin: "/tarifs", titre: "Tarifs et services" },
  { chemin: "/estimateur", titre: "Estimateur" },
  { chemin: "/reserver", titre: "Réserver" },
  { chemin: "/equipe", titre: "Votre chauffeur" },
  { chemin: "/faq", titre: "Questions fréquentes" },
  { chemin: "/mentions-legales", titre: "Mentions légales" },
] as const;

// Types Sanity modifiables depuis la page (les tarifs chiffrés restent dans leur formulaire)
export const TYPES_EDITABLES = ["pageAccueil", "pageTarifs", "infosLegales", "reglages", "prestation", "avis", "question"];
