# Sample Output — HydraSwarm v3.0

## Live Simulation State (tick 1,842)

```
TICK: 1842        COVERAGE: 78%        STATUS: RUNNING

AUV-0   SEARCH   BAT 91.2%   DEPTH 143m   X:312  Y:201
AUV-1   SURVEY   BAT 88.7%   DEPTH  89m   X:621  Y:455
AUV-2   SEARCH   BAT 85.1%   DEPTH 201m   X:145  Y:312
AUV-3   RTB      BAT 12.4%   DEPTH  67m   X:780  Y:543  ← returning to base
AUV-4   SURVEY   BAT 93.0%   DEPTH 178m   X:234  Y:134
AUV-5   SEARCH   BAT 79.3%   DEPTH  55m   X:467  Y:389
AUV-6   SURVEY   BAT 96.1%   DEPTH 222m   X:098  Y:521
AUV-7   SEARCH   BAT 74.8%   DEPTH 169m   X:553  Y:267
AUV-8   SEARCH   BAT 88.5%   DEPTH  93m   X:689  Y:178
```

## Coverage Progression

| Tick | Coverage % |
|------|-----------|
| 0    | 0%        |
| 200  | 18%       |
| 500  | 41%       |
| 1000 | 63%       |
| 1500 | 72%       |
| 1842 | 78%       |

## Lévy Flight Step Distribution (sample)

```
Agent AUV-1 steps: 1.2, 1.8, 0.9, 14.3, 2.1, 1.4, 0.7, 31.2, 1.9 ...
                                         ^^^                    ^^^
                              rare long jumps to new regions (Lévy property)
```

## Heatmap Grid (20×15, sample region)

```
░░░▒▒▓▓██▓▓▒░░░░░░░░   Row 4 — high coverage near center
░░▒▒▓▓▓▓▓▓▒▒░░░░░░░░   Row 5
░░░▒▒▓▓██▓▒░░░░░░░░░   Row 6
░░░░▒▒▒▒▒░░░░░░░░░░░   Row 7 — edge regions less explored
```
`░` unexplored · `▒` low · `▓` medium · `█` high density

## Browser Console (Dev Mode)

```
[HydraSwarm] Simulation started — 9 agents, 20×15 grid
[HydraSwarm] Tick 1000 — coverage: 63%, agents nominal
[HydraSwarm] AUV-3 battery critical (12.4%) — status: RTB
[HydraSwarm] Tick 1842 — coverage: 78%
```
