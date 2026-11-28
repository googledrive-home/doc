#pragma once

#include <cmath>

namespace open_world {

constexpr float kWorldHalfExtent = 1000.0f;
constexpr float kWorldSize = 2000.0f;
constexpr float kRoadWidth = 14.0f;

struct Point2 { float x; float z; };

enum class Zone {
    Downtown, Residential, Countryside, Woodland, Airport, OutOfBounds
};

constexpr Point2 kDowntownCentre{0.0f, 0.0f};
constexpr Point2 kResidentialCentre{370.0f, -80.0f};
constexpr Point2 kWoodlandCentre{-720.0f, 520.0f};
constexpr Point2 kAirportCentre{650.0f, 650.0f};

inline bool inBounds(Point2 p) {
    return std::abs(p.x) <= kWorldHalfExtent &&
           std::abs(p.z) <= kWorldHalfExtent;
}

inline float distanceSquared(Point2 a, Point2 b) {
    const float dx = a.x - b.x;
    const float dz = a.z - b.z;
    return dx * dx + dz * dz;
}

inline Zone zoneAt(Point2 p) {
    if (!inBounds(p)) return Zone::OutOfBounds;
    if (distanceSquared(p, kAirportCentre) < 175.0f * 175.0f)
        return Zone::Airport;
    if (p.x > 180.0f && p.x < 570.0f && p.z > -360.0f && p.z < 230.0f)
        return Zone::Residential;
    if (p.x < -500.0f && p.z > 180.0f)
        return Zone::Woodland;
    if (std::abs(p.x) < 260.0f && std::abs(p.z) < 260.0f)
        return Zone::Downtown;
    return Zone::Countryside;
}

inline const char* zoneName(Zone zone) {
    switch (zone) {
        case Zone::Downtown: return "DOWNTOWN";
        case Zone::Residential: return "RESIDENTIAL";
        case Zone::Countryside: return "COUNTRYSIDE";
        case Zone::Woodland: return "WOODLAND";
        case Zone::Airport: return "AIRPORT";
        default: return "EDGE OF MAP";
    }
}

} // namespace open_world
