cmake_minimum_required(VERSION 3.20)
project(OpenWorld LANGUAGES C CXX)

set(CMAKE_C_STANDARD 17)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)
set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(BUILD_GAMES OFF CACHE BOOL "" FORCE)
if(NOT EMSCRIPTEN)
    FetchContent_Declare(
        raylib
        URL https://github.com/raysan5/raylib/archive/refs/tags/5.5.tar.gz
        DOWNLOAD_EXTRACT_TIMESTAMP TRUE
    )
    FetchContent_MakeAvailable(raylib)
endif()

# Box3D is the shared rigid-body foundation for native and browser physics.
# Pin the fork to an immutable commit so API and simulation behaviour cannot drift.
FetchContent_Declare(
    box3d
    GIT_REPOSITORY https://github.com/googledrive-home/physicsengine.git
    GIT_TAG 01a978521ee999f59c946bfd90878d639e040ace
    GIT_SHALLOW FALSE
    GIT_PROGRESS TRUE
)
FetchContent_MakeAvailable(box3d)

add_library(open_world_box3d_bridge STATIC src/box3d_game_physics.c)
target_include_directories(open_world_box3d_bridge PUBLIC src)
target_link_libraries(open_world_box3d_bridge PUBLIC box3d::box3d)

if(NOT EMSCRIPTEN)
    add_executable(OpenWorld src/main.cpp)
    target_include_directories(OpenWorld PRIVATE src)
    target_link_libraries(OpenWorld PRIVATE raylib open_world_box3d_bridge)
endif()

include(CTest)
if(BUILD_TESTING AND NOT EMSCRIPTEN)
    add_executable(OpenWorldTests tests/world_layout_tests.cpp)
    target_include_directories(OpenWorldTests PRIVATE src)
    add_test(NAME world_layout_tests COMMAND OpenWorldTests)

    add_executable(OpenWorldSaveTests tests/save_system_tests.cpp)
    target_include_directories(OpenWorldSaveTests PRIVATE src)
    add_test(NAME save_system_tests COMMAND OpenWorldSaveTests)

    add_executable(OpenWorldEnvironmentTests tests/environment_system_tests.cpp)
    target_include_directories(OpenWorldEnvironmentTests PRIVATE src)
    add_test(NAME environment_system_tests COMMAND OpenWorldEnvironmentTests)

    add_executable(OpenWorldNpcTests tests/npc_system_tests.cpp)
    target_include_directories(OpenWorldNpcTests PRIVATE src)
    add_test(NAME npc_system_tests COMMAND OpenWorldNpcTests)

    add_executable(OpenWorldAnimalTests tests/animal_system_tests.cpp)
    target_include_directories(OpenWorldAnimalTests PRIVATE src)
    add_test(NAME animal_system_tests COMMAND OpenWorldAnimalTests)

    add_executable(OpenWorldInteriorTests tests/interior_system_tests.cpp)
    target_include_directories(OpenWorldInteriorTests PRIVATE src)
    add_test(NAME interior_system_tests COMMAND OpenWorldInteriorTests)

    add_executable(OpenWorldWaterTests tests/water_system_tests.cpp)
    target_include_directories(OpenWorldWaterTests PRIVATE src)
    add_test(NAME water_system_tests COMMAND OpenWorldWaterTests)

    add_executable(OpenWorldVehiclePhysicsTests tests/vehicle_physics_tests.cpp)
    target_include_directories(OpenWorldVehiclePhysicsTests PRIVATE src)
    add_test(NAME vehicle_physics_tests COMMAND OpenWorldVehiclePhysicsTests)

    add_executable(OpenWorldBox3DTests tests/box3d_physics_tests.cpp)
    target_include_directories(OpenWorldBox3DTests PRIVATE src)
    target_link_libraries(OpenWorldBox3DTests PRIVATE open_world_box3d_bridge)
    add_test(NAME box3d_physics_tests COMMAND OpenWorldBox3DTests)

    add_executable(OpenWorldEconomyTests tests/economy_system_tests.cpp)
    target_include_directories(OpenWorldEconomyTests PRIVATE src)
    add_test(NAME economy_system_tests COMMAND OpenWorldEconomyTests)

    add_executable(OpenWorldTransitTests tests/public_transport_system_tests.cpp)
    target_include_directories(OpenWorldTransitTests PRIVATE src)
    add_test(NAME public_transport_system_tests COMMAND OpenWorldTransitTests)

    add_executable(OpenWorldMissionTests tests/mission_system_tests.cpp)
    target_include_directories(OpenWorldMissionTests PRIVATE src)
    add_test(NAME mission_system_tests COMMAND OpenWorldMissionTests)

    add_executable(OpenWorldVehicleCustomizationTests tests/vehicle_customization_system_tests.cpp)
    target_include_directories(OpenWorldVehicleCustomizationTests PRIVATE src)
    add_test(NAME vehicle_customization_system_tests COMMAND OpenWorldVehicleCustomizationTests)

    add_executable(OpenWorldEmergencyTests tests/emergency_system_tests.cpp)
    target_include_directories(OpenWorldEmergencyTests PRIVATE src)
    add_test(NAME emergency_system_tests COMMAND OpenWorldEmergencyTests)

    add_executable(OpenWorldPropertyTests tests/property_system_tests.cpp)
    target_include_directories(OpenWorldPropertyTests PRIVATE src)
    add_test(NAME property_system_tests COMMAND OpenWorldPropertyTests)

    add_executable(OpenWorldAircraftTests tests/aircraft_physics_tests.cpp)
    target_include_directories(OpenWorldAircraftTests PRIVATE src)
    add_test(NAME aircraft_physics_tests COMMAND OpenWorldAircraftTests)

    add_executable(OpenWorldVehicleDamageTests tests/vehicle_damage_tests.cpp)
    target_include_directories(OpenWorldVehicleDamageTests PRIVATE src)
    add_test(NAME vehicle_damage_tests COMMAND OpenWorldVehicleDamageTests)

    add_executable(OpenWorldWorldEditorTests tests/world_editor_tests.cpp)
    target_include_directories(OpenWorldWorldEditorTests PRIVATE src)
    add_test(NAME world_editor_tests COMMAND OpenWorldWorldEditorTests)
endif()

if(EMSCRIPTEN)
    # Build a modularized ES-module loader and .wasm binary for the Three.js preview.
    add_executable(OpenWorldPhysicsWasm src/box3d_game_physics.c)
    target_include_directories(OpenWorldPhysicsWasm PRIVATE src)
    target_link_libraries(OpenWorldPhysicsWasm PRIVATE box3d::box3d)
    target_compile_options(OpenWorldPhysicsWasm PRIVATE -O3)
    target_link_options(OpenWorldPhysicsWasm PRIVATE
        "-sMODULARIZE=1"
        "-sEXPORT_ES6=1"
        "-sEXPORT_NAME=createBox3DPhysicsWasm"
        "-sALLOW_MEMORY_GROWTH=1"
        "-sENVIRONMENT=web,worker"
        "-sFILESYSTEM=0"
        "-sEXPORTED_FUNCTIONS=['_malloc','_free','_ow_physics_create_world','_ow_physics_destroy_world','_ow_physics_create_box_body','_ow_physics_create_sphere_body','_ow_physics_add_sphere_shape','_ow_physics_set_gear_contact_shape','_ow_physics_destroy_body','_ow_physics_apply_force','_ow_physics_apply_torque','_ow_physics_set_body_damping','_ow_physics_set_body_velocity','_ow_physics_set_body_transform','_ow_physics_get_body_state','_ow_physics_get_body_state_interpolated','_ow_physics_step_world','_ow_physics_step_body_forces','_ow_physics_step_car','_ow_physics_cast_ray','_ow_physics_get_contact_counts']"
        "-sEXPORTED_RUNTIME_METHODS=['cwrap','HEAPF32','HEAP32']"
    )
    set_target_properties(OpenWorldPhysicsWasm PROPERTIES
        OUTPUT_NAME "box3d-physics-wasm"
        SUFFIX ".mjs"
        RUNTIME_OUTPUT_DIRECTORY "${CMAKE_CURRENT_SOURCE_DIR}"
    )
endif()
