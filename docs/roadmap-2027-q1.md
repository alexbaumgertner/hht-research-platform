# Roadmap 2027 Q1 — Release 2027.1 (high-level)

_Written 2026-12-20. Scope: 2027-01-05 → 2027-03-31. Planning document only — no code changes._
_Detailed owner plan (in Russian): [release-2027.1-plan.md](release-2027.1-plan.md). Specs and ADRs derived from it are written in English, per the Constitution._

## 1. The release in one paragraph

Release 2027.1 turns the publication feed into three linked patient-facing products that read from one
knowledge base (publications & trials → claims → drugs & manifestations):

1. **Digest** — the weekly issue gets sections: top of the week, drugs & trials events, by manifestation,
   changes to treatment pages.
2. **Research & drug tracker** — a page per drug with a single stage scale (preclinical → phase 1–3 →
   submitted → approved → off-label use), linked trials, publications and an event timeline.
3. **Treatment landscape by manifestation** — curator-written, source-linked "current state of treatment"
   pages (epistaxis, GI bleeding, iron deficiency & anemia, pulmonary AVM, hepatic VM, cerebral/spinal VM).
   AI drafts suggestions; only curator-verified claims are public.

## 2. Success criteria (2027-03-31, falsifiable)

1. 6 treatment pages live in ru + en; every claim links to ≥ 1 source (PMID / DOI / NCT / guideline).
2. ≥ 8 drugs in the tracker with a stage; a trial status change reaches the next issue with no manual step.
3. The Cure HHT physician contact has reviewed ≥ 2 treatment pages in writing.
4. ≥ 30% of confirmed subscribers open at least one manifestation or drug page.

## 3. Stages

| Stage | Window   | Specs / work                                                                     | Reader-visible outcome                                |
| ----- | -------- | -------------------------------------------------------------------------------- | ----------------------------------------------------- |
| A     | Jan 2027 | 008 `clinical-trials` (finish), 015 `study-design`, 016 `manifestations`         | "Recruiting now", trial details, manifestation filter |
| B     | Feb 2027 | 017 `drug-tracker`, 018 `research-events`, 019 `evidence-claims`; start curation | Drug pages, status-change entries in issues           |
| C     | Mar 2027 | 020 `treatment-pages`; curation; physician review                                | Treatment landscape pages                             |

Budget: ~37 evenings (3/week). Release valve: ship 020 with 3 pages (epistaxis, anemia, pulmonary AVM).

## 4. Spec queue

| #   | Slug                           | Depends on    | Est. (ev) |
| --- | ------------------------------ | ------------- | --------- |
| 008 | `clinical-trials`              | —             | 5         |
| 015 | `study-design` (reduced 007)   | —             | 2         |
| 016 | `manifestations` (absorbs 010) | —             | 3         |
| 017 | `drug-tracker`                 | 008, 016      | 4         |
| 018 | `research-events`              | 008, 017      | 3         |
| 019 | `evidence-claims`              | 015, 016      | 5         |
| 020 | `treatment-pages`              | 017, 018, 019 | 5         |
| —   | Curation (6 pages, 8–10 drugs) | 017, 019      | 8         |
| —   | Physician review               | 020           | 2         |

## 5. Before Stage A starts

- [ ] ADR: treatment landscape & evidence model (revisits Q4 "not doing: physician product") + Constitution II check.
- [ ] Specs 015–020 drafted from the plan (Claude Code prompt in the plan, last section).
- [ ] Planning board (GitHub Project #4) cleaned up; one card per spec, Stage A cards in "Next".
- [ ] Weekly Monday review: pick this week's HHT card(s) from the board.

## 6. Not in this release

Research-questions entity, multi-agent verification, RAG / chat bot, a second disease on rarediseasedigest.org,
Cochrane-grade systematic reviews, per-manifestation email subscriptions (health-adjacent data),
"is X OK with HHT" daily-life claims (candidate for the next release on the same Claims model),
MCP connector (becomes useful after Claims exist).
