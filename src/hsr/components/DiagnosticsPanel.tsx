import type { HsrCharacter } from "../types";
import { BENCHMARK_ROLLS, MAX_ROLLS } from "../scoring";
import { formatStat } from "../labels";
import { useI18n } from "../../i18n";
import { useHsrVerdict } from "../verdict";
import { HSR_GUIDES } from "../guide";
import { baseSpeed } from "../stats";
import { ruleStanding, spdRulesFor } from "../spdRules";
import { guideSpdText, spdStanding, spdTargets, type SpdTarget } from "../spdTarget";
import { useGuide } from "../../lib/buildTarget/guideSource";
import { InfoTip } from "../../components/ui/InfoTip";

/**
 * SPD against the guide's figures, then against the conditions the build's
 * own gear and kit put on it. The guide part is stated, not graded: which
 * figure suits a build depends on its team and rotation, which a showcase
 * cannot see. The conditions are the game's own rules, so those do say
 * whether they are met.
 */
function SpdRow({ character }: { character: HsrCharacter }) {
  const { t } = useI18n();
  const { guide, setBonuses } = useGuide(HSR_GUIDES, String(character.avatarId));
  const { spd } = character.stats;
  const base = baseSpeed(character.avatarId);
  const line = guideSpdText(guide?.endgameStats ?? []);
  const targets = line === null ? [] : spdTargets(line, base);
  const rules = spdRulesFor(character, guide, setBonuses);
  if (targets?.length === 0 && rules.length === 0) return null;

  const list = targets ? targets.map((x) => x.text ?? t("hsr", "spdBase")).join(" / ") : line;
  return (
    <div className="mt-2 border-t border-hsr-line pt-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm text-hsr-muted">{t("hsr", "rowSpd")}</span>
        <InfoTip
          align="right"
          panelClassName="border-hsr-border bg-hsr-panel text-hsr-text"
          content={t("hsr", "spdNote")}
        >
          <span className="font-mono text-sm underline decoration-dotted underline-offset-4">
            {/* Cut, not rounded: 159.96 is not 160. */}
            {(Math.floor(spd * 10 + 1e-6) / 10).toFixed(1)}
            {list && (
              <span className="ml-1.5 text-hsr-muted">{t("hsr", "spdGuide", { list })}</span>
            )}
          </span>
        </InfoTip>
      </div>
      {targets && targets.length > 0 && (
        <p className="mt-0.5 text-xs text-hsr-muted">{guideLine(t, spd, targets, base)}</p>
      )}
      {rules.map((rule) => {
        const { met, next, gap } = ruleStanding(spd, rule);
        const need = (n: number | null) =>
          rule.below ? t("hsr", "spdUnder", { n: n ?? 0 }) : String(n);
        return (
          <p
            key={`${rule.source}-${rule.tiers.join()}`}
            className={`mt-0.5 text-xs ${met === null ? "text-hsr-text/80" : "text-hsr-accent"}`}
          >
            {met === null
              ? t("hsr", "spdRuleMissed", {
                  source: rule.source,
                  need: need(next),
                  gap: gap.toFixed(1),
                })
              : next === null
                ? t("hsr", "spdRuleMet", { source: rule.source, need: need(met) })
                : t("hsr", "spdRuleTier", {
                    source: rule.source,
                    need: need(met),
                    next: need(next),
                  })}
          </p>
        );
      })}
    </div>
  );
}

/** Where the build stands on the guide's figures, without calling the next one a goal. */
function guideLine(
  t: ReturnType<typeof useI18n>["t"],
  spd: number,
  targets: SpdTarget[],
  base: number,
): string {
  const { last, next } = spdStanding(spd, targets);
  if (!last) return t("hsr", "spdShort", { next: next?.spd ?? 0 });
  if (!next) {
    return last.text ? t("hsr", "spdReached", { last: last.text }) : t("hsr", "spdBaseOnly");
  }
  return last.spd <= base
    ? t("hsr", "spdPastBase", { next: next.spd })
    : t("hsr", "spdBetween", { last: last.spd, next: next.spd });
}

/**
 * The aggregate view of a build.
 *
 * A per-piece grade answers "did this relic roll well". It cannot answer "all
 * six of my relics are graded S, so why is my damage mediocre", because the
 * cause is spread across pieces: upgrades that landed on stats the character
 * does not use. Six relics that are each 80% useful look excellent one at a
 * time and lose a fifth of the build together.
 *
 * Laid out as three plain statements rather than a wall of figures. The
 * previous version showed everything at once and buried the one number that
 * matters.
 */
export function DiagnosticsPanel({ character, tint }: { character: HsrCharacter; tint: string }) {
  const { diagnostics: d, relics } = character;
  const { t } = useI18n();
  const verdict = useHsrVerdict();
  // Cheapest wins first, the same ordering the Genshin side uses for "Room to
  // Improve": best odds at the top, since every die costs the same.
  const nextMoves = relics
    .filter((r) => r.reroll.action === "reroll")
    .sort((a, b) => b.reroll.improveChance - a.reroll.improveChance)
    .slice(0, 3);
  const toReplace = relics.filter((r) => r.reroll.action === "replace");

  const effectivePct = (d.effectiveRolls / MAX_ROLLS) * 100;
  const wastedPct = (d.wastedRolls / MAX_ROLLS) * 100;
  const critOk = d.critRatio !== null && d.critRatio >= 1.6 && d.critRatio <= 2.6;

  return (
    <div className="space-y-3">
      {/* Headline: how many upgrades are working, and against what bar. */}
      <div className="rounded-lg border border-hsr-border/70 bg-hsr-inset p-3">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-hsr-muted">
            {t("hsr", "usefulRolls")}
          </h3>
          <p className="font-mono text-sm">
            <span className="font-bold text-hsr-text">{d.effectiveRolls}</span>
            <span className="text-hsr-muted"> {t("hsr", "ofTotal", { total: d.totalRolls })}</span>
          </p>
        </div>

        <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-hsr-fill">
          <div
            className="animate-bar-grow absolute inset-y-0 left-0 rounded-full"
            style={{ width: `${effectivePct}%`, backgroundColor: tint }}
          />
          <div
            className="absolute inset-y-0 bg-hsr-muted/30"
            style={{ left: `${effectivePct}%`, width: `${wastedPct}%` }}
          />
          <div
            className="absolute inset-y-0 w-px bg-hsr-gold"
            style={{ left: `${(BENCHMARK_ROLLS / MAX_ROLLS) * 100}%` }}
            title={t("hsr", "benchmarkTitle", { n: BENCHMARK_ROLLS })}
          />
        </div>

        <p className="mt-2 text-sm leading-relaxed text-hsr-muted">
          {d.effectiveRolls >= BENCHMARK_ROLLS
            ? t("hsr", "atBenchmark", { benchmark: BENCHMARK_ROLLS })
            : d.totalRolls >= BENCHMARK_ROLLS
              ? t("hsr", "pastBenchmark", {
                  total: d.totalRolls,
                  benchmark: BENCHMARK_ROLLS,
                  wasted: d.wastedRolls,
                })
              : t("hsr", "shortOfBenchmark", {
                  wasted: d.wastedRolls,
                  benchmark: BENCHMARK_ROLLS,
                })}
        </p>
      </div>

      {(nextMoves.length > 0 || toReplace.length > 0) && (
        <div className="rounded-lg border border-hsr-border/70 bg-hsr-inset p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-hsr-muted">
            {t("hsr", "bestNextMoves")}
          </h3>
          <ul className="space-y-1">
            {nextMoves.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">
                  <span className="text-hsr-text">{t("hsrSlots", r.slot)}</span>{" "}
                  <span className="text-hsr-muted">{verdict(r.reroll).label}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-hsr-muted">
                  {Math.round(r.reroll.improveChance * 100)}
                  {t("hsr", "perDie")}
                </span>
              </li>
            ))}
            {toReplace.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">
                  <span className="text-hsr-text">{t("hsrSlots", r.slot)}</span>{" "}
                  <span className="text-verdict-replace">{t("hsr", "farmReplacementShort")}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-hsr-muted">
                  {t("hsr", "topsOut", { n: r.reroll.realisticCeiling.toFixed(0) })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {/* Left: what the build actually adds up to. */}
        <div className="rounded-lg border border-hsr-border/70 bg-hsr-inset p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-hsr-muted">
            {t("hsr", "substatTotals")}
          </h3>
          <ul className="space-y-1">
            {d.totals.slice(0, 6).map((total) => (
              <li key={total.key} className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm text-hsr-text/85">
                  <span className="font-mono text-hsr-muted">{total.rolls}x</span>{" "}
                  {t("hsrStats", total.key)}
                </span>
                <span className="shrink-0 font-mono text-sm text-hsr-text">
                  +{formatStat(total.key, total.value)}
                </span>
              </li>
            ))}
          </ul>

          {d.critRatio !== null && (
            <div className="mt-2 flex items-baseline justify-between border-t border-hsr-line pt-2">
              <span className="text-sm text-hsr-muted">{t("hsr", "critRatio")}</span>
              <span className="font-mono text-sm">
                <span className={critOk ? "text-hsr-accent" : "text-warn"}>
                  1 : {d.critRatio.toFixed(2)}
                </span>
                <span className="ml-1.5 text-hsr-muted">{t("hsr", "critRatioTarget")}</span>
              </span>
            </div>
          )}
          <SpdRow character={character} />
        </div>

        {/* Right: what to actually do about it. */}
        <div className="rounded-lg border border-hsr-border/70 bg-hsr-inset p-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-hsr-muted">
            {t("hsr", "deadRolls")}
          </h3>
          {d.waste.length === 0 ? (
            <p className="text-sm text-hsr-accent">{t("hsr", "nothingWasted")}</p>
          ) : (
            <ul className="space-y-1">
              {d.waste.slice(0, 5).map((w, i) => (
                <li
                  key={`${w.slot}-${w.key}-${i}`}
                  className="flex items-baseline justify-between gap-2 text-sm"
                >
                  <span className="truncate text-hsr-muted">
                    <span className="text-hsr-text/80">{t("hsrSlots", w.slot)}</span>{" "}
                    {t("hsrStats", w.key)}
                  </span>
                  <span className="shrink-0 font-mono text-hsr-muted">
                    {t("hsr", "rollsCount", { n: w.rolls })}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-2 space-y-1 border-t border-hsr-line pt-2">
            {d.sets.map((s) => (
              <p key={s.setId} className="truncate text-sm text-hsr-text/80">
                <span className="font-mono text-hsr-glow">
                  {t("hsr", "pieces", { n: s.pieces })}
                </span>{" "}
                {s.name}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
