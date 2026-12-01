# ORIENT-COMPLETION-02 — resume point

Branch `orient/completion-02` (from `56b9c857`). No merge to main, no deploy, no production publish. Mizan weights untouched; no constraint relaxed;
no engineering/structural approval is claimed anywhere.

## Done (with the evidence that backs each line)
| # | Track | Where | Evidence |
|---|---|---|---|
| 1 | Independent output parity (walls, openings, stairs, fixtures incl. WC, rooms; DXF text, SVG text, rendered scene) | `dist/draw/output-elements.mjs`, `output-parity.mjs` | `tests/output-elements-parity.test.mjs`, `tests/orient-defects-closed.test.mjs`, `docs/orient-completion-evidence/parity-*.json` |
| 2 | Matched 30-case comparison, generation separated from quality | `scripts/lib/case-compare.mjs`, `scripts/orient-case-compare.mjs` | `docs/orient-completion-evidence/case-compare-32dc70c-vs-56b9c85.json` |
| 3 | Cancellation, deadline, perf lab, capture timing | `dist/design-client.mjs`, `scripts/lib/perf-stats.mjs`, `scripts/orient-perf-lab.mjs`, `dist/view3d-capture.mjs` | `tests/design-client-cancel.test.mjs`, `tests/orient-perf-stats.test.mjs`, `perf-lab-sample-3runs.json` |
| 4 | Studio replay on the real geometry session | `scripts/lib/geometry-replay.mjs`, `scripts/studio-replay-browser.mjs` | `tests/studio-geometry-replay.test.mjs`, `tests/studio-replay-browser.test.mjs`, `studio-replay-browser-3-profiles.json` |
| 5 | Narrow-land policy: search, diagnose, isolated options, approval-bound relaxation | `dist/narrow-search.mjs`, `dist/home-flow.mjs`, `dist/home.mjs` | `tests/narrow-approval.test.mjs` |
| 6 | The nine Completion defects, closed natively | see `tests/orient-defects-closed.test.mjs` (one test per defect) | same |

## Facts that matter
- The nine narrow cases (`n10x22-f1-b2`, `n10x22-f2-b3`, `n12.5x25-f1-b3`, `n12.5x25-f2-b4m`, `n12.5x30-f2-b4m`, `x10x22-f1-b5mj`, `x12.5x25-f1-b6j`, `x12.5x25-f2-b6mdj`, `x15x25-f1-b6jmp`)
  produce no design under any engine, any hall level 0..5, any Aziz shape (L/U/courtyard) and 24 seeds. The search is NOT a proof of impossibility.
- Hall level 5 gives a 2-floor design for the two `b4m` cases, but its measured upper hall is 1:5.12 against the 1:5 cap, so the owner-approved fallback gate rejects it.
  Nothing beyond the owner's 1:5 cap was tried.
- Real export inconsistencies found and kept visible: SVG walls w1,w2,w12,w13,w24 and opening o22 on `flow-court-doc`; the rendered WC footprint sits up to 1.9 cm short of the plan tank.
- WC fixtures had no id in CAD/SVG (symbol without outline) and were invisible to parity; now tagged and checked.
- `scripts/geometry-editor-browser.mjs` is unreferenced and has drifted (needs target re-selection after redo, and `/api/site/notice`); not used as evidence.

## Open
- 7: the 25 failing + 4 TODO of the baseline run (see `docs/orient-completion-evidence/failing-classification.md` when written).
- 8: 22-item matrix with evidence files, full recursive run, build, browser, lab on the final commit, final review.
- Not measured: real-GPU capture time, WebKit/Safari, worker round trip in a browser.

## Final state (code commit b8cdd8c4)
- Task 7 and 8 done; evidence in `docs/orient-completion-evidence/` (`failing-classification.md`, `matrix-items.json`, `matrix-result.json`, `final-run/`).
- Full run 1 (9b78bfc9): 2334 tests, 2332 pass, 1 fail (my own stale test, fixed), 1 TODO (D1), browser 47/47, 0 skipped, build ok.
- Full run 2 (b8cdd8c4): 2334 tests, 2330 pass, 3 fail, 1 TODO. The 3 failures (narrow-approval level-5, narrow-fallback n12.5x25-f2-b3w, mobile-ui walk panel) pass when run alone; they are load-sensitive under 4-way concurrency on 2 cores (wall-clock search budgets). No run is acceptance-eligible: D1 stays TODO and run 2 has failures.
- Not claimed: acceptance, engineering/structural approval, WebKit, real GPU. No merge to main, no deploy, no publish.
