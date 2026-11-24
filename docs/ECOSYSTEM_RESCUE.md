# Ecosystem Rescue

The landing page offers three local experiences. **Start this world** opens a relaxed habitat with unrestricted editing. **My Worlds** reopens a personal habitat. **Try a challenge** opens a measured rescue with a frozen starting population, a deadline and an intervention budget. The research Lab remains available from the workspace navigation.

![Meadow refuge at its frozen starting tick, with its budget, objectives and permitted plant intervention](images/rescue-desktop.png)

The narrow layout puts the habitat first, followed by the budget and keyboard-accessible placement controls. [390-pixel production screenshot after planting and reopening](images/rescue-narrow.png)

## Take over a habitat

Choose a curated card for its briefing. Each card has a solution verified through the same commands available to players. The attempt opens ready and paused. The world tick tells you how old the habitat is. Elapsed ticks start at zero when you take it over. The budget and objective readouts show the actual measurements, minimums and consecutive ticks earned.

In **Meadow refuge**, the six creatures start without any food sites. Planting one cell costs two credits. Try column 3, row 7 on the curated map. Watch the plant appear, its food reserve become available and the budget drop from four to two. Resume to see whether food stays above the minimum. In **The lean season**, a regrowth change affects every plant's base rate, while regional scarcity still applies. In **Open shore**, the objective counts cells that began as deep water and now provide shallow footing. [Recorded solutions and unsuccessful alternatives](RESCUE_RULES.md)

Use the intervention selector to see the tools and prices for this attempt. Pause before placing. Click the habitat or drag a stroke, or set a column and row and use **Apply to cell**. On a focused map, arrow keys move one cell and Enter applies the tool. Inspect and pan are free. A rejected stroke leaves the whole attempt unchanged. An accepted stroke costs the unit price times the affected cells. The regrowth control charges once per accepted change. Both the objective list and the debrief provide text measurements.

**Step** advances one tick. **Run** and playback speed use the same rules. **Advance to deadline** stops earlier if the rules grant immediate success. **Abandon attempt** records the outcome at the actual elapsed tick. A retry starts a different attempt ID from the same frozen habitat. A procedural variant freezes a new bounded generation from the seed you enter. Variant generation can fail, and generated or authored scenarios can be unwinnable.

## Return, share and compare

**Save attempt** stores the live checkpoint, objectives, command sequence and remaining budget together. On your next visit, open **Challenge shelf → Continue attempt**. It resumes paused. Time spent away earns zero objective ticks. A terminal result is saved at the outcome boundary. A failed write leaves the attempt available for export and the previous shelf revision intact. Returning to your displaced personal world restores it paused at its original tick, with its original names, selected subjects and save revision.

Export an attempt or result as a backup or to move it to another browser. Import it through **Challenge shelf → Import challenge file**. **Verify replay** recomputes the ecology, accepted costs, elapsed ticks, objective streaks, outcome and current checkpoint. The review displays the original alongside the recomputed result. You can compare two verified attempts with the same full starting state and rules, including a failure against a success. The deadline, tool use, original-family count and food measurements describe what happened in that simulation.

The shelf holds 12 definitions, attempts and results together, up to 48 MiB per browser origin and 12 MiB per file. The personal-world library has its own limits. Two tabs saving the same attempt must agree on the stored revision. On a conflict, export the current state before opening the latest saved copy. To free space, export a record and explicitly delete it. Closing a tab can interrupt an unfinished write. Wait for the saved indication or keep a downloaded file.

## Author a challenge from a personal world

1. Open the world you want to use. Shape it or advance through an event, then choose **Create challenge from this world**. The worker pauses at a tick boundary. The draft contains a copy of the full ecosystem, including edits, depleted resources, descendants and the current season.
2. Write a title and briefing. Choose one to four objectives, their thresholds and continuous intervals. Set the deadline, permitted tools, cost per tool, budget and optional required phase.
3. Choose **Test challenge**. The worker enforces the draft rules during this attempt. You can return to the draft and revise it. Changing the start or rules gives future attempts a new challenge identity.
4. **Save definition** keeps a local copy. **Export definition** shares the frozen simulation and the authored briefing. The personal-world display name, private creature names, family labels and bookmarks remain in the personal journal. The file includes the retained simulation facts, numeric subjects of tracked histories, and text you type in the briefing.

The rule validator rejects unsupported versions and contradictory limits. A passed validation checks structure and known bounds. Demonstrating a solution requires a successful attempt and replay. [Objective and evidence contract](CHALLENGE_RULES.md)

## Implementation map

| Ownership | Files |
| --- | --- |
| Frozen starting state, limits, initial measurements and comparability | `src/challenges/ChallengeDefinition.ts` |
| Objective history, cost accounting, outcomes and evidence replay | `src/challenges/Challenge.ts` |
| Curated starts, variants and measured plans | `src/challenges/scenarios.ts`, `curatedSolutions.ts` |
| Worker scheduler, replies, error recovery and render snapshots | `src/workers/ChallengeWorker.ts`, `challengeProtocol.ts`, `src/useChallengeWorker.ts` |
| Personal-session handoff | `src/App.tsx`, `src/store.ts`, `src/workers/SimulationWorker.ts` |
| Production challenge navigation, authoring, map, debrief and review | `src/components/ChallengeWorkspace.tsx`, `RescueAuthor.tsx`, `RescueAttempt.tsx`, `RescueHabitat.tsx`, `RescueShelf.tsx` |
| Shelf transactions and revision checks | `src/challenges/library.ts`, `src/experiments/browserRecords.ts` |
| Local headless validation and verification | `scripts/challenge.ts`, `scripts/boundedFile.ts` |
