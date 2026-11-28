# Open world

A first playable slice of a larger C++ open-world project. The initial layout is 2,000 m × 2,000 m and is designed to grow system by system.

## Project layout

- src/main.cpp — native C++ / raylib prototype.
- src/world_layout.hpp — world dimensions and zone definitions.
- tests/world_layout_tests.cpp — small layout tests.
- preview.html — browser 3D preview for quick play-testing from the Home game hub.

The browser preview is a rapid iteration sandbox; the C++ executable is the native-code foundation. The first pass uses procedural placeholder geometry. The visual style and assets can be replaced when reference screenshots arrive.

## Native build

Requires CMake 3.20+, a C++17 compiler and an internet connection on the first configure so CMake can download raylib 5.5.

    cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
    cmake --build build --config Release
    ctest --test-dir build --output-on-failure

Run the OpenWorld executable from the build directory.

## First slice

- Procedural 2 km × 2 km world layout with downtown, residential streets, countryside, woodland and a small airport.
- Third-person player movement.
- Enterable car and bicycle, plus a basic aircraft model at the airfield.
- Ambient pedestrians and simple moving road traffic.
- Low-cost placeholder geometry to establish world scale and input feel.

The initial vehicle movement is a simple prototype, not a finished realistic physics simulation. Later iterations will add collision, suspension, tyre grip, bicycle balance, aircraft handling, NPC schedules, house interiors, streamed assets, level of detail, weather, day/night and graphics settings.
