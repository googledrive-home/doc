# Open world

The Open world project is a C++17 / raylib game foundation with a browser 3D preview for rapid iteration.

## Project files

- src/main.cpp — native C++ game prototype.
- src/world_layout.hpp — 5,000 m × 5,000 m world bounds and zones.
- tests/world_layout_tests.cpp — fast world-layout tests.
- preview.html — browser-based Three.js preview opened from the Home game hub.

## Build the native C++ project

Requires CMake 3.20+, a C++17 compiler and an internet connection on the first configure (CMake downloads raylib 5.5).

    cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
    cmake --build build --config Release
    ctest --test-dir build --output-on-failure

## Browser preview controls

- WASD to walk / drive; the requested reversed horizontal layout is used: A moves right and D moves left.
- Shift to sprint.
- E to enter or leave a nearby car or bicycle.
- C cycles camera modes; the Settings panel also selects the mode.
- Right mouse button / click captures the mouse; Escape releases it.
- Car and bicycle: W/S accelerate and brake, A/D steer.
- Aircraft: W/S throttle, A/D turn, Up/Down pitch.

## Implemented in this iteration

- Expanded world bounds to 5 km × 5 km.
- Reworked city/residential block placement to leave roads and pavements clear.
- Higher-detail procedural car body, glass, grille, lamps, wheels and rims.
- Bicycle rider with visible mount / dismount transition, pedalling and planted-foot idle pose; lean while steering.
- Vehicle collision response, vehicle damage and damaged building surfaces.
- Trees sway with wind and can fall after sufficiently fast vehicle impacts.
- Ambient pedestrian walkers, AI road traffic, AI cyclists, pavement routes and a signalised junction.
- Live settings for graphics quality, time of day, weather, pedestrian density, traffic density, wind and driving assists.
- Third-person, first-person and close camera modes.
- Low-cost default rendering with no real-time shadows.

This remains an evolving prototype, not a finished realism simulation. The browser preview is the fast test bed; the native C++ project will continue to receive equivalent core systems. The supplied art is procedural placeholder geometry until visual-reference screenshots and licensed assets are added.
