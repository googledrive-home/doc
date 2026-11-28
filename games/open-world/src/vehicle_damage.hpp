#pragma once

#include <algorithm>
#include <cmath>

namespace open_world {

struct VehicleDamageVisuals {
    float bodyDent = 0.0f;
    float hoodSag = 0.0f;
    float bumperSag = 0.0f;
    bool glassCracked = false;
    bool leftHeadlightBroken = false;
    bool rightHeadlightBroken = false;
};

inline VehicleDamageVisuals damageVisualsFor(float damage) {
    if(!std::isfinite(damage))damage=0.0f;
    const float amount=std::max(0.0f,std::min(100.0f,damage))/100.0f;
    return {
        amount,
        amount*0.24f,
        std::max(0.0f,(amount-0.25f))*0.38f,
        amount>=0.28f,
        amount>=0.55f,
        amount>=0.72f
    };
}

inline float repairCostForDamage(float damage) {
    if(!std::isfinite(damage)||damage<=0.0f)return 0.0f;
    return std::ceil(std::max(0.0f,std::min(100.0f,damage))*2.0f);
}

} // namespace open_world
