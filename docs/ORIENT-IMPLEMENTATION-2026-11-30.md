# ALMIZAN Orient — implementation checkpoint

This is an incremental development checkpoint, not product acceptance or a claim
that V0.3/V0.4 and the 22-item programme are complete.

## Verified source

The GitHub development branch resolved to
`c1bfb57dc3e31cfcb9a3344590e3772ccd775d01` before changes. The initial local
checkout was `d32121e`; it was clean and was not used as the development base.
The development and baseline refs were fetched without changing the baseline.

## Reviewed work retained

- Claude `4c0fd762`: the mobile tutorial drag adjustment was already present.
  Only its ambient journey-text correction was transferred.
- Claude `4e32ed70`: transferred the JavaScript start-button correction.
- The collinear inset/junction repair already exists in `8f1d551`.
  `tests/aziz-inset-regression.test.mjs` passes for both recorded narrow cases.
  This does not establish that their complete requested programmes fit.
- Native studio context menus, undo history, room locks, wall/window refinement,
  geometry models and score engines exist. Orient's standalone rectangular
  proxy and StudioSession must not replace them.

## Changes in this checkpoint

- Spatial refinement calls V0.2 regression detection on native critic evidence.
  Gains cannot conceal a lost passing check, a worsening measured axis, a
  removed mandatory finding, or loss of measurement of a failed mandatory check.
  Unknown axes cannot approve a refinement.
- Refinement observations travel through `home-flow`, the native generator and
  `design-session`; search history is saved by the existing session storage.
  Exact canonical land/program contexts isolate histories. Repeated before/after
  geometry pairs do not count as independent observations. History is bounded to
  256 records and unknown outcomes remain unknown. Estimates only order attempts;
  they never override an acceptance gate. Statistical calibration is unfinished.
- Native manual refinement now checks room locks while evaluating candidates.
  Applying a result requires an unchanged source document, requirements, land
  and lock snapshot, followed by fresh native geometry, score, lock, pattern and
  engineering checks. The original design remains in the project history.

## Completed focused validation

- Orient independent algorithms: 60 tests pass with isolation disabled so the
  individual tests are counted (default isolation reported only two files).
- Native memory/session/generation integration: 23 tests pass, no skips.
- Combined V0.2, regression and saved-history checks: 12 pass, no skips.
- Native apply gate and UI contract: 2 pass, including stale requirements and
  a substituted proposal that must fail fresh engineering validation.
- Desktop/mobile tutorial and ambient contrast: 8 tests pass, no skips, with
  `CHROMIUM_PATH=/usr/bin/chromium MIZAN_REQUIRE_BROWSER_TESTS=1`.
- Narrow clear-boundary regression: passes for both fixtures.
- Production build passes; nothing has been deployed.

Full-suite and delivery-lab runs are tracked separately; partial output and
skipped browser tests are not a successful full-suite result. Verification logs
are in `/workspace/verification` in the development environment.
The default suite was stopped to avoid duplicating the recursive run. The
recursive run began before browser setup was complete and includes browser skips;
it cannot certify final browser acceptance. Observed failures include old tests
expecting automatic reductions of explicitly requested room counts. They have
not been rewritten to conceal the conflict with the owner's current instruction.

## Remaining acceptance work

V0.3 polygon operations and V0.4 repair orchestration, independently extracted
CAD/2D/3D parity, measured luxury calibration, verified vertical clearances,
full journey/UI/device validation, and the complete 22-item acceptance matrix
remain open. Existing narrow-land and FIT_IMPOSSIBLE failures require native
capability work and matched baseline comparisons. No client requirement or
engineering gate was relaxed, and no Mizan Score weight was changed.

## Independent Claude review scope

Review changes from `c1bfb57` on `dev/architectural-excellence-v1`. Reproduce
the focused tests above and the full recursive suite. Examine unknown-evidence
handling, history context boundaries/deduplication, native lock protection and
stale-result rejection. Do not infer product completion from the standalone kit
tests or from this checkpoint. No main/deploy merge or production publication
is authorized by this review preparation.
