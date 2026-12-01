# Hearth Tower: service robots in a 40-storey office

Yizhang Mu & Haotian Xue · Spatial AI, Columbia GSAPP, Fall 2026 (A6596-1)

One JavaScript + Three.js simulation of a **40-storey office on the Avery Hall site in New York**. 3,900 people and 20 service robots share its lifts. Every floor has a real plan, generated from the lift design: a core with a bay per lift bank, lift lobbies only where a bank stops, a ring corridor, desks, and meeting rooms, offices, a pantry and a print room on the façades.

The robots know only the floor they work on. They scan with a simulated 2D lidar, build an occupancy map of every floor they visit, remember lift lobbies, room doors and the dock as landmarks, reuse what they learned on one floor on floors with the same core, and plan with A* on their own maps. To work on another floor they choose a lift bank (or a robot-only service lift), queue with people, ride, change at the sky lobby when needed, and find their way on arrival. The sun position and weather for the chosen date put glare inside the sunlit façades and keep people in at lunch.

As environment designer you change the lifts, the core and the floors, and see what that does to people's waits, robots' trips, human–robot sharing, usable area and cost. Write-up of the study: [TOWER.md](TOWER.md).

## What the app does (course requirements)

* **Simulate.** A 3D tower (orbit, zoom, click a floor), a 2D section and a space–time diagram of every car. Below them the plan of the selected floor, as it is (*True plan*) or as the selected robot knows it (*Robot's map*), and a card for the selected robot: its task, its location in six frames, its distance to the goal in five metrics, and what it remembers.
* **Primary function: generate environments (Designer).** An environment is a *genome* of ten genes: zone tops, cars per zone, sky lobby, shuttles, robot service lifts, robot sharing policy, lift lobby depth, where the service lifts open, floor fit-out (varied or repeated typical floor) and what map the building gives its robots. *Compare two, pick one* runs two variants side by side; you keep one and two more are bred from it. *Evolve over epochs* scores variants on two seeds in Web Workers and keeps the best for N epochs.
* **Secondary function: real place and time.** *Site and time* picks a date (or today with live Open-Meteo weather, or a historic date from the ERA5 archive). The true sun position and irradiance drive glare; temperature and rain drive the lunch scenario.
* **Gallery** of designed and evolved environments, each with why it is interesting, and **Findings** from the batch experiments.

See [SEMANTIC_MODEL.md](SEMANTIC_MODEL.md) for the semantic model and [REQUIREMENTS.md](REQUIREMENTS.md) for the requirement-by-requirement checklist.

## Run locally

Use Node.js. There are no npm dependencies and no build step.

```text
node server.cjs
```

Open http://127.0.0.1:8088/. Serve the page over HTTP rather than opening the file directly. Three.js 0.170.0 loads from jsDelivr and weather from Open-Meteo, so internet access is needed for the 3D view and measured weather (without weather data the sun follows the true solar geometry with a clear-sky model). The designer uses module Web Workers (any current Chrome, Edge, Safari or Firefox).

## Validate and reproduce

```text
node tower-test.mjs           # 32 checks: lifts, policies, space model, floor plans, robots, glare, speed
node tower-experiments.mjs    # re-run the study on worker threads (writes tower-results/)
node tools/record-tower.cjs   # re-record the instruction and demo videos (needs Playwright)
python3 tools/narrate-videos.py manual|demo <dir> <voice.onnx>   # add the synthetic English voice
node tools/shoot-gallery.cjs  # re-shoot the gallery images
```

## What is real and what is approximated

| Capability | Status |
| --- | --- |
| Lift dispatching | Collective control with estimated time of arrival; rated speeds by rise; door and stop times. No destination dispatch. |
| People | Arrive by the scenario's demand curve; they wait in lift lobbies and ride, but do not walk on the floor plans. |
| Robot sensing | 2D lidar simulated by ray casting on the true plan with no noise; robots never read the plan otherwise (unless the building gives them its map). |
| Mapping, landmarks, typical-floor reuse, A*, frontier exploration | Implemented on a 0.5 m grid. Pose is exact (no SLAM). |
| Floor plans | Generated: a core from the lift banks, then rooms and desks seeded per floor. Stairs and risers are a fixed block. |
| Sun and weather | True solar position for the site and date; clear-sky irradiance or Open-Meteo measurements. Glare is a strip inside each sunlit façade above L5. |
| Cost and area | Lift cost per car and rise, shaft and lobby area per floor: rough planning figures, not a quantity survey. |

## Archive: the five-floor perception model

The project began as a five-storey, 48 × 30 m office in which one robot, MOMO, learns the building with simulated lidar and an RGB-D camera, recognises rooms and objects and builds a semantic scene graph. It is kept at `floors.html` (with `app.mjs`, `building.mjs`, `simulation.mjs` and friends, and its own tests: `node simulation-test.mjs`, `node designer-test.mjs`, …). Its semantic model and requirement table are in [archive/](archive/). The 40-storey tower replaces it as the submitted simulation.

## Source

| File | Responsibility |
| --- | --- |
| `tower-sim.mjs` | Brief, genome, lift banks, cars and dispatching, people, robot trips, space and cost model, score |
| `tower-floors.mjs` | Floor plans from the lift design, robots on the floors (lidar, maps, landmarks, memory reuse, A*, exploration), crowds, glare, frames and distances |
| `realworld.mjs` | Site, sun position, Open-Meteo weather |
| `tower-3d.mjs`, `tower-draw.mjs`, `tower-floorview.mjs` | 3D tower, section and space–time diagram, floor plans |
| `tower-app.mjs`, `index.html`, `tower.css` | Interface: simulate, designer, gallery, findings, method |
| `tower-worker.mjs` | Headless evaluation in Web Workers |
| `tower-experiments.mjs`, `tower-results/`, `tower-findings.mjs` | Batch study and its findings page |
| `tower-gallery.json`, `media/tower/` | Gallery environments, screenshots and videos |
