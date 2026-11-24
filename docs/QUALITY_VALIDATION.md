# World and rescue product-quality verification

Tested locally on November 24, 2026. The checkout started clean on private `main` at the reviewed revision `87554f28f97d9cbe98b4a866901d948996f5b940`. The final application and test source was `c46ccd7ae116a40af9329627ebcbd4d845f82388`. Later commits contain the guide, screenshots and verification records. [Player guide](ECOSYSTEM_RESCUE.md) · [Recorded rescue approaches](RESCUE_RULES.md) · [Linux and container ledger](QUALITY_DOCKER.md)

## What happened at the controls

Before editing, we built the reviewed source, launched the local production server at an ephemeral loopback port and opened a new isolated Chromium context at 1280 × 800. The exploratory walk used visible text, accessible controls and inspection of the drawn habitat. It used no fixture coordinates, private simulation reads or preloaded saves.

| Journey | Observed on the reviewed build | Observed after the change |
| --- | --- | --- |
| Start a world | The main start button followed all biome, seed and environment controls. The save form came after the chronicle and census. Even after scrolling to inspect a creature, Save was at viewport y=980 on an 800-pixel laptop. | Start is on the preview. The live world has its name field, saved state and Save beside the title, with Inspect and Edit habitat by the map. Tests found Start, Save and creature inspection within the initial laptop and narrow viewports. |
| Inspect and edit | We opened a meadow, bookmarked a creature as Pip, marked a sanctuary cell using the tool instructions and saved Willow Bend. In the introductory rescue, clicking a drawn hare on first entry planted food, reducing the budget from four to two. Decorative flowers surrounded the zero-food meadow. | In a second freehand walkthrough a click on a visible grazer identified Hare #2 with 68.99 energy. Credits stayed at four. Choosing Plant food showed two credits for one cell. A single placement near a group reduced credits to two. Running to the deadline recorded 52 meals and six survivors. The keyboard/touch regression also compared the entire exported attempt before and after free inspection, panning and hints. |
| Understand an outcome | The old Meadow win reported that all objectives were satisfied. A no-action retry reached the deadline with six creatures still alive and a generic unmet-objectives message. The old goal measured food held for eight ticks. | The current no-action debrief names the five-creature minimum, the four actually alive, the missed three-second hold and unspent credits. Each scenario uses its own goals in the live debrief, saved-result review and side-by-side comparison. |
| Return | Reloading a profile containing Willow Bend, a result and an unfinished rescue showed a new preview. We expanded My Worlds, opened Willow Bend and found Pip. Continuing a rescue required Challenges → Challenge shelf → Continue attempt. Review result → Verify replay → Retry allowed a different approach. | The same landing view now shows named worlds and unfinished rescues, with population, season, selected named bookmark, objective and remaining credits where available. Opening a card resumes paused. Keyboard return restores focus to the same rescue, or to Try a challenge after it finishes. |
| Free storage and revise a challenge | The full-shelf regression previously managed storage in a second tab. Saved challenges opened for play or sharing. | In one tab a full shelf produced a failed save. The player inspected and exported a selected record, explicitly deleted it, retried, and reopened identical evidence. The same live worker survived management. Edit a copy reopened an existing saved challenge after reload. The original challenge and its checked result stayed byte-for-byte intact. |

The exploratory sessions and automated journeys establish visible behavior on these devices. They did not measure human comprehension, enjoyment or retention. [Original default rescue screen](images/quality-before-rescue.png) · [Original populated landing screen](images/quality-before-return.png)

### Production screenshots

Each final screenshot begins at document scroll position zero. The laptop viewport is 1280 × 800 and the narrow viewport is 390 × 844. The images show the ordinary page, without a crop or a full-page stitch.

| State | Laptop | Narrow |
| --- | --- | --- |
| First visit, ready habitat preview | [First visit](images/quality-first-laptop.png) | [First visit](images/quality-first-narrow.png) |
| Deliberately planted food, paused with two credits left | [Active rescue](images/quality-active-laptop.png) | [Active rescue](images/quality-active-narrow.png) |
| Deadline and measured outcome | [Result](images/quality-result-laptop.png) | [Result](images/quality-result-narrow.png) |
| Returning profile with Willow Bend, Pip and an unfinished rescue | [Returning visitor](images/quality-returning-laptop.png) | [Returning visitor](images/quality-returning-narrow.png) |

## Measured ecological consequences

All three curated starts use 0.1 seconds per simulation step. The renderer and the author form also handle other starting timesteps. These runs use the existing ecological engine, version 1.4.0, and the existing version-1 challenge format. Changed starts and rules have new identities.

| Rescue | Winning and alternative decisions | Insufficient decision at equal cost |
| --- | --- | --- |
| Meadow refuge, seed 24 | A two-credit patch near the lower-left group led to 89.47 food eaten over 52 feeding events. Six lived after 10 simulated seconds. A different patch kept five alive. | A distant two-credit patch stayed full. No feeding occurred and two creatures starved. Four remained at the deadline. |
| The lean season, seed 0 | Regrowth at 7 cost five credits and retained three of ten starting families at recovery. Planting at two sites retained three for four credits. | Regrowth at 4 cost the same five credits and retained two families, even though the ending food reserve was higher. Without intervention one family remained. |
| Open shore, seed 11 | Two new shallows and a plant cost four credits. A birth occurred after 9.5 seconds. Planting on the neighboring shallow also worked, at 10.8 seconds. Five and six distinct creatures respectively occupied the restored cells during these runs. | Two distant new shallows and a plant also cost four credits. No creatures occupied either restored cell, no births occurred and 12 creatures remained. The goals count shallows and births. A birth cannot be attributed to a crossing from these measurements. |

All twelve CLI recordings (solution, alternative, equal-cost shortfall and no intervention for each card) reproduced field for field. We generated all combinations of the three cards and seeds 0, 1, 2, 105. All 12 starts passed structural checks, none were rejected, and four reached their goal with no intervention. These samples leave general solvability open. A previous saved lean-season result also matched under its original rules and failed the comparability check against the recalibrated scenario. [Coordinates, final measurements, variant table and CLI](RESCUE_RULES.md)

## Gates and scope

| Environment | Observed result |
| --- | --- |
| Windows frozen install and integrated verification | 547 of 547 tests in 38 files (21.89 s). Strict TypeScript, the production build under `/traittide/`, all three headless habitat replays, paired studies, mutation evidence and detection of an altered study measurement passed. |
| Windows production Chromium | 40 of 40 journeys passed in 2.0 min using one worker, Chromium 159.0.8154.6 (revision 1255) and a fresh production build under `/traittide/`. |
| Linux Debian Bookworm | 547 of 547 tests in 38 files (36.34 s), strict TypeScript, build, integrated CLI checks and a separate alternative shoreline solution with replay. Linux-native Chromium passed all 40 tests in 1.9 min. Offline verification container exited 0. |
| Non-root production runtime | 40 of 40 production-browser journeys passed in 2.1 min against the separately built Alpine runtime, serving the real application and workers under `/traittide/` on loopback as UID 1000. The runtime export and the Linux-native Chromium export agreed on their start, commands, outcome and full ending checkpoint. |
| Cross-platform evidence | The CLI checked the actual Windows and Linux Chromium Meadow refuge exports. Both matched their complete recomputed records. Across distinct attempt IDs the two browsers produced identical starting definitions, accepted commands, ending checkpoints and progress, including two spent credits, six survivors and 100 elapsed ticks. |

The frozen installation used an empty task directory. Its 129 packages installed in 15 s. Both Windows SHA-256 hashes of `package-lock.json` were `5aff91af1b471f61ebae69a7ca20ff03bda9132ef054059e19b7910199937014`. Native environment was Windows 10 build 19045, Node 26.7.0 and npm 11.4.1. The Darwin x64 and arm64 lock entries for esbuild 0.28.2, Rolldown 1.2.19, TypeScript 7.0.2 and Lightning CSS 1.33.0 all declared the corresponding platform and SHA-512 integrity. Native macOS, Safari, Firefox, physical touch devices and screen-reader sessions were not run.

Fresh profiles exercised mouse, Chromium touch events, keyboard and focus restoration. Success, failure, permissions, active tools and invalid placements have visible text. Live changes to food, time and goal readouts are outside live regions. Inspection and terminal-idle probes checked actual worker traffic and animation callbacks. No account, remote service or wall-clock catch-up is involved.

### Commands

The following are standalone PowerShell commands from the repository root. The baseline build ran before code edits. The output filenames identify this run. The challenge CLI preserves existing files, so a repeated run requires new paths.

```powershell
rtk proxy npx.cmd vite build --base /traittide/ --outDir output/quality5-baseline-319b
node scripts/serve.mjs --root output/quality5-baseline-319b --base /traittide/ --port 0
node scripts/measure-landing.mjs output/quality5-baseline-319b | Tee-Object -FilePath output/quality5-load-before-319b.jsonl
New-Item -ItemType Directory -Path output/quality5-install-319b
Copy-Item -LiteralPath package.json,package-lock.json -Destination output/quality5-install-319b
npm.cmd ci --offline --no-audit --no-fund --prefix output/quality5-install-319b
Get-FileHash -Algorithm SHA256 -Path package-lock.json,output/quality5-install-319b/package-lock.json
node --input-type=module -e "import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';const p=JSON.parse(readFileSync('package-lock.json')).packages;for(const arch of ['arm64','x64'])for(const k of ['@esbuild/darwin-','@rolldown/binding-darwin-','@typescript/typescript-darwin-','lightningcss-darwin-']){const e=p['node_modules/'+k+arch];assert(e.os.includes('darwin')&&e.cpu.includes(arch)&&e.integrity.startsWith('sha512-'));console.log(k+arch,e.version)}"
rtk proxy npx.cmd vitest run src/tests/challenge-scenarios.test.ts src/tests/challenge-cli.test.ts src/tests/challenge-worker.test.ts --maxWorkers=1
rtk proxy npx.cmd vitest run src/tests/rescue-placement.test.tsx src/tests/challenge-worker.test.ts src/tests/habitat-brush.test.ts --maxWorkers=1
rtk proxy npm.cmd run test:browser -- -- browser-tests/rescue-play.spec.ts
rtk proxy npm.cmd run verify -- --base /traittide/
rtk proxy npm.cmd run test:browser
node scripts/measure-landing.mjs output/verification-gIgxcG/dist --idle | Tee-Object -FilePath output/quality5-load-after-319b.jsonl
node --import tsx scripts/challenge.ts verify --input output/browser-4hYF02/results/rescue-intro-rescue-retain-8e8dd-verifies-a-portable-success/rescue-result.json --output output/quality5-windows-checked-319b.json
node --import tsx scripts/challenge.ts verify --input output/quality-linux-result-319b.json --output output/quality-linux-on-windows-319b.json
```

Each of these bounded commands runs all three curated cards. The final line checks every saved recording with the actual CLI and stops on disagreement.

```powershell
foreach ($card in 'meadow-refuge','lean-season','open-shore') { node --import tsx scripts/challenge.ts run --scenario $card --solution --output "output/quality-calibration-5c4f/$card-solution.json" }
foreach ($card in 'meadow-refuge','lean-season','open-shore') { node --import tsx scripts/challenge.ts run --scenario $card --alternative --output "output/quality-calibration-5c4f/$card-alternative.json" }
foreach ($card in 'meadow-refuge','lean-season','open-shore') { node --import tsx scripts/challenge.ts run --scenario $card --shortfall --output "output/quality-calibration-5c4f/$card-shortfall.json" }
foreach ($card in 'meadow-refuge','lean-season','open-shore') { node --import tsx scripts/challenge.ts run --scenario $card --output "output/quality-calibration-5c4f/$card-passive.json" }
foreach ($card in 'meadow-refuge','lean-season','open-shore') { foreach ($plan in 'solution','alternative','shortfall','passive') { $r = node --import tsx scripts/challenge.ts verify --input "output/quality-calibration-5c4f/$card-$plan.json" | ConvertFrom-Json -Depth 100; if ($LASTEXITCODE -ne 0 -or -not $r.matched) { throw "Mismatch in $card $plan" } } }
```

### Failures encountered

The first focused storage test selected two summaries after Save details moved into a disclosure. We changed the test to activate the library's own summary and inspect the recorded revision. A separate preview test initially read an empty ID from a closed details element. It now opens World details and validates the complete ID before comparing it. Original conflict and replay assertions remain.

The Windows full gate also ran once while a Docker build context containing a second copy of `src/tests` was under `output/`. Vitest's positional filter discovered 76 files instead of 38, and the 3,000-tick deterministic reference exceeded its unchanged five-second timeout. We removed the task-owned extracted sources after Docker consumed them and staggered the high-CPU gates. The reference population, hash, timeout and tolerances were left intact.

### Storage and local resources

Personal worlds retain their existing limit of eight worlds and 48 MiB per origin, with a 16 MiB portable-file limit. Saved challenges, unfinished rescues and results share a separate 12-record, 48 MiB collection and 12 MiB file limit. Failed writes keep the committed copy intact and the current attempt exportable. Tests also recovered an unsaved terminal result after a quota abort followed by a worker fault. An old committed unfinished attempt could not masquerade as the saved result.

Cold landing measurements used three fresh Chromium contexts per production build on loopback. Unique script, style and preview-worker response lengths totaled 605,730 bytes before and 612,707 bytes after (+6,977 bytes, 1.15%). Median DOM-ready time was 60 ms before and 59 ms after. Median observed preview readiness was 237 ms before and 228 ms after. These are local observations across three visits. They do not establish a general speed improvement. A new profile looks up the presence of unfinished rescues without starting a challenge worker. After settling, both the ready and completed rescue produced zero animation callbacks and zero worker messages across a 400 ms observation.

We removed 181,696,119 logical bytes of task-owned Windows installation, intermediate builds, focused browser output and a temporary screenshot contact sheet. Retained evidence includes the final verification and full browser reports, twelve calibrated recordings, both cross-platform result checks, the before/after load probes and the production screenshots. The Docker ledger accounts separately for its artifacts and cleanup. Host disk reclamation was not measured.

Repository-scoped checks before the push found a private repository, disabled Actions and Pages, zero remote workflows, zero active hooks, zero deployments, and no check suites or external statuses on the reviewed main commit. Verification ran locally.
