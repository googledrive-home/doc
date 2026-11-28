#include "save_system.hpp"

#include <cstdio>
#include <fstream>
#include <iostream>
#include <string>

namespace {
int failures = 0;
void check(bool condition, const char* message) {
    if (!condition) {
        std::cerr << "FAILED: " << message << '\n';
        ++failures;
    }
}
}

int main() {
    using namespace open_world;
    const std::string path = "open_world_save_test.dat";
    std::remove(path.c_str());

    SaveGameData original;
    original.playerX = 123.25f;
    original.playerY = 0.0f;
    original.playerZ = -456.5f;
    original.cameraYaw = 1.25f;
    original.cameraPitch = 0.31f;
    original.walkSpeed = 3.75f;
    original.timeOfDay = 18.5f;
    original.weather = 2;
    original.season = 3;
    original.money = 4321;
    original.groceries = 6;
    original.meals = 2;
    original.repairParts = 3;
    original.jobRole = 2;
    original.jobBusiness = 1;
    original.hasEmployer = true;
    original.shiftsCompleted = 4;
    original.lifetimeEarnings = 300;
    original.shiftProgressSeconds = 0.0f;
    original.shiftActive = false;
    original.busX = 200.0f;
    original.busZ = 0.0f;
    original.busYaw = 1.5707963f;
    original.busSpeed = 8.0f;
    original.busDwellSeconds = 3.25f;
    original.busRouteProgress = 24.0f;
    original.busCurrentStop = 2;
    original.busPassengers = 1;
    original.playerOnBus = true;
    original.missionId = 0;
    original.missionCheckpoint = 2;
    original.missionElapsedSeconds = 58.75f;
    original.missionActive = true;
    original.missionCompleted = false;
    original.missionFailed = false;
    original.emergencyService = 0;
    original.emergencyX = -120.0f;
    original.emergencyZ = 35.0f;
    original.emergencyTargetX = 120.0f;
    original.emergencyTargetZ = 35.0f;
    original.emergencyHeading = 1.5707963f;
    original.emergencySpeed = 19.0f;
    original.emergencyElapsedSeconds = 12.5f;
    original.emergencyActive = true;
    original.emergencyArrived = false;
    original.ownedHouseIndex = 12;
    original.propertyPurchaseValue = 1400;
    original.wetness = 0.35f;
    original.snowCover = 0.72f;
    original.population = 0.8f;
    original.trafficDensity = 0.45f;
    original.windStrength = 0.7f;
    original.windTime = 92.0f;
    original.trafficClock = 17.0f;
    original.cameraMode = 2;
    original.activeVehicle = -1;
    original.vehicles.push_back({0, 10.0f, 0.0f, 20.0f, 0.5f, 14.0f, 0.1f, 3.0f,
                                 22.0f, 0.0f, 0.0f, -4.0f, true, false});
    original.vehicles.push_back({1, -12.0f, 0.0f, 8.0f, 2.0f, 4.0f, -0.1f, 9.0f,
                                 0.0f, 0.0f, -1.0f, 0.0f, false, true});
    original.vehicles[0].paintId=2;
    original.vehicles[0].engineUpgrade=2;
    original.vehicles[0].tyreUpgrade=1;
    original.vehicles[0].suspensionUpgrade=2;
    original.vehicles[0].aircraftPitch=0.12f;
    original.vehicles[0].aircraftRoll=-0.18f;
    original.vehicles[0].aircraftVerticalSpeed=2.5f;
    original.vehicles[0].aircraftThrottle=0.7f;
    original.vehicles[0].aircraftEngineRpm=4200.0f;
    original.vehicles[0].aircraftEngineOn=true;
    original.vehicles[0].landingGearDown=false;
    original.vehicles[0].flapsExtended=true;
    original.buildings = {{100.0f, 0.0f, false, true, false}, {73.5f, 35.0f, true, false, true}, {0.0f, 78.0f, true, true, false}};
    original.trees = {{0.0f, false, false}, {0.6f, true, false}, {1.0f, true, true}};

    std::string error;
    const bool saved = saveGame(path, original, &error);
    check(saved, "valid game state should save");
    if (!saved) {
        std::cerr << error << '\n';
        std::remove(path.c_str());
        return 1;
    }

    SaveGameData restored;
    const bool loaded = loadGame(path, restored, &error);
    check(loaded, "saved game should load");
    if (loaded) {
        check(restored.playerX == original.playerX, "player X should round-trip");
        check(restored.playerZ == original.playerZ, "player Z should round-trip");
        check(restored.timeOfDay == original.timeOfDay, "time of day should round-trip");
        check(restored.weather == original.weather, "weather should round-trip");
        check(restored.season == original.season, "season should round-trip");
        check(restored.wetness == original.wetness && restored.snowCover == original.snowCover,
              "surface wetness and snow cover should round-trip");
        check(restored.activeVehicle == original.activeVehicle, "active vehicle should round-trip");
        check(restored.money == original.money && restored.groceries == original.groceries &&
              restored.meals == original.meals && restored.repairParts == original.repairParts,
              "money and inventory should round-trip");
        check(restored.jobRole == original.jobRole && restored.jobBusiness == original.jobBusiness &&
              restored.hasEmployer && restored.shiftsCompleted == original.shiftsCompleted &&
              restored.lifetimeEarnings == original.lifetimeEarnings &&
              restored.shiftProgressSeconds == original.shiftProgressSeconds && !restored.shiftActive,
              "employment and shift progress should round-trip");
        check(restored.busX == original.busX && restored.busZ == original.busZ &&
              restored.busYaw == original.busYaw && restored.busDwellSeconds == original.busDwellSeconds &&
              restored.busRouteProgress == original.busRouteProgress &&
              restored.busCurrentStop == original.busCurrentStop && restored.busPassengers == 1 &&
              restored.playerOnBus,
              "bus position, stop and passenger state should round-trip");
        check(restored.missionId == 0 && restored.missionCheckpoint == 2 &&
              restored.missionElapsedSeconds == 58.75f && restored.missionActive &&
              !restored.missionCompleted && !restored.missionFailed,
              "active mission progress should round-trip");
        check(restored.emergencyService==0 && restored.emergencyX==-120.0f &&
              restored.emergencyTargetX==120.0f && restored.emergencyHeading==1.5707963f &&
              restored.emergencySpeed==19.0f && restored.emergencyElapsedSeconds==12.5f &&
              restored.emergencyActive && !restored.emergencyArrived,
              "active emergency response should round-trip");

    SaveGameData vehicleSave = original;
    vehicleSave.playerOnBus = false;
    vehicleSave.busPassengers = 0;
    vehicleSave.activeVehicle = 0;
    check(saveGame(path, vehicleSave, &error), "active vehicle state should save when not on the bus");
    SaveGameData restoredVehicle;
    check(loadGame(path, restoredVehicle, &error) && restoredVehicle.activeVehicle == 0,
          "active vehicle selection should round-trip");

    SaveGameData workingShift = original;
    workingShift.playerOnBus = false;
    workingShift.busPassengers = 0;
    workingShift.activeVehicle = -1;
    workingShift.shiftProgressSeconds = 45.5f;
    workingShift.shiftActive = true;
    check(saveGame(path, workingShift, &error), "active shift state should save when not on the bus");
    SaveGameData restoredShift;
    check(loadGame(path, restoredShift, &error) && restoredShift.shiftActive &&
          restoredShift.shiftProgressSeconds == 45.5f,
          "active work shift progress should round-trip independently of transit");
        check(restored.vehicles.size() == original.vehicles.size(), "vehicle count should round-trip");
        if (restored.vehicles.size() == original.vehicles.size()) {
            check(restored.vehicles[0].damage == 22.0f, "vehicle damage should round-trip");
            check(restored.vehicles[0].direction == 0.0f, "non-traffic vehicle direction should be preserved");
            check(restored.vehicles[0].paintId==2 && restored.vehicles[0].engineUpgrade==2 &&
                  restored.vehicles[0].tyreUpgrade==1 && restored.vehicles[0].suspensionUpgrade==2,
                  "vehicle paint and upgrade levels should round-trip");
            check(restored.vehicles[0].aircraftPitch==0.12f &&
                  restored.vehicles[0].aircraftRoll==-0.18f &&
                  restored.vehicles[0].aircraftVerticalSpeed==2.5f &&
                  restored.vehicles[0].aircraftThrottle==0.7f &&
                  restored.vehicles[0].aircraftEngineRpm==4200.0f &&
                  restored.vehicles[0].aircraftEngineOn &&
                  !restored.vehicles[0].landingGearDown &&
                  restored.vehicles[0].flapsExtended,
                  "aircraft engine and flight state should round-trip");
            check(restored.vehicles[1].traffic && !restored.vehicles[1].usable, "AI traffic flags should round-trip");
        }
        check(restored.buildings.size() == 3 && restored.buildings[1].health == 73.5f,
              "building condition should round-trip");
        check(restored.buildings.size() == 3 && restored.buildings[1].doorAngle == 35.0f &&
              restored.buildings[1].doorOpen && !restored.buildings[1].lightsOn &&
              restored.buildings[1].doorLocked,
              "door, light and lock state should round-trip");
        check(restored.ownedHouseIndex==12&&restored.propertyPurchaseValue==1400,
              "property ownership and purchase value should round-trip");
        SaveGameData rentalSnapshot=original;
        rentalSnapshot.ownedHouseIndex=-1;
        rentalSnapshot.propertyPurchaseValue=0;
        rentalSnapshot.rentedHouseIndex=17;
        rentalSnapshot.rentalMinutesRemaining=5432.0f;
        check(saveGame(path,rentalSnapshot,&error),"rental state should save");
        SaveGameData restoredRental;
        check(loadGame(path,restoredRental,&error)&&restoredRental.rentedHouseIndex==17&&
              restoredRental.rentalMinutesRemaining==5432.0f,
              "rental house key and remaining lease should round-trip");
        check(restored.trees.size() == 3 && restored.trees[1].falling && !restored.trees[1].fallen,
              "partially fallen tree state should round-trip");
        check(restored.trees.size() == 3 && restored.trees[2].fallen,
              "fully fallen tree state should round-trip");
    }

    SaveGameData invalid = original;
    invalid.population = 1.5f;
    check(!saveGame(path, invalid, &error), "out-of-range settings should be rejected");
    SaveGameData stillValid;
    check(loadGame(path, stillValid, &error) && stillValid.playerX == original.playerX,
          "rejected save must not replace the existing file");

    // Replacing an existing save should leave a readable new snapshot.
    original.playerX = 321.0f;
    check(saveGame(path, original, &error), "saving over an existing file should succeed");
    SaveGameData replaced;
    check(loadGame(path, replaced, &error) && replaced.playerX == 321.0f,
          "new save should atomically replace the previous snapshot");

    // Version 1 did not store season or surface fields; it should still load safely.
    {
        std::ofstream legacy(path, std::ios::trunc);
        legacy << "OPEN_WORLD_SAVE 1\n"
               << "PLAYER 0 0 0\n"
               << "CAMERA 0 0.24 0 0\n"
               << "WORLD 12 0 0.65 0.6 0.45 0 0\n"
               << "SESSION -1\n"
               << "VEHICLES 0\n"
               << "BUILDINGS 0\n"
               << "TREES 0\n"
               << "END\n";
    }
    SaveGameData legacySave;
    check(loadGame(path, legacySave, &error), "version 1 save files should remain readable");
    check(legacySave.season == 1 && legacySave.wetness == 0.0f && legacySave.snowCover == 0.0f,
          "version 1 saves should receive safe default environment values");

    {
        std::ofstream corrupt(path, std::ios::trunc);
        corrupt << "NOT_A_SAVE 9\n";
    }
    SaveGameData unchanged;
    unchanged.playerX = 987.0f;
    check(!loadGame(path, unchanged, &error), "corrupt save header should be rejected");
    check(unchanged.playerX == 987.0f, "failed load must not partially modify live state");

    std::remove(path.c_str());
    std::remove((path + ".tmp").c_str());
    std::remove((path + ".bak").c_str());
    if (failures != 0) {
        std::cerr << failures << " save-system test(s) failed.\n";
        return 1;
    }
    std::cout << "Open world save/load tests passed.\n";
    return 0;
}
