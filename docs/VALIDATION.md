# Simulation validation record

For current alpha checks, see [local verification](LOCAL_VERIFICATION.md).

This historical record covers the baseline simulation under engine 1.0.0. The current release also includes [controller optimization](EVOLUTION.md) and [hereditary ecology](NATURAL_SELECTION.md), which document their own validation. Test totals below describe the baseline validation run rather than the current full suite.

Executed on November 17, 2026, on Windows 10 (10.0.19045), AMD Ryzen 7 5800H, 16 logical cores, Node.js 26.7.0. Browser checks used Chromium 157. This records observations on this machine, not universal performance guarantees.

## Automated checks

- `npm.cmd test`: **109 tests passed in six files**.
- `npm.cmd run build`: **passed**, including strict TypeScript checking and the Vite production bundle.
- Production JavaScript includes the separate simulation worker; the production UI was served and exercised at `http://127.0.0.1:4173/`.
- Production browser console: **no warnings or errors** during the final checks.

The test suite covers seeded reproduction, recorded environment commands, spatial queries against a brute-force reference, observation boundaries, detached controller data, feeding/sharing/attack/reproduction energy accounting, aging and starvation, stable identifiers, obstacle collision including high-speed tunneling, bounds, zero-food/zero-agent configurations, dense and small worlds, bounded metrics, controller decisions, clock controls, worker messages, import validation, CSV, storage failures, deterministic math, and a browser-derived state reference.

## Browser and Node reproduction

A balanced experiment with seed 42 ran for **3,000 ticks** in the built browser worker. Its JSON was downloaded through the UI, then passed to the Node headless CLI. Both produced:

| Measurement | Browser worker | Node CLI |
| --- | ---: | ---: |
| Final tick | 3,000 | 3,000 |
| Final population | 101 | 101 |
| State fingerprint | `4c57df14` | `4c57df14` |

The CLI verified the imported fingerprint. `src/tests/determinism.test.ts` retains this reference. State-affecting trigonometry uses the engine's consistent arithmetic helpers; native trigonometric implementations had produced tiny runtime differences during development. The helpers have numerical-accuracy tests too.

This checks the pinned implementation in the two tested runtimes. It does not prove compatibility with every JavaScript implementation or future engine version. The fingerprint is non-cryptographic, and result exports preserve the configuration, controller versions, and command log needed to recompute a run.

## Interactive checks

Verified in a real browser:

- Pause holds the tick; reset restores tick zero and the initial population; single-step advances one tick while paused.
- Canvas picking selects a visible agent; inspection, perception overlay, follow, zoom, and fit work. Escape clears selection.
- Preset/configuration edits remain drafts until Apply & restart. A live change at tick zero updates the environment and records a command without advancing time.
- A fixed 300-tick experiment stops exactly at its target and enters the saved-run comparison table.
- Save run, JSON export, configuration/result import, and imported-run reproduction work. A zero-tick result containing a live command also reproduces.
- Malformed imports show a useful error without crashing the active app.
- Help dialogs support Escape and keep keyboard focus inside the dialog.
- Desktop 1920×1080, laptop 1366×900, and mobile 390×844 layouts have no horizontal document overflow. Screenshots at all three sizes were visually inspected.

Headless checks also exercised multi-seed JSON output, invalid arguments, malformed input, and unsupported versions. Batch output remains separate results; statistical aggregation is not implemented.

## Measured performance

Run `npm.cmd run benchmark -- --output output/benchmark.json` to repeat the headless measurement. The recorded run below warmed up 120 ticks, then timed 600 fixed ticks with normal mechanics and metrics. Initialization, warmup, state hashing, file output, and rendering are excluded. There was no concurrent build or test run. Populations evolve normally; this is **not** a constant-population load test.

| Initial agents | Agents at timed start → end | Mean ms/tick | Ticks/second |
| ---: | ---: | ---: | ---: |
| 200 | 192 → 252 | 0.738 | 1,354.4 |
| 1,000 | 858 → 545 | 2.407 | 415.4 |

The detailed report is in [benchmark.json](benchmark.json). Real-time simulation requires 30 ticks/second at the default fixed timestep; these are engine-only timings, not rendering FPS.

A separate production-browser check at 1920×1080 began with 1,000 agents and reached tick 121 with 857 agents. Over a **4.002-second** foreground sample, the page received **414 animation frames** (about **103.5 frames/second**); the overlay showed 98 FPS, 30 simulation ticks/second, and 3.31 ms/tick near the endpoint. This is a short measurement on this display, not a sustained frame-rate guarantee. A background/occluded sample was throttled to about 1 FPS and is excluded from the foreground measurement.

The implementation uses spatial hashing, a dedicated worker, bounded snapshots/history, and Canvas rendering. Sustained 10,000-agent interactive performance has **not** been verified.

## Longer ecological runs

Three balanced configurations ran headlessly for **18,000 ticks each**, equivalent to ten simulated minutes. All completed with finite state and surviving populations:

| Seed | Final population | Individual foragers | Cooperative foragers | Hunters | Random walkers | Fingerprint |
| ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 42 | 90 | 68 | 22 | 0 | 0 | `7aa8b7f1` |
| 1 | 136 | 77 | 59 | 0 | 0 | `354a14b6` |
| 123 | 109 | 83 | 26 | 0 | 0 | `e15457b6` |

The defaults support a useful observation period, but do not guarantee coexistence: hunters and random walkers died out in these samples. Cooperative rules are explicit and measured; no learning or cooperative advantage is claimed from these runs. Longer-duration biological stability, an exhaustive parameter sweep, and statistical treatment of many seeds remain future research work.

## Deliberate scope limits

Reinforcement learning, neural policies, distributed execution, desktop packaging, full-state timeline replay, and aggregate batch statistics are not implemented. Offline genetic optimization and in-world hereditary mutation are available in the current release. See [MECHANICS.md](MECHANICS.md) and the [README](../README.md) for equations, assumptions, architecture, and practical limits.
