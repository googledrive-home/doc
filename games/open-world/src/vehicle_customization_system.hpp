#pragma once

#include <algorithm>
#include <array>
#include <cstddef>

namespace open_world {

struct PaintColour { unsigned char r,g,b; };
inline constexpr std::array<PaintColour,5> kVehiclePaints{{
    {52,132,153},{170,178,181},{162,61,53},{57,104,73},{194,153,54}
}};

struct VehicleCustomization {
    int paintId = 0;
    int engineUpgrade = 0;
    int tyreUpgrade = 0;
    int suspensionUpgrade = 0;
};

inline bool validCustomization(const VehicleCustomization& state) {
    return state.paintId>=0&&state.paintId<static_cast<int>(kVehiclePaints.size())&&
        state.engineUpgrade>=0&&state.engineUpgrade<=3&&
        state.tyreUpgrade>=0&&state.tyreUpgrade<=3&&
        state.suspensionUpgrade>=0&&state.suspensionUpgrade<=2;
}

inline bool repaintVehicle(VehicleCustomization& state,int& wallet) {
    if(!validCustomization(state)||wallet<50)return false;
    state.paintId=(state.paintId+1)%static_cast<int>(kVehiclePaints.size());
    wallet-=50;
    return true;
}

inline bool upgradeEngine(VehicleCustomization& state,int& wallet) {
    if(!validCustomization(state)||state.engineUpgrade>=3)return false;
    const int cost=350+state.engineUpgrade*250;
    if(wallet<cost)return false;
    wallet-=cost;
    ++state.engineUpgrade;
    return true;
}

inline bool upgradeTyres(VehicleCustomization& state,int& wallet) {
    if(!validCustomization(state)||state.tyreUpgrade>=3)return false;
    const int cost=200+state.tyreUpgrade*150;
    if(wallet<cost)return false;
    wallet-=cost;
    ++state.tyreUpgrade;
    return true;
}

inline bool upgradeSuspension(VehicleCustomization& state,int& wallet) {
    if(!validCustomization(state)||state.suspensionUpgrade>=2)return false;
    const int cost=300+state.suspensionUpgrade*200;
    if(wallet<cost)return false;
    wallet-=cost;
    ++state.suspensionUpgrade;
    return true;
}

inline float enginePowerMultiplier(const VehicleCustomization& state) {
    return validCustomization(state)?1.0f+0.16f*state.engineUpgrade:1.0f;
}

inline float tyreGripMultiplier(const VehicleCustomization& state) {
    return validCustomization(state)?1.0f+0.09f*state.tyreUpgrade:1.0f;
}

inline float suspensionStabilityMultiplier(const VehicleCustomization& state) {
    return validCustomization(state)?1.0f+0.07f*state.suspensionUpgrade:1.0f;
}

inline PaintColour vehiclePaintColour(const VehicleCustomization& state) {
    if(!validCustomization(state))return kVehiclePaints[0];
    return kVehiclePaints[static_cast<std::size_t>(state.paintId)];
}

} // namespace open_world
