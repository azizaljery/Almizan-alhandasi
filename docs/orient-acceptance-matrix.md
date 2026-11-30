# Orient acceptance matrix — native product, 22 items

This ledger tracks acceptance, not the existence of files. Baseline reviewed:
`32dc70c`. Product tracks are being changed in parallel; none of the open rows
below becomes accepted until the final revision and its actual outputs are tested.

| # | Requirement | Existing native implementation and focused checks | Remaining acceptance evidence |
|---|---|---|---|
| 1 | Double click/context menus | `studio-context.mjs`, editor hit testing; `studio-context-actions.test.mjs` | Desktop, touch and keyboard commands on real selected geometry; before/after screenshots |
| 2 | Drag/dimensions | Native editor transactions; `studio-targeted-edit`, `studio-transaction`, `studio-operation-guards` | Resize/move/snap/lock scenarios at phone, tablet and desktop sizes; saved geometry verification |
| 3 | Studio organisation | `studio-experience.mjs/css`; `ui-compact-studio`, `mobile-ui` | Visual review of tool grouping, reachability, overflow and touch targets |
| 4 | Smart editing | `design-refine.mjs`, `design-lock-edit.mjs`; `design-refine`, `design-lock-impact` | Native polygon edits and measured impact, not Orient rectangular proxies; stale-save and full native review |
| 5 | Concepts | `aziz-spatial/search`, `concept-l`; `aziz-spatial`, `villa-shapes`, `villa-court` | Real L/U/courtyard/wing/nonregular alternatives across matched briefs and both floors |
| 6 | Distribution quality | Native room polygons, furnishing and circulation; `plan-quality`, `aziz-inset-regression`, `narrow-land` | Successful narrow/shallow plans with unchanged programme and gates; no blanket inference from target area |
| 7 | Saudi identity | `architect/saudi-quality.mjs`, measured door routes; `sharaa-v3/design-quality`, `spatial-relations` | Requested guest/family/service privacy scenarios on each selected alternative |
| 8 | Luxury | Existing spatial experience and architectural indicators; `design-insights`, `design-identity-quality` | Independently labelled good/bad geometry pairs, evidence coverage and calibration; Mizan weights unchanged |
| 9 | Critic/repair | `aziz-spatial/refine`, `design-refine`; `refinement-regression`, `spatial-refine-identity` | Cause-to-native-operation-to-remeasurement evidence and visible improved drawings, bounded worker cancellation |
| 10 | Diversity | Native geometry/macro signatures and preference ranking; `alternatives-no-repeat`, `design-distinct`, `facade-diversity` | Semantic topology/entrance/void/route/zone differences, not random IDs or a new palette |
| 11 | One geometry source | Native CAD plan, plan sheet, DXF, building model; `cad-mode-contract`, `spatial-drawing-identity`, `export-studio` | Independent extraction from emitted CAD/2D/3D, opening/floor/geometry mismatches detected by mutation |
| 12 | 3D massing | `draw/building-model.mjs`; `facade-massing`, `facade-floors`, `axis-c-3d` | Actual setbacks/voids/stair openings/double heights/roof geometry from the native document |
| 13 | 3D page | `view3d.mjs/html`; `viewer3d`, `mobile-ui`, `view-projection` | Renderer-backed modes and organised controls on all three device classes |
| 14 | Output quality | Native scene and material system; `3d-quality`, `architectural-materials`, `draw-fixtures3d` | Before/after interior/exterior captures, materials/light/shadows/furniture, performance measurements |
| 15 | Synchronisation | Native project/history/digest; `geometry-session`, `studio-stale-errors`, `restore-identity` | Edit-save-reload-rebuild-undo sequence verified in 2D, 3D and export |
| 16 | Visual identity | Existing brand and review themes | Orient tokens applied to original pages; actual desktop/tablet/phone visual comparisons |
| 17 | Design system | Existing responsive CSS/RTL; ambient and design contrast tests | AA contrast across ambient states, focus/touch targets, no overflow; include tablet |
| 18 | Copy | Native Arabic page and Sharaa copy; `shara-persona`, `shara-dialog` | Complete architectural copy review in the running journey; comprehensible failures and review states |
| 19 | Journey | `journey-nav`, land/brief/design/output session flow; `journey-nav`, `workflow`, `home-flow` | End-to-end navigation and session recovery from land to downloadable outputs |
| 20 | UX/device checks | Existing Playwright tests in studio/mobile/contrast suites | No browser skips; desktop + tablet + phone; actual gestures and persisted results |
| 21 | 30 cases | `tests/fixtures/qa-cases.json`, native delivery/spatial lab scripts | Matched baseline/candidate, all 30 plus holdouts/narrow/shallow cases, drawings and numeric review; known failures visible |
| 22 | Comprehensive checks | Default root tests plus seven `tests/sharaa-v3` files; build and browser checks | Recursive inventory, browser preflight, full run on stable final source, no concealed fails/skips/TODO, independent Claude review |

## Additional CONTROL-04 gates

- No FIT_IMPOSSIBLE/failed bounded search is an infeasibility proof. Distinguish
  target-area pressure, demonstrated geometric conflict, and unsupported search.
- Record cause, native operation, before/after geometry, measured axes, evidence,
  timing and acceptance/rejection. A changed score without changed geometry fails.
- Stair alignment alone does not verify headroom, landings or an opening.
- Preserve the existing Pareto mechanism; missing axes are not a valid win.
- Knowledge references need source, version, applicability and a licence basis.
- No baseline/main/deploy changes, production publication, changed Mizan weights,
  silently removed explicit requirements or lowered engineering gates.

## Runner and resumption

`scripts/orient-acceptance.mjs` inventories all nested test files by default.
Use `--preflight` to prove Chromium starts, without running tests. The browser
preflight image is environment evidence only, not a product acceptance image.

After the parallel tracks are integrated and the source is stable:

```sh
CHROMIUM_PATH=/usr/bin/chromium node scripts/orient-acceptance.mjs --run --out /workspace/verification/orient-final
```

The runner launches Chromium before tests, sets `MIZAN_REQUIRE_BROWSER_TESTS=1`,
runs the native build and recursive suite, saves TAP/build logs and source/test
hashes, and detects source changes during execution. Any skip/TODO keeps
`acceptanceEligible=false`; a selected-file run can never claim full acceptance.
Do not start the full run while other agents are editing the tested source.

Next independent reviewer should check `summary.json`, the exact source digest,
the baseline failure audit, device screenshots and actual CAD/2D/3D extracts.
This matrix deliberately leaves acceptance open until those results exist.

## Verified product increments at the continuation checkpoint

- Items 1–4/20: native merge, balanced bedroom split, enlargement, connected numeric
  wall dimensions, fixture touch drag and undo passed real 390/834/1440 browser
  scenarios. Oblique/concave boundary transfers use native wall intersections.
- Items 5–7/9–10: the supported upper L arm produced the saved 61→69 before/after
  pair with critic notes 2→0, without new mandatory violations. The 4.7 m and
  narrow four-bedroom-plus-maid cases are still open. See `orient-engineering/`.
- Item 8: nine known-direction measurement pairs pass; this is geometric sensitivity
  calibration, not an independently accepted overall luxury score.
- Items 11–14: native 3D presets/night and device layouts pass. Extraction compares
  actual emitted CAD/2D polygons and rendered floor triangles; only horizontal
  room-floor boundaries are covered. Walls/openings/heights/stairs remain open.
- Items 16–19: the Orient home/land/Sharaa flow and geometry summary run on the
  native pages. Genuine local Worker/D1 navigation reached reservation (201) and
  a downloaded standalone project book after the optional-capture fix. The five
  unverified mandatory checks stayed visible and were explicitly acknowledged.
- Item 21: the focused native upper-L sweep and holdouts are saved. A new complete
  matched 30-case/26-L delivery-lab comparison remains required.
- Item 22: the stable `46c46d0` full run has 2,268 tests: 2,240 pass, 24 fail,
  four TODO, zero skipped/cancelled. Build passes. Acceptance remains false.
  Navigation fix `00933d5` subsequently passes 21 focused checks and real local
  end-to-end execution; it is not represented as a fresh full-suite success.

See `ORIENT-RESUME-46c46d0.md` for exact next work and `orient-product-evidence/`
for committed screenshots, native output, source/test manifests and full TAP logs.
