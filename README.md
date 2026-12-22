# Aurum

Gear scoring for gacha games. Enter a UID and find out which pieces are worth
investing in, which are dead weight, and what a reroll is actually likely to buy
you.

Three scorers live under one roof, each with its own layout and palette:

| | | |
|---|---|---|
| **Artifact Aurum** | Genshin Impact | `/genshin` |
| **Relic Aurum** | Honkai: Star Rail | `/hsr` |
| **Disc Aurum** | Zenless Zone Zero | `/zzz` |

**Live:** https://aurumgg.com/

## Features

- **UID Lookup** - Enter any Genshin Impact UID to fetch the player's showcase via Enka.Network
- **Fribbels-Style Scoring** - Artifact scoring adapted from the [Fribbels HSR Optimizer](https://fribbels.github.io/hsr-optimizer) methodology
- **Potential Percent (0–200%)** - Each artifact scored as a percentage of its realistic potential, where 100% = solid artifact, 200% = theoretically perfect
- **18-Grade Scale** - F through WTF+ in 10% steps with color-coded badges
- **Character-Specific Weights** - Scoring tailored per character (e.g., DEF% valued for Albedo, HP% for Hu Tao)
- **Build Diagnostics** - Useful vs dead rolls across the whole build, substat totals, crit ratio and the Energy Recharge target, next to the score
- **Percentile Context** - Every piece says where it sits among what the game would drop for that slot ("top 12%"), simulated from the substat odds
- **Cost to Beat** - What a better piece would take to farm, in days of resin: on every "Farm a replacement" verdict, in the Farm next list and in the percentile tooltip ("1 in 40 drops", or "3+ months, not worth chasing" for the best pieces). Replacements are ranked by score gained per day of resin. Drop odds are the wiki's; the Strongbox and Sanctifying Elixir are not counted
- **Crit Value** - CV beside every score, per piece and per build
- **Since Last Visit** - Builds that moved since this browser last looked are marked up or down; new characters are flagged
- **GOOD Export** - Download the showcase as a GOOD file for Genshin Optimizer
- **Deep Links** - A shared card link opens straight to that character
- **Main Stat & Set Evaluation** - Tracks correct main stats and recommended set bonuses (informational, no score penalty)
- **Automated Data Pipeline** - Character stats auto-fetched from Genshin Optimizer repo with manual weight curation
- **English + 简体中文** - Chinese is built but ships only with `VITE_I18N=on`; when on, the language is auto-detected from the browser and switchable in the header, and character, weapon and artifact-set names use the game's own official translations. More languages can be added later - see `src/i18n/`
- **Dark Theme** - A light theme is built but parked behind `VITE_LIGHT_THEME` (off in production)
- **Responsive** - Mobile-friendly expandable character cards

## Scoring Methodology

Based on the Fribbels HSR Optimizer, adapted for Genshin:

1. **Weighted Potential** - Each substat scored as `weight × value × potentialScale` where potentialScale normalizes all stats to CRIT DMG equivalent units
2. **Ideal Potential** - The theoretical maximum for that artifact slot given the character's weights (accounts for main stat exclusion)
3. **Potential Percent** - `(weighted / ideal) × 100`, displayed on a 0–200% scale where 100% ≈ 4.5 useful max rolls

### Grade Scale

| Score | Grade | Score | Grade |
|------:|:-----:|------:|:-----:|
| 170%+ | WTF+ | 100% | S |
| 160% | WTF | 90% | A+ |
| 150% | SSS+ | 80% | A |
| 140% | SSS | 70% | B+ |
| 130% | SS+ | 60% | B |
| 120% | SS | 50% | C+ |
| 110% | S+ | 40% | C |

## Tech Stack

- **React 19** + TypeScript
- **Vite 8** (build, Rolldown)
- **TailwindCSS 4** (styling)
- **React Router v7** (routing)
- **TanStack Query v5** (data fetching)
- **Vitest** + fast-check (testing)

## Getting Started

```bash
git clone https://github.com/Xymoh/aurum.git
cd aurum
npm install
npm run dev
```

Opens at `http://localhost:3000`. Enter a Genshin UID (e.g., `707019355`) to view the showcase.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm test` | Run tests |
| `npm run fetch-locale` | Refresh localized game text for all 8 languages |
| `npm run fetch-pfps` | Refresh player profile-picture icons (run after a new patch) |
| `npm run fetch-hsr-weights` | Re-import per-character HSR scoring weights from Fribbels |
| `npm run fetch-hsr-stats` | Re-import HSR stat curves, traces and set bonuses |
| `npm run audit-genshin` | Cross-check Genshin substat weights against Prydwen, KQM and Game8 |
| `npm run fetch-genshin-sets`, `fetch-kqm` | Read the Genshin guide sites' picks (sets, weapons, teams, main stats, ER targets, talent priority) into the local `.sources/` cache |
| `npm run measure-zzz-art` | Measure where each new Zenless agent's head sits in their render, so the panel frames it (skips agents already measured) |
| `npm run fetch-sets`, `fetch-game8` | Read the Star Rail and Zenless guide sites' picks into `.sources/` (`fetch-sets` opens a browser window) |
| `npm run consensus` | Combine every source in `.sources/` into the published picks, sets and Zenless weights |
| `npm run sync-genshin-tables` | Add new Genshin characters and artifact sets from Project Amber to `characters.json` and `artifacts.json`, and report where those tables disagree with it (`-- --check` writes nothing) |
| `npm run build-guides` | Rebuild every build-guide page (kit, constellations, materials, weapon passives, set bonuses) from the picks above and the game data |

## Data Pipeline

**Patch day:** one command runs every fetcher below in order, tolerates a
failing source, and ends with what changed and which new characters still
need curated weights.

It updates the build guides too. New Genshin characters and artifact sets
are added to the tables first (Star Rail and Zenless regenerate theirs), the
guide sites are read again so changed weapon, team and set picks come
through, and every guide page is rebuilt from those picks and the current
game text.

**Picks are a consensus, not one site's.** Each guide importer writes what
it read to `.sources/<game>/<site>.json`, a git-ignored cache on the machine
that ran the refresh (format in `scripts/sources.mjs`). `scripts/consensus.mjs`
then publishes a weighted vote across them: every ranked list scores
`weight / (rank + 1)` per site, with the sites weighted 3 / 2 / 1 as set in
`SOURCE_WEIGHTS`. Team labels and a site's own substat wording are never
published, and the build pages credit "community guides" with how many
agreed. Consensus refuses to publish a game while one of its expected sites
is missing from the cache (`--allow-missing` overrides), so a fresh clone
cannot republish a thinner vote; a first refresh on a new machine reads
every site. The refresh works on Windows (Edge) and macOS (Chrome) alike. Characters a guide site has not covered yet are listed under
"No guide yet"; their pages show game data only, and a later refresh fills
them in once the site publishes.

Guide sites lag behind buffs and reworks, so every guide page records a
fingerprint of the character's kit. When a refresh sees the kit text change,
it dates the change; a guide last updated before that date gets a warning on
its page and a line in the summary, and both clear once the guide site
updates. Run the refresh on patch day so a kit change is dated close to the
patch.

For Genshin the scorer accepts the guide's current main stats and sets
alongside the hand-kept ones in `character-builds.json`, with the guide's
listed first on the build page. A buff that changes what a character wants
reaches the grades on the next refresh, and a player following the guide is
never told their piece is wrong. The hand-kept substat weights are unchanged.
Energy Recharge targets come only from a figure the guide states (the low
end of its first range); a character whose guide gives none has no ER target,
and ER counts through the weights alone.

The Traveler has a build page per element on each body
(`/genshin/builds/10000007-cryo`), built from that element's guide picks and
game data, and the index lists Aether's. A team naming "Traveler (Cryo)"
links to that element, and the showcase grades a Traveler against the guide
for the element they are on. Star Rail's Trailblazer has a page per Path the
same way, named by the Path, with Caelus's in the index. In both games the
element or Path is drawn as a badge on the character's face in every team.

Zenless material icons are the one piece of game art the site ships itself,
under `public/zzz/items/`. The Zenless guide build fetches any it lacks from
nanoka.cc by the sprite names in the game's item table and shrinks them to
96px with `sharp` (a boss drop's art is an animated 2048px sheet, cut down to
its first frame). Icons no guide lists any more are removed.

```bash
npm run refresh                       # everything
npm run refresh -- --ship             # everything, then commit and push main (deploys) if all is well
npm run refresh -- --only=hsr,hsr-weights
npm run refresh -- --skip=locale
npm run check-weights                 # weights that contradict their best guide, all three games
npm run check-weights -- --accept=Mona   # ours is right: hide it until either side changes
```

`--ship` publishes the refresh without a review: it commits everything the
refresh changed and pushes main, and the push deploys the site. It starts
only from a clean `main` that matches GitHub, so nothing else can go out with
it, and it holds back (leaving the changes for a person) when a step failed,
the checks failed, or more than 20 characters' weights moved in one game.
Normal refreshes move 0 to 13; a jump past that has been a misread guide site
before. The "Needs a person" list still prints but does not stop a ship: a
new character on default weights is the same state a manual commit ships.
Two steps open a browser window (Prydwen sits behind a Cloudflare check), so
this runs on a desktop, not on a schedule in the cloud.

The individual steps:

```bash
node scripts/sync-genshin-tables.mjs    # Add new Genshin characters and artifact sets (Project Amber)
node scripts/fetch-go-data.js           # Fetch character stats from Genshin Optimizer
node scripts/fetch-enka-locale.js       # Fetch localized weapon/set names (Enka) + character names (Project Amber), all languages
node scripts/fetch-profile-pictures.js  # Fetch profile-picture id → icon mapping
```

**After a new game version:** re-run `fetch-profile-pictures.js`. Enka reports a
player's avatar as a ProfilePicture id whose mapping to an icon is arbitrary
(a release-order index, not derivable from a character id), so newly added
pictures can't be resolved until the upstream game data catches up. Unresolved
ids fall back to the player's initial and log a console warning naming the id.

Character substat weights and ideal main stats are manually curated in
`src/data/character-builds.json` and merged into
`src/data/genshin-optimizer.json` by `fetch-go-data.js`. The pipeline
auto-generates default weights for new characters based on their ascension
stat.

The curated table is audited against Prydwen, KQM and Game8:

```bash
node scripts/audit-genshin-weights.mjs        # writes plans/genshin-weight-audit.md
```

The report lists every character where a guide's substat priority disagrees
with the table in a way that would change a score. It never edits weights
itself: guides give an ordering, the table gives magnitudes, and turning
"ER (until requirement) > CRIT > ATK%" into numbers is a judgement call.
Prydwen refuses plain HTTP clients, so the script drives the Edge that ships
with Windows through Playwright.

**Roll quality.** Enka's `appendPropIdList` names every roll on an artifact
and its tier (the last digit: 1 is 70% of the max roll, 4 is 100%), so each
substat shows one pip per roll coloured by tier, with the exact values in a
popover. Star Rail only reports a stat's roll count and combined quality, so
its pips share the stat's average tier.

## Zenless Zone Zero

A third scorer lives at `/zzz`. Enka serves ZZZ showcases at
`https://enka.network/api/zzz/uid/{uid}` (UIDs are 9 or 10 digits) and
publishes the game tables the parser needs (agents, disc sets, W-Engines, a
stat-id decoder, 13 locales); `scripts/fetch-zzz-data.mjs` writes compact
copies to `src/zzz/data/`.

**No roll quality.** Every substat entry carries `PropertyLevel` (rolls,
including the roll that created it) and `PropertyValue`, and `PropertyValue`
is the fixed worth of one roll: it is 300 (3.0%) for ATK% whether the stat
has one roll or four. Checked across a live profile. So a disc's substats are
exactly `rolls × a known amount`, the pips show roll counts only, and the
only luck in a disc is which stats the rolls landed on.

**Scoring** is the Star Rail construction with ZZZ's numbers: substats are
normalised to CRIT DMG units (one roll of anything is 4.8), weighted per
agent, and measured against the optimal disc for the slot (6 × best + the
next three, main stat excluded). Discs 1 to 3 have fixed mains; a disc 4, 5
or 6 whose main the agent cannot use gets a percent but no letter. The build
is the mean of the six slots. ZZZ has no reroll mechanic, so the account
panel is "replace first" rather than reroll advice.

**Weights** come from the community guides, which list an ideal main stat
per disc and a ranked substat priority for every agent. The importers store
each site's priority as tiers; `scripts/consensus.mjs` gives each tier a
weight on the discrete scale Fribbels uses (1 / 0.75 / 0.5 / 0.25), averages
the sites by trust and snaps the result back onto the scale. A "(Until 80%)"
qualifier becomes a threshold the build panel reports against. Agents with
no guide fall back to a role profile.

```bash
npm run fetch-zzz            # game tables
npm run refresh -- --only=zzz-weights,game8,consensus   # priorities -> src/zzz/data/scoring-metadata.json
```

## Character stats

All three scorers show the character's final stats, the same figures the
game's own character screen and Enka print. Each is checked against Enka for
a known UID, and those numbers are pinned in the tests:

| Game | Source | Verified against |
|---|---|---|
| Genshin | Enka reports them directly | n/a |
| Star Rail | `fetch-hsr-stats.mjs` (StarRailRes curves, traces, set bonuses, light cone passives) | Saber on `700600838` |
| Zenless | `fetch-zzz-data.mjs` (Enka agent curves + W-Engine multipliers) | Burnice on `1300064261` |

Conditional effects are deliberately excluded in both new engines: a light
cone's "when the wearer attacks" clause cannot be read from a showcase, and
Enka omits them too, so including them would put our numbers at odds with
both the game and every other showcase site. The unconditional half of a
light cone's passive **is** included, because the game always applies it.

Two things that are easy to get wrong and are pinned by tests:

- **Star Rail** light cone passives carry a flat stat bonus per
  superimposition. Saber's grants 36% CRIT DMG; without it the total reads
  165.8% instead of 201.8%.
- **Zenless** reports a fully ascended agent as promotion 6 while Enka's own
  promotion table has six rows indexed 0 to 5, so the lookup has to clamp or
  the entire promotion bonus silently vanishes (Burnice's HP drops from
  10,680 to 8,463).

## Adding a game

Navigation is driven entirely by `src/games/registry.ts`. Each entry also
carries a `shape`, which is the corner geometry its tab takes in the game
switcher when active: Genshin rounds, Star Rail notches two corners, Zenless
cuts a bevel. That is the trick that makes Enka's switcher read as several
separate tools rather than one bar, and the classes live in `index.css`. The picker at `/`,
the fixed side rail and the compact header switcher all iterate `GAMES`, so a
new game means:

1. Add an entry to `GAMES` (id, name, route prefix, icon, accent, `status`).
2. Drop its icon in `src/assets/games/`.
3. Mount its routes under that prefix in `src/App.tsx`.

No navigation component needs touching. A game can be listed with
`status: "planned"` to appear greyed out in the picker before its routes exist.

Routes are namespaced per game (`/genshin/...`, `/hsr/...`). The pre-split
`/showcase/:uid` links are redirected to `/genshin/showcase/:uid` rather than
broken, since those URLs are already shared.

## Honkai: Star Rail

A second scorer lives at `/hsr`, with its own layout, palette and data
pipeline. It shares only the router, the query client and the Enka transport
in `src/lib/enkaProxy.ts`.

It deliberately does **not** simulate damage. Fribbels' optimizer already does
that well, and matching it would mean per-character damage formulas rewritten
every patch. This answers the question a DPS score leaves open: *why* is the
build short.

Star Rail states how many upgrades landed on each substat (`cnt`) and how good
each one was (`step`), so nothing is inferred from a displayed value the way
the Genshin parser has to. That makes the aggregate view exact:

Both scorers now answer the same two questions in the same order, because
both games have the same two mechanics behind them:

1. **How much of this build is working?** Effective rolls against a benchmark.
2. **What should I spend on next?** Per-piece reroll advice, priced in the
   game's own currency: Dust of Enlightenment in Genshin, Variable Dice in
   Star Rail (added in 3.0, and functionally the same redistribution).

- **Relic score, 0-200** - the Fribbels relic score, reimplemented step for
  step (`src/hsr/scoring.ts`) and checked against their showcase for the same
  UID: every substat is normalised to CRIT DMG units (one max roll of anything
  is worth 6.48), weighted per character, and measured against the optimal
  relic for that slot: one max roll on each of the four best stats plus the
  five upgrades all on the best, with the main stat removed from the pool.
  200 is that optimum; the grade ladder is Fribbels' doubled (S at 100, SS at
  120, SSS at 140), which is also the Genshin ladder. A relic whose main stat
  the character cannot use keeps its percent but gets no letter.
- **Build score** - the mean of the six slots, as on Fribbels.
- **Useful rolls** - effective rolls against a 48-roll benchmark, out of the 54
  a build can hold. A build can carry more upgrades than the benchmark and
  still fall short, because a quarter of them sit on stats the character never
  uses. That gap is invisible to any per-piece grade.
- **Waste attribution** - which slot and which stat the dead rolls are on.
- **Cost to beat** - where a relic sits among what the game would drop for
  its slot and main stat, and how many days of Trailblaze Power a better one
  takes, on the same drop constants as Fribbels' Estimated TBP.
- **SPD targets** - the character's real SPD next to the figures community
  guides list for them ("106.2, guide: base / 134"), without a pass or fail:
  which one suits a build depends on its team. Under it, the game's own SPD
  conditions on the equipped sets, traces, Eidolons and Light Cone ("Sprightly
  Vonwacq: 120 SPD, active"). Those are read from the game text a guide
  refresh brings in (`src/hsr/spdRules.ts`), so new sets and characters need
  no entry; the checks that end a refresh print a warning if one is worded in
  a way it cannot read. None of it changes the score.
- Crit ratio, substat totals, set bonuses and main stat fit.

Character, light cone, relic, element and Path art is served from StarRailRes
via jsDelivr rather than bundled: ~200 MB of images stays out of the repo, and
every image is decorative, so the scorer reads correctly with all of them
missing.

Substat weights and ideal main stats are **per character**, imported from the
MIT-licensed Fribbels HSR Optimizer into `src/hsr/data/scoring-metadata.json`
(the file records the source commit). Reworked kits (`…B1.ts` upstream) win
over the original. A character missing from the table falls back to a Path
profile, so nothing goes ungraded, and `CHARACTER_OVERRIDES` in
`src/hsr/weights.ts` is the place to side with a guide over Fribbels for a
specific character.

Refresh the bundled game tables and the weights after a patch:

```bash
npm run fetch-hsr
GITHUB_TOKEN=$(gh auth token) node scripts/fetch-fribbels-weights.mjs
```

## Deployment

Hosted on Cloudflare Pages at https://aurumgg.com/, deployed by GitHub
Actions (`.github/workflows/deploy.yml`). Every push and pull request is
linted, type-checked, tested and built; a push to `main` then:

1. Builds with Vite, then `scripts/prerender.mjs` writes an HTML file per
   game page, build guide, showcase help page and legal page (own title,
   description and canonical URL; the second Traveler/Trailblazer body is
   `noindex`) plus `404.html`, `sitemap.xml` and `robots.txt`, so crawlers
   and link previews see each page's own title rather than the home page's.
2. Uploads `dist/` to the Cloudflare Pages project `aurum` with wrangler.
   Because `404.html` exists, any path without a file answers 404, so a new
   route needs a prerendered file or a rule in `public/_redirects`. Showcase
   pages (one per UID) are rewritten there to the root page, and the app
   routes them. `public/_headers` sets the CSP and other security headers.
   `functions/[game]/showcase/[uid].js` is a Pages Function that gives link
   previews (Discord, X) the player's nickname, characters and splash art;
   browsers get the same app shell as before. It counts against the same
   Workers Free allowance (100k requests a day) as the relay.

The old GitHub Pages address (`xymoh.github.io/aurum/`) serves
`legacy-redirect/index.html`, which forwards every path to the same path on
aurumgg.com. Its own workflow, `legacy-redirect.yml`, republishes it only when
that page changes.

The deploy uses the same `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
secrets as the Enka relay below; the token needs the "Cloudflare Pages:
Edit" permission too. The social preview image is `public/og.png`.

Enka.Network does not send CORS headers, so the browser cannot call it directly.
In development the Vite dev server proxies `/api/proxy`. In production the app
calls a self-hosted Cloudflare Worker (free tier is plenty).

The worker deploys from `.github/workflows/deploy-worker.yml` whenever a push
to `main` touches `workers/`, and on demand from the Actions tab. It needs two
repository secrets (Settings -> Secrets and variables -> Actions -> Secrets):

| Secret | Where to get it |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare dashboard -> My Profile -> API Tokens -> Create Token -> "Edit Cloudflare Workers" template |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare dashboard -> Workers & Pages, in the right-hand column |

The same deploy by hand, from the repo root:

```bash
npx wrangler deploy --config workers/wrangler.toml
```

Set the repository variable `VITE_ENKA_PROXY` (Settings -> Secrets and
variables -> Actions -> Variables) to the worker URL, e.g.
`https://enka-proxy.<subdomain>.workers.dev/`. The build picks it up.

Three more repository variables act as feature gates and are off unless set to
`on`: `VITE_I18N` ships the languages beyond English, `VITE_SHOWCASE_HELP`
ships the showcase help pages once their screenshots are in `public/help/`, and
`VITE_LIGHT_THEME` ships the light theme and its toggle. Locally, put any of
them in `.env.local`.

Without the proxy variable a production build refuses every lookup with a clear
message. There is deliberately no public CORS-proxy fallback: a request
carries the visitor's IP and the UID they typed, and the privacy policy
promises those go to our own worker and Enka.Network only.

The worker only answers the site's own origin (set `ALLOWED_ORIGINS` as a
Worker variable to change that) and caps requests per client address, so it
cannot be used as a free Enka relay by anyone who finds its URL.

There is no other backend: every data source besides Enka (Genshin Optimizer,
StarRailRes, Fribbels, the community guides) is fetched by `scripts/` at build time and
committed as JSON.

## Acknowledgments

- [Enka.Network](https://enka.network/) - showcase API and item artwork for all three games
- [Fribbels HSR Optimizer](https://fribbels.github.io/hsr-optimizer/) - scoring methodology and Star Rail character weights (MIT)
- [Genshin Optimizer](https://github.com/frzyc/genshin-optimizer) - Genshin character stat data (MIT)
- [StarRailRes](https://github.com/Mar-7th/StarRailRes) - Star Rail artwork and game data tables
- The community build guides whose consensus the build pages show
- [Project Amber](https://gi.yatta.moe/) and Dimbreath's data mirrors - localised names and ids

## Support

The site is free and has no paid tier. Hosting costs are covered by
donations at [ko-fi.com/saekimon](https://ko-fi.com/saekimon).

## License

Aurum's code is released under the [MIT License](LICENSE). Game content
belongs to HoYoverse; Aurum is an independent fan project and is not
affiliated with or endorsed by them. Every imported dataset and asset source,
with its licence and the notice it requires, is listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The site's own
[Terms of Use](https://aurumgg.com/terms) and
[Privacy Policy](https://aurumgg.com/privacy) live in `src/legal/`.
