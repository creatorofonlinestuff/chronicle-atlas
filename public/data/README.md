# Optional historical boundary snapshots

Chronicle Atlas draws historical outlines from **OpenHistoricalMap** at runtime and
never substitutes modern borders when the query is empty or offline. These optional
snapshots can be dropped here for offline use:

| File | Dataset | Notes |
| --- | --- | --- |
| `cshapes.geojson` | [CShapes 2.0](https://icr.ethz.ch/data/cshapes/) | Convert the shapefile/GeoPackage to GeoJSON. Date fields `start`/`end` (or `from`/`to`) are read; undated features are rejected. |
| `pleiades.geojson` | [Pleiades](https://pleiades.stoa.org/) | A GeoJSON export of ancient places. Undated places are allowed but marked as ancient places with uncertain dates. |
| `awmc.geojson` | [Ancient World Mapping Center](https://awmc.unc.edu/) | Same contract as Pleiades. |

The loaders live in `src/lib/historicalBoundaries.ts` (`fetchSnapshotDataset`,
`filterSnapshotGeoJSON`). Nothing is bundled by default, so the app stays small and
works with no network. When a snapshot is absent the loader returns `null` and the UI
keeps the curated dossier.
