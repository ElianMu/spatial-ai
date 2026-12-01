# Hearth Tower / Spatial Understanding for a Service Robot

A JavaScript + Three.js simulation of a **five-storey, 48 × 30 m office building** (70 rooms on a racetrack corridor plan, 3 stair cores and 2 lifts). A service robot, MOMO, starts with no map. It explores with a simulated LiDAR and RGB-D camera, builds an occupancy map per floor, recognises rooms and objects, discovers stairs and lifts as landmarks, and keeps a hierarchical semantic scene graph:

**Building → Floor → Room → Functional zone → Furniture → Object → Part**

Ten staff members (two per floor) and an office dog share the building. Each agent keeps its own memory.

## Two scales

* **`floors.html` — the five-floor model.** One robot, MOMO, learns a building with simulated sensors, including how to find and ride its lifts.
* **`index.html` (home page) — robot-aware vertical circulation.** Twenty robots and 3,900 people share the lifts of a 40-storey office. Watch it run as a 3D tower (orbit and zoom; shafts coloured by zone, moving cars, queues and robots) or as a 2D section. Compare lift zoning, sky lobbies, robot service lifts and sharing rules; breed new lift systems in the designer; see the findings and the design proposal. Write-up: [TOWER.md](TOWER.md).

## The building

| | |
| --- | --- |
| Footprint | 48 × 30 m, 5 floors (L1–L5), 3.6 m floor-to-floor, 3.0 m ceilings |
| Plan | North and south perimeter rooms, two 3 m corridors, a central band of rooms and four open cross passages that join the corridors into a loop, so most trips have more than one route |
| Rooms | 70 rooms: 10 open workspaces, 11 meeting rooms, 12 private offices, 7 pantries / cafés, 7 print rooms, 10 restrooms, 6 lounges, 4 wellness rooms, 2 server rooms and the main lobby (programme differs per floor) |
| Vertical circulation | **West stair** (L1–L5), **East stair** (L1–L5), **Feature stair** (L1–L3 only) in glazed towers outside the façade; **Lift 1** and **Lift 2** in a central core serving every floor |
| Contents | ≈1,900 objects (114 workstations, 311 chairs, cabinets, appliances, racks…), 86 doors, 127 windows, all with colliders, parts and affordances |

The floor plan, the room programme for each floor and the furnishing rules live in `building.mjs`. Furniture is laid out procedurally per room type, then every room is checked so that its service points (litter, spills, sensor hub, anchor furniture) are reachable from its own door.

A stair carries one person per flight and goes one floor at a time; a lift carries one rider but can skip floors, so planners trade walking for waiting. The feature stair stops at L3, so a trip to L5 that only knows that stair has no route.

## What the app does (course requirements)

* **Primary function: environment designer (**Designer** workspace).** An environment is a *genome*: which stairs and lifts are in service, shut doors, hindrance and affordance regions, the dock and recycling positions, staff count and a seed. *Choose your own adventure* runs two variants side by side; you pick one and two new variants are bred from it. *Automated evolution* mutates the best environment, scores every candidate by its agents' aggregate performance and repeats for N epochs. Simulations run headlessly in Web Workers.
* **Secondary function: real place + time (**Site & time** workspace).** The building sits on the Avery Hall site in New York (rotated 28.9° like the Manhattan grid). The real sun position and hourly Open-Meteo weather (forecast, or ERA5 for historic dates) drive the 3D sun and shadows, room heat and glare hindrances. The same data is available through an MCP server (`mcp/site-data-server.mjs`).
* **Locations and distances.** Every agent is located in six frames (world, grid, topological, dock-relative, robot belief, geographic). Distances to its goal are given in five metrics (Euclidean, grid, geodesic, travel time, topological hops).
* **Performance.** Each goal type has its own measure: robot tasks per minute, latency, coverage and energy; staff trip efficiency (ideal ÷ actual time); dog trip efficiency. These combine into an environment score from 0 to 100.

See [SEMANTIC_MODEL.md](SEMANTIC_MODEL.md) for the semantic model and [REQUIREMENTS.md](REQUIREMENTS.md) for the requirement-by-requirement checklist.

## Run locally

Use Node.js. There are no npm dependencies and no build step.

```text
node server.cjs
```

Open http://127.0.0.1:8088/ for the 40-floor lift study, or http://127.0.0.1:8088/floors.html for the five-floor 3D model. Serve the pages over HTTP rather than opening the files directly. Three.js 0.170.0 loads from jsDelivr and weather from Open-Meteo, so internet access is required (without it the sun still follows the true solar geometry with a clear-sky model). The environment designer uses module Web Workers (any current Chrome, Edge, Safari or Firefox). All textures are generated procedurally at start-up, so there are no asset downloads.

## Explore

The interface has five workspaces in the left rail: **Model** (the 3D building and six view modes), **Plans** (what each agent knows, all floors), **Robot's map** (MOMO's reconstruction and scene graph), **Designer** (compare and evolve environments) and **Site & time** (real sun and weather). The right panel always shows the selected agent: its status, six location frames, five distances, performance, tasks, commands and activity.


* **Start patrol** begins autonomous exploration and facility tasks. MOMO collects litter, cleans floor spills, reads room sensor hubs, switches off lights in empty rooms, empties its bin at the recycling station and recharges at its dock.
* **View modes** (above the 3D view):
  * **Realistic 3D**: the observer's view of the true building.
  * **Robot camera**: MOMO's first-person RGB-D view.
  * **Semantic**: objects MOMO has recognised take their category colour, and floors show the room type MOMO inferred.
  * **Mapping**: MOMO's 0.25 m occupancy grid with frontiers, the live LiDAR sweep and depth points.
  * **Navigation**: the goal, the A* route, blocked cells, the robot footprint, the safety radius and the pose estimate.
  * **Scene graph**: click any object to see its relations drawn in 3D.
* **Floors**: *Whole building* (exploded) or L1–L5, in the top bar. **Full-height walls** switches from the architectural section cut to closed rooms. **Colliders** overlays every physics box on the visual geometry. **Quality** offers High (ambient occlusion + 4K shadows), Balanced or Fast.
* **03 · MOMO's reconstructed office** shows a second 3D view built only from robot memory.
* **04 · Semantic scene graph** lets you browse the robot-belief tree or the ground-truth tree, filter it (for example "handle" or "pantry") and inspect any node: attributes, relations and an error against ground truth. It also shows the Level 1–4 summary.
* **Experiments**: move a chair, close a door, open all doors, add litter. Every change reaches MOMO's map only when its sensors observe it again.

## Validate

```text
node simulation-test.mjs      # 10 original behaviour checks
node interaction-test.mjs     # 3 original pedestrian / scan-view checks
node acceptance-test.mjs      # workplace acceptance scenarios A–F and H
node designer-test.mjs        # genome, regions, frames/distances, real sun, evaluation
node tower-test.mjs           # vertical circulation: determinism, policies, space model
node tower-experiments.mjs    # re-run the tower study (writes tower-results/)
```

## What is real and what is approximated

| Capability | Status |
| --- | --- |
| LiDAR + RGB-D sensing | Simulated by 3D ray casting against colliders, with range noise. MOMO never reads the floor plan. |
| Occupancy mapping, frontier exploration, A* with footprint sweep | Implemented. |
| Pose estimation | Odometry with noise plus correlative scan-to-map matching, reported and scored (mean ≈ 3 cm). The map is registered with the simulator pose, so this is **not full SLAM** and there is no loop closure. |
| Object detection | Oracle-labelled detector that needs line of sight, field of view and size-dependent range. It gives perfect categories and instance ids. There is no learned vision model. |
| Room and zone recognition, spatial relations | Inferred from observations (rules plus geometry). |
| Manipulation | Parts, joints and grasp points are modelled for future use. MOMO has no arm, so it cannot open doors or drawers. |
| People and the dog | Keep the original idealised cell-reveal perception. |

## Source

| File | Responsibility |
| --- | --- |
| `catalog.mjs` | Object types, dimensions, colliders, parts, affordances |
| `building.mjs` | Floor plan, per-floor room programme, procedural furnishing, windows, stairs and lifts |
| `world.mjs` | Walls, doors, spatial hash, collision, ray casting, multi-floor routing, stair / lift traversal |
| `mapping.mjs` | LiDAR / depth simulation, occupancy grid, frontiers, localisation |
| `semantics.mjs` | Detection model, belief, room segmentation and recognition, zones, relations, scene graph, levels |
| `simulation.mjs` | Agents, tasks, exploration, navigation, yielding, regions, seeded events, performance |
| `env.mjs` | Environment genome, region kinds, mutation |
| `metrics.mjs` | Frames of reference and distance metrics |
| `realworld.mjs` | Site, sun position, Open-Meteo weather, solar heat and glare |
| `evaluate.mjs`, `evolve-worker.mjs`, `designer.mjs` | Headless evaluation, Web Worker, environment designer UI |
| `scene.mjs`, `furniture.mjs`, `materials.mjs` | Observer rendering and view modes |
| `robot-knowledge.mjs`, `robot-view.mjs` | Memory-only reconstruction |
| `app.mjs`, `floors.html`, `style.css` | Interface of the five-floor model |
| `tower-sim.mjs`, `tower-draw.mjs`, `tower-app.mjs`, `tower-findings.mjs`, `tower-worker.mjs`, `index.html`, `tower.css` | Vertical-circulation study: simulation, drawings, designer, findings |
| `tower-experiments.mjs`, `tower-results/`, `tower-gallery.json` | Study runs and gallery environments |
