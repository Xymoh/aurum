/**
 * amber-avatars.mjs
 * ──────────────────────────────────────────────────────────────────
 * Project Amber's avatar list lags its per-character pages: on release
 * day a new character can answer at /avatar/<id> while /avatar is still
 * missing them. This returns the list plus any character found by asking
 * for the ids around it directly, so patch-day refreshes do not wait.
 *
 * Avatar ids are sparse (…133, 140, 143, 148, 150), so the probe covers
 * PROBE_SPAN ids past the highest listed one.
 * ──────────────────────────────────────────────────────────────────
 */

const PROBE_FROM = 10000100;
const PROBE_SPAN = 40;

async function getJSON(url) {
  const res = await fetch(url, { headers: { "User-Agent": "aurum-fetcher/1.0" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/**
 * @param {string} base  e.g. "https://gi.yatta.moe/api/v2"
 * @param {string} lang  Amber language key ("en", "chs", …)
 * @returns {Promise<object[]>} avatar entries (list shape: id, name, element, weaponType, icon, rank)
 */
export async function amberAvatars(base, lang) {
  const listed = Object.values((await getJSON(`${base}/${lang}/avatar`))?.data?.items ?? {});
  const known = new Set(listed.map((a) => String(a.id)));
  const max = Math.max(
    PROBE_FROM,
    ...listed.map((a) => Number(a.id)).filter((id) => Number.isInteger(id)),
  );

  const probes = [];
  for (let id = PROBE_FROM; id <= max + PROBE_SPAN; id++) {
    if (!known.has(String(id))) probes.push(id);
  }
  const found = await Promise.all(
    probes.map(async (id) => {
      try {
        return (await getJSON(`${base}/${lang}/avatar/${id}`))?.data ?? null;
      } catch {
        return null; // a failed probe means "not found", the list result still stands
      }
    }),
  );
  const extra = found.filter((a) => a && a.id && a.name);
  return [...listed, ...extra];
}
