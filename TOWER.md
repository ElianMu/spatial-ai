# Robot-aware vertical circulation

**Research question.** *What happens when you put a lot of robots in a tall building, and how should its lifts, core and floors be designed for it?*

The Hearth Tower simulation (`index.html`) puts twenty service robots and 3,900 people in a 40-storey office on the Avery Hall site. Every floor has a plan generated from the lift design, and the robots scan, map and remember the floors as they work. The study follows **Simulation → Design insight → Design proposal**: each design decision below is backed by experiments that can be re-run with `node tower-experiments.mjs` (1,482 runs of the whole building, three seeds each).

> 中文摘要：一栋 40 层、每层 100 人、20 台服务机器人的办公楼，每层都有由电梯方案生成的平面，机器人只认识自己工作的楼层，边扫描边建图边记忆。比较电梯分区、空中大堂、人机共乘规则、机器人专用电梯，以及楼层布置和机器人掌握的地图。结论：机器人与人共乘拖慢人的等候；"不同乘"的时间分离反而最差；空间分离（三部机器人专用电梯）消除冲突，一部不够；机器人在楼层里找路的时间和坐电梯一样重要，楼宇把平面图交给机器人能让行程缩短约 15%。设计方案：空中大堂 + 三部全高机器人服务电梯 + 向机器人共享楼层平面。

## 1. From one floor to many floors

A cross-floor trip for a robot is more than a lift ride:

| | Single-floor navigation | Multi-floor navigation |
| --- | --- | --- |
| Map | one occupancy grid | one grid per floor, joined only at lift lobbies |
| Landmarks | dock, rooms | plus every lift lobby, by bank, which must be **seen** (or assumed from a floor with the same core) |
| Planning | A* over cells | A* on each floor, plus a choice of lift bank by walking distance, ride time and remembered waits |
| Uncertainty | where obstacles are | also *when* a car comes, whether it has room, and what the new floor looks like |
| Shared resource | corridors | cars and lift lobbies, shared with people |

The simulation models both halves: the lifts (cars, queues, sharing, transfers) and the floors (plans, scanning, memory, walking). Earlier versions kept them in two separate models; the five-floor perception model is archived at `floors.html`.

## 2. The simulation

* **Brief (fixed):** 40 storeys (ground lobby + 39), 40 × 40 m plates, 4.0 m floor to floor, 100 people per office floor, 20 robots, 30 minutes of the morning up-peak (or lunch, or the working day).
* **Environment genome (designed):** lift zones and cars per zone; an optional sky lobby with express shuttles; robot-only service lifts; the rule for how robots use passenger lifts (*fully shared*, *people first*, *separate in time*, *off-peak only*, *dedicated service lifts*); lift lobby depth; where the service lifts open; floor fit-out (varied or repeated); and the maps the building gives its robots (their own floor, ground and sky lobby, or every floor).
* **Floors:** a 0.5 m grid per floor. The core has a bay per lift bank, cars facing across a lift lobby; banks serving different heights stack, so a sky lobby frees floor area above the lower zones. Lift lobbies open only where their bank stops. Rooms on the façades, desks in between, some closed meeting rooms; an entrance hall and the robots' dock on G; a café on the sky lobby.
* **Agents:** people (reach their floor; wait in the lift lobby and spill into the corridor), robots (tasks on any floor; lidar 8 m, occupancy maps, landmarks, typical-floor reuse, A*, frontier exploration, route choice with remembered waits), lift cars (collective control by lowest estimated arrival time).
* **Timing:** rated speed by bank rise (1.6–8 m/s), acceleration per stop, 5 s doors, 1 s per person and 3 s per robot boarding. A robot takes the space of 4 people. Robots walk at 1 m/s, a third of that through a crowd, 70% in glare.
* **Real place and time:** the sun for the chosen date and time at Avery Hall (clear-sky model or Open-Meteo data) puts glare strips inside the sunlit façades; rain or cold keeps people in at lunch.
* **Space and cost:** shafts, lobbies and core per floor; a sky lobby floor counts half usable. Lift cost is an illustrative index, for ranking only.
* **Score (0–100):** people's wait ×0.30, journey ×0.15, robot trip ×0.15, separation (sharing and robot–crowd encounters) ×0.10, usable area ×0.15, lift cost ×0.15, multiplied down if queues remain at the end.

## 3. Insights

Numbers are averages of three seeds (`tower-results/*.csv`). Robot trips are door to door: walk to the lift lobby, wait, ride, walk to the task.

**Insight 1. Robots in shared lifts cost people time.** In the 3-zone, 18-car baseline, people wait 61 s with no robots, 89 s with 20 robots and 128 s with 40. 22% of people ride with a robot.

**Insight 2. Separating people and robots *in time* backfires; separate them *in space*, with enough lifts.** "Never in the same car" raises people's waits to 132 s with 20 robots. *People first* brings them down to 72 s at no construction cost, but robots wait 123 s for a car. *Off-peak only* protects people (67 s) and stretches robot trips to 470 s. Robot-only service lifts give people the robot-free wait (61 s); with three of them robot trips are the shortest of all (179 s vs 262 s shared). **One** service lift is a trap: twenty robots queue for it and a trip takes 650 s.

**Insight 3. Passenger cars shorten waits; service lifts end sharing.** Three extra shafts as passenger cars give people 43 s but 23% still ride with a robot; as service lifts, 61 s and nobody shares, with robot trips down to 179 s. With six extra shafts, three of each scores best.

**Insight 4. Zoning is decided first, and a sky lobby saves shafts at the base.** One or two zones never clear the morning queue. To reach a ≈27 s wait without robots, three zones need 21 cars and 21 shafts (84.9% usable, ≈$35M); four zones 20 (86.0%, ≈$32M); a sky lobby 24 cars but only 14 shafts at ground (86.3%, ≈$27M), because the upper zones' shafts stack above the lower ones.

**Insight 5. What robots know about the floors matters as much as the lifts.** In the proposed building a robot walks about 83 m per trip. Typical-floor memory (copying the core of floors with the same lifts) barely helps, because a robot arriving by lift already stands in the lobby it needs; the time goes into finding rooms on a floor it has never seen. A repeated fit-out lets it reuse rooms too (180 → 175 s). Giving robots the plans of the unique floors (ground, sky lobby) alone does not help. Giving them the whole building map cuts walking by 36% and trips by 15% (153 s), with 6 more tasks done in 30 minutes, and costs no shaft.

**Insight 6. Lobby depth, the service lobby's position and the sun change little.** Lift lobbies 2.4–4.2 m deep, service lifts on their own side or beside the passenger lobbies, and the sun at the equinox, midsummer or midwinter move results by a few percent at most. The lifts and what robots know decide how robots and people share the building.

## 4. Design proposal: sky lobby + robot service lifts + a building that tells robots its plans

* Four local zones of 5 cars; express shuttles (4 cars) to a **sky lobby at floor 20**, where the two upper zones start.
* **Three full-height robot service lifts** in their own shafts, stopping at every floor and opening onto their own side of the core; robots never use passenger cars.
* **A repeated typical floor per zone and a shared digital floor plan** for the robots.

| Scheme (20 robots) | Score | People wait | Robot trip | People sharing with robots | Shafts at ground | Usable area | Lifts ≈ |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 zones, shared (baseline) | 29.0 | 89 s | 262 s | 22% | 18 | 86.0% | $30.4M |
| Sky lobby, shared | 47.0 | 43 s | 286 s | 28% | 14 | 86.3% | $26.6M |
| 3 zones + 3 service lifts | 45.2 | 61 s | 179 s | 0% | 21 | 83.9% | $37.5M |
| Sky lobby + 3 service lifts | 70.6 | 27 s | 180 s | 0% | 17 | 84.2% | $33.7M |
| **… + repeated floors + building map** | **71.9** | **27 s** | **155 s** | **0%** | **17** | **84.2%** | **$33.7M** |

**Why it is good:** people get office-grade service; nobody meets a robot in a car; a robot crosses the building in one ride with no transfer and walks straight to its task; and the base of the core has fewer shafts than the 3-zone baseline. **What it costs:** 9 more cars, 1.8 points less usable area and ≈$3M more lifts than the baseline, plus keeping the building's floor plans current for the robots.

**What evolution says.** Twenty epochs of the designer from the proposal reached a higher score (76.8) by removing the sky lobby and buying cars: four conventional zones (6+5+5+7) plus the three service lifts, 19 s waits, but 26 shafts at the base, 83.1% usable and ≈$45M. Twenty epochs from the shared baseline discovered service lifts on its own (one, then people-first boarding, then dedicated use with two and three) and ended at 74.8 with five zones. Both runs agree on three robot service lifts. The score weights encode the client's brief; with more weight on rentable area, the proposal is preferred.

## 5. Reproduce

```text
node tower-test.mjs          # 32 checks: lifts, policies, space model, floor plans, robots, glare, speed
node tower-experiments.mjs   # writes tower-results/*.csv and results.json (≈25 min on 4 cores)
node server.cjs              # then open http://127.0.0.1:8088/
```

## 6. Limits

People do not walk on the plans (they appear in the lift lobby). Robot sensing has no noise and pose is exact (no SLAM). No destination dispatch, double-deck cars or stairs. Cars have constant speed between stops. Robot tasks are drawn uniformly over floors. Glare is a strip model, not a daylight simulation. Cost figures are illustrative indices, not prices.
