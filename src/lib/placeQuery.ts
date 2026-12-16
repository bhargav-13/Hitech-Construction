/**
 * Reads a place typed into the map search box without asking the server (PLAN-location-search.md):
 * plain coordinates ("22.29624, 70.77955", the form the site cards show) or a full Google Maps link
 * pasted from WhatsApp. Anything else is a name to search for.
 */
export type PlaceQuery =
  | { kind: "coords"; lat: number; lng: number }
  | { kind: "shortLink" }
  | { kind: "text"; text: string };

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";

function valid(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

export function readPlaceQuery(input: string): PlaceQuery {
  const s = input.trim();
  // "22.29624, 70.77955" or "22.29624 70.77955"
  const plain = s.match(new RegExp(`^${NUM}\\s*[,\\s]\\s*${NUM}$`));
  if (plain) {
    const lat = Number(plain[1]), lng = Number(plain[2]);
    if (valid(lat, lng)) return { kind: "coords", lat, lng };
  }
  if (/^https?:\/\//i.test(s) || /^(www\.)?(google\.[a-z.]+\/maps|maps\.google\.)/i.test(s)) {
    // Short links (maps.app.goo.gl, goo.gl/maps) only say where once opened.
    if (/(maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(s)) return { kind: "shortLink" };
    let url = s;
    try { url = decodeURIComponent(s); } catch { /* keep as typed */ }
    const patterns = [
      new RegExp(`@${NUM},${NUM}`), // .../@22.29,70.77,17z
      new RegExp(`[?&](?:q|query|ll|destination|center)=(?:loc:)?${NUM},\\s*${NUM}`), // ?q=22.29,70.77
      new RegExp(`!3d${NUM}!4d${NUM}`), // ...!3d22.29!4d70.77
    ];
    for (const p of patterns) {
      const m = url.match(p);
      if (m && valid(Number(m[1]), Number(m[2]))) return { kind: "coords", lat: Number(m[1]), lng: Number(m[2]) };
    }
  }
  return { kind: "text", text: s };
}
