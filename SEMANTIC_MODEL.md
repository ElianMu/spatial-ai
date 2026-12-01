# Hearth Tower: semantic model

Yizhang Mu & Haotian Xue · Spatial AI, Columbia GSAPP, Fall 2026 (A6596-1)

**Spatial idea.** Twenty service robots work in a 40-storey office on the Avery Hall site in New York, alongside 3,900 people. A robot knows only the floor it works on. To deliver a parcel, restock a pantry or tidy a meeting room on another floor it has to find a lift lobby, choose a lift, ride (sometimes with a change at the sky lobby), and then find its way on a floor it may never have seen, scanning and mapping as it goes. As environment designer you ask: *which lifts, core and floor plans let robots and people share the building well?*

This file is the semantic model the simulation is built from. Code references are in brackets. Everything here is one simulation (`index.html`); the earlier five-floor perception model is kept as an archive (`floors.html`, [archive/SEMANTIC_MODEL-5-floor.md](archive/SEMANTIC_MODEL-5-floor.md)).

---

## 1. Entities

```mermaid
classDiagram
  direction LR
  Tower "1" *-- "40" Floor
  Tower "1" *-- "1..6" LiftBank
  LiftBank "1" *-- "n" Car
  Car "1" -- "1" Shaft : runs in
  Floor "1" *-- "1" FloorPlan
  FloorPlan "1" *-- "1" Core
  Core "1" *-- "n" LiftLobby : one per bank that stops here
  Core "1" *-- "n" Shaft : one per car that passes
  FloorPlan "1" *-- "n" Room
  FloorPlan "1" *-- "n" DeskCluster
  Room "1" -- "1" Door
  Floor "1" -- "n" HallCall
  Agent <|-- Person
  Agent <|-- Robot
  Agent <|-- Car
  Robot "1" *-- "n" FloorMap : one per floor it has seen
  Robot "1" *-- "n" Landmark
  Robot "1" --> "0..1" Task
  Environment --> Tower
  Environment --> Genome
  Environment --> SiteConditions
  class Tower{40 floors; 40 × 40 m plate; 4.0 m floor to floor; Avery Hall, grid 28.9°}
  class LiftBank{kind: local | shuttle | service; lobby floor; served floors; cars; speed}
  class Car{position; direction; load / capacity; riders; assigned calls}
  class FloorPlan{0.5 m grid 80 × 80; cell contents; zones; rooms; lobbies; doors}
  class LiftLobby{bank; mouth on the ring corridor; depth (gene)}
  class Room{kind: meeting | office | quiet | pantry | print; door open / closed}
  class FloorMap{unknown / free / occupied per cell}
  class Landmark{lift lobby by bank | room door by name | dock; assumed or seen}
  class Genome{zoneTops; cars; sky; shuttleCars; robotCars; robotPolicy; lobbyDepth; serviceLobby; fitout; robotMaps}
  class SiteConditions{clock; sun azimuth / elevation; DNI; temperature; precipitation}
```

| Entity | Key attributes | Source |
| --- | --- | --- |
| Tower | 40 floors (G + L1–L39), 40 × 40 m plates, 4.0 m floor to floor, 100 people per office floor, 20 robots | `tower-sim.mjs` `SPEC` |
| Lift bank | Local zone (serves its band from the ground or sky lobby), express shuttle (G ↔ sky lobby), robot service lift (every floor). local cars hold 16 people, shuttles 21, service lifts 8 people-equivalents; a robot takes the space of 4 people | `deriveGroups()` |
| Car | Position, direction, load, riders, hall calls it collects (collective control) | `Tower` |
| Shaft | One per car; spans the bank's lowest to highest stop; 2.6 × 2.9 m of floor on every floor it passes | `coreLayout()` |
| Floor plan | 80 × 80 cells of 0.5 m: wall, shaft, core, desk, closed door, free; zones office / corridor / lift lobby / room / core / reclaimed / hall / dock | `floorPlan()` |
| Core | A bay per lift bank, cars facing across a cul-de-sac lift lobby; banks serving different heights stack in one bay; stairs and risers in the end block and spine; a ring corridor around | `coreLayout()` |
| Lift lobby | Open only on floors where its bank stops; elsewhere closed off (shafts pass through) | `floorPlan()` |
| Room / door | Meeting rooms, offices, quiet rooms, a pantry and a print room on the north and south façades; some meeting rooms are closed | `floorPlan()` |
| Ground floor / sky lobby | Entrance hall and the robots' charging dock / hall with a café | `floorPlan()` |
| Site conditions | Sun position and irradiance for the simulated date and time (clear-sky model, or Open-Meteo measured data) | `realworld.mjs` |

## 2. Relations

```mermaid
flowchart LR
  B[Lift bank] -- serves --> F[Floor]
  B -- starts at --> LF[Lobby floor: G or sky lobby]
  S[Shaft] -- passes through --> F
  S -- stacks above --> S2[Shaft of a lower zone]
  L[Lift lobby] -- opens onto --> C[Ring corridor]
  C -- leads to --> D[Door] -- of --> R[Room]
  C -- leads to --> O[Open office / desks]
  T[Trip] -- is a list of --> LEG[Legs]
  LEG -- served by --> B
  LEG -- transfer where two banks share a stop --> LEG
  F1[Floor] -- same core signature --> F2[Floor]
```

A floor's **core signature** is the set of banks that pass through it and stop at it. Floors with the same signature have the same core, so a robot can transfer what it learned on one to the other ("typical floor"). With `fitout: 'repeated'`, they also have the same desks and rooms.

## 3. Notions of location (frames of reference)

Each robot's location in six frames (`FloorLayer.frames()`, shown on the robot card in **Simulate**):

| Frame | Example | Used for |
| --- | --- | --- |
| World (metric 3D) | x 23.4, z 11.0 m · height 48 m | Physics, 3D view |
| Grid | cell (46, 22) on L12 | Occupancy map, A* |
| Tower | floor 12 of 39 · Zone 1 | Which lift banks reach it |
| Topological | L12 · lift lobby, Zone 1 / in a car of Shuttle | Task state, wayfinding |
| Landmark-relative | 3.2, −1.5 m from the Zone 1 lobby (assumed) | Typical-floor reuse |
| Geographic | 40.80834°, −73.96118° · 71 m a.s.l. | Sun, glare, real site |

People are located by floor, queue and car; cars by height and direction.

## 4. Notions of distance (metrics)

`FloorLayer.distances()` measures a robot's distance to its goal in five ways, each with its own metric:

| Distance | Metric |
| --- | --- |
| Euclidean | metres, straight line through floors |
| Grid | cells (Manhattan) + floors |
| Geodesic | metres walkable on the robot's own map (A*) |
| Travel time | seconds: walk + ride + the lift waits it remembers |
| Topological | number of lift rides (legs) and floors |

The lift dispatcher uses floors apart and estimated time of arrival; the score uses seconds of waiting and journey.

## 5. Obstacles, hindrances and affordances

| Kind | Element | Effect |
| --- | --- | --- |
| Obstacle | Walls, shafts, core, desks, closed meeting-room doors | Not passable; a closed door fails a room task |
| Obstacle | Another robot ahead | Replan around it after 1.5 s; squeeze past after 6 s |
| Hindrance | People waiting in a lift lobby (2 per m², overflowing into the corridor) | Robots move at 35% speed; seconds counted as encounters |
| Hindrance | Glare inside a sunlit façade (low, strong sun) | Lidar range 8 → 5 m, speed × 0.7 |
| Hindrance | Full cars, queues, transfers at the sky lobby | Waiting time |
| Affordance | Express shuttles and a sky lobby | Fewer stops; upper shafts stack above lower ones |
| Affordance | Robot service lifts (own side of the core or beside the passenger lobbies) | Robots leave passenger cars; one ride to any floor |
| Affordance | Repeated typical floor, a building map given to robots | Robots reuse memory or skip exploring |
| Affordance | The charging dock on G | Task and recharge point |

## 6. Spatial agents

```mermaid
stateDiagram-v2
  [*] --> working
  working --> toTask: task on this floor
  working --> toLift: task on another floor
  toLift --> lobby: reached the lift lobby (found it on its map, assumed it, or explored)
  lobby --> waiting: hall call placed
  waiting --> riding: car arrives with room
  riding --> transfer: change at the sky lobby
  transfer --> waiting
  riding --> toTask: alight on the task floor
  toTask --> working: task done (or failed: door closed, no path)
```

| Agent | Knows at start | Senses | Goal | Measure |
| --- | --- | --- | --- | --- |
| Robot (20) | Its own floor (unless the building gives it more, gene `robotMaps`) | 2D lidar, 72 rays, 8 m (5 m in glare); sees lift lobbies and doors | Tasks: deliveries, pantry and print restocking, tidying rooms, recharging | Trip time door to door, walking distance, lift wait, transfers, tasks failed |
| Person (3,900) | Their floor and the lift banks | — | Reach their floor | Wait, journey, share of rides with a robot |
| Car (12–30) | Hall and car calls | Load | Serve calls | Load, stops |

**Memory.** A robot keeps an occupancy map per floor (unknown / free / occupied), landmarks (lift lobbies by bank, room doors by name, the dock), and a running wait estimate per lift bank (starting at 15 s). On a new floor whose core signature matches a floor it knows, it copies the core and assumes the lobbies are where they were (marked *assumed* until seen); with a repeated fit-out it also copies desks and rooms.

**Planning.** A* on the robot's own map, 8-connected, no corner cutting. Unknown cells are optimistic; crowds and glare cost more; other robots are avoided after a block. Replanning every 20 s or when a new obstacle appears on the path. Frontier exploration when the goal (a room it has not seen, a lobby it does not know) is not yet on its map. Before a trip it compares routes (each passenger bank, or the service lift) by walking distance on its map + ride time + remembered waits.

## 7. Environment and its generation

Physical (metric plans, shafts, cars, sun), partially observable (robots see 8 m and remember), multi-agent (people, robots, cars), dynamic (queues, crowds, glare, closed doors), stochastic with a seed (reproducible).

**Genome** (`tower-sim.mjs`, `presets()`): `zoneTops`, `cars` (per zone), `sky` (which zone boundary becomes a sky lobby), `shuttleCars`, `robotCars`, `robotPolicy` (shared / people first / separate in time / off-peak / dedicated), `lobbyDepth` (2.4–4.5 m), `serviceLobby` (back / shared), `fitout` (varied / repeated), `robotMaps` (own / transfer / building). The brief (40 floors, 100 people per floor, 20 robots, scenario) stays fixed. Changing the lifts regenerates every floor plan.

```mermaid
flowchart LR
  G[Genome] --> L[Lift banks] --> C[Core layout] --> P[40 floor plans]
  P --> SIM[Simulate 30 min: people, cars, robots scanning and mapping]
  SITE[Site + date: sun, glare, weather] --> SIM
  SIM --> M[Performance: waits, robot trips, sharing, encounters, core area, cost]
  M --> S[Score]
  S -- manual: keep A or B --> G
  S -- automatic: 1 + λ evolution, N epochs --> G
```

**Score** (`Tower.performance()`): a weighted sum of people's wait (30%), journey (15%), robot trip time (15%), separation (10%, share of people riding with a robot and robot–crowd encounters), usable area (15%) and lift cost (15%).

## 8. Real place and time

The tower stands on the Avery Hall site (40.8083° N, 73.9613° W), the building grid turned 28.9° like Manhattan's. For the simulated date and time (morning scenario 8:30, lunch 12:15) `realworld.mjs` computes the sun's azimuth and elevation and the direct irradiance, from a clear-sky model or measured Open-Meteo data (forecast or ERA5 archive). Low, strong sun puts glare strips inside the sunlit façades on floors above L5 (`glareAt()`), which shortens the robots' lidar and slows them; rain or cold keeps people in the building at lunch (`lunchFactor()`). Each robot's geographic frame converts its local position to latitude, longitude and height.
