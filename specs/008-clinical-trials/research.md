# Research: Clinical Trials and Treatments in Research

## R1: registry field paths (T001)

Checked on 2026-12-27 against the 119 studies that ClinicalTrials.gov API v2 returned for
"hereditary hemorrhagic telangiectasia". Every path in the plan's data model table is correct.

| Fact                              | Finding                                                        |
| --------------------------------- | -------------------------------------------------------------- |
| `hasResults`, `healthyVolunteers` | Always present, boolean                                        |
| Enrolment count                   | Number in 118 of 119                                           |
| Start date                        | 71 full dates, 48 month only, so dates are stored as text      |
| Phases                            | Absent in 49 studies, `NA` in 16; 12 combine two phases        |
| Interventions                     | Absent in 18 studies                                           |
| Per-site `status`                 | Only in 22 studies                                             |
| Criteria text                     | Longer than the 8,000-character cap in one study               |
| Open to join                      | 20 recruiting, 6 not yet recruiting, 2 enrolling by invitation |

Five responses are saved as test fixtures in `apps/worker/src/adapters/__fixtures__/clinicaltrials/`,
cut to the fields we read. Study contacts (names, e-mails, phones) are left out.

## R2: NCT ids cited by papers (T002)

`extractReferenceIds` only passes on the ids stored with a publication. The PubMed adapter does not
store NCT ids, so a paper is not linked to the trial it reports. The detail page shows a trial's own
NCT id as plain text. Linking papers and trials needs a change in the PubMed adapter; it is not part
of User Story 1.
