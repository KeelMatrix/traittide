# Security in TraitTide

## Report a vulnerability privately

Open [TraitTide’s Security tab](https://github.com/KeelMatrix/traittide/security). If **Report a vulnerability** is available, use it to send the maintainers a [private report](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately).

If the button is unavailable, use an existing private channel with KeelMatrix. If you have no private contact and public issues are open, ask only for a private contact method. Keep the details, files and reproduction steps out of public issues, pull requests and discussions.

These details help the maintainer reproduce the problem.

- The commit or version, operating system, and browser or Node.js version.
- The affected workflow, such as importing a study, restoring a world or writing a CLI result.
- The smallest steps that reproduce the problem, the expected behavior and the actual impact.
- A synthetic example if a file is essential. Remove personal names, local paths, credentials and unrelated data.

## Which version to check

TraitTide is experimental. The current `main` branch is the reference for reproducing reports. If you found a problem on an older revision, include that revision even if you cannot test the latest code. There is no separate maintenance schedule for older builds.

## Working with shared files

TraitTide accepts JSON for several purposes. These limits apply to individual imports.

| File | Size limit | Validation |
| --- | ---: | --- |
| Experiment configuration or result | 20 MB | [Experiment parser](src/experiments/experimentFile.ts) |
| Paired study | 20 MB | [Study parser and work limits](src/experiments/Study.ts) |
| Personal world or checkpoint | 16 MiB | [Personal world](src/experiments/personalWorld.ts) and [engine checkpoint](src/engine/Checkpoint.ts) |
| Rescue definition, attempt or result | 12 MiB | [Challenge parser](src/challenges/Challenge.ts) |

File size alone is a poor guide to replay time. Check the population, tick count and number of conditions before running an unfamiliar experiment. Keep a separate copy of important inputs and choose a fresh output path for command-line runs.

**Verification checks reproducibility.** A study can reproduce every recorded measurement without establishing who created it. A state fingerprint is a regression aid. Use [study verification](docs/STUDIES.md) to check the measurements and obtain files from a source you trust.

See [Privacy](PRIVACY.md) for browser storage and export contents, and [Local verification](docs/LOCAL_VERIFICATION.md) for the checks you can run on your own machine.
