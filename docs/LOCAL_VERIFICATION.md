# Local alpha verification

Validated November 18, 2026 on Windows 10 Pro for Workstations build 19045, Node 26.7.0 and npm 11.4.1. Docker Desktop 4.86.0 ran Linux x64 with Node 24.21.0 and npm 11.19.0. Browser tests used Chromium 159 with one Playwright worker. Vitest ran with at most two workers.

| Environment | Checks executed | Result |
| --- | --- | --- |
| Native Windows x64 | Frozen install, 414 unit/regression tests, strict type check, production build at `/traittide/`, bounded CLI study and headless replay, three production Playwright tests | Passed. The lockfile was byte-identical after installation. |
| Linux x64 Docker | Baseline frozen install and regenerated frozen install, 414 unit/regression tests, strict type check, subpath production build, bounded CLI study and headless replay | Baseline failed on missing optional native lock entries. Regenerated lock installed successfully and stayed byte-identical. The verification container exited zero. |
| Linux production container | Windows Chromium exercised its loopback-published `/traittide/` page with the same three Playwright tests | Passed. Both module workers loaded from the base path. Study export/import, interrupted study, exact CLI agreement, and worker-load failure/recovery were exercised. |
| macOS Intel and Apple Silicon selection | Linux npm simulated both platforms using `npm ci --os=darwin --cpu=<arch> --ignore-scripts` on independent directories | Both selected matching esbuild, Rolldown, TypeScript and Lightning CSS packages with the frozen lockfile. Native macOS execution was **not run**. |

The test suite retains the 3,000-tick baseline fingerprint `4c57df14`. The six-condition verification study used cooperation, seeds 42 and 43, 30 agents, 90 ticks, and the isogenic reference. Windows and Linux reports matched in full after dropping creation timestamps. Fingerprints in execution order were `7b1ec99a`, `ba4e6c0f`, `32740ca0`, `4f386539`, `9a5bba88`, and `a1f5b1e1`. Playwright independently compared the downloaded study against the real CLI output and replayed an exported heritable experiment through the headless CLI.

The quick-start run also completed all 3,600 ticks and wrote JSON and CSV reports. At seeds 42, 43, and 44, both paired conditions finished with total populations of 96, 95, and 102 respectively.

## Verification commands

Run in the repository directory. On Windows, `npm.cmd` and `npx.cmd` can be used in place of `npm` and `npx`.

```sh
npm ci
npm run verify -- --base /traittide/
npx playwright install chromium
npm run test:browser
npm run natural-selection -- --scenario cooperation --seeds 42,43,44 --population 60 --ticks 600 --output output/verification/quick-start.json --csv output/verification/quick-start.csv
```

`verify` runs bounded tests, TypeScript, the production build, a paired CLI study, and individual result replay. The browser command serves those production assets with the same static server used by Docker. Use `--url` to exercise an already running production server.

The Linux baseline used a fresh container directory with only the original manifest and lockfile. After the missing native packages were reproduced, npm regenerated the lockfile in a mounted staging directory with no installed dependencies. Existing dependency versions were preserved, and the browser-test dependency was pinned. The following Docker commands use the validation run's specific names. Use fresh names for a later run.

```sh
docker system df
docker buildx create --name traittide-alpha-20261118 --driver docker-container --driver-opt memory=2g,cpu-period=100000,cpu-quota=200000 desktop-linux
docker buildx build --builder traittide-alpha-20261118 --load --target verification --build-arg TRAITTIDE_RUN=traittide-alpha-20261118 --build-arg APP_BASE=/traittide/ --tag traittide-alpha-verify:20261118 .
docker run --name traittide-alpha-verification --label org.traittide.run=traittide-alpha-20261118 --cpus 2 --memory 2g traittide-alpha-verify:20261118
docker buildx build --builder traittide-alpha-20261118 --load --target production --build-arg TRAITTIDE_RUN=traittide-alpha-20261118 --build-arg APP_BASE=/traittide/ --tag traittide-alpha-production:20261118 .
docker run -d --name traittide-alpha-production --label org.traittide.run=traittide-alpha-20261118 --cpus 1 --memory 256m --read-only --publish 127.0.0.1::8080 traittide-alpha-production:20261118
docker port traittide-alpha-production 8080
npm run test:browser -- --url http://127.0.0.1:53387/traittide/
```

Replace port 53387 with the one reported by Docker on the next run. The image runs the static server as UID 1000. The build accepts `APP_BASE=/` for root deployment.

## Idle observations and Docker cleanup

The worker fake-timer test saw zero pending timers and no extra messages over 1,000 simulated milliseconds after pause. Production Chromium counted zero animation callbacks over an observed 300 ms paused window. The server container showed 0.00% CPU and 19.29 MiB memory in one idle `docker stats --no-stream` sample under its 256 MiB cap. These measurements describe the tested conditions.

The run label was `org.traittide.run=traittide-alpha-20261118`. Docker reported the following short IDs:

| Resource | ID |
| --- | --- |
| Baseline and regenerated-lock containers | `38948a984b12`, `9f4af35f5406` |
| Verification and production containers | `2e2ae864ece2`, `3281a899d306` |
| macOS selection attempts | `4e11d8325db9`, `05b3a4a05ebd` |
| Dedicated BuildKit container | `fc3a438b16ad` |
| Labeled verification images and production image | `6010161c0911`, `664d91a0c2a2`, `54e7274cd239` |

The initial `docker system df` reported 14.57 GB images, no container or volume data, and 26.70 GB build cache. Before cleanup it reported 15.89 GB images, 736.9 MB containers, 866.8 MB volumes and 26.96 GB build cache. After cleanup it reported 15.49 GB images, 240.7 MB containers, 3.588 MB volumes and 27.01 GB build cache. These engine-wide totals include unrelated activity.

Cleanup stopped the task's production container and removed the six labeled containers. After inspecting candidates, label-filtered image pruning reported **398.5 MB** reclaimed. Pruning only the dedicated builder reported **914.8 MB**. The dedicated builder was removed with its state volume retained. Shared Docker images, caches, and other resources were preserved. The pulled BuildKit image `e0eaf1662033` and dedicated state volume `buildx_buildkit_traittide-alpha-202611180_state` remain.

## Remaining release checks

Native macOS execution is pending. A full npm audit reported a high-severity advisory in the build/test dependency chain through `picomatch`, with no patched version listed at verification time. The production-only audit reported zero findings. Reassess the development dependency before public distribution. [GitHub advisory](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
