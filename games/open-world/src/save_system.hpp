#pragma once

#include <cmath>
#include <cstddef>
#include <cstdio>
#include <filesystem>
#include <system_error>
#include <fstream>
#include <iomanip>
#include <limits>
#include <locale>
#include <string>
#include <utility>
#include <vector>

namespace open_world {

struct SavedVehicle {
    int kind = 0;
    float x = 0.0f, y = 0.0f, z = 0.0f;
    float yaw = 0.0f, speed = 0.0f, lean = 0.0f, pedalPhase = 0.0f, damage = 0.0f;
    float axis = 0.0f, direction = 1.0f, lane = 0.0f;
    bool usable = true, traffic = false;
    int paintId = 0, engineUpgrade = 0, tyreUpgrade = 0, suspensionUpgrade = 0;
    float aircraftPitch = 0.0f, aircraftRoll = 0.0f, aircraftVerticalSpeed = 0.0f;
    float aircraftThrottle = 0.0f, aircraftEngineRpm = 0.0f;
    bool aircraftEngineOn = false, landingGearDown = true, flapsExtended = false;
};

struct SavedBuilding {
    float health = 100.0f;
    float doorAngle = 0.0f;
    bool doorOpen = false;
    bool lightsOn = true;
    bool doorLocked = false;
};

struct SavedTree {
    float fall = 0.0f;
    bool falling = false, fallen = false;
};

struct SaveGameData {
    float playerX = 0.0f, playerY = 0.0f, playerZ = 0.0f;
    float cameraYaw = 0.0f, cameraPitch = 0.24f, walkSpeed = 0.0f;
    float timeOfDay = 12.0f, population = 0.65f, trafficDensity = 0.6f, windStrength = 0.45f;
    float windTime = 0.0f, trafficClock = 0.0f;
    int cameraMode = 0, weather = 0, season = 1, activeVehicle = -1;
    float wetness = 0.0f, snowCover = 0.0f;
    int money = 2500, groceries = 0, meals = 0, repairParts = 0;
    int jobRole = 0, jobBusiness = 0, shiftsCompleted = 0, lifetimeEarnings = 0;
    float shiftProgressSeconds = 0.0f;
    bool hasEmployer = false, shiftActive = false;
    float busX = -600.0f, busZ = 0.0f, busYaw = 1.5707963f;
    float busSpeed = 8.0f, busDwellSeconds = 5.0f, busRouteProgress = 0.0f;
    int busCurrentStop = 0, busPassengers = 0;
    bool playerOnBus = false;
    int missionId = -1, missionCheckpoint = 0;
    float missionElapsedSeconds = 0.0f;
    bool missionActive = false, missionCompleted = false, missionFailed = false;
    int emergencyService = -1;
    float emergencyX = 0.0f, emergencyZ = 0.0f;
    float emergencyTargetX = 0.0f, emergencyTargetZ = 0.0f;
    float emergencyHeading = 0.0f, emergencySpeed = 16.0f, emergencyElapsedSeconds = 0.0f;
    bool emergencyActive = false, emergencyArrived = false;
    int ownedHouseIndex = -1, propertyPurchaseValue = 0, rentedHouseIndex = -1;
    float rentalMinutesRemaining = 0.0f;
    std::vector<SavedVehicle> vehicles;
    std::vector<SavedBuilding> buildings;
    std::vector<SavedTree> trees;
};

namespace save_detail {
inline bool finite(float value) { return std::isfinite(value); }
inline bool between(float value, float low, float high) {
    return finite(value) && value >= low && value <= high;
}
inline bool fail(std::string* error, const char* message) {
    if (error) *error = message;
    return false;
}
} // namespace save_detail

inline bool validateSaveGame(const SaveGameData& data, std::string* error = nullptr) {
    using namespace save_detail;
    if (!between(data.playerX, -2500.0f, 2500.0f) ||
        !between(data.playerY, -10.0f, 650.0f) ||
        !between(data.playerZ, -2500.0f, 2500.0f) ||
        !finite(data.cameraYaw) ||
        !between(data.cameraPitch, 0.08f, 0.85f) ||
        !between(data.walkSpeed, 0.0f, 20.0f) ||
        !between(data.timeOfDay, 0.0f, 24.0f) ||
        !between(data.population, 0.0f, 1.0f) ||
        !between(data.trafficDensity, 0.0f, 1.0f) ||
        !between(data.windStrength, 0.0f, 1.0f) ||
        !between(data.wetness, 0.0f, 1.0f) || !between(data.snowCover, 0.0f, 1.0f) ||
        !between(data.windTime, 0.0f, 1.0e9f) ||
        !between(data.trafficClock, 0.0f, 1.0e9f)) {
        return fail(error, "Save contains an out-of-range player or world setting.");
    }
    if (data.cameraMode < 0 || data.cameraMode > 2 || data.weather < 0 || data.weather > 5 || data.season < 0 || data.season > 3 ||
        data.activeVehicle < -1 ||
        (data.activeVehicle >= 0 && static_cast<std::size_t>(data.activeVehicle) >= data.vehicles.size())) {
        return fail(error, "Save contains an invalid camera, weather, or vehicle selection.");
    }
    if (data.money < 0 || data.money > 100000000 ||
        data.groceries < 0 || data.groceries > 10000 ||
        data.meals < 0 || data.meals > 10000 ||
        data.repairParts < 0 || data.repairParts > 10000 ||
        data.jobRole < 0 || data.jobRole > 3 || data.jobBusiness < 0 || data.jobBusiness > 2 ||
        data.shiftsCompleted < 0 || data.shiftsCompleted > 100000000 ||
        data.lifetimeEarnings < 0 || data.lifetimeEarnings > 100000000 ||
        !between(data.shiftProgressSeconds,0.0f,120.0f) ||
        (data.hasEmployer != (data.jobRole != 0)) ||
        (data.shiftActive && (!data.hasEmployer || data.shiftProgressSeconds >= 120.0f))) {
        return fail(error, "Save contains invalid economy or employment data.");
    }
    if (!between(data.busX,-2500.0f,2500.0f) || !between(data.busZ,-2500.0f,2500.0f) ||
        !finite(data.busYaw) || !between(data.busSpeed,0.1f,30.0f) ||
        !between(data.busDwellSeconds,0.0f,5.0f) || !between(data.busRouteProgress,0.0f,500.0f) ||
        data.busCurrentStop < 0 || data.busCurrentStop > 7 ||
        data.busPassengers < 0 || data.busPassengers > 60 ||
        (data.playerOnBus && data.busPassengers <= 0) ||
        (data.playerOnBus && (data.shiftActive || data.activeVehicle >= 0))) {
        return fail(error, "Save contains invalid bus route or passenger data.");
    }
    if (data.missionId < -1 || data.missionId > 2 ||
        data.missionCheckpoint < 0 || data.missionCheckpoint > 6 ||
        !between(data.missionElapsedSeconds,0.0f,420.0f) ||
        (data.missionActive && (data.missionId < 0 || data.missionCompleted || data.missionFailed ||
                                data.missionCheckpoint >= 6)) ||
        (data.missionCompleted && (data.missionId < 0 || data.missionActive || data.missionFailed)) ||
        (data.missionFailed && (data.missionId < 0 || data.missionActive || data.missionCompleted)) ||
        (data.missionId < 0 && (data.missionActive || data.missionCompleted || data.missionFailed ||
                                data.missionCheckpoint != 0 || data.missionElapsedSeconds != 0.0f))) {
        return fail(error, "Save contains invalid mission progress.");
    }
    const bool validOwnedProperty = data.ownedHouseIndex >= 0 &&
        data.ownedHouseIndex < 20000 &&
        data.propertyPurchaseValue == 900 + (data.ownedHouseIndex % 5) * 250 &&
        data.rentedHouseIndex == -1 && data.rentalMinutesRemaining == 0.0f;
    const bool validRentalProperty = data.ownedHouseIndex == -1 &&
        data.propertyPurchaseValue == 0 && data.rentedHouseIndex >= 0 &&
        data.rentedHouseIndex < 20000 &&
        between(data.rentalMinutesRemaining,0.001f,10080.0f);
    const bool noProperty = data.ownedHouseIndex == -1 && data.propertyPurchaseValue == 0 &&
        data.rentedHouseIndex == -1 && data.rentalMinutesRemaining == 0.0f;
    if (!(validOwnedProperty || validRentalProperty || noProperty)) {
        return fail(error, "Save contains invalid property ownership or rental data.");
    }
    if (data.emergencyService < -1 || data.emergencyService > 2 ||
        (data.emergencyService >= 0 &&
         (!between(data.emergencyX,-2500.0f,2500.0f) || !between(data.emergencyZ,-2500.0f,2500.0f) ||
          !between(data.emergencyTargetX,-2500.0f,2500.0f) || !between(data.emergencyTargetZ,-2500.0f,2500.0f) ||
          !finite(data.emergencyHeading) || !between(data.emergencySpeed,1.0f,30.0f) ||
          !between(data.emergencyElapsedSeconds,0.0f,3600.0f))) ||
        (data.emergencyService < 0 && (data.emergencyActive || data.emergencyArrived)) ||
        (data.emergencyArrived && (!data.emergencyActive || data.emergencyService < 0))) {
        return fail(error, "Save contains invalid emergency dispatch data.");
    }
    if (data.vehicles.size() > 1000 || data.buildings.size() > 20000 || data.trees.size() > 20000) {
        return fail(error, "Save contains too many world objects.");
    }
    for (const SavedVehicle& v : data.vehicles) {
        if (v.kind < 0 || v.kind > 3 ||
            !between(v.x, -2500.0f, 2500.0f) || !between(v.y, 0.0f, 650.0f) ||
            !between(v.z, -2500.0f, 2500.0f) || !finite(v.yaw) ||
            !between(v.speed, -100.0f, 100.0f) || !finite(v.lean) ||
            !finite(v.pedalPhase) || !between(v.damage, 0.0f, 100.0f) ||
            (v.axis != 0.0f && v.axis != 1.0f) ||
            (!finite(v.direction) || (v.traffic && v.direction != -1.0f && v.direction != 1.0f)) || !finite(v.lane) ||
            v.paintId < 0 || v.paintId > 4 || v.engineUpgrade < 0 || v.engineUpgrade > 3 ||
            v.tyreUpgrade < 0 || v.tyreUpgrade > 3 || v.suspensionUpgrade < 0 || v.suspensionUpgrade > 2 ||
            !between(v.aircraftPitch,-0.28f,0.34f) || !between(v.aircraftRoll,-0.82f,0.82f) ||
            !between(v.aircraftVerticalSpeed,-18.0f,18.0f) ||
            !between(v.aircraftThrottle,0.0f,1.0f) || !between(v.aircraftEngineRpm,0.0f,6500.0f)) {
            return fail(error, "Save contains invalid vehicle data.");
        }
    }
    for (const SavedBuilding& b : data.buildings) {
        if (!between(b.health, 0.0f, 100.0f) || !between(b.doorAngle, 0.0f, 90.0f))
            return fail(error, "Save contains invalid building or door condition.");
    }
    for (const SavedTree& t : data.trees) {
        if (!between(t.fall, 0.0f, 1.0f))
            return fail(error, "Save contains invalid tree state.");
    }
    return true;
}

inline bool saveGame(const std::string& path, const SaveGameData& data, std::string* error = nullptr) {
    using namespace save_detail;
    if (path.empty()) return fail(error, "Save path is empty.");
    if (!validateSaveGame(data, error)) return false;

    const std::string temporaryPath = path + ".tmp";
    std::ofstream out(temporaryPath, std::ios::out | std::ios::trunc);
    out.imbue(std::locale::classic());
    if (!out) return fail(error, "Could not open the temporary save file for writing.");

    out << std::setprecision(std::numeric_limits<float>::max_digits10);
    out << "OPEN_WORLD_SAVE 11\n";
    out << "PLAYER " << data.playerX << ' ' << data.playerY << ' ' << data.playerZ << '\n';
    out << "CAMERA " << data.cameraYaw << ' ' << data.cameraPitch << ' '
        << data.cameraMode << ' ' << data.walkSpeed << '\n';
    out << "WORLD " << data.timeOfDay << ' ' << data.weather << ' ' << data.population << ' '
        << data.trafficDensity << ' ' << data.windStrength << ' ' << data.windTime << ' '
        << data.trafficClock << '\n';
    out << "ENVIRONMENT " << data.season << ' ' << data.wetness << ' ' << data.snowCover << '\n';
    out << "SESSION " << data.activeVehicle << '\n';
    out << "ECONOMY " << data.money << ' ' << data.groceries << ' ' << data.meals << ' '
        << data.repairParts << ' ' << data.jobRole << ' ' << data.jobBusiness << ' '
        << (data.hasEmployer ? 1 : 0) << ' ' << data.shiftsCompleted << ' '
        << data.lifetimeEarnings << ' ' << data.shiftProgressSeconds << ' '
        << (data.shiftActive ? 1 : 0) << '\n';
    out << "TRANSIT " << data.busX << ' ' << data.busZ << ' ' << data.busYaw << ' '
        << data.busSpeed << ' ' << data.busDwellSeconds << ' ' << data.busRouteProgress << ' '
        << data.busCurrentStop << ' ' << data.busPassengers << ' '
        << (data.playerOnBus ? 1 : 0) << '\n';
    out << "MISSION " << data.missionId << ' ' << data.missionCheckpoint << ' '
        << data.missionElapsedSeconds << ' ' << (data.missionActive ? 1 : 0) << ' '
        << (data.missionCompleted ? 1 : 0) << ' ' << (data.missionFailed ? 1 : 0) << '\n';
    out << "EMERGENCY " << data.emergencyService << ' ' << data.emergencyX << ' '
        << data.emergencyZ << ' ' << data.emergencyTargetX << ' ' << data.emergencyTargetZ << ' '
        << data.emergencyHeading << ' ' << data.emergencySpeed << ' '
        << data.emergencyElapsedSeconds << ' ' << (data.emergencyActive ? 1 : 0) << ' '
        << (data.emergencyArrived ? 1 : 0) << '\n';
    out << "PROPERTY " << data.ownedHouseIndex << ' ' << data.propertyPurchaseValue << ' '
        << data.rentedHouseIndex << ' ' << data.rentalMinutesRemaining << '\n';

    out << "VEHICLES " << data.vehicles.size() << '\n';
    for (const SavedVehicle& v : data.vehicles) {
        out << "V " << v.kind << ' ' << v.x << ' ' << v.y << ' ' << v.z << ' '
            << v.yaw << ' ' << v.speed << ' ' << v.lean << ' ' << v.pedalPhase << ' '
            << v.damage << ' ' << v.axis << ' ' << v.direction << ' ' << v.lane << ' '
            << (v.usable ? 1 : 0) << ' ' << (v.traffic ? 1 : 0) << ' '
            << v.paintId << ' ' << v.engineUpgrade << ' ' << v.tyreUpgrade << ' '
            << v.suspensionUpgrade << ' ' << v.aircraftPitch << ' ' << v.aircraftRoll << ' '
            << v.aircraftVerticalSpeed << ' ' << v.aircraftThrottle << ' ' << v.aircraftEngineRpm << ' '
            << (v.aircraftEngineOn ? 1 : 0) << ' ' << (v.landingGearDown ? 1 : 0) << ' '
            << (v.flapsExtended ? 1 : 0) << '\n';
    }
    out << "BUILDINGS " << data.buildings.size() << '\n';
    for (const SavedBuilding& b : data.buildings)
        out << "B " << b.health << ' ' << b.doorAngle << ' '
            << (b.doorOpen ? 1 : 0) << ' ' << (b.lightsOn ? 1 : 0) << ' '
            << (b.doorLocked ? 1 : 0) << '\n';
    out << "TREES " << data.trees.size() << '\n';
    for (const SavedTree& t : data.trees)
        out << "T " << t.fall << ' ' << (t.falling ? 1 : 0) << ' ' << (t.fallen ? 1 : 0) << '\n';
    out << "END\n";
    out.flush();
    out.close();
    if (!out) {
        std::remove(temporaryPath.c_str());
        return fail(error, "The temporary save file could not be written completely.");
    }

    std::error_code ec;
    std::filesystem::rename(temporaryPath, path, ec);
    if (ec) {
        // Some platforms do not replace an existing destination on rename.
        const std::string backupPath = path + ".bak";
        std::error_code existsError;
        const bool hadOriginal = std::filesystem::exists(path, existsError) && !existsError;
        if (hadOriginal) {
            std::error_code cleanupError;
            std::filesystem::remove(backupPath, cleanupError);
            ec.clear();
            std::filesystem::rename(path, backupPath, ec);
            if (ec) {
                std::remove(temporaryPath.c_str());
                return fail(error, "Could not preserve the previous save file.");
            }
        }
        ec.clear();
        std::filesystem::rename(temporaryPath, path, ec);
        if (ec) {
            if (hadOriginal) {
                std::error_code restoreError;
                std::filesystem::rename(backupPath, path, restoreError);
            }
            std::remove(temporaryPath.c_str());
            return fail(error, "Could not replace the previous save file.");
        }
        if (hadOriginal) {
            std::error_code cleanupError;
            std::filesystem::remove(backupPath, cleanupError);
        }
    }
    return true;
}

inline bool loadGame(const std::string& path, SaveGameData& data, std::string* error = nullptr) {
    using namespace save_detail;
    if (path.empty()) return fail(error, "Save path is empty.");
    std::error_code sizeError;
    const auto fileSize = std::filesystem::file_size(path, sizeError);
    if (sizeError || fileSize > 32u * 1024u * 1024u)
        return fail(error, "Save file is missing or exceeds the 32 MB safety limit.");
    std::ifstream in(path);
    in.imbue(std::locale::classic());
    if (!in) return fail(error, "Could not open the save file.");

    SaveGameData candidate;
    std::string tag, magic;
    int version = 0;
    if (!(in >> magic >> version) || magic != "OPEN_WORLD_SAVE" || (version < 1 || version > 11))
        return fail(error, "Save file header or version is not supported.");

    if (!(in >> tag >> candidate.playerX >> candidate.playerY >> candidate.playerZ) || tag != "PLAYER")
        return fail(error, "Save file is missing valid player data.");
    if (!(in >> tag >> candidate.cameraYaw >> candidate.cameraPitch >> candidate.cameraMode >> candidate.walkSpeed) || tag != "CAMERA")
        return fail(error, "Save file is missing valid camera data.");
    if (!(in >> tag >> candidate.timeOfDay >> candidate.weather >> candidate.population >>
          candidate.trafficDensity >> candidate.windStrength >> candidate.windTime >> candidate.trafficClock) || tag != "WORLD")
        return fail(error, "Save file is missing valid world settings.");
    if (version >= 2) {
        if (!(in >> tag >> candidate.season >> candidate.wetness >> candidate.snowCover) || tag != "ENVIRONMENT")
            return fail(error, "Save file is missing valid environment data.");
    }
    if (!(in >> tag >> candidate.activeVehicle) || tag != "SESSION")
        return fail(error, "Save file is missing session data.");
    if (version >= 4) {
        int hasEmployer = 0, shiftActive = 0;
        if (!(in >> tag >> candidate.money >> candidate.groceries >> candidate.meals >>
              candidate.repairParts >> candidate.jobRole >> candidate.jobBusiness >>
              hasEmployer >> candidate.shiftsCompleted >> candidate.lifetimeEarnings >>
              candidate.shiftProgressSeconds >> shiftActive) || tag != "ECONOMY" ||
            (hasEmployer != 0 && hasEmployer != 1) || (shiftActive != 0 && shiftActive != 1))
            return fail(error, "Save file is missing valid economy data.");
        candidate.hasEmployer = hasEmployer != 0;
        candidate.shiftActive = shiftActive != 0;
    }
    if (version >= 5) {
        int playerOnBus = 0;
        if (!(in >> tag >> candidate.busX >> candidate.busZ >> candidate.busYaw >>
              candidate.busSpeed >> candidate.busDwellSeconds >> candidate.busRouteProgress >>
              candidate.busCurrentStop >> candidate.busPassengers >> playerOnBus) ||
            tag != "TRANSIT" || (playerOnBus != 0 && playerOnBus != 1))
            return fail(error, "Save file is missing valid transit data.");
        candidate.playerOnBus = playerOnBus != 0;
    }
    if (version >= 6) {
        int active = 0, completed = 0, failed = 0;
        if (!(in >> tag >> candidate.missionId >> candidate.missionCheckpoint >>
              candidate.missionElapsedSeconds >> active >> completed >> failed) || tag != "MISSION" ||
            (active != 0 && active != 1) || (completed != 0 && completed != 1) ||
            (failed != 0 && failed != 1))
            return fail(error, "Save file is missing valid mission progress.");
        candidate.missionActive = active != 0;
        candidate.missionCompleted = completed != 0;
        candidate.missionFailed = failed != 0;
    }
    if (version >= 8) {
        int active = 0, arrived = 0;
        if (!(in >> tag >> candidate.emergencyService >> candidate.emergencyX >>
              candidate.emergencyZ >> candidate.emergencyTargetX >> candidate.emergencyTargetZ >>
              candidate.emergencyHeading >> candidate.emergencySpeed >>
              candidate.emergencyElapsedSeconds >> active >> arrived) ||
            tag != "EMERGENCY" || (active != 0 && active != 1) || (arrived != 0 && arrived != 1))
            return fail(error, "Save file is missing valid emergency dispatch data.");
        candidate.emergencyActive = active != 0;
        candidate.emergencyArrived = arrived != 0;
    }
    if (version >= 9) {
        if (!(in >> tag >> candidate.ownedHouseIndex >> candidate.propertyPurchaseValue) ||
            tag != "PROPERTY")
            return fail(error, "Save file is missing valid property ownership data.");
        if (version >= 10) {
            if (!(in >> candidate.rentedHouseIndex >> candidate.rentalMinutesRemaining))
                return fail(error, "Save file is missing valid rental data.");
        }
    }

    std::size_t count = 0;
    if (!(in >> tag >> count) || tag != "VEHICLES" || count > 1000)
        return fail(error, "Save file has an invalid vehicle count.");
    candidate.vehicles.resize(count);
    for (SavedVehicle& v : candidate.vehicles) {
        int usable = 0, traffic = 0;
        if (!(in >> tag >> v.kind >> v.x >> v.y >> v.z >> v.yaw >> v.speed >> v.lean >>
              v.pedalPhase >> v.damage >> v.axis >> v.direction >> v.lane >> usable >> traffic) ||
            tag != "V" || (usable != 0 && usable != 1) || (traffic != 0 && traffic != 1))
            return fail(error, "Save file contains an invalid vehicle record.");
        v.usable = usable != 0;
        v.traffic = traffic != 0;
        if (version >= 7) {
            if (!(in >> v.paintId >> v.engineUpgrade >> v.tyreUpgrade >> v.suspensionUpgrade))
                return fail(error, "Save file contains an invalid vehicle customisation record.");
        }
        if (version >= 11) {
            int engineOn = 0, gearDown = 1, flaps = 0;
            if (!(in >> v.aircraftPitch >> v.aircraftRoll >> v.aircraftVerticalSpeed >>
                  v.aircraftThrottle >> v.aircraftEngineRpm >> engineOn >> gearDown >> flaps) ||
                (engineOn != 0 && engineOn != 1) || (gearDown != 0 && gearDown != 1) ||
                (flaps != 0 && flaps != 1))
                return fail(error, "Save file contains an invalid aircraft systems record.");
            v.aircraftEngineOn = engineOn != 0;
            v.landingGearDown = gearDown != 0;
            v.flapsExtended = flaps != 0;
        }
    }

    if (!(in >> tag >> count) || tag != "BUILDINGS" || count > 20000)
        return fail(error, "Save file has an invalid building count.");
    candidate.buildings.resize(count);
    for (SavedBuilding& b : candidate.buildings) {
        int doorOpen = 0, lightsOn = 1, doorLocked = 0;
        if (version >= 9) {
            if (!(in >> tag >> b.health >> b.doorAngle >> doorOpen >> lightsOn >> doorLocked) ||
                tag != "B" || (doorOpen != 0 && doorOpen != 1) ||
                (lightsOn != 0 && lightsOn != 1) || (doorLocked != 0 && doorLocked != 1))
                return fail(error, "Save file contains an invalid building record.");
        } else if (version >= 3) {
            if (!(in >> tag >> b.health >> b.doorAngle >> doorOpen >> lightsOn) || tag != "B" ||
                (doorOpen != 0 && doorOpen != 1) || (lightsOn != 0 && lightsOn != 1))
                return fail(error, "Save file contains an invalid building record.");
        } else {
            if (!(in >> tag >> b.health) || tag != "B")
                return fail(error, "Save file contains an invalid building record.");
        }
        b.doorOpen = doorOpen != 0;
        b.lightsOn = lightsOn != 0;
        b.doorLocked = doorLocked != 0;
    }

    if (!(in >> tag >> count) || tag != "TREES" || count > 20000)
        return fail(error, "Save file has an invalid tree count.");
    candidate.trees.resize(count);
    for (SavedTree& t : candidate.trees) {
        int falling = 0, fallen = 0;
        if (!(in >> tag >> t.fall >> falling >> fallen) || tag != "T" ||
            (falling != 0 && falling != 1) || (fallen != 0 && fallen != 1))
            return fail(error, "Save file contains an invalid tree record.");
        t.falling = falling != 0;
        t.fallen = fallen != 0;
    }

    if (!(in >> tag) || tag != "END") return fail(error, "Save file is incomplete.");
    std::string trailing;
    if (in >> trailing) return fail(error, "Save file contains unexpected trailing data.");
    if (!validateSaveGame(candidate, error)) return false;

    data = std::move(candidate);
    return true;
}

} // namespace open_world
