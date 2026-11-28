cmake_minimum_required(VERSION 3.20)
project(OpenWorld LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

include(FetchContent)
set(BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(BUILD_GAMES OFF CACHE BOOL "" FORCE)
FetchContent_Declare(
    raylib
    URL https://github.com/raysan5/raylib/archive/refs/tags/5.5.tar.gz
    DOWNLOAD_EXTRACT_TIMESTAMP TRUE
)
FetchContent_MakeAvailable(raylib)

add_executable(OpenWorld src/main.cpp)
target_include_directories(OpenWorld PRIVATE src)
target_link_libraries(OpenWorld PRIVATE raylib)

include(CTest)
if(BUILD_TESTING)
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
