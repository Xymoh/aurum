import { useId, useState } from "react";
import type { HsrCharacter } from "../types";
import { getWeights } from "../weights";
import { useI18n } from "../../i18n";
import { useShareContext } from "../../lib/shareCard/context";
import { ShareCardButton } from "../../lib/shareCard/ShareCardButton";
import { hsrShareCard } from "../shareCard";
import { SLOT_COUNT as RELIC_SLOT_COUNT } from "../scoring";
import { IncompleteScore } from "../../components/ui/IncompleteScore";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { RelicCard } from "./RelicCard";
import { elementTint, gradeColor } from "../labels";
import { statRowFor } from "../stats";
import { characterPreview, elementIcon, lightConeIcon, pathIcon } from "../images";
import { GradeBadge } from "../../components/ui/GradeBadge";
import { formatScore } from "../../lib/format";
import { characterPanelId } from "../panelId";
import { hasHsrBuild } from "../buildTarget";
import { GuideLink } from "../../components/ui/GuideLink";
import { RemoteImg } from "../../components/ui/RemoteImg";

/** Trace levels, labelled the way the game labels them. */
function Traces({ t: traces }: { t: NonNullable<HsrCharacter["traces"]> }) {
  const { t } = useI18n();
  const parts = [
    { label: t("hsr", "traceBasic"), value: traces.basic },
    { label: t("hsr", "traceSkill"), value: traces.skill },
    { label: t("hsr", "traceUlt"), value: traces.ultimate },
    { label: t("hsr", "traceTalent"), value: traces.talent },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {parts.map((p) => (
        <span
          key={p.label}
          className="rounded border border-hsr-line bg-hsr-inset px-1.5 py-0.5 text-xs text-hsr-muted"
        >
          {p.label} <span className="font-mono text-hsr-text">{p.value}</span>
        </span>
      ))}
      {traces.bonusTotal > 0 && (
        <span
          className="rounded border border-hsr-line bg-hsr-inset px-1.5 py-0.5 text-xs text-hsr-muted"
          title={t("hsr", "traceBonusTitle")}
        >
          {t("hsr", "traceBonus")}{" "}
          <span className="font-mono text-hsr-text">
            {traces.bonusTaken}/{traces.bonusTotal}
          </span>
        </span>
      )}
    </div>
  );
}

interface CharacterPanelProps {
  character: HsrCharacter;
  index: number;
  open: boolean;
  onToggle: () => void;
}

/**
 * One character.
 *
 * The art sits in the header as a banner masked into the card, the way the
 * Genshin cards do it. Open state is owned by the page, so the account-wide
 * "best next moves" panel can open a character it points at.
 */
/** Stats a collapsed panel keeps on phones, where the full row wraps to four lines. */
const HEADLINE: ReadonlySet<string> = new Set(["rowSpd", "rowCritRate", "rowCritDmg"]);

export function CharacterPanel({ character, index, open, onToggle }: CharacterPanelProps) {
  // Mounted on first expand and then kept, so collapsing has something to
  // animate. Mounting six relic cards for every character up front, purely to
  // enable a fold, is a lot of DOM for a twelve-character showcase.
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) setEverOpened(true);

  const { t } = useI18n();
  const share = useShareContext();
  const bodyId = useId();
  const weights = getWeights(character.avatarId);
  const d = character.diagnostics;
  const tint = elementTint(character.element);
  const path = pathIcon(character.path);

  return (
    <section
      id={characterPanelId(character.avatarId)}
      className="animate-fade-in-up scroll-mt-20 overflow-hidden game-panel border border-hsr-border bg-hsr-panel/50 transition-colors"
      style={{
        borderColor: open ? `${tint}55` : undefined,
        // Keeps the notch's own border line in step with the highlight
        // tint above; without it the corner stays the game's default
        // border colour, which reads as missing against a dark panel.
        ["--panel-corner" as string]: open ? `${tint}55` : undefined,
        animationDelay: `${Math.min(index, 8) * 45}ms`,
      }}
    >
      <h2>
        <button
          type="button"
          onClick={onToggle}
          className="focus-visible:outline-offset-[-3px] group relative flex w-full items-stretch gap-3 overflow-hidden p-3 text-left sm:gap-4 sm:p-4"
          aria-expanded={open}
          aria-controls={bodyId}
        >
          {/* Splash art, masked into the card so it reads as part of the surface
            rather than a picture pasted behind it.

            Contained, not cropped. The source images are 376x512 portraits and
            the face sits at a different height in each one, so any fixed crop
            beheads somebody: at 18% from the top Sparxie showed only her hat.
            Fitting the whole portrait cannot cut a face off no matter what the
            composition is. */}
          <div className="pointer-events-none absolute inset-0 flex justify-end" aria-hidden="true">
            <div
              className="relative h-full w-2/3 sm:w-1/2"
              style={{
                maskImage: "linear-gradient(to right, transparent, black 55%)",
                WebkitMaskImage: "linear-gradient(to right, transparent, black 55%)",
              }}
            >
              <RemoteImg
                src={characterPreview(character.avatarId)}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover object-[center_30%] opacity-60 transition-opacity duration-300 group-hover:opacity-80"
              />
              <div
                className="absolute inset-0 opacity-25 mix-blend-overlay"
                style={{ backgroundColor: tint }}
              />
            </div>
          </div>
          {/* Left wash, so the text always has a solid ground beneath it. */}
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-hsr-panel via-hsr-panel/95 to-transparent"
            aria-hidden="true"
          />
          {/* And a right wash: the score and the chevron sit over the brightest
            part of the art, where muted text disappears entirely. */}
          <div
            className="pointer-events-none absolute inset-y-0 right-0 w-44 bg-gradient-to-l from-hsr-panel via-hsr-panel/85 to-transparent"
            aria-hidden="true"
          />

          <div
            className="relative w-1 shrink-0 rounded-full"
            style={{ backgroundColor: tint }}
            aria-hidden="true"
          />

          <div className="relative min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              {path && (
                <RemoteImg
                  src={path}
                  alt=""
                  width={20}
                  height={20}
                  className="icon-white-glyph h-5 w-5 opacity-80"
                />
              )}
              <RemoteImg
                src={elementIcon(character.element)}
                alt={character.element}
                width={20}
                height={20}
                /* The element icons are coloured, all but Physical's: a pale
                 grey glyph that a light panel loses like the Path's. */
                className={
                  character.element === "Physical" ? "icon-white-glyph h-5 w-5" : "h-5 w-5"
                }
              />
              <span className="truncate text-base font-semibold text-hsr-text sm:text-lg">
                {character.name}
              </span>
              {d.complete && <GradeBadge grade={d.grade} size="sm" className="max-sm:hidden" />}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="rounded border border-hsr-line bg-hsr-inset px-1.5 py-0.5 font-mono text-xs text-hsr-text">
                Lv{character.level}
              </span>
              <span className="rounded border border-hsr-line bg-hsr-inset px-1.5 py-0.5 font-mono text-xs text-hsr-text">
                E{character.eidolon}
              </span>
              <span className="hidden rounded border border-hsr-line bg-hsr-inset px-1.5 py-0.5 text-xs text-hsr-muted sm:inline">
                {t("hsrPaths", character.path as "Warrior")}
              </span>
            </div>

            {character.traces && (
              <div className="mt-1.5 hidden sm:block">
                <Traces t={character.traces} />
              </div>
            )}

            {character.lightCone && (
              <div className="mt-1.5 flex items-center gap-2">
                <RemoteImg
                  src={lightConeIcon(character.lightCone.id)}
                  alt=""
                  loading="lazy"
                  width={56}
                  height={56}
                  className="h-8 w-8 shrink-0 rounded object-cover ring-1 ring-hsr-line sm:h-11 sm:w-11"
                />
                <p className="truncate text-sm text-hsr-muted">
                  {character.lightCone.name}
                  <span className="ml-1 font-mono text-hsr-glow">
                    S{character.lightCone.superimposition}
                  </span>
                </p>
              </div>
            )}
          </div>

          <div className="relative shrink-0 self-center text-right">
            {d.complete ? (
              <>
                <p
                  className={`font-mono text-2xl font-bold leading-none tabular-nums sm:text-3xl ${gradeColor(d.grade)}`}
                >
                  {formatScore(d.score)}
                </p>
                <p className="mt-1 sm:hidden">
                  <GradeBadge grade={d.grade} size="xs" />
                </p>
              </>
            ) : (
              <IncompleteScore
                filled={character.relics.length}
                total={RELIC_SLOT_COUNT}
                mutedClass="text-hsr-muted"
              />
            )}
            <p className="mt-1 font-mono text-xs text-hsr-muted">
              {t("hsr", "rolls", { effective: d.effectiveRolls, total: d.totalRolls })}
            </p>
          </div>

          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center self-center rounded-full border border-hsr-line bg-hsr-inset text-hsr-muted transition-colors group-hover:text-hsr-text">
            <svg
              className={`h-4 w-4 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </button>
      </h2>

      {/* ── COLLAPSED SUMMARY (always visible) ──
          The character's final stats, the same figures the game's own
          character screen shows, so a showcase can be read without opening
          every panel. The Genshin cards carry the same row. */}
      <div className="flex items-center gap-3 border-t border-hsr-border/40 bg-hsr-inset/50 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1">
          {/* On phones only the headline stats stay collapsed; the full row
              made each panel about 300px tall. The rest open with the panel. */}
          {statRowFor(character).map((s) => (
            <span
              key={s.label}
              className={`${HEADLINE.has(s.label) ? "flex" : "hidden sm:flex"} items-baseline gap-1.5 text-sm`}
            >
              <span className="text-hsr-muted">{t("hsr", s.label)}</span>
              <span className="font-mono font-semibold tabular-nums text-hsr-text">{s.value}</span>
            </span>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {hasHsrBuild(character.avatarId) && (
            <GuideLink
              to={`/hsr/builds/${character.avatarId}/`}
              name={character.name}
              className="border border-hsr-line bg-hsr-fill text-hsr-muted hover:text-hsr-text"
            />
          )}
          {share && (
            <ShareCardButton
              build={() => hsrShareCard(character, share)}
              className="border border-hsr-line bg-hsr-fill text-hsr-muted hover:text-hsr-text"
            />
          )}
        </div>
      </div>

      {/* Expand and collapse both animate. The grid row runs 0fr to 1fr, which
          transitions cleanly without needing the content height up front.

          The wrapper stays mounted while collapsed so 0fr is a value the
          browser has actually rendered; mounting it only on first expand meant
          it appeared already at 1fr, with nothing for the transition to start
          from, and that first expand snapped open. The relics inside still
          wait for that first expand. */}
      <div
        id={bodyId}
        className="grid transition-[grid-template-rows] duration-300 ease-out"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden" inert={!open}>
          {everOpened && (
            <div className="space-y-4 border-t p-3 sm:p-4" style={{ borderColor: `${tint}33` }}>
              <div className="flex flex-wrap gap-x-4 gap-y-1 sm:hidden">
                {statRowFor(character)
                  .filter((s) => !HEADLINE.has(s.label))
                  .map((s) => (
                    <span key={s.label} className="flex items-baseline gap-1.5 text-sm">
                      <span className="text-hsr-muted">{t("hsr", s.label)}</span>
                      <span className="font-mono font-semibold tabular-nums text-hsr-text">
                        {s.value}
                      </span>
                    </span>
                  ))}
              </div>
              <DiagnosticsPanel
                d={d}
                tint={tint}
                relics={character.relics}
                avatarId={character.avatarId}
                spd={character.stats.spd}
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {character.relics.map((relic) => (
                  <RelicCard
                    key={relic.id}
                    relic={relic}
                    weights={weights}
                    avatarId={character.avatarId}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
