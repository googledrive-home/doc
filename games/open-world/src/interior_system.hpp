#pragma once

#include "world_layout.hpp"

#include <algorithm>
#include <cmath>

namespace open_world {

constexpr float kInteriorDoorWidth = 2.8f;
constexpr float kInteriorDoorOpenAngle = 78.0f;

inline float animateDoorAngle(float currentAngle, bool isOpen, float dt) {
    if (!std::isfinite(currentAngle) || !std::isfinite(dt) || dt < 0.0f) return 0.0f;
    const float target = isOpen ? kInteriorDoorOpenAngle : 0.0f;
    const float step = 240.0f * std::min(dt, 0.25f);
    if (currentAngle < target) return std::min(target, currentAngle + step);
    return std::max(target, currentAngle - step);
}

inline bool blocksInteriorMovement(Point2 centre, Point2 candidate, float radius,
                                   bool frontDoorOpen, float roomWidth = 32.0f,
                                   float roomDepth = 36.0f) {
    if (!std::isfinite(centre.x) || !std::isfinite(centre.z) ||
        !std::isfinite(candidate.x) || !std::isfinite(candidate.z) ||
        !std::isfinite(radius) || radius < 0.0f) return true;

    const float left = centre.x - roomWidth * 0.5f + radius;
    const float right = centre.x + roomWidth * 0.5f - radius;
    const float back = centre.z - roomDepth * 0.5f + radius;
    const float front = centre.z + roomDepth * 0.5f - radius;
    if (candidate.x < left || candidate.x > right || candidate.z < back) return true;
    if (candidate.z > front) {
        const bool inDoorway = frontDoorOpen &&
            std::abs(candidate.x - centre.x) < kInteriorDoorWidth * 0.5f - radius * 0.25f;
        return !inDoorway;
    }
    return false;
}

} // namespace open_world
