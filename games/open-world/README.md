# Open world

The Open world project is a C++17 / raylib game foundation with a browser 3D preview for rapid iteration.

## Project files

- src/main.cpp — native C++ game prototype.
- src/world_layout.hpp — 5,000 m × 5,000 m world bounds and zones.
- src/save_system.hpp — versioned native save format with validation and safe replacement.
- src/environment_system.hpp — season, weather, daylight, surface and road-grip rules.
- src/npc_system.hpp — deterministic daily NPC activity and destination schedules.
- src/animal_system.hpp — lightweight wildlife and companion-pet behaviour.
- src/interior_system.hpp — interior movement boundaries and animated door state.
- src/water_system.hpp — lake/pond bounds, depth, swimming and boat handling rules.
- src/vehicle_physics.hpp — lightweight car drivetrain, braking, steering, drag and tyre-grip model.
- src/economy_system.hpp — store purchases, starter jobs, timed shifts and garage repair costs.
- src/public_transport_system.hpp — timed town-bus route, stops, fares and passenger boarding rules.
- src/mission_system.hpp — checkpoint activities, time limits and cash rewards.
- src/vehicle_customization_system.hpp — paint presets, engine/tyre/suspension upgrades and their handling effects.
- src/emergency_system.hpp — emergency unit dispatch, weather-sensitive response and nearby traffic yielding.
- src/property_system.hpp — house purchases, seven-day rentals, keys, locked-door access and resale.
- src/aircraft_physics.hpp — engine thrust, drag, lift, pitch, bank, yaw and landing configuration.
- src/vehicle_damage.hpp — collision deformation, bumper sag, broken-light and cracked-glass visual states.
- src/world_editor.hpp — place/remove world objects and persist custom map layouts.
- tests/world_layout_tests.cpp — fast world-layout tests.
- preview.html — browser-based Three.js preview opened from the Home game hub.


## Browser preview improvements

The browser preview is the playable entry linked from the home screen. The current development branch includes a much denser low-poly town, vehicle and house interactions, daily world systems, night lighting and local co-op.

### City density and performance

- Downtown generation places **20 buildings in each 200 m × 200 m block** (1,280 generated downtown buildings across the district).
- Residential generation includes **912 enterable homes and 12 four-floor apartment buildings**; each apartment has furnished levels, lift access and resident characters.
- Building bodies, roofs, windows and doors use instanced meshes. Roadside trees are instanced too, repeated box geometry is cached, and building collision/door searches use a spatial grid.
- Sidewalk segments stop at junctions, road markings are interrupted at crossings and the urban terrain is flattened under roads.
- The renderer uses a reduced pixel ratio and disables real-time shadows. This is a performance target, not a device-independent 30 FPS guarantee.

### Vehicles and controls

- Cars have the correct forward axis, a detailed low-poly body and a visible cockpit. Press **C** to choose first-person; move the mouse to look around.
- Press **E** beside a vehicle to enter. Traffic cars eject the driver and are rebuilt as full player cars when taken. Traffic bicycles can also be mounted.
- Car doors, vehicle entry/exit, wheel rotation and bicycle rider movement are animated.
- **W/S** accelerate and brake/reverse, **Space** applies stronger braking, and **A/D** steer.
- Engine/tyre upgrades, paint changes, repairs and additional vehicle purchases are available from **Town & garage** near the downtown square.

### World systems

Open **Town & garage** from the pause menu or press **J**:

- Residents have simple day/night routines, commute-speed changes and a flee response to fast nearby vehicles.
- Parcel delivery, taxi, cycle-courier, street-sprint, cycle-trial and car-meet activities award cash.
- Homes can be claimed and their reusable furnished interior palette can be changed.
- A rotating daily event calendar, 16 collectible discoveries and a local map editor are available.
- The world editor can place buildings, trees and lamps, undo the last placement and save layouts in browser storage.
- A local split-screen mode is available. Player 2 uses **Numpad 8/5** to move, **Numpad 4/6** to strafe and **Numpad 7/9** to turn. This is local co-op, not online multiplayer.

### Lighting and seasons

- The automatic world clock advances through day and night. Use Settings to hold a chosen time or change season.
- Night lowers ambient and sky illumination, darkens the fog/road palette, lights building windows and activates nearby street lamps and player-car headlights.
- Rain/storm reduce road grip; season presets change ground and foliage colours.

### Home screen

The home-screen **Open World Roadmap** tile opens `ideas.html`, which keeps the ten-feature plan and its next-step concepts visible.
  
- Walk into a building's front entrance to open the door and enter; press **E** inside to leave.
- **Escape** releases mouse capture first; press it again to open the pause menu. **F2** opens activities directly.
  
The native C++ project remains separate from this browser preview; the changes above target the browser version opened from the Home game hub.


## Enterable building and interior improvements

The follow-up building pass replaces each full solid building cube with an instanced wall shell that has a real ground-floor doorway opening. Façades now include repeated window panes, frames, sills, corner trims, roof equipment, procedural low-poly concrete/roof textures and textured shop signs. The doorway and each building shell are still represented by spatially indexed collision, with an opening activated during the door animation.

- Walk into the front entrance of a house, shop, office or apartment. The door opens automatically and the matching furnished interior loads; **E** remains available as an interaction fallback.
- Homes have a living room, kitchen and bedroom, with interactive drawers, cupboards, wardrobes, casement windows, a television, light switch and collectible keys/coins.
- Shops, cafes and offices have distinct furnished interiors with shelves, counters, seating, workstations and staff/customers. Apartment buildings have four furnished floors, residents and lift access.
- Press **E** near an interior object to use it. Move to the front door and press **E** to leave.
- Player motion now resolves movement separately on each axis, allowing the character to slide along walls instead of freezing on diagonal collisions. If a legacy save has the player inside a wall, movement automatically pushes them to a clear side; press **R** for emergency recovery.
- Exterior building shells, windows, doors, signage and roof details remain instanced to keep draw calls controlled.

## Build the native C++ project

Requires CMake 3.20+, a C++17 compiler and an internet connection on the first configure (CMake downloads raylib 5.5).

    cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
    cmake --build build --config Release
    ctest --test-dir build --output-on-failure

## Browser preview controls

- **WASD** move / drive; **Shift** sprint; **E** interact, enter or leave; **R** rescue; **C** cycle camera.
- **Click** the world to capture the mouse. **Escape** opens the compact pause menu (or closes the active panel); use Resume to return to play.
- The gameplay HUD is intentionally minimal: area/time/weather at the top-left, interaction guidance at the bottom-left, minimap and speed at the bottom-right. Activities, Town & garage, Settings and Ideas are in the pause menu.
- Cars and bicycles: **W/S** accelerate and brake/reverse, **Space** stronger braking, **A/D** steer. In the car cockpit, mouse movement looks around.
- Aircraft: **W/S** increase and reduce throttle, **Space** reduces throttle quickly, **A/D** bank left/right, and **Up/Down** adjust the pitch aim point. Mouse-right banks right and mouse-up raises the nose; speed-dependent lift, drag, stall warnings and aerodynamic stalls are modelled separately for each aircraft.
- Aircraft models include a Cessna 172, Boeing 737 and F-16. Approach a parked aircraft and press **E** to board; build airspeed before take-off, manage bank and angle of attack, and land before exiting.
- Use **Spawn vehicle** in the HUD or pause menu to select saloon, SUV, pickup, sports/electric car, taxi, van, bus, coach, freight/refuse truck, fire engine or aircraft and spawn it nearby.
- The mission board includes the Community Aid Run and Airfield Survey. Residential blocks also include multi-floor apartment buildings with furnished rooms, lift access and residents; shop, cafe and office interiors include staff/customers.
- **F2** opens timed activities; use **1–3** to choose a route, **Enter** to start and **Backspace** to cancel. **J** opens Town & garage.
- Browser progress (wallet, position and active mission checkpoint) is stored locally in the current browser.

## Implemented in this iteration

- Expanded world bounds to 5 km × 5 km.
- Reworked city/residential block placement to leave roads and pavements clear.
- More detailed procedural saloon model with glazing, grille, bumpers, lamps, wheels and rims.
- Visible bicycle mount / dismount, leg pedalling, a planted foot while stationary and lean while steering.
- Character, building, tree and vehicle collision checks; vehicle damage, visible building wear and falling trees after hard impacts.
- Ambient pedestrians on town and residential pavements, AI road traffic, AI cyclists and a signalised junction with red-light stopping.
- Live browser settings for graphics quality, time of day, weather, pedestrian density, traffic density, wind and driving assists.
- Third-person, first-person and close camera modes for both walking and vehicles.
- Low-cost default rendering; optional high-quality shadows in the browser preview.
- Native C++ settings shortcuts: O opens settings, 1 cycles weather, 2 advances time by an hour, 3/4 change pedestrians, 5/6 change traffic, 7 cycles seasons, C cycles cameras.
- Native save/load: F5 saves and F9 loads; the most recent session is also restored at startup and saved on exit. Save format version 11 preserves player/camera state, world/environment settings, vehicles and their upgrades/flight systems, house condition/doors/lights, owned/rented property, tree state, economy, bus passenger state and mission/emergency progress. Versions 1–10 remain readable.
- Four seasonal palettes and daylight lengths, six selectable weather states (clear, cloudy, rain, fog, snow and storm), visible snowfall, winter roof/tree cover, accumulating wetness/snow and weather/season-dependent road grip in the native simulation.
- Browser mission mode: City Loop, Airport Run and Woodland Trip offer timed checkpoint routes with visible next-checkpoint beacons and cash rewards. The browser preview saves wallet, player position and active mission progress locally.
- First native aircraft-physics pass: the aircraft uses an engine/throttle model, aerodynamic drag, speed-dependent lift, pitch and bank controls, yaw response, landing gear and flaps. I starts/stops the engine, G toggles landing gear (retraction is blocked until airborne), F toggles flaps, W/S adjusts throttle, Up/Down pitches and A/D banks. The aircraft HUD shows engine RPM, throttle, altitude, speed and landing configuration. Storms reduce thrust performance. This is a simplified flight model, not a certified aerodynamic or full cockpit simulation.
- First native property-ownership pass: one starter home remains unlocked; other residential houses start locked. Press E at a locked front door or P nearby to view its price; B purchases the selected home and grants a key; R rents it for seven in-game days; X ends a rental early without a refund. F opens/closes doors, K locks/unlocks a door when you own or rent it, and S sells your owned house for 70% of its purchase value. Ownership, rent balance/time and lock state persist in save format version 11; versions 1–10 remain readable. Multiple-property portfolios are not implemented yet.
- First native emergency-services pass: F3 opens a dispatch panel; left/right choose police, ambulance or fire engine; K sends the selected unit from its station to the player, bus or active vehicle position. A simple procedural response vehicle travels to the incident, and nearby AI traffic slows to yield. The response is saved in save format version 11. This is a straight-line first pass with placeholder vehicle models; road-following, sirens, incident generation and full dispatch AI remain future work.
- First native vehicle customisation pass: at the garage, park the starter car nearby, open the garage with E, then press U. P changes paint ($50), G buys engine power, Y upgrades tyres and I upgrades suspension. The upgrade levels change the player car physics and persist in save format version 11; versions 1–10 remain readable.
- First native mission/activity pass: City Loop, Airport Run and Woodland Trip provide checkpoint routes with time limits and cash rewards. F2 opens the activity panel, Left/Right select a route, K starts it and M cancels an active attempt. Progress, elapsed time and completion/failure state are saved in format version 11. A player-created mission editor is still outstanding.
- First native public transport pass: one town bus loops through eight marked stops in the downtown grid, dwells at each stop, and can be boarded/exited with E. Tickets cost $3 and update the player wallet; the passenger camera follows the bus and the HUD shows its stop/passenger count. Save format version 11 also preserves the bus route position, stop timer and passenger state. This is one bus route only; taxis, trains and route planning remain future work.
- First native economy pass: the downtown map now has a corner shop, cafe and garage interaction system, groceries/meals/repair parts inventory, job applications, 120-second starter shifts with wages and paid vehicle repair. Garage repairs also consume a repair part purchased at the garage. Money, inventory, job and shift progress persist in save format version 11; versions 1–10 remain readable.
- First native world-editor pass: F4 enters editor mode; Left/Right choose tree, bench, street lamp or small building; Up/Down change scale; A/D rotate; E places the selected object in front of the player; U removes the nearest placed object; K saves the edited layout to `open_world_world_edit.dat`. The editor checks map bounds, water, existing buildings/trees and overlap with other placed objects; placed buildings, trees and street furniture also block movement. This is a placement editor, not yet a terrain sculptor or full road/mission authoring suite.
- First native damage/deformation pass: collision damage now visibly dents the bonnet/body, drops the bumpers, cracks the windscreen and can break headlights. At the garage, buy repair parts with B and use R to restore the starter car; repairs consume a part and charge according to damage.
- First native car-dynamics pass: the player car now uses a tested power/drag/rolling-resistance model, automatic six-speed gearing, brake input (Space), steering geometry, grip-limited yaw and low-grip lateral slip. Gear and RPM are shown in the HUD. This remains a lightweight approximation, not full suspension, differential or tyre-contact physics.
- First native water/boat pass: a main lake and woodland pond have visible water surfaces; the player can swim through them at a reduced pace, and a motorboat can be boarded with E, steered with A/D and driven with W/S. Boat movement is constrained to navigable water, while storm, fog, rain and winter conditions change handling and speed. Water and boats use simple procedural geometry and are not full fluid physics.
- First native home-interior pass: the 48 residential plots are recognised as enterable homes; approach a front door and press E to open it, then E again after the animation to enter. The interior contains a living area, kitchen, bedroom and bathroom furnishings. F toggles the door, L toggles interior lights, and E exits after the door opens. Door angle, open/closed state and lighting persist in save files.
- First native wildlife/pet pass: deer, foxes, rabbits, birds, dogs and cats spawn in simple habitat/residential areas. Animals have low-cost roaming, startle/flee behaviour, birds gain altitude, and a dog companion follows the player. These are procedural placeholder models and basic behaviours, not full animal AI.
- First native NPC schedule pass: existing pedestrians now switch between sleeping, home, commuting, work, lunch, shopping and evening leisure based on the in-game clock. Time advances continuously at one in-game minute per real second (a 24-minute game day), with key 2 still available for an hour jump. Each pedestrian has a small deterministic schedule offset and moves between simple home/work/cafe/shop waypoints; wet and snowy conditions slow walking.
- Native key 7 cycles spring, summer, autumn and winter; key 1 cycles weather. Seasonal and surface state appear in the HUD and are saved with the session.
- All 17 CTest suites use explicit checks that remain active in Release builds, covering world layout, saves, environment, NPC schedules, animals, interiors, water, car and aircraft physics, economy, public transport, missions, customisation, emergency dispatch and property ownership.
- Save tests cover save replacement, legacy version-1 migration, house doors/locks/lights, owned and rented property, wallet/jobs, bus passengers, mission and emergency progress, vehicle paint/upgrades, aircraft systems and active shift progress.
- Save files are written as `open_world_save.dat` in the game working directory. The world editor writes its separate layout to `open_world_world_edit.dat`. Saves are validated before being applied; incompatible world object counts are rejected.
- Automated save-system tests cover round-trip persistence, object state, invalid settings and corrupt-file rejection.

This remains an evolving prototype, not a finished realism simulation. The browser preview is the fast test bed; the native C++ project will continue to receive equivalent core systems. The supplied art is procedural placeholder geometry until visual-reference screenshots and licensed assets are added.


## Latest browser-preview pass

This feature-branch iteration adds the following browser-preview work while retaining the existing native C++ project and its independent systems:

- A quieter corner HUD and a pause menu that groups Activities, Town & garage, Settings, Ideas and Exit.
- Additional low-poly districts and landmarks: commercial streets, industrial yards, office towers, city hall, a stadium, station, museum, river, lake, bridges and curved roads.
- Building-style variation with instanced gables, porches, chimneys, shop awnings, balconies and rooftop equipment. Small façade details are distance-culled while building silhouettes remain visible farther away.
- Distinct shop, cafe, office, warehouse, terminal and civic interior layouts, plus alternate residential furniture layouts.
- More varied traffic silhouettes (cars, buses, trucks and scooters), higher configurable traffic density and a larger pool of district-specific pedestrians.
- Three boardable aircraft models and a revised mouse-aimed flight model with banking, pitch, throttle, lift and aircraft-specific handling values.
- Clear-weather visibility increased to show more of the map, plus a minimap that marks the expanded districts and water features.
- Cockpit and aircraft glazing now uses transparency rather than opaque blue panels.

Validation for this iteration: the module JavaScript parses successfully with a Node-compatible syntax check, and a static scan found no missing DOM IDs or duplicate HTML IDs. A live browser/WebGL play-test and measured FPS check have not been run in this environment; 30 FPS is not claimed. The native C++ source was not changed; the later PR workflow run #288 built the native game and ran all CTest suites successfully.


## Screenshot-driven follow-up pass

The latest browser-preview pass addresses the indoor camera/spawn problem visible in the supplied screenshot and expands road and water transport.

- Interior positions are transient. Saving while inside a building now stores the exterior doorstep location rather than an indoor coordinate. Older saves that restore a player inside a building are moved to the safe downtown plaza.
- House and public-building interiors use brighter ceiling materials, recessed ceiling panels and additional warm lighting to reduce the dark overhead slab effect in first-person and third-person views.
- AI road traffic now has visibly different vehicle silhouettes for SUVs, pickups, sports/electric cars, taxis, police vehicles, ambulances, fire engines, coaches, garbage trucks and freight trucks, alongside existing cars, vans, buses, scooters and bicycles.
- Boarding a traffic vehicle preserves its vehicle class and model instead of converting most types into a generic sedan. Saved owned/boarded car variants also retain their type.
- Larger vehicles use heavier acceleration/braking response and wider collision bounds than compact cars.
- Added a Riverside marina with boardable speedboats, a fishing boat, a yacht and a ferry. Boats have their own low-poly models, water-limited steering and movement, and a rotating propeller. Use **E** to board or leave, **W** to accelerate, **S** to slow, **A/D** to steer and **Space** to brake. The boats are currently free-roam craft, not a scheduled ferry service.

Validation for this follow-up:
- The browser module passes a JavaScript syntax parse check.
- Static HTML checks found 94 unique IDs, no duplicate IDs and no unresolved JavaScript `$('id')` references.
- The source includes the interior-safe-save handling, additional road vehicle classes, marina and boat handling.
- A live browser/WebGL play-test, in-game interaction test and measured FPS check have not been run in this environment. No 30 FPS guarantee is made.
- GitHub Actions run #288 completed successfully: native game build, all CTest suites and the browser-preview JavaScript syntax check passed. No browser/WebGL interaction or visual screenshot test was performed.


## Emergency-service and showroom landmarks

- Added recognisable hospital, police-station, fire-and-rescue and vehicle-showroom exteriors, with dedicated signboards, entrance canopies, garage/display details and district placement.
- Hospital, police and fire-station entrances use the shared civic interior layout; the dealership uses the shared shop layout. These are reusable prototype interiors rather than bespoke fully furnished service buildings.
- The browser pedestrian pool now generates **220** lightweight character actors across downtown, residential, commercial, industrial and airport areas. District roles and simple daily activity/sleep/commute timing remain procedural; pedestrians still use fixed pavement lanes rather than complex pathfinding or individual dialogue.


## Flight, vehicle, airport and performance follow-up

- Aircraft use a stable mouse-aim target: move the pointer right to bank right and up to raise the nose. The on-screen white director ring shows the requested direction; the cyan marker shows the current flight path. **W/S** control throttle, **A/D** bank left/right; **Up/Down** adjust pitch.
- Corrected the shared left/right steering sign for cars, buses, trucks, bikes and boats. **A** turns left and **D** turns right.
- Added a second regional airport in the southern district, with its own runway, taxiway, apron, terminal, hangar, control tower, runway lights and boardable Cessna/Boeing aircraft. Added an airport-to-airport flight mission.
- Added specialist missions for taxis, freight trucks, city buses, aircraft, boats and bicycles. These require you to board the matching vehicle before starting.
- The browser river and lake now have visible lowered beds beneath animated wave surfaces. Boats react to water height and surface slope with gentle buoyancy, pitch and roll; this is a lightweight game-physics approximation, not a full fluid solver.
- Added dense, instanced woodland across most non-urban countryside, with spatially indexed tree collision. Tree trunks are culled at distance while canopy silhouettes remain visible farther away.
- Added three-level building rendering: full façade detail nearby, simplified solid-colour building proxies from about 1.85 km out (including around 3 km), then culling beyond 4.3 km.
- Low/medium graphics presets use reduced render resolution; multisample antialiasing is disabled to reduce GPU load. The simulation time-step safety cap is raised from 0.04s to 0.1s so slower frame rates do not make the world run unusually slowly.

Validation for this pass: browser module syntax and UI-ID references are checked in the feature branch CI. No live browser/WebGL play-test or measured frame-rate benchmark has been run in this environment. These changes target the browser preview; native C++ gameplay systems are unchanged.

## Camera, helicopter, shops and movement follow-up

This browser-preview iteration fixes the look/orbit axes and adds a new vehicle and personal economy loop. The native C++ prototype is unchanged.

- **Driving direction:** **A** steers left and **D** steers right across cars, buses, trucks, bikes and boats. Aircraft **A/D** now bank left/right; bank turns the plane, while the mouse flight director remains aligned with the pointer. **A/D** bank left/right, and mouse-up/Arrow-Up raises the nose.
- **Camera:** mouse-right looks/orbits right and mouse-up looks up. Orbit mode is available on foot and in cars, bikes, buses, trucks and boats, with a full 360° sweep around the subject. Vertical orbit covers nearly 180° from looking down to looking up. **C** cycles orbit follow, first-person look and wide orbit. Aircraft keep their separate cockpit/flight camera so the flight director remains readable.
- **Player movement:** **WASD** moves relative to the camera heading without turning the character just because the camera moved. **Space** jumps; **Ctrl** crouches and reduces movement speed.
- **Helicopters:** a low-poly rotorcraft can be spawned, purchased at the vehicle showroom or boarded at either airport. **W/S** raises/lowers collective, **Arrow Up/Down** moves forward/back and **A/D** yaws left/right. The main rotor and tail rotor animate; the helicopter has a separate Rotor Rescue checkpoint mission.
- **Retail interiors:** market and boutique buildings now open a catalogue at their shop till; the dealership opens a vehicle showroom. The building entrance and exit doors open immediately rather than playing an entry animation.
- **Purchases:** clothing colours, explorer backpack, pocket camera, a harmless splash-only water tagger, bicycles, scooters, cars, taxis and a light helicopter can be purchased with the in-game wallet. Shop-owned items, outfits and purchased vehicles are stored in browser save data. The water toy creates only a temporary visual splash; it has no player damage or weapon mechanic.
- **Performance:** the shop catalogue is built only when opened, the splash effect uses a small fixed pool of low-poly objects, and the helicopter uses compact low-poly geometry. Existing instancing, distance LOD and low-resolution quality settings remain enabled.

Controls: click the world to capture the mouse; **Escape** releases capture or closes a panel; **C** changes camera; **Space** jumps on foot; **Ctrl** crouches; **F** uses the harmless water toy when owned; **E** enters vehicles/buildings or uses the shop till. In a plane, mouse-right and **D** bank right, mouse-left and **A** bank left, mouse-up/Arrow-Up raise the nose, and mouse-down/Arrow-Down lower it.

Validation: the browser module is syntax-checked in the feature branch workflow and static checks cover HTML IDs and the new controls/shop hooks. A live browser/WebGL play-test and device-level FPS benchmark have not been run in this environment; smoothness still depends on the player's device and browser.

## World expansion, vehicle testing, wildlife and performance

This update extends the **Three.js browser preview**. The native C++ prototype remains a separate implementation.

### Controls and camera
- **A** steers/banks/yaws left and **D** steers/banks/yaws right for road vehicles, bikes, boats, planes and helicopters.
- For planes, mouse-right banks right and mouse-left banks left; mouse-up raises the nose and mouse-down lowers it. Camera sensitivity now also applies to the plane mouse aim.
- For helicopters, mouse-right/left yaws right/left and mouse-up/down changes pitch. **W/S** controls collective lift, **Arrow Up/Down** controls forward/back motion, and **A/D** adds yaw.
- The five camera presets are chase orbit, cockpit/first-person, cinematic wide, hood and free orbit. Mouse-right rotates the view right; mouse-up rotates the view up in first-person/free-look. The horizontal orbit spans a full circle and vertical orbit approaches the top/bottom view.
- Settings include camera sensitivity, follow distance, building collision prevention and adaptive render resolution. On foot, **WASD** is camera-relative and remains independent of character heading.

### New places and activities
- The vehicle test centre includes an acceleration straight, braking zone and slalom gates, with separate acceleration, precision-braking and slalom missions.
- A commuter railway connects the woodland terminal and town station. Two trains travel the track; board one and use **W** to accelerate, **S** to brake and **Space** to stop.
- Airport and hospital helipads, taxiway guidance markings and parked ground-service vehicles add more aviation activity. Helicopter precision-landing and hover-practice missions are available.
- The activity park adds a skate/BMX course, three mini-golf greens and a bowling hall, with BMX, mini-golf, bowling and wildlife-photo missions. A nearby resident can be spoken to with **E**; dialogue varies by role and time of day.
- Wildlife includes deer, foxes, hares, wild boar and woodland birds. Press **P** near an animal to take a unique wildlife photograph for an in-game reward. Multiple tree crown silhouettes and two layers of instanced undergrowth provide denser, more varied woodland.
- Press **E** beside a nearby resident to hear a short role- and time-of-day-aware conversation. Residents retain their existing commute, sleep and work schedules.
- Click the minimap to place a GPS waypoint; its distance and bearing are displayed and the waypoint persists in the local save. Press **G** to clear it.

### Shops, homes and garages
- Markets, clothing boutiques, electronics shops, supermarkets and outdoor shops carry different catalogues. Consumable stock is limited and replenishes on the next in-game day.
- Character purchases include clothing, hair colours, a cap, boots, trousers and backpack accessories. Appearance, inventory, shop stock and wildlife photo collection save locally.
- Claimed homes can be upgraded with wallpaper, rearranged furniture, garden landscaping and a private garage. These upgrades save with property ownership.
- The vehicle garage adds engine, tyre, handling, wheel, interior, lighting and body-kit upgrades in addition to repair and paint. Upgrade levels persist with the local save.

### Performance
- Existing building and forest tile LOD continue to run at intervals. Vehicles are distance-culled separately; pedestrian and wildlife simulation only update close to the player.
- Wildlife meshes are instanced and use stable bounds; their bounding spheres are not recomputed on each simulation step.
- The live overlay reports FPS and renderer draw calls. Adaptive quality adjusts render pixel ratio within the selected low/medium/high ceiling when measured FPS falls or recovers. Low quality remains the starting preset.
- The browser workflow includes a control-direction regression test for car/bike/boat steering, plane bank/pitch, helicopter mouse yaw/pitch, camera movement, braking and key feature wiring.

### Validation notes
The repository workflow checks the native C++ build/tests, JavaScript module syntax and browser control-direction regression tests. Those checks validate source and control math, not actual browser GPU frame rates or device-specific WebGL behaviour. A live play-test and measured FPS benchmark are still needed before claiming a particular frame rate or universal smoothness.



## Screen-relative control direction correction

The browser preview now uses one shared screen-relative direction convention across walking, cars, bikes, boats, planes, helicopters and mouse-look cameras. With the models facing local +Z, the chase camera's screen-right vector is world -X; the older control code incorrectly treated world +X as screen-right.

- **D** now moves/steers/banks/yaws toward the player's screen-right; **A** moves/steers/banks/yaws toward screen-left.
- Mouse-right turns first-person, cockpit and orbit cameras toward screen-right.
- Plane and helicopter mouse directors move right when the pointer moves right; mouse-up raises the flight director / helicopter nose.
- The browser regression test executes the shared direction helpers over multiple camera headings and checks projected screen direction for each supported control path. It also verifies that the preview uses the tested helpers.


## Camera controls and behaviour

- The shared browser camera now damps both its world position and look target using frame-rate-independent exponential smoothing, including the split-screen camera.
- Aircraft and helicopter chase cameras follow the full vehicle orientation through climbs and banks, and use a velocity-based look-ahead. Ordinary vehicle chase views widen slightly with speed and look gently ahead.
- While seated in a plane or helicopter cockpit, hold **Alt** and move the mouse to look independently around the cockpit. Normal mouse movement remains assigned to flight controls.
- Camera pitch limits avoid near-vertical singularities, and the existing building obstruction check remains active for external follow views.


## Box3D simulation integration

The game now pins the Box3D dependency to commit `01a978521ee999f59c946bfd90878d639e040ace` from `googledrive-home/physicsengine` through CMake FetchContent. Its MIT licence remains with the dependency; the game-facing adapter files are also marked MIT.

- `src/box3d_game_physics.c` is the shared C ABI over Box3D's public world, rigid-body, shape, force, torque, state, raycast and contact-event APIs.
- `src/box3d_vehicle_simulation.hpp` exposes a small C++17 owner for the native game. The native starter car now uses a Box3D chassis, tyre contact shapes, the fixed-step world and coarse static ground/building collision; its old per-frame car motion path is bypassed for that body.
- The browser preview uses `box3d-physics.mjs` to load the generated `box3d-physics-wasm.mjs/.wasm` module, transfer states through typed arrays, and step the same pinned engine. The 5 km ground plane and capped coarse building hulls are static; player cars, aircraft and helicopters use dynamic bodies.
- Box3D uses a 60 Hz accumulator with four solver substeps. Aircraft lift, drag, thrust and control torques, and helicopter collective, cyclic, rotor lift, aerodynamic drag and simplified autorotation, are calculated in `flight-physics.mjs` in SI units and applied through the body-force step interface.
- Car collision shapes, aircraft landing-gear contact spheres and helicopter skid/contact spheres are grouped onto their respective rigid bodies. Per-class damping prevents the aircraft and helicopter angular response from inheriting the high damping used for road vehicles.
- The browser controls test now checks camera damping and pure aircraft/helicopter force-model behaviour in addition to the existing movement-direction regressions. The CI workflow includes syntax checks for the camera, flight and WebAssembly facade modules and a separate Emscripten build job.

The Emscripten workflow currently generates and commits the binary browser runtime to the pull-request branch. If GitHub marks a run as `action_required`, repository permissions or workflow approval must be resolved before treating that run as a complete CI pass. A real browser/GPU play-test is not substituted by the native tests or the WebAssembly compile.

## Building entry and exit

House and commercial-building entrances now use a timed, multi-waypoint door transition rather than instantly teleporting the player. The exterior door opens first, the player walks along a path through the actual doorway, the exterior/interior visibility changes at the doorway waypoint, and the transition completes at the interior entry point. Exiting reverses the process and restores the building shell only after the player reaches the outside threshold. Exterior and interior door hinges use smooth opening/closing motion. **E** now requires the player to approach the front door rather than entering a building from a distance.

## Flight systems and controls

The browser player-aircraft path now has aircraft-specific fuel capacity and burn rates, fuel exhaustion and engine shutdown, engine start/stop (**I**), animated flap actuation (**V**), and an F-16 afterburner (**hold Shift with high throttle**). The 737 and F-16 have retractable landing-gear collision shapes as well as animated wheel/door assemblies (**B**); the Cessna uses fixed gear. Park at an airport fuel area and press **U** to refuel, then press **I** to restart. Gear retraction is blocked until the aircraft is airborne and above the configured airspeed threshold. Fuel, engine state, flap state, gear state and the relevant helicopter collective/aircraft throttle values are written in save version 5; readers still accept versions 1–4.

## Current scope of this overhaul

This branch is a significant staged implementation, not yet the entire overhaul in the original request. The Box3D rigid-body authority currently covers the native starter car and the browser's player cars, planes and helicopters. Browser aircraft force models include lift, parasitic and induced drag, thrust, stall response, altitude-density changes, flaps and F-16 afterburner thrust; helicopter force models include collective/rotor spool, cyclic, yaw, ground effect and a simplified autorotation contribution. Other native road vehicles, boats, trains, traffic, NPCs and world objects retain their pre-existing movement systems.

The following items remain incomplete and should not be inferred from the current changes: retractable gear and physical engine/rotor integration in the native C++ game; fully validated aircraft handling/performance calibration; tire/suspension/joint-based road-vehicle dynamics; fully animated aircraft entry/exit; detailed cockpit instrumentation; fuel purchase pricing and service-economy accounting (the current browser airport fuel stands refill aircraft directly); further building-transition polish and expanded functional interiors; redesigned district environments; broader NPC schedules and traffic signalling; new missions/audio; and a live browser/GPU play-test and frame-rate benchmark. The browser fallback remains enabled when WebAssembly cannot load. Existing saves are migrated by retaining support for versions 1–4 and storing additional aircraft state in version 5.


## Verification record

The latest native/browser workflow run completed successfully: the native game and tests built, **18/18 CTest tests passed**, the camera/flight/Box3D facade and browser preview passed JavaScript syntax checks, and the browser controls/flight-force regression suite passed. The separate Emscripten job previously succeeded in configuring and building the pinned Box3D WebAssembly target, checking the generated loader and `.wasm` file, uploading the artifact and committing the generated runtime. A live browser/GPU session and FPS benchmark have not been performed.


## Door exits, animation and smoother vehicle dynamics

- Leaving a home or commercial building takes priority over nearby drawer/cupboard interactions. The E prompt uses that same priority, so furniture cannot steal the exit action.
- Entry and exit motion follows the doorway path, turns toward the path direction and plays a distance-driven walk cycle. Exiting faces outward and clears the threshold before restoring the building shell.
- Door opening/closing uses frame-rate-independent easing. Visibility changes at the exact threshold crossing and unused frame time is carried forward instead of snapping the player backwards.
- Box3D supplies interpolated render poses between fixed 60 Hz simulation steps. Forces remain based on authoritative fixed-step states while browser rendering uses the interpolated pose.
- Car body dimensions, mass and wheel-contact placement are class-specific for sedans, sports cars, taxis/police, SUVs, pickups, vans, emergency vehicles, trucks, buses and coaches.
- The car solver uses mass-scaled drive/braking/grip and a bounded bicycle-model yaw target with angular-rate feedback. Browser steering and pedal inputs are eased into the fixed-step solver.



## Final input and traffic-car polish

- Cars taken from traffic are now attached to the same Box3D rigid-body path as spawned and starter cars, instead of quietly falling back to the old kinematic update.
- Aircraft flight-director feedback reads the authoritative current Box3D attitude/rates, while rendering stays interpolated. Roll, pitch and rudder inputs are eased into the solver.
- Helicopter cyclic and yaw commands are filtered over time; mouse yaw is treated as a short-lived command rather than a one-frame torque spike.
- The browser and WASM binary use a versioned asset URL so an older cached physics binary cannot be paired with the new JavaScript wrapper.

