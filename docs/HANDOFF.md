# Collaborator handoff

Start here when taking over this checkout. This is a static React/Vite site; no
application server or database is required. Use Node 20.19+ or 22.12+; Node 22 and
the lockfile are used in GitHub Actions.

Read [`../AGENTS.md`](../AGENTS.md), [`LINEAR_WORKFLOW.md`](LINEAR_WORKFLOW.md),
and [`SOURCE_CURATION_POLICY.md`](SOURCE_CURATION_POLICY.md) for contributor
rules. Track app/catalog work, recurring digest operations, and owner-authored
articles in their respective existing Linear projects; research and discovery
issues go to `visualize-sh-discovery-engine` (`P-WOR-4`). The source policy states
the acceptance criteria for published records; podcasts and interviews are not
factual evidence.

## First local run

```sh
npm ci
npm run dev
```

`predev` validates and rebuilds both public JSON payloads. Vite serves the site at
`http://localhost:5173`. For a complete local gate, run `npm run validate:local`
and `VITE_BASE=/ npm run build`. The former checks both TypeScript projects, all
script tests, data compilation, the repository content scan, and a no-network
newsletter preflight. The latter checks the production bundle at the custom
domain root. `npm run build` without `VITE_BASE=/` targets the GitHub Pages project
path `/visualize-sh/`.

Before editing, run `git status --short`. This handoff was prepared in a checkout
with substantial uncommitted feature work, including new files; do not assume
`main` or the deployed site contains it. Do not commit generated or authored work
on someone else's behalf without reviewing the diff.

## Where changes belong

| Need | Source to edit | Check and generated result |
| --- | --- | --- |
| Broad entity, graph relationship, or news | `data/{conditions,therapies,companies,trials,news}.yaml` | `npm run build:graph` → `public/graph.json`; rules in `schema/DATA_DICTIONARY.md` |
| Source-scoped procedure use, target, or corporate relationship | `data/relationships.yaml` | Same graph build; independent edge review state, provenance, and typed endpoints in `schema/relationship.schema.json` / `scripts/graph-relationships.ts` |
| Exact product version, claim, trial result, or dated event | `data/intelligence/pilot.yaml` | `npm run build:intelligence` → `public/intelligence.json`; schema and semantic validator in `scripts/intelligence/validation.ts` |
| Exact-size comparison observation | `data/intelligence/comparative-pilot.yaml` | Same intelligence build; comparison rules in `docs/COMPARATIVE_DATA_MODEL.md` |
| Device/drug class or standard attribute | `data/intelligence/taxonomy.yaml` | Same intelligence build; Data spec-table columns |
| Product specs, FDA decisions for a class | `data/intelligence/catalog/<class>.yaml` | Same intelligence build; format in `data/intelligence/catalog/README.md` |
| Consolidated references and exact citation metadata | `data/intelligence/catalog/references-*.yaml`, `data/intelligence/citations.yaml` | Same intelligence build; direct patent connections required; methodology in `docs/REFERENCE_BIBLIOGRAPHY.md` |
| Locally hosted authored article | Editorial registry/reader HTML, a News Insights dated route, or another generated `editorials/`, `insights/`, or `articles/` route | Renderers retain article HTML as `content.html` and use the shared app shell at the route; News Insights review copies include drafts; see `data/editorials/README.md` and `docs/NEWS_INSIGHTS_WORKFLOW.md` |
| Local flagship preview selection | `data/editorial-issues.yaml` | `npm run newsletter:local` → `public/previews/newsletter/` |
| Manual News Insights draft | `prompts/news-insights.md`, `data/news-insights/<date>.yaml` | `npm run news-insights:prepare` / `news-insights:render` → ignored `artifacts/news-insights/`; [workflow](NEWS_INSIGHTS_WORKFLOW.md) |
| Weekly public/email digest | `data/news.yaml` | `npm run newsletter:render -- --date YYYY-MM-DD` → `public/digests/` |
| Shareable UI filter or selection | `src/data/workspace-state.ts`, then `src/App.tsx` | `scripts/workspace-state.test.ts` and browser back/forward checks |

The YAML is authoritative; generated JSON and HTML are committed for static
hosting. Regenerate and review generated diffs after changing source data. The
graph is a broad navigation crosswalk; `intelligence.json` contains source-located,
version-specific evidence. A graph therapy node is not itself an exact device
version or an evidence claim. Draft evidence can appear in local views with its
review state, but must not be treated as clinically approved.

`src/App.tsx` coordinates modes and shared URL state. Locally hosted authored articles use the same app header and theme controls, with the article body underneath; article HTML is isolated in `content.html` and follows the app's resolved theme. Keep article reader columns at the shared 780px maximum width, and size the iframe to at least the visible workspace height so the themed surface continues to the viewport bottom while longer content can extend it. External news links remain external. Add new generated article routes under `editorials/`, `insights/`, or `articles/` for the postbuild wrapper to apply this shell automatically. `src/components/intelligence/`
renders News, Atlas, and Data. `src/data/comparison.ts` builds the comparison
matrix and exports; `src/atlas/` handles the Atlas map. Change schema and
validation together when adding a field, then update the corresponding TS types.

Islands shows every entry around one condition: its first recorded one, or for a
company the condition with most of its products. Timeline stacks entries by year,
with undated ones in a **No date** column. Selecting an entry brings in exactly
its recorded connections, whichever island they sit on; the trail, Esc, the
browser's Back button or empty space lead back. Any entry can be dragged while
everything else stays still, and the round arrow puts moved entries back. **Fit to
screen** shows everything. See `src/atlas/` for these presentation rules.

## Review and publishing boundaries

- Research does not run in this repository. Factual changes arrive as reviewed
  export bundles from the owner's private research engine, checked out on the
  owner machine at `discovery-engine/` (ignored by this repository's Git; its
  `AGENTS.md` and `docs/RUNBOOK.md` govern research requests, and elsewhere you
  stop and ask the owner). Its `export-apply` step writes the approved records
  into this checkout uncommitted and refuses a dirty tree. Review the public diff
  and regenerated JSON, run the gates above, then commit and open the PR. An
  export carries review states; it does not approve publication or a send.
- `npm run newsletter:review -- --date YYYY-MM-DD` validates changes and renders
  draft browser/email previews under ignored `artifacts/newsletter-review/`.
  New news remains `reviewStatus: draft` until a curator approves it.
- `npm run newsletter:local -- --dry-run` checks optional public URLs
  without writing files or contacting Zoho. The flagship previews are marked
  draft and live outside the sendable `public/digests/` tree.
- The GitHub research and delivery workflows have been removed. After local
  approval, render and publish the final issue; run
  `npm run newsletter:delivery:check -- --date YYYY-MM-DD` to compare the
  deployed HTML with the local file before a manual Zoho import and test send.
  See `docs/LOCAL_NEWSLETTER_WORKFLOW.md` for the full sequence.
- This checkout cannot verify GitHub rulesets, Zoho account settings, consent,
  sender authentication, or any successful production send. The outstanding
  account and domain setup is in `docs/ZOHO_CAMPAIGNS_SETUP.md`; the code review
  boundary and residual risks are in `docs/SECURITY_REVIEW.md`.

Keep credentials, subscriber data, private source watchlists, downloaded evidence,
and validation logs out of Git. The corresponding local `artifacts/` directory
is ignored. Before merging a weekly issue, review each source and draft entity,
the generated HTML, and the exact diff. Before retrying a failed send, inspect
Zoho for an already created or delivered campaign.

## Documentation map

- `README.md`: product overview and common commands.
- `docs/ARCHITECTURE.md`: runtime, data, and review ownership.
- `schema/DATA_DICTIONARY.md`: graph/news authoring contract.
- `docs/EVIDENCE_PIPELINE.md` and `docs/COMPARATIVE_DATA_MODEL.md`: evidence
  compilation, provenance, and configuration-level data rules.
- `docs/NEWSLETTER_LOCAL_READINESS.md`: draft preview and preflight behavior.
- `docs/NEWS_INSIGHTS_WORKFLOW.md` and `prompts/news-insights.md`: manual
  run-to-run analytical editions, flexible intervals, multi-model review, and
  local article/template/News badge previews. No automatic schedule.
- `docs/LOCAL_NEWSLETTER_WORKFLOW.md`, `docs/ZOHO_CAMPAIGNS_SETUP.md`, and
  `docs/SECURITY_REVIEW.md`: local weekly operations and rollout gates.
- `docs/LOCAL_IMPLEMENTATION_STATUS.md`: dated implementation and verification
  record. `docs/DEVICE_COMPARISON_PLAN.md` and
  `docs/VISUALIZE_SH_NEWS_ATLAS_DATA_PLAN.md` are design history; check the code and
  status record for what is implemented now.
