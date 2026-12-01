# Final-submission requirements → where they are met

Spatial AI, Columbia GSAPP Fall 2026 (A6596-1). Each row names the brief's requirement, where the code implements it, how to show it in the app, and the automated check (`node designer-test.mjs`, `node simulation-test.mjs`, `node interaction-test.mjs`, `node acceptance-test.mjs`).

| Requirement | Implementation | Show it in the app | Evidence |
| --- | --- | --- | --- |
| Baseline simulation from a semantic model | `SEMANTIC_MODEL.md`; `building.mjs` + `env.mjs` `defaultGenome()` | Open the page: the **Model** workspace shows the whole building running the baseline | Acceptance A–H |
| ≥ 2 notions of location; a location relative to each frame | `metrics.mjs` `frames()`: world, grid, topological, landmark (dock), belief, geographic | Right panel → *Where it is, in six frames* (pick any agent in the selector) | designer-test "Six frames…" |
| ≥ 2 notions of distance, each with its own metric | `metrics.mjs` `distances()`: Euclidean (m), grid (cells + floors), geodesic (m), travel time (s), topological (hops) | Right panel → *How far to its goal* | designer-test "Six frames…" |
| ≥ 2 kinds of spatial agents | Robot, people, dog (`simulation.mjs`) | Agent selector at the top of the right panel; the teal pin marks the selected agent | simulation-test |
| Limited knowledge, but they scan | Empty memories; cones, ranges, occlusion; scan turns | **Plans** workspace → *One agent*; vision cones in the Model | simulation-test "Limited initial knowledge", "Finite cone…" |
| Spatial memory: landmarks reused for later decisions | Landmarks (dock, hubs, recycling, landings, lift lobbies, rooms); reuse counter; wayfinding signs | Right panel → *Landmarks reused*; **Plans** → *Recent landmarks* | simulation-test long run (`reuse > 0`) |
| ≥ 1 goal per agent | Robot: facility tasks; staff: reach destinations; dog: find a resting spot | Status line, to-do list | Long runs |
| Measurable performance per goal type | `Simulation.performance()` | Right panel → *How well everyone is doing* (score breakdown + one table per goal); score in the top bar | designer-test "Headless evaluation…" |
| Planning ahead with limited knowledge | A* on each agent's own memory, with region costs and known stairs and lifts; frontier exploration | *Navigation* view: goal, route, blocked cells | Acceptance D, designer-test "Planners avoid…" |
| Physical environment | Metric 3D building, colliders, ray-cast sensors | **Model** (six view modes) | Acceptance F |
| Partial observability | Sensors with range, field of view and occlusion; unknown floors | *Mapping* view; *Robot camera* | Acceptance A |
| Multi-agent | 12 agents by default, shared stairs and lifts, yielding | Whole-building view | Interaction tests |
| Dynamic (choice) | Doors, moved furniture, new litter, spills, the moving sun | Right panel → *Change the building now*; *Activity* feed | Acceptance E |
| Deterministic or not (choice) | Stochastic with a seed (reproducible) | Event feed shows *Environment* events | designer-test "Stochastic … seeded" |
| Obstacles | Walls, furniture, closed doors, out-of-service links | Red barriers on links, closed doors | designer-test "Genome controls…" |
| Hindrances and affordances | `env.mjs` `ZONE_KINDS`: wet floor, crowd, works, glare / fast lane, charging strip, wayfinding | Coloured floor regions in the Model; legend in **Designer** | designer-test "Hindrances slow…", "Wayfinding…" |
| **Primary: generate multiple environment options** | `env.mjs` genome + `mutate()`; `evaluate.mjs`; `evolve-worker.mjs`; `designer.mjs` | **Designer** workspace | designer-test |
| Manual: two simulations side by side, pick one, breed two more | `designer.mjs` choose-your-own-adventure | **Designer** → *Compare two, pick one* → *Generate two options* → *Keep A / Keep B*; changes are ringed in orange; *Your choices so far* | Browser check |
| Automated: generate → aggregate performance → modify → repeat for N epochs | `designer.mjs` `evolve()` (1 + λ) | **Designer** → *Evolve over epochs* → set *Epochs* → *Evolve* (each variant scored on two seeds); chart, log, *Export run (JSON)* | Browser check |
| **Secondary: real-world data, real time or historic** | `realworld.mjs` (Open-Meteo forecast and ERA5 archive) + `mcp/site-data-server.mjs` | **Site & time** → *Jump to now* (real time) or pick a past date → *Load weather for this date* | designer-test "True sun position…", "Sun drives…" |
| A real place in 3D + time | Avery Hall coordinates, 28.9° grid rotation, sun vector in 3D, hourly time series | 3D sun and shadows move with the site clock; geographic frame per agent | designer-test |

## Deliverables (slide deck)

| Item | Status |
| --- | --- |
| 1. URL to the simulation | GitHub Pages: `https://elianmu.github.io/spatial-ai/` (after pushing and enabling Pages) |
| 2. Semantic model markdown | `SEMANTIC_MODEL.md` (with Mermaid diagrams, rendered by GitHub) |
| 3. Diagrams for each requirement | Mermaid diagrams in `SEMANTIC_MODEL.md` (§1–9); tower study figures in `media/tower/` (`finding-1…4.png`, `simulate-*.png`, `designer-*.png`) |
| 4. Instruction-manual video | `media/tower/instruction-manual.mp4` (≈2:10, shows the 3D tower and the section, captions, no audio; re-record with `node tools/record-tower.cjs`); 3D model: follow `DEMO.md` |
| 5. Demo video | `media/tower/demo-evolution.mp4`: two manual rounds, then a 10-epoch evolution creates a new lift system, which is opened and run |
| 6. Interesting environments + agent behaviour | **Gallery** in `index.html` (home page) (`tower-gallery.json`, images `media/tower/gallery-1…8.png`, each with why it is interesting). For the 3D model: use **Designer** → *Export run (JSON)* and screenshots of the best plans; `DEMO.md` lists what to show |

## Direction B: robot-aware vertical circulation (`index.html` (home page))

The tower study answers the advisor's feedback with the same course requirements, at the scale of a 40-storey building. Write-up: [TOWER.md](TOWER.md).

| Requirement | Implementation | Show it in the app | Evidence |
| --- | --- | --- | --- |
| Semantic model | `SEMANTIC_MODEL.md` §9 (tower, floors, zones, shafts, cars, hall calls, people, robots) | **Method** workspace | — |
| ≥ 2 notions of location / distance | Floor index, height, zone, queue/car position; floors apart, metres of rise, ride time, legs, expected wait | 3D tower and section view; right panel | tower-test |
| ≥ 2 kinds of agents with goals and measures | People (wait, journey), robots (trip time, transfers), cars (load) | **Simulate** → right panel *How well it works* | tower-test |
| Limited knowledge, memory reused | Robots start without knowing how busy each bank is and learn a wait estimate per bank, then choose routes with it | Simulate with *Robot service lifts* = 2 and *Fully shared*: robots split between banks | `tower-sim.mjs` `robotStep` |
| Multi-agent, dynamic, stochastic with seed | 3,900 people + 20 robots, arrivals and tasks from the seed | Space–time diagram | tower-test "same seed …" |
| Obstacles, hindrances, affordances | Full cars, queues, transfers / express shuttles, sky lobby, service lifts | 3D tower, section, core plan | — |
| **Generate multiple environments** (manual + automated) | `mutateTower()`, `tower-worker.mjs`, designer in `tower-app.mjs` | **Designer** → *Compare two, pick one*; *Evolve over epochs* | tower-test "300 generations…" |
| Interesting environments + behaviour | `tower-gallery.json` (8 environments with notes) | **Gallery** | — |
| Simulation → insight → proposal | `tower-experiments.mjs` → `tower-results/` | **Findings** | `tower-results/*.csv` |
