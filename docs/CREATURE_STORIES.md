# Reading a creature's story

A story entry describes an observation made by the simulation at a particular tick. Select a creature on the map or choose **Inspect a creature** in Living Worlds. Save the world after naming or bookmarking it. The saved world keeps personal names, family bookmarks and the selected subject separately from the ecological measurements. Restoring that world opens it paused.

**Suggest a name** fills the editable name field. Choose it again for another suggestion. The suggestions use the seed and creature ID without advancing either simulation random stream. **Bookmark creature** or **Save creature name** applies the name to the map selection, family links and journal. Removing a bookmark releases that name. Numeric IDs in the detailed evidence remain unchanged.

**Family ties** connects a parent and known children, including creatures with fixed behavior. Select a relative to read their record. The short list of life highlights includes first meals, births, deaths and recorded family milestones. Open the chronicle for the retained details. A saved world's return note describes the last saved moment. Time away adds no events.

## Clover Hollow

**Investigate Pip** opens [The Eighth Animal](THE_EIGHTH_ANIMAL.md). This mystery and the shorter **Meet Clover & Bramble** story share the same starting meadow. They offer different choices during the dry spell.

The guided story uses a small seasonal meadow with seed 31. The engine runs 120 ticks to reach the first dry spell. Clover and Bramble are young animals born in that run. The introduction compares four branches of the same checkpoint through tick 240. A branch plants in the west, in the east, at both sites or nowhere. Each uses the normal habitat edit and step rules. Individual survival is counted by matching animal IDs across the two boundaries. The story compares the starting animals that survived in one branch and died in the other. A change in survival does not identify which feeding interaction caused it.

The story runs locally in a short-lived worker. **Continue in sandbox** transfers the chosen branch's checkpoint and personal journal into an unsaved world. **Save world** keeps that state. **Restart this world** restarts the underlying recipe at tick zero. To repeat the choice at the dry spell, return to Living Worlds and open **Meet Clover & Bramble** again.

In an open sandbox the note under the map follows a witnessed habitat edit. It reports world totals since the most recent edit while that entry remains in the current view's history. Undoing an edit, leaving the view or losing the entry can clear the comparison. Reopening a world does not reconstruct missing observations.

## What an entry means

- **Initially present** identifies a creature placed by the starting recipe. **Introduced** identifies a creature added with the habitat editor. A **birth** has one actual parent, its generation and, for a heritable forager, its family and the number of inherited genome parameters that differ from its parent's eight parameters. A difference records a genetic observation. Its effect on fitness requires a separate experiment.
- The first, hundredth and every thousandth successful **feeding** or **sharing** interaction produces a milestone for that creature. Feeding counts individual transfers from food sites. One visit to a plant can involve multiple transfers. The ordinary simulation counters continue to count every successful interaction.
- A **death** records the same cause used in the world totals: predation, starvation or old age. A heritable family's **extinction** is recorded when its last living member dies. A tracked creature's death remains in its individual history even after its location falls out of the map's recent activity display.
- The **phase** and **dry spell** entries come from the environmental schedule. They record phase boundaries, the selected quadrant, peak pressure and recovery. A **family survival** entry compares two observed member counts, one at the start of scarcity and one at the start of recovery 120 ticks later. A family introduced during that interval has no starting count and receives no such entry.
- A **regional redistribution** entry compares population censuses 120 ticks apart. Both populations must be nonempty. A quadrant must gain at least three creatures and at least 15 percentage points of the world's living population. For example, going from one of eight creatures to four of eight qualifies. Births, deaths, introductions and movement can all affect the two censuses. The observation alone cannot identify which process caused the change.
- **Interventions** reference the accepted base-parameter change or brush transaction in the ordered command record. A rejected gesture creates no history entry. Undo and redo restore the corresponding state of the paused habitat and its measurements.

Selecting an old fact uses its recorded identity or location in the present-day world. Historical scenes, continuous movement paths and unknown ancestors cannot be reconstructed from these observations.

## Retention

The world keeps the most recent 128 facts in sequence order and lifetime counts by fact kind. Each living creature retains its origin and cumulative feeding/sharing counts. When a creature dies, its live record is released. The world keeps a single regional census and, during scarcity, the starting counts for living heritable families. The underlying genetics tracker continues to hold its compact lineage records.

Up to nine creature subscriptions and five family subscriptions cover bookmarks and the current selection. Each subscription keeps the latest 32 matching facts. Creature entries include births where that creature was the parent. A new subscription starts with facts still available from the world, active subscriptions and the living subject's origin. It then receives future entries directly from the engine, even when Lab is open. The track records its starting tick and how many entries its own limit removed. Removing the last subscription to a subject releases its private detail. Other retained records can still mention it. Family membership and known single-parent links are available from living members, retained facts and lineage records. An incomplete history leaves the missing links unknown.

Checkpoint exports retain the live counters, regional census, sequence number, world history and active subscriptions. Scientific results include the world history and all fact counts. Names, followed subjects and personal subscription histories are excluded from scientific comparison. Result replay compares the saved measurements, deterministic history and environment against recomputation. Imported history is bounded and checked for structural and accounting consistency. Cryptographic authenticity and biological validity are outside those checks.
