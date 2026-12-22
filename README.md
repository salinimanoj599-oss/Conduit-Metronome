# Conduit Metronome

Conduit Metronome (Game ID: G1622) is a 2D futuristic electrical substation strategy and rhythm game built with HTML5 Canvas, CSS3, and vanilla JavaScript.

## Genre

Rhythm-based 2D strategy.

## Core gameplay

Slide a pendulum weight along a plasma-conduit metronome rail, match platform cadences and target tempos, manage restricted spotlight visibility, and avoid active voltage surges.

## Main features

- Responsive Canvas substation environment
- Pendulum weight with keyboard, mouse, and touch dragging
- Platform cadence and movement systems
- Tempo matching with near-match and synchronized feedback
- Rotating spotlight visibility cone
- Timed voltage surge warnings, arcs, and danger zones
- Collision response, health, cooldown, and recovery
- Level 1 tutorial and Level 2 finale
- Pause, restart, win, loss, and level-transition flows
- Futuristic HUD with timer and synchronization progress

## Level 1: Rhythm Training

Learn rail movement and tempo matching in a simplified, surge-free tutorial. Synchronize the required platform and confirm the alignment to complete the level.

## Level 2: Voltage Finale

Manage shifting tempos, moving platforms, rotating restricted visibility, timed electrical surges, and collision hazards. Synchronize the required finale platforms to win.

## Controls

| Action | Control |
| --- | --- |
| Slide weight left | A or Left Arrow |
| Slide weight right | D or Right Arrow |
| Drag weight | Mouse or supported touch drag |
| Confirm alignment | Space |
| Pause/resume | ESC |

## Technologies

- HTML5
- CSS3
- Vanilla JavaScript
- HTML5 Canvas

## Project structure

```text
index.html
style.css
script.js
README.md
assets/
  images/
  audio/
```

## Run locally

From the project directory:

```text
python -m http.server 8000
```

Open `http://localhost:8000` in a browser.

## Objectives and outcomes

- **Level 1:** complete the tutorial synchronization objective.
- **Level 2:** synchronize all configured finale platforms.
- **Game over:** voltage contacts reduce health to zero.
- Restart resets the current level timer, weight, platforms, cadence, surges, collision state, synchronization progress, and health.

## Testing summary

Static checks performed during final development include JavaScript syntax validation, Git whitespace/diff checks, local HTTP serving, and browser startup smoke tests. Automated end-to-end gameplay completion across all states and the full viewport matrix was not available in the final browser session. See each phase commit and the final report for phase-specific testing status.
