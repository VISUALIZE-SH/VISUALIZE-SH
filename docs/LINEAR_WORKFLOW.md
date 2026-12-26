# Linear development workflow

Linear is the execution backlog. Repository docs describe behavior and evidence;
they are not a second live task tracker. Initial organization was seeded on
2026-10-04 from the current handoff, October database audit, reference audit,
newsletter rollout notes, and two existing specialty preview subjects.

## Workspace and project routing

Team: `Workspace-visualize-sh` (`WOR`), UUID
`166dcf1c-8f50-436f-ac57-065c75821af4`.

| Project | ID | File work here |
| --- | --- | --- |
| [visualize-sh-webapp](https://linear.app/workspace-visualize-sh/project/visualize-sh-webapp-0301c63597f8) | `P-WOR-1` | News/Atlas/Data and graph UI, schemas, validation, catalogs, citations, curation and intake of reviewed export bundles, publication acceptance. |
| [visualize-sh-newsletter](https://linear.app/workspace-visualize-sh/project/visualize-sh-newsletter-ed23ad28fbc0) | `P-WOR-2` | Recurring aggregated digest selection, templates, review handoff, signup/consent, sender setup, delivery, archive/cadence. |
| [visualize-sh-editorials](https://linear.app/workspace-visualize-sh/project/visualize-sh-editorials-b9e8941e27d5) | `P-WOR-3` | Owner-authored specialty articles, editorials, research articles, and topical histories such as LAAO/LAAC. |
| [visualize-sh-discovery-engine](https://linear.app/workspace-visualize-sh/project/visualize-sh-discovery-engine-80aed4911cdc) | `P-WOR-4` | Research and discovery: monitor and record-refresh runs, candidate discovery and enrichment, News Insights evidence packets, and the private research engine itself. |

Use the existing plural `visualize-sh-editorials` name returned by Linear. An
article may be linked from a digest without moving its research/writing issue to
newsletter. Discovery screens, source/lead searches, review outcomes and approval receipts
are committed in the private engine, including related screenshots. Public
issues and PRs describe only software or approved public record changes. Ask the
owner before committing when this boundary is unclear.

Research and discovery issues belong in `P-WOR-4`; the public data,
schema, or UI change that publishes their result belongs in webapp, and the
article issue links to either. Research does not run in this repository; it runs
in the private engine (see `AGENTS.md`). Split cross-project work by deliverable
and add related/blocking links.

## Issue contract

Search the team and relevant project for matching outcomes, including completed
and archived issues, before creating a new issue. Reopen or extend a suitable
issue where appropriate; do not import an old design phase as undone work when
the current code/status record already implements it.

An actionable issue includes:

- A title stating the outcome, a short problem/current-state explanation, and
  the deliverable's scope.
- Repository paths, affected record IDs, and primary evidence or audit pointers.
  Findings in an audit remain review leads, not automatically verified facts.
- Observable acceptance criteria and the relevant validation/review gate.
- Project, one existing type label (`Bug`, `Feature`, or `Improvement`), relevant
  area/work labels, priority, and a milestone when useful.
- Blocking issues for true prerequisites; related links for context. Record a
  human/account dependency in the description when it has no issue yet.

Use `Area: News`, `Area: Atlas`, and `Area: Data` for product surfaces;
`Work: Evidence`, `Work: Delivery`, `Work: Article`, and `Work: Governance` for
the nature of work. Apply multiple areas only when the task affects them.
Do not duplicate project names as labels.

High means an evidence/publication blocker or important near-term foundation;
Medium is the default; Low is optional improvement. Reserve Urgent for an active
incident. Initial priorities express sequencing, not deadlines. Do not invent
due dates, estimates, or assignments.

## Lifecycle and completion

- **Backlog:** scoped work awaiting selection or dependencies.
- **Todo:** the next actionable queue; still inspect linked blockers before work.
- **In Progress:** active implementation, research, or review.
- **Done:** acceptance criteria actually met, with checks/evidence and remaining
  limits recorded. Completed local code is not completed delivery or author signoff.
- **Canceled / Duplicate:** obsolete work or a linked duplicate; preserve context.

The team has no custom review/blocked status. Keep factual signoff and blocked
account work open, document what is awaited, and use blocking links. Do not mark
an issue Done just because a PR or draft exists. Keep status summaries concise;
update substantive progress, decisions, validation, and new dependencies rather
than posting every tool result.

Use `codex/wor-<number>-<short-slug>` for newly created branches. Link the issue
from a PR and record the PR/artifact in the issue. For curation, list changed IDs,
exact evidence locators, draft/promotion decisions, and unresolved gaps. For an
article, the owner is the author and must approve interpretation and final copy.
For delivery, preserve explicit approval of the exact issue and recipients;
never place subscriber lists or credentials in Linear.

## Source and model rules

`AGENTS.md` defines Luna/Sol routing and bounded delegation. Use the smallest
available model and context that meet the task's verification requirements;
escalate integration and review to Sol. Research routing lives in the engine.
Delegate only independent work whose value exceeds coordination cost. Models do
not confer factual review or publication approval.

`SOURCE_CURATION_POLICY.md` states the publication acceptance criteria for the
public projects: public or legitimately licensed documentary sources only; no
podcasts/interviews/transcripts as factual evidence; licensed access does not
grant redistribution rights. New claims remain draft and source located. Known
gaps may remain unresolved after a documented search; the issue is complete only
if its stated deliverable permits that outcome.

## Initial backlog index

The issue links below are a dated seed inventory. Linear status and descriptions
are authoritative; do not maintain completion state in this table.

| Project | Issue | Outcome |
| --- | --- | --- |
| visualize-sh-webapp | [WOR-5](https://linear.app/workspace-visualize-sh/issue/WOR-5/codify-linear-routing-documentary-source-policy-and-lunasol-delegation) | Codify Linear routing, documentary source policy, and Luna/Sol delegation |
| visualize-sh-webapp | [WOR-6](https://linear.app/workspace-visualize-sh/issue/WOR-6/enforce-source-eligibility-and-reuse-provenance-in-the-evidence) | Enforce source eligibility and reuse provenance in the evidence pipeline |
| visualize-sh-webapp | [WOR-7](https://linear.app/workspace-visualize-sh/issue/WOR-7/verify-remaining-historical-device-identity-material-and-regulatory) | Verify remaining historical device identity, material, and regulatory gaps |
| visualize-sh-webapp | [WOR-8](https://linear.app/workspace-visualize-sh/issue/WOR-8/reconcile-missing-trial-identities-denominators-and-current-registry) | Reconcile missing trial identities, denominators, and current registry observations |
| visualize-sh-webapp | [WOR-9](https://linear.app/workspace-visualize-sh/issue/WOR-9/reconcile-current-tavr-labels-and-exact-size-comparison-measurements) | Reconcile current TAVR labels and exact-size comparison measurements |
| visualize-sh-webapp | [WOR-10](https://linear.app/workspace-visualize-sh/issue/WOR-10/complete-curator-review-of-draft-catalog-claims-and-held-news) | Complete curator review of draft catalog claims and held news |
| visualize-sh-webapp | [WOR-11](https://linear.app/workspace-visualize-sh/issue/WOR-11/review-unresolved-generation-and-clinical-outcome-comparison-mappings) | Review unresolved generation and clinical-outcome comparison mappings |
| visualize-sh-webapp | [WOR-12](https://linear.app/workspace-visualize-sh/issue/WOR-12/audit-public-evidence-figures-for-reuse-rights-attribution-and-exact) | Audit public evidence figures for reuse rights, attribution, and exact version provenance |
| visualize-sh-webapp | [WOR-13](https://linear.app/workspace-visualize-sh/issue/WOR-13/maintain-citation-identity-and-a-bounded-source-change-review-queue) | Maintain citation identity and a bounded source-change review queue |
| visualize-sh-newsletter | [WOR-14](https://linear.app/workspace-visualize-sh/issue/WOR-14/verify-the-recurring-aggregated-digest-draft-and-review-handoff) | Verify the recurring aggregated digest draft and review handoff |
| visualize-sh-newsletter | [WOR-15](https://linear.app/workspace-visualize-sh/issue/WOR-15/verify-zoho-signup-consent-sender-authentication-and-tracking) | Verify Zoho signup, consent, sender authentication, and tracking configuration |
| visualize-sh-newsletter | [WOR-16](https://linear.app/workspace-visualize-sh/issue/WOR-16/verify-public-digest-and-signup-urls-with-the-exact-content-delivery) | Verify public digest and signup URLs with the exact-content delivery check |
| visualize-sh-newsletter | [WOR-17](https://linear.app/workspace-visualize-sh/issue/WOR-17/complete-the-first-approved-aggregated-digest-delivery-cycle) | Complete the first approved aggregated digest delivery cycle |
| visualize-sh-newsletter | [WOR-18](https://linear.app/workspace-visualize-sh/issue/WOR-18/document-recurring-issue-cadence-archive-reconciliation-and-duplicate) | Document recurring issue cadence, archive reconciliation, and duplicate-send recovery |
| visualize-sh-editorials | [WOR-19](https://linear.app/workspace-visualize-sh/issue/WOR-19/define-the-author-led-specialty-article-and-source-to-claim-review) | Define the author-led specialty article and source-to-claim review workflow |
| visualize-sh-editorials | [WOR-20](https://linear.app/workspace-visualize-sh/issue/WOR-20/research-and-draft-the-authored-laaolaac-device-history-article) | Research and draft the authored LAAO/LAAC device history article |
| visualize-sh-editorials | [WOR-21](https://linear.app/workspace-visualize-sh/issue/WOR-21/develop-the-sapien-design-change-versus-indication-expansion-article) | Develop the SAPIEN design-change versus indication-expansion article |
| visualize-sh-editorials | [WOR-22](https://linear.app/workspace-visualize-sh/issue/WOR-22/develop-the-feops-predict-laa-simulation-evidence-article) | Develop the FEops PREDICT-LAA simulation-evidence article |
| visualize-sh-editorials | [WOR-23](https://linear.app/workspace-visualize-sh/issue/WOR-23/define-the-specialty-article-publication-and-newsletter-link-handoff) | Define the specialty article publication and newsletter-link handoff |

Shared Linear reference: [VISUALIZE-SH work organization and source policy](https://linear.app/workspace-visualize-sh/document/visualize-sh-work-organization-and-source-policy-5232e09368ad).

## Unfiled work when Linear is unavailable

Append a dated entry with proposed project, outcome, evidence/paths, acceptance
criteria, and dependency IDs. Replace it with the confirmed Linear link after
filing.

- **2026-11-27, visualize-sh-webapp (`P-WOR-1`), Feature, `Area: News`, Medium:
  add a News Archive page linked from News.** Owner request. When published News
  exceeds 300 items, older items move to a separate News Archive page instead of
  being dropped. Paths: `src/data/news-archive.ts`, `scripts/build-data.ts`,
  `src/components/intelligence/NewsWorkspace.tsx`, `src/App.tsx`,
  `src/data/workspace-state.ts`. Acceptance: `data/news.yaml` and
  `public/graph.json` keep every published item, so Atlas panels, topics, search
  and bibliographies still see archived News; News shows the newest 300 and links
  to the archive when it is non-empty; the archive keeps the News filters, links
  back, and round-trips through `?mode=news&newsView=archive`;
  `npm run validate:local` and `VITE_BASE=/ npm run build` pass. The private
  engine's merge reports moved IDs instead of dropping them (`P-WOR-4`, same
  outcome). Branch `codex/wor-pending-news-archive`; rename with the issue
  number once filed. Linear did not expose team `WOR` from the connected
  workspace on 2026-11-27.
- **2026-11-27, visualize-sh-webapp (`P-WOR-1`), Data, `Area: News`, Medium:
  publish reviewed November 20–26 News, Atlas and Data records.** Owner request.
  Adds 19 News items (the 19 oldest move to the News Archive), one therapy and 17
  clinical study entries plus one study status update in Atlas, and 12 Data
  catalog fragments (nine new device or study-cohort versions, specification
  values for Cardiovalve, LuX-Valve Plus, SATURN and Cephea). Paths:
  `data/news.yaml`, `data/therapies.yaml`, `data/trials.yaml`,
  `data/intelligence/catalog/*-2025.yaml`, `data/intelligence/catalog/*-2026.yaml`,
  `data/illustrations/device-schematics.json`. Acceptance: every record cites an
  eligible documentary source with a locator and scope; new versions use
  placeholders until exact-source artwork is available; `npm run validate:local`
  and `VITE_BASE=/ npm run build` pass. Depends on the News Archive entry above.
  Branch `codex/wor-pending-london-valves-nov-20-26`; rename with the issue number
  once filed. Linear did not expose team `WOR` from the connected workspace on
  2026-11-27.
- **2026-11-28, visualize-sh-webapp (`P-WOR-1`), Data, Medium: add sketch sets for
  the nine Data versions published on 2026-11-27.** Owner request. Adds
  original oblique, front and top SVGs for Cephea (EFS
  versions), SATURN TA and TS, LuX-Valve Plus, DurAVR (small), the Myval series,
  and the Navitor, Evolut FX and SAPIEN 3 study arms; pooled arms show each member
  side by side. Paths: `public/evidence/schematics/ver-*-{orthographic,front,top}.svg`,
  `data/illustrations/device-schematics.json`,
  `data/illustrations/device-thumbnail-index.json`,
  `scripts/device-illustrations.test.ts`, `data/illustrations/README.md`.
  Acceptance: each set cites documentary sources with locators and states its
  configuration and limits; registry SVG and drawing digests match the files;
  `npm run validate:local` and `VITE_BASE=/ npm run build` pass. Depends on the
  November 20–26 entry above. Branch `codex/wor-pending-new-data-sketches`;
  rename with the issue number once filed. Linear did not expose team `WOR` from
  the connected workspace on 2026-11-28.
- **2026-11-29, visualize-sh-webapp (`P-WOR-1`), Atlas and Data, Medium: update
  OMEGA LAA records and add Append Medical.** Owner request. Makes the OMEGA
  occluder, family, company and study records precise (2024 recall reason and
  scope; no unsupported "historical" label), adds 2021 first-in-human evidence and
  six spec values to the OMEGA Data version, and adds Append Medical, the Append
  System and its two early feasibility studies. Paths: `data/therapies.yaml`,
  `data/companies.yaml`, `data/trials.yaml`,
  `data/intelligence/catalog/laao-spectrum.yaml`,
  `data/intelligence/catalog/omega-first-in-human-2021.yaml`. Acceptance: every
  value cites an eligible documentary source with a locator and stated scope;
  unknowns stay explicit; `npm run validate:local` and `VITE_BASE=/ npm run build`
  pass. Branch `codex/wor-pending-omega-append-laa`; rename with the issue number
  once filed. Linear did not expose team `WOR` from the connected workspace on
  2026-11-29.
- **2026-12-02, visualize-sh-webapp (`P-WOR-1`), News, Atlas and Data, Medium:
  publish November 27 to December 1 News, the LuX-Valve and Myval nodes and Data
  cards, and sketch sets for 37 Data versions.** Owner request. Adds nine News
  items; device nodes for the first-generation LuX-Valve, Myval and Myval Octacor;
  six study nodes (TRAVEL, COMPARE-TAVI 1, Myval Global, START-YOUNG, the Laminar
  pivotal IDE and the WATCHMAN FLX Pro European registry); two Data fragments with
  three new versions; and original oblique, front and top SVGs for those three
  versions and 34 versions that had no illustration. Corrects the Laminar device
  entry's pivotal-trial registry status (active, not recruiting). Paths: `data/news.yaml`,
  `data/therapies.yaml`, `data/trials.yaml`,
  `data/intelligence/catalog/lux-valve-first-generation-2026.yaml`,
  `data/intelligence/catalog/myval-thv-and-octacor-2026.yaml`,
  `data/intelligence/catalog/landmark-myval-one-year-2025.yaml` (Myval family
  links), `public/evidence/schematics/ver-*-{orthographic,front,top}.svg`,
  `data/illustrations/device-schematics.json`,
  `data/illustrations/device-thumbnail-index.json`,
  `scripts/device-illustrations.test.ts`, `data/illustrations/README.md`.
  Acceptance: every value cites an eligible documentary source with a locator and
  stated scope; unknowns stay explicit; each sketch set states its configuration,
  limits and sources; registry SVG and drawing digests match the files;
  `npm run validate:local` and `VITE_BASE=/ npm run build` pass. Branch
  `codex/wor-pending-news-nov27-dec1-devices-sketches`; rename with the issue
  number once filed. Linear did not expose team `WOR` from the connected workspace
  on 2026-12-02.
- **2026-12-02, visualize-sh-webapp (`P-WOR-1`), Atlas, Low: let a family
  profile card open on a chosen version.** Owner request. A family card pictured
  its first illustrated version in ID order, so three cards changed to a poor
  default when more versions gained sketches. Adds an optional authored map from
  family ID to the version the card opens on, with the first-illustrated rule as
  the fallback; sets ACURATE to ACURATE neo2, Trilogy to Trilogy and Myval to the
  LANDMARK series sketch. No factual record changes. Paths:
  `data/illustrations/family-default-versions.json`,
  `src/data/device-illustrations.ts`,
  `src/components/intelligence/ProfileCatalog.tsx`,
  `scripts/device-illustrations.test.ts`, `scripts/therapy-snapshots.test.ts`,
  `data/illustrations/README.md`. Acceptance: each entry names an illustrated
  device version of the same family and a test fails otherwise; the three cards
  open on the chosen versions; families without an entry are unchanged;
  `npm run validate:local` and `VITE_BASE=/ npm run build` pass. Branch
  `codex/wor-pending-family-card-default-version`; rename with the issue number
  once filed. Linear did not expose team `WOR` from the connected workspace on
  2026-12-02.
- **2026-12-24, visualize-sh-webapp (`P-WOR-1`), software, Medium: add an unlisted
  test page for 3D device models.** Owner request. Adds static files at `/try-3d/`
  that compare a movable model with pictures and a clip for a generic aortic valve
  frame and a generic mitral clip. Paths: `public/try-3d/`, `docs/TRY-3D.md`,
  `public/privacy.html`, `PRIVACY.md`. Acceptance: no page links to it; it is marked
  noindex; it makes no request beyond this site and Google Fonts; a full run through
  the built site ends with a result to copy; `npm run validate:local` and
  `VITE_BASE=/ npm run build` pass. Branch `clara/project-thread-femgbx`. Linear did
  not expose team `WOR` from the connected workspace on 2026-12-24.
- **2026-12-26, visualize-sh-webapp (`P-WOR-1`), Atlas, High: draw the Atlas
  progressively and show an entry's connections on demand.** Owner request. The
  Atlas froze for seconds after the catalog grew to about 3,500 entries. Replaces
  the graph library with a small canvas engine: every entry is on the map, a click
  brings in exactly the recorded connections, dragging moves one entry only, and a
  small index loads before the full records. No factual record changes.
  Paths: `src/atlas/`, `src/components/AtlasMap.tsx`,
  `src/components/AtlasContents.tsx`, `src/App.tsx`, `src/data/atlas-index.ts`,
  `scripts/build-data.ts`, `public/atlas-index.json`. Acceptance: the first
  condition is drawn within 10 seconds on a slow computer in both layouts; a focus
  shows every recorded connection and no other entry; dragging leaves all other
  entries in place; `npm run validate:local` and `VITE_BASE=/ npm run build` pass.
  Branch `clara/project-thread-i0241i`. Linear did not expose team `WOR` from the
  connected workspace on 2026-12-26.
- **2026-12-26, visualize-sh-webapp (`P-WOR-1`), Data, Medium: draw the Data view at
  least twice as fast.** Owner request. All 1,135 rows were built before anything
  appeared. Builds the first rows at once and the rest progressively, indexes record
  lookups, and shows the tables before the full graph records arrive. No change to
  the tables or records. Paths: `src/components/intelligence/`, `src/data/`,
  `src/App.tsx`. Acceptance: finished tables have the same markup as before;
  first rows and tab changes take at most half the time; `npm run validate:local`
  and `VITE_BASE=/ npm run build` pass. Branch `clara/project-thread-i0241i`. Linear
  did not expose team `WOR` from the connected workspace on 2026-12-26.
