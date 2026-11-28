#pragma once
#include <cmath>

namespace open_world {
constexpr float kWorldHalfExtent = 2500.0f;
constexpr float kWorldSize = 5000.0f;
constexpr float kRoadWidth = 16.0f;

struct Point2 { float x; float z; };
enum class Zone { Downtown, Residential, Countryside, Woodland, Airport, OutOfBounds };

constexpr Point2 kDowntownCentre{0.0f, 0.0f};
constexpr Point2 kResidentialCentre{1250.0f, 1120.0f};
constexpr Point2 kWoodlandCentre{-1850.0f, 1250.0f};
constexpr Point2 kAirportCentre{1850.0f, 1750.0f};

inline bool inBounds(Point2 p) {
    return std::abs(p.x) <= kWorldHalfExtent && std::abs(p.z) <= kWorldHalfExtent;
}
inline float distanceSquared(Point2 a, Point2 b) {
    const float dx = a.x - b.x, dz = a.z - b.z;
    return dx * dx + dz * dz;
}
inline Zone zoneAt(Point2 p) {
    if (!inBounds(p)) return Zone::OutOfBounds;
    if (distanceSquared(p, kAirportCentre) < 360.0f * 360.0f) return Zone::Airport;
    if (p.x > 780.0f && p.x < 1750.0f && p.z > 480.0f && p.z < 1800.0f) return Zone::Residential;
    if (p.x < -1000.0f && p.z > 200.0f) return Zone::Woodland;
    if (std::abs(p.x) < 850.0f && std::abs(p.z) < 850.0f) return Zone::Downtown;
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
