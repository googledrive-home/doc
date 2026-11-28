#include "save_system.hpp"

#include <cassert>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <string>

int main() {
    using namespace open_world;

    const std::string path = "open_world_save_test.dat";
    SaveGameData original;
    original.playerX = 123.25f;
    original.playerY = 0.0f;
    original.playerZ = -456.5f;
    original.cameraYaw = 1.25f;
    original.cameraPitch = 0.31f;
    original.walkSpeed = 3.75f;
    original.timeOfDay = 18.5f;
    original.weather = 2;
    original.population = 0.8f;
    original.trafficDensity = 0.45f;
    original.windStrength = 0.7f;
    original.windTime = 92.0f;
    original.trafficClock = 17.0f;
    original.cameraMode = 2;
    original.activeVehicle = 0;
    original.vehicles.push_back({0, 10.0f, 0.0f, 20.0f, 0.5f, 14.0f, 0.1f, 3.0f,
                                 22.0f, 0.0f, 1.0f, -4.0f, true, false});
    original.vehicles.push_back({1, -12.0f, 0.0f, 8.0f, 2.0f, 4.0f, -0.1f, 9.0f,
                                 0.0f, 0.0f, -1.0f, 0.0f, false, true});
    original.buildings = {{100.0f}, {73.5f}, {0.0f}};
    original.trees = {{0.0f, false, false}, {0.6f, true, false}, {1.0f, true, true}};

    std::string error;
    assert(saveGame(path, original, &error));

    SaveGameData restored;
    assert(loadGame(path, restored, &error));
    assert(restored.playerX == original.playerX);
    assert(restored.playerZ == original.playerZ);
    assert(restored.timeOfDay == original.timeOfDay);
    assert(restored.weather == original.weather);
    assert(restored.activeVehicle == original.activeVehicle);
    assert(restored.vehicles.size() == original.vehicles.size());
    assert(restored.vehicles[0].damage == 22.0f);
    assert(restored.vehicles[1].traffic && !restored.vehicles[1].usable);
    assert(restored.buildings[1].health == 73.5f);
    assert(restored.trees[1].falling && !restored.trees[1].fallen);
    assert(restored.trees[2].fallen);

    SaveGameData invalid = original;
    invalid.population = 1.5f;
    assert(!saveGame(path, invalid, &error));

    {
        std::ofstream corrupt(path, std::ios::trunc);
        corrupt << "NOT_A_SAVE 9\n";
    }
    SaveGameData unchanged;
    unchanged.playerX = 987.0f;
    assert(!loadGame(path, unchanged, &error));
    assert(unchanged.playerX == 987.0f);

    std::remove(path.c_str());
    std::cout << "Open world save/load tests passed.\n";
    return 0;
}
