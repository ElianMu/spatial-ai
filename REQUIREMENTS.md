# Final-submission requirements → where they are met

Spatial AI, Columbia GSAPP Fall 2026 (A6596-1). One simulation answers every requirement: the 40-storey Hearth Tower in `index.html`. Each row names the requirement, the code, how to show it in the app, and the automated check (`node tower-test.mjs`, 32 checks).

| Requirement | Implementation | Show it in the app | Evidence |
| --- | --- | --- | --- |
| Baseline simulation from a semantic model | [SEMANTIC_MODEL.md](SEMANTIC_MODEL.md); `tower-sim.mjs` `presets().zoned` + `tower-floors.mjs` | Open the page: **Simulate** runs the baseline (3 zones × 6 cars, 20 robots sharing) | tower-test §1–3 |
| ≥ 2 notions of location; a location in each frame | `FloorLayer.frames()`: world, grid, tower (floor and zone), topological, landmark-relative, geographic | **Simulate** → *Robots* card → *Where it is, in six frames* | tower-test §7 |
| ≥ 2 notions of distance, each with its metric | `FloorLayer.distances()`: Euclidean (m), grid (cells + floors), geodesic on its own map (m), travel time (s), topological (lift rides) | *Robots* card → *How far to its goal* | tower-test §7 |
| ≥ 2 kinds of spatial agents | People, robots, lift cars | 3D tower: amber people in lift lobbies, teal robots, cars in shafts | tower-test §3–4 |
| Limited knowledge, but they scan | A robot knows only its own floor; 2D lidar (72 rays, 8 m, 5 m in glare) fills an occupancy map | Floor plan → *Robot’s map*: grey = unknown, its map grows as it walks | tower-test "A robot only has maps of floors it has been on" |
| Spatial memory: landmarks reused for later decisions | Landmarks: lift lobbies by bank, room doors, dock; typical-floor reuse (copy the core, assume the lobbies); wait memory per bank | *Robots* card → *What it remembers*; dashed squares = assumed lobbies | tower-test "Typical-floor memory is reused when on, never when off" |
| ≥ 1 goal per agent | Robots: deliveries, restocking, tidying, recharging; people: reach their floor; cars: serve calls | Robot card status line (task and floor) | — |
| Measurable performance per goal type | `Tower.performance()`: people wait and journey; robot trip, walk, lift wait, tasks failed; sharing, encounters; core area; cost | Right panel → *How well it works*; score in the top bar | tower-test |
| Planning ahead with limited knowledge | A* on the robot's own map; frontier exploration; route choice across lift banks with remembered waits | Floor plan: dashed path and goal cross of the selected robot | tower-test "plan around obstacles" |
| Physical environment | Metric plans on a 0.5 m grid, shafts, cars, 3D tower | **Simulate** → 3D tower; click a floor | tower-test "Every car has a shaft…" |
| Partial observability | Robots see 8 m and remember; dispatcher sees hall calls only | Floor plan: *Robot’s map* vs *True plan* | tower-test §7 |
| Multi-agent | 3,900 people, 20 robots, 18–30 cars | 3D tower, section, space–time diagram | tower-test |
| Dynamic or static (choice) | Dynamic: queues and crowds, closed doors, glare moving with the sun | Floor plan: crowds in lobbies, glare strips | — |
| Deterministic or not (choice) | Stochastic with a seed (reproducible) | *Seed* field | tower-test "A run with every floor is deterministic" |
| Obstacles | Walls, shafts, desks, closed doors, other robots | Floor plan (closed doors red) | tower-test "No robot stands inside a wall…" |
| Hindrances and affordances | Crowds (35% speed), glare (shorter lidar), full cars, transfers / shuttles, sky lobby, service lifts, repeated floors, building map | Floor plan; *Lift system* panel | tower-test "Robots given the building map walk less…" |
| **Primary: generate multiple environment options** | Genome (10 genes) + `mutateTower()`; every floor plan regenerates from the lifts | **Designer** | tower-test "300 generations…" |
| Manual: two simulations side by side, pick one, breed two more | Choose-your-own-adventure in `tower-app.mjs` | **Designer** → *Compare two, pick one* → *Generate two options* → *Keep A / Keep B*; *Your choices so far* | Browser check |
| Automated: generate → aggregate → modify → repeat for N epochs | (1 + λ) evolution on worker threads, two seeds per variant | **Designer** → *Evolve over epochs* → chart, log, *Export run (JSON)*, *Add best to the gallery* | Browser check; `tower-experiments.mjs` E5 |
| **Secondary: real-world data, real time or historic** | `realworld.mjs`: sun position, clear-sky model, Open-Meteo forecast / ERA5 archive | Right panel → *Site and time* → pick a date, *Today + live weather*, or *Load weather for this date* | tower-test "Glare: low March morning sun…"; `tower-experiments.mjs` E7 |
| A real place in 3D + time | Avery Hall coordinates, 28.9° grid; glare strips inside the sunlit façades; each robot's geographic frame | Floor plan glare strips; robot card geographic frame | — |

## Deliverables (slide deck)

| Item | Where |
| --- | --- |
| 1. URL to the simulation | GitHub Pages: `https://elianmu.github.io/spatial-ai/` |
| 2. Semantic model markdown | [SEMANTIC_MODEL.md](SEMANTIC_MODEL.md) (Mermaid diagrams render on GitHub) |
| 3. Diagrams for each requirement | SEMANTIC_MODEL.md §1–8; screenshots in `media/tower/` |
| 4. Instruction video | `media/tower/instruction-manual.mp4`, narrated, 3:35 (re-record with `node tools/record-tower.cjs`) |
| 5. Demo video | `media/tower/demo-evolution.mp4`: manual rounds, then an evolution creates a new environment, which is opened and run |
| 6. Interesting environments + behaviour | **Gallery** (`tower-gallery.json`, images `media/tower/gallery-*.png`), each with why it is interesting |

## Simulation → insight → proposal

`node tower-experiments.mjs` runs seven studies on the whole building (≈1,500 runs, three seeds each) into `tower-results/`; the **Findings** workspace and [TOWER.md](TOWER.md) report them.
