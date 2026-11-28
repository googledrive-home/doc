#pragma once

#include <algorithm>

namespace open_world {

struct PropertyState {
    int ownedHouseIndex = -1;
    int purchaseValue = 0;
};

inline int propertyPrice(int houseIndex) {
    if (houseIndex < 0 || houseIndex >= 20000) return 0;
    return 900 + (houseIndex % 5) * 250;
}

inline bool ownsProperty(const PropertyState& state, int houseIndex) {
    return state.ownedHouseIndex == houseIndex && houseIndex >= 0;
}

inline bool hasHouseKey(const PropertyState& state, int houseIndex) {
    return ownsProperty(state, houseIndex);
}

inline bool canAccessHouse(const PropertyState& state, int houseIndex, bool doorLocked) {
    return !doorLocked || hasHouseKey(state, houseIndex);
}

inline bool purchaseProperty(PropertyState& state, int houseIndex, int& wallet) {
    if (state.ownedHouseIndex >= 0 || state.purchaseValue != 0 ||
        houseIndex < 0 || houseIndex >= 20000)
        return false;
    const int price = propertyPrice(houseIndex);
    if (price <= 0 || wallet < price) return false;
    wallet -= price;
    state.ownedHouseIndex = houseIndex;
    state.purchaseValue = price;
    return true;
}

inline bool sellProperty(PropertyState& state, int houseIndex, int& wallet) {
    if (!ownsProperty(state, houseIndex) || state.purchaseValue <= 0 ||
        wallet > 100000000 - (state.purchaseValue * 7) / 10)
        return false;
    wallet += (state.purchaseValue * 7) / 10;
    state.ownedHouseIndex = -1;
    state.purchaseValue = 0;
    return true;
}

inline bool validPropertyState(const PropertyState& state) {
    return (state.ownedHouseIndex == -1 && state.purchaseValue == 0) ||
        (state.ownedHouseIndex >= 0 && state.ownedHouseIndex < 20000 &&
         state.purchaseValue == propertyPrice(state.ownedHouseIndex));
}

} // namespace open_world
