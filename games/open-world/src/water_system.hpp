#pragma once

#include "environment_system.hpp"
#include "world_layout.hpp"

#include <algorithm>
#include <cmath>

namespace open_world {

enum class WaterType : int { Lake = 0, Pond = 1, River = 2 };

struct WaterBody {
    WaterType type;
    Point2 centre;
    float radiusX;
    float radiusZ;
    float depth;
};

inline constexpr WaterBody kMainLake{WaterType::Lake,{2100.0f,-1700.0f},270.0f,340.0f,12.0f};
inline constexpr WaterBody kWoodlandPond{WaterType::Pond,{-1550.0f,-1600.0f},170.0f,145.0f,4.5f};

inline bool contains(const WaterBody& body, Point2 point) {
    if (body.radiusX <= 0.0f || body.radiusZ <= 0.0f) return false;
    const float x = (point.x - body.centre.x) / body.radiusX;
    const float z = (point.z - body.centre.z) / body.radiusZ;
    return x * x + z * z <= 1.0f;
}

inline const WaterBody* waterAt(Point2 point) {
    if (contains(kMainLake, point)) return &kMainLake;
    if (contains(kWoodlandPond, point)) return &kWoodlandPond;
    return nullptr;
}

inline bool isInWater(Point2 point) { return waterAt(point) != nullptr; }

inline float waterDepthAt(Point2 point) {
    const WaterBody* body = waterAt(point);
    if (!body) return 0.0f;
    const float nx = (point.x - body->centre.x) / body->radiusX;
    const float nz = (point.z - body->centre.z) / body->radiusZ;
    const float edge = std::max(0.0f, 1.0f - nx * nx - nz * nz);
    return body->depth * std::sqrt(edge);
}

inline float swimmingSpeed(float wetness, float snowCover) {
    if (!std::isfinite(wetness) || !std::isfinite(snowCover)) return 1.2f;
    const float penalty = std::max(0.0f, std::min(0.6f, wetness * 0.12f + snowCover * 0.18f));
    return 2.6f * (1.0f - penalty);
}

inline float boatSpeedLimit(Weather weather, Season season) {
    float limit = 16.0f;
    if (weather == Weather::Storm) limit *= 0.55f;
    else if (weather == Weather::Rain) limit *= 0.8f;
    else if (weather == Weather::Fog) limit *= 0.72f;
    if (season == Season::Winter) limit *= 0.85f;
    return limit;
}

inline float boatTurnRate(Weather weather, float windStrength) {
    if (!std::isfinite(windStrength)) windStrength = 0.0f;
    const float weatherFactor = weather == Weather::Storm ? 0.62f :
        weather == Weather::Fog ? 0.9f : 1.0f;
    return (0.2f + std::max(0.0f, std::min(1.0f, windStrength)) * 0.08f) * weatherFactor;
}

} // namespace open_world
