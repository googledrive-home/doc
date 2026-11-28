#pragma once

#include "world_layout.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>

namespace open_world {

struct BusStop {
    const char* name;
    Point2 position;
};

inline constexpr std::array<BusStop, 8> kTownBusStops{{
    {"West End", {-600.0f, 0.0f}},
    {"Market Street", {-200.0f, 0.0f}},
    {"Town Centre", {200.0f, 0.0f}},
    {"East End", {600.0f, 0.0f}},
    {"East Park", {600.0f, 400.0f}},
    {"Riverside", {200.0f, 400.0f}},
    {"Library", {-200.0f, 400.0f}},
    {"West Park", {-600.0f, 400.0f}}
}};

constexpr int kBusFare = 3;
constexpr float kBusDwellSeconds = 5.0f;

struct BusState {
    Point2 position = kTownBusStops[0].position;
    float yaw = 1.5707963f;
    float speed = 8.0f;
    float dwellSeconds = kBusDwellSeconds;
    float routeProgress = 0.0f;
    int currentStop = 0;
    int passengers = 0;
};

inline const BusStop& currentBusStop(const BusState& bus) {
    const int index = std::max(0, std::min(static_cast<int>(kTownBusStops.size()) - 1, bus.currentStop));
    return kTownBusStops[static_cast<std::size_t>(index)];
}

inline const BusStop& nextBusStop(const BusState& bus) {
    const int index = (std::max(0, bus.currentStop) + 1) % static_cast<int>(kTownBusStops.size());
    return kTownBusStops[static_cast<std::size_t>(index)];
}

inline bool advanceBus(BusState& bus, float dt) {
    if (!std::isfinite(dt) || dt < 0.0f || dt > 0.25f ||
        !std::isfinite(bus.position.x) || !std::isfinite(bus.position.z) ||
        !std::isfinite(bus.yaw) || !std::isfinite(bus.speed) ||
        !std::isfinite(bus.dwellSeconds) || !std::isfinite(bus.routeProgress) ||
        bus.currentStop < 0 || bus.currentStop >= static_cast<int>(kTownBusStops.size()) ||
        bus.speed <= 0.0f || bus.passengers < 0 || bus.passengers > 60)
        return false;

    if (bus.dwellSeconds > 0.0f) {
        bus.dwellSeconds = std::max(0.0f, bus.dwellSeconds - dt);
        return true;
    }

    const Point2 destination = nextBusStop(bus).position;
    const float dx = destination.x - bus.position.x;
    const float dz = destination.z - bus.position.z;
    const float distance = std::sqrt(dx * dx + dz * dz);
    bus.yaw = std::atan2(dx, dz);
    const float movement = bus.speed * dt;

    if (distance <= movement || distance < 0.001f) {
        bus.position = destination;
        bus.currentStop = (bus.currentStop + 1) % static_cast<int>(kTownBusStops.size());
        bus.routeProgress = 0.0f;
        bus.dwellSeconds = kBusDwellSeconds;
    } else {
        const float fraction = movement / distance;
        bus.position.x += dx * fraction;
        bus.position.z += dz * fraction;
        bus.routeProgress += movement;
    }
    return true;
}

inline bool busIsStopped(const BusState& bus) {
    return bus.dwellSeconds > 0.0f;
}

inline bool canBoardBus(const BusState& bus, Point2 player, float radius = 7.0f) {
    if (!busIsStopped(bus) || !std::isfinite(player.x) || !std::isfinite(player.z) ||
        !std::isfinite(radius) || radius < 0.0f)
        return false;
    const float dx = player.x - bus.position.x;
    const float dz = player.z - bus.position.z;
    return dx * dx + dz * dz <= radius * radius;
}

inline bool boardBus(BusState& bus, Point2 player, int& wallet) {
    if (wallet < kBusFare || bus.passengers >= 60 || !canBoardBus(bus, player)) return false;
    wallet -= kBusFare;
    ++bus.passengers;
    return true;
}

inline bool leaveBus(BusState& bus) {
    if (!busIsStopped(bus) || bus.passengers <= 0) return false;
    --bus.passengers;
    return true;
}

} // namespace open_world
