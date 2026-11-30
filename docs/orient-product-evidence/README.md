# Orient native product evidence

Source baseline: `32dc70c`. Stable comprehensive run: `46c46d0`.
Subsequent isolated navigation fix: `00933d5`.

These are actual native outputs and screenshots, not a replacement demo site.
They cover different explicitly named scenarios; they are not all one project.

- `upper-L2-before-after.png`: 15.5×30 m four-bedroom upper floor, Mizan 61→69.
  Native JSON/per-floor SVGs are in `../orient-engineering/evidence/`.
- `studio-mobile-merge.png`, `studio-mobile-split-preview.png`: native editing,
  preview/commit/undo and a genuine split proposal on the controlled studio fixture.
- `home-mobile.png`: Orient identity applied to the existing home/client flow.
- `architectural-comparison-mobile.png`: measured comparisons from native documents,
  with incomplete evidence disclosed; no new composite Mizan/luxury weights.
- `native-3d-day.png`, `native-3d-night.png`: the native renderer on the original
  flow-court fixture, using its actual geometry; not the upper-L comparison plan.
- `local-project-book.html`, `project-book-cover.png`: downloaded from the native
  client flow against the original Worker with isolated local D1. Synthetic test
  project only, no production customer. Receipt links point to the local test server.
  The book is a preliminary output, not engineering approval. It has no embedded
  PNG snapshot in this run: optional capture did not finish before continuation.
- `local-e2e-journey.json`: actual land/interview/generation/review/exterior/3D/output
  events, API status codes, reservation and download. Five mandatory unknowns were
  explicitly acknowledged; none was converted into an engineering pass.
- `full-suite-summary.json` and `full-suite-manifest.json`: stable source/test hashes.
  Full run: 2,268 tests, 2,240 pass, 24 fail, four TODO, zero skipped/cancelled.
  Acceptance is false. Unpack `tests-node.tap.gz` and `tests-browser.tap.gz` for all
  exact failures and test output. Expectations were not rewritten to conceal them.
- `navigation-focused-tests.log`: 21 passing capture/lifecycle/delivery checks at the
  small navigation fix, separate from the full-suite source revision above.

The fix reduced the observed default output transition from a >120-second timeout
at the earlier revision to 38,852 ms on software graphics. Its 8-second deadline
bounds asynchronous optional capture, not synchronous GPU work or all UI latency.
Default facade startup, slow-graphics performance and complete wall/opening/vertical
CAD/2D/3D parity still require work. No deployment or production publication occurred.

`artifact-hashes.json` records hashes of the included artifacts. The underlying
30-case laboratory and complete 22-item acceptance remain open; see the resume file.

## Reproduce the genuine local flow

Use a fresh isolated D1 directory for the synthetic test client. No API mocks,
production database or provider secrets are used. Build the original application,
then in one terminal run from the repository root:

```sh
npm run build
export ORIENT_E2E_OUT="$(mktemp -d /tmp/almizan-orient-e2e.XXXXXX)"
npx --yes wrangler@4.169.1 d1 execute almizan-orient-e2e-fix --local \
  --config docs/orient-product-evidence/local-worker.toml \
  --persist-to "$ORIENT_E2E_OUT/state" --file db/delivery-registry.sql
npx --yes wrangler@4.169.1 dev --local --ip 127.0.0.1 --port 8788 \
  --config docs/orient-product-evidence/local-worker.toml \
  --persist-to "$ORIENT_E2E_OUT/state"
```

In another terminal, set `ORIENT_E2E_OUT` to the same directory and run:

```sh
ORIENT_E2E_BASE=http://127.0.0.1:8788 timeout 600s \
  node docs/orient-product-evidence/native-client-flow.mjs
```

The saved harness clicks actual UI choices and gates. A failure is recorded in
`journey.json`; it must not be labelled a complete flow. It deliberately stops
for mandatory native violations and does not invent answers to new questions.
