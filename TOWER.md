# Robot-aware vertical circulation

**Research question.** *What happens when you put a lot of robots in a tall building, and how should its lifts and core be designed for it?*

This study extends the Hearth Tower project from one robot learning five floors (`floors.html`) to twenty robots and 3,900 people sharing the lifts of a 40-storey office (`index.html`, the home page). It follows **Simulation → Design insight → Design proposal**: each design decision below is backed by a simulation that can be re-run with `node tower-experiments.mjs`.

> 中文摘要：在一栋 40 层、每层 100 人、20 台服务机器人的办公楼里，比较电梯分区、空中大堂、人机共享规则和机器人专用电梯。结论：机器人与人共乘会显著拖慢人的等候时间；"不同乘"的时间分离规则反而最差；空间分离（机器人专用井道）能完全消除冲突。设计方案是"空中大堂 + 全高机器人服务电梯"，以更少的底层井道达到良好的服务水平。

## 1. From one floor to many floors

In the five-floor 3D model, MOMO already rides lifts. That model shows what a cross-floor trip means *for one robot*:

| | Single-floor navigation | Multi-floor navigation |
| --- | --- | --- |
| Map | one occupancy grid | one grid per floor, joined only at landings |
| Landmarks | dock, rooms, service points | plus every stair landing and lift lobby, which must be **seen** before use |
| Planning | A* over cells | A* over cells **and** links; a lift skips floors but costs waiting |
| Uncertainty | where obstacles are | also *when* a car comes, whether it has room, and what the new floor looks like |
| Shared resource | corridors (yielding) | one car, one rider; arriving agents reserve the landing |

The tower model abstracts the inside of each floor and keeps the last two rows: waiting, capacity and sharing. That is where many robots change the building.

## 2. The simulation

* **Brief (fixed):** 40 storeys (ground lobby + 39), 1,600 m² per floor, 4.0 m floor to floor, 100 people per office floor, 20 robots, 30 minutes of the morning up-peak.
* **Environment genome (designed):** lift zones and cars per zone; an optional sky lobby with express shuttles; robot-only service lifts; the rule for how robots use passenger lifts (*fully shared*, *people first*, *separate in time*, *off-peak only*, *dedicated service lifts*).
* **Agents:** people (goal: reach their floor; they change at the sky lobby), robots (goal: reach the next task floor; each remembers how long it waited for each bank and chooses the faster route), and lift cars (answer hall calls by lowest estimated arrival time, collect calls in their direction, park at their lobby).
* **Timing:** constant rated speed by bank rise (1.6–8 m/s), plus per stop v/a for acceleration and braking, 5 s doors, 1 s per person and 3 s per robot boarding. A robot takes the space of 4 people.
* **Space and cost:** per floor, a 110 m² fixed core + 7.5 m² per shaft passing through + 3.9 m² of lobby per car stopping there; a sky lobby floor counts half usable. Lift cost is an illustrative index (base + rise + speed per car), for ranking only.
* **Score (0–100):** people's wait ×0.30, whole journey ×0.15, robot trip ×0.15, separation ×0.10, usable area ×0.15, lift cost ×0.15, multiplied down if queues remain at the end.

## 3. Insights

Numbers are averages of three seeds (`tower-results/*.csv`).

**Insight 1. Robots in shared lifts cost people time.** With the 3-zone, 18-car baseline, people wait 61 s with no robots, 107 s with 20 robots and 165 s with 40: about 2.6 s per robot. 31% of people ride with a robot.

**Insight 2. Separating people and robots *in time* backfires; separate them *in space*.** "Never in the same car" (a robot rides alone in an empty car) raises waits to 159 s with 20 robots, because a car that could carry 16 people carries one robot. *People first* (robots board last) keeps people at 73 s at almost no cost to robots. *Off-peak only* protects people (69 s) but more than doubles robot trips (353 s). Robot-only service lifts leave people exactly as if there were no robots (61 s), and with three of them robot trips (147 s) match fully shared lifts (157 s).

**Insight 3. A shaft for robots is worth about a shaft for people.** Adding three shafts to the baseline as passenger cars gives people 54 s; adding them as robot service lifts gives 61 s and removes all sharing.

**Insight 4. Zoning is decided first, and a sky lobby saves shafts at the base.** One or two zones never clear the morning queue in 40 storeys. To reach a ≈27 s wait without robots, three zones need 21 cars and 21 shafts (84.9% usable, ≈$35M); four zones need 20 (86.0%, ≈$32M); a sky lobby needs 24 cars but only 14 shafts at ground (86.3%, ≈$27M), because the upper zones' shafts stack above the lower ones.

## 4. Design proposal: sky lobby + full-height robot service lifts

* Four local zones of 5 cars; express shuttles (4 cars) to a **sky lobby at floor 20**, where the two upper zones start.
* **Three full-height robot service lifts** in their own shafts, stopping at every floor, beside the goods/back-of-house side of the core; robots never use passenger cars.

| Scheme (20 robots) | People wait | Robot trip | People sharing with robots | Shafts at ground | Usable area | Lifts ≈ |
| --- | --- | --- | --- | --- | --- | --- |
| 3 zones, shared (baseline) | 107 s | 157 s | 31% | 18 | 86.0% | $30.4M |
| Sky lobby, shared | 52 s | 150 s | 39% | 14 | 86.3% | $26.6M |
| 3 zones + 3 service lifts | 61 s | 147 s | 0% | 21 | 83.9% | $37.5M |
| **Sky lobby + 3 service lifts** | **27 s** | **149 s** | **0%** | **17** | **84.2%** | **$33.7M** |

**Why it is good:** people get office-grade service; nobody meets a robot in a car; a robot crosses the building in one ride with no transfer (the multi-floor problem of Section 1 is reduced to one lift lobby per floor); and the base of the core has fewer shafts than the 3-zone baseline. **What it costs:** 9 more cars, 1.8 points less usable area and ≈$3M more lifts than the baseline.

**What evolution says.** Twenty epochs of the designer, starting from the proposal, reached a higher score (73.8) with five conventional zones and the same three service lifts: 18 s waits, but 27 shafts at the base, 82.7% usable and ≈$46M. The score weights encode the client's brief; with more weight on rentable area, the proposal is preferred. Evolution from the baseline, never adding a service lift, found the cheapest good design: people-first boarding and five zones (23 s, 23 shafts, 85% usable, ≈$38M), at the price of 24% of people sharing a car with a robot.

## 5. Reproduce

```text
node tower-test.mjs          # 19 checks: determinism, mutation validity, accounting, policies, space model, speed
node tower-experiments.mjs   # writes tower-results/*.csv and results.json (≈80 s)
node server.cjs              # then open http://127.0.0.1:8088/
```

The Simulate workspace opens on a 3D view of the tower (`tower-3d.mjs`): one translucent shaft per car, coloured by zone and spanning only the floors it serves, the sky lobby as a teal slab, cars moving with the simulation, amber figures queuing at each lift lobby and teal robot cubes. The **Section** toggle shows the same run as a 2D section; add `?view=section` to the URL to open on it.

## 6. Limits

Walking inside floors is not modelled in the tower (it is in the 3D model). No destination dispatch, double-deck cars or stairs. Cars have constant speed between stops (the usual round-trip approximation). Robot tasks are uniform over floors. Cost figures are illustrative indices, not prices.
