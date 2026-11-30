# Native supported upper wings and shallow-row allocation

Baseline: `32dc70c` on `dev/architectural-excellence-v1`. These are native
allocation changes, not a replacement generator or new score weights.

## Deep upper L arm

The transverse upper allocator previously arranged rear suites only side by
side. That discarded a supported deep arm whose width cannot fit the complete
row. It now also allocates the same suite blocks along the arm, with a measured
1.6 m gallery beside them. Every proposal still passes the original footprint,
void exclusion, native room scoring, materialization and document gates. The
registered stair remains inside the upper hall.

Matched public-entry-point results (four bedrooms, two floors):

| Plot | Previous L | Current L | Critic notes before → after |
|---|---:|---:|---:|
|13.5 × 30 m|Not generated|69|— → 0|
|14.5 × 30 m|63|68|0 → 0|
|15.5 × 30 m|61|69|2 → 0|

The full 24-input sweep varied widths 12.5/13.5/14.5/15.5, lengths 30/35/40 and
three/four bedrooms. The longer plots repeat these three geometry families;
they are not nine statistically independent calibration examples. There was no
new mandatory violation in the matched generated L alternatives. Five municipal
checks remained unverified; their status was not promoted. Four requested
bedrooms remain, with one real U stair (flight width 1.2 m, run 4 m), two 3.2 m
storeys and native upstairs room boundaries. The final alternative may choose a
different registered core location; no headroom/structural approval is inferred.

The included before/after JSON and per-floor SVGs are actual native outputs.
`15.5x30-b4-after-L2.svg` shows the supported vertical bedroom wing and a
proportionate upper lounge, rather than the previous compact upper row.

Reproduce against each checkout:

```
node scripts/orient-engineering-lab.mjs /path/to/checkout /tmp/upper-lab
node --test --test-isolation=none tests/spatial-upper-column.test.mjs tests/aziz-spatial.test.mjs
```

## Shallow bar sampler

The bar sampler used a fixed 5.3 m en-suite run before invoking the actual native
suite checker. It now derives its minimum run from the same bathroom-strip
orientation used by that checker and passes it to this row's allocator. Other
layout families retain their existing allocator defaults. It also enumerates the
native 3.4 and 3.8 m hall widths already used elsewhere; no hall acceptance limit
was reduced.

The original `generator-comply` corner case (30 × 12.5 m, 25/15 m streets,
5.7 m buildable depth) now passes without rewriting its test. This is **not full
original-program acceptance**: the existing fit ladder proposes merging the
unasked dining room, changing the assumed en-suite arrangement and shrinking
unconfirmed target areas. The three explicit bedrooms remain; the original four
assumed bathrooms become three. The included fit/ledger/evidence records expose
`request:C-dining1` and `request:P-ens` as violated, requiring client review.
Nothing in this change authorizes those proposals on the client's behalf.

The 40 m street / 4.7 m depth case still fails. The sampler currently cannot
allocate the required bar partitions; failure is not a proof of impossibility.
Experiments that altered bathroom-detail orientation and compact cap sampling
were not retained because they did not pass the original case end to end.
The 12.5 × 25/30 m four-bedroom-plus-maid fixtures also remain unresolved.

Focused frozen suite: 34 tests, 33 pass, 1 fail (the original 4.7 m case), no
skips/TODO. Tests and expectations were not weakened. Comprehensive acceptance
remains a separate requirement.
