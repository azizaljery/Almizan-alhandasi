# ResPlan sample — attribution

`plans.json` contains geometry for 6 residential floor plans (ids 9796, 704238, 4375, 5616, 288158, 2814) taken from
**ResPlan: A Large-Scale Vector-Graph Dataset of 17,000 Residential Floor Plans** — https://github.com/m-agour/ResPlan

- Licence of the data: **Creative Commons Attribution 4.0 International (CC BY 4.0)** — https://creativecommons.org/licenses/by/4.0/
- Changes made: only the keys wall, door, front_door, window, bedroom, bathroom, kitchen, living, storage, balcony, stair and
  wall_depth are kept; polygon rings are simplified (duplicate and collinear points within ~2 cm removed) and rounded to 0.01
  source units. Nothing else is altered.
- The dataset was read with a restricted unpickler (no code execution); the extraction script is not part of this repository.
- Use here: test reference only (import engine accuracy). No endorsement by the dataset authors is implied.
