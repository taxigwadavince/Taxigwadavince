import { NextResponse } from "next/server";

// Recherche d'adresses Google (Places API New), limitée à la Guadeloupe. Clé côté serveur uniquement :
// GOOGLE_MAPS_API_KEY (la même que pour les distances, /api/route). Sans clé : 501, le navigateur repasse sur
// la Base Adresse Nationale et OpenStreetMap (lib/route.ts).
// ?q=texte&s=session -> suggestions ; ?id=placeId&s=session -> coordonnées du lieu choisi.
// Le jeton de session regroupe frappe + choix en une seule facturation Google.
const ZONE = { low: { latitude: 15.82, longitude: -61.85 }, high: { latitude: 16.53, longitude: -60.95 } };
const SESSION = /^[A-Za-z0-9-]{8,64}$/;
const PLACE_ID = /^[A-Za-z0-9_-]{10,300}$/;

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return NextResponse.json({ error: "no_key" }, { status: 501 });
  const sp = new URL(req.url).searchParams;
  const session = sp.get("s") ?? "";
  const sessionToken = SESSION.test(session) ? session : undefined;

  const id = sp.get("id");
  if (id) {
    if (!PLACE_ID.test(id)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const u = new URL(`https://places.googleapis.com/v1/places/${id}`);
    u.searchParams.set("languageCode", "fr");
    if (sessionToken) u.searchParams.set("sessionToken", sessionToken);
    const res = await fetch(u, { headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "location,displayName,formattedAddress" }, cache: "no-store" }).catch(() => null);
    const p = res?.ok ? ((await res.json()) as { location?: { latitude: number; longitude: number } }) : null;
    if (!p?.location) return NextResponse.json({ error: "google_error" }, { status: 502 });
    return NextResponse.json({ lat: p.location.latitude, lon: p.location.longitude });
  }

  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 3) return NextResponse.json({ hits: [] });
  const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
    body: JSON.stringify({ input: q, languageCode: "fr", includedRegionCodes: ["gp"], locationRestriction: { rectangle: ZONE }, ...(sessionToken ? { sessionToken } : {}) }),
    cache: "no-store",
  }).catch(() => null);
  if (!res?.ok) return NextResponse.json({ error: "google_error" }, { status: 502 });
  type Sugg = { placePrediction?: { placeId: string; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } }; text?: { text: string } } };
  const json = (await res.json()) as { suggestions?: Sugg[] };
  const hits = (json.suggestions ?? [])
    .map((s) => s.placePrediction)
    .filter((p): p is NonNullable<Sugg["placePrediction"]> => Boolean(p?.placeId))
    .slice(0, 6)
    .map((p) => ({
      placeId: p.placeId,
      label: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "Adresse",
      sub: (p.structuredFormat?.secondaryText?.text ?? "").replace(/,?\s*Guadeloupe$/i, ""),
    }));
  return NextResponse.json({ hits });
}
