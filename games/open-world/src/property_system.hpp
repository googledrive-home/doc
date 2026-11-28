#pragma once

#include <algorithm>
#include <cmath>

namespace open_world {

struct PropertyState {
    int ownedHouseIndex = -1;
    int purchaseValue = 0;
    int rentedHouseIndex = -1;
    float rentalMinutesRemaining = 0.0f;
};

inline int propertyPrice(int houseIndex) {
    if (houseIndex < 0 || houseIndex >= 20000) return 0;
    return 900 + (houseIndex % 5) * 250;
}

inline int weeklyRentPrice(int houseIndex) {
    if (houseIndex < 0 || houseIndex >= 20000) return 0;
    return 280 + (houseIndex % 5) * 70;
}

inline bool ownsProperty(const PropertyState& state, int houseIndex) {
    return state.ownedHouseIndex == houseIndex && houseIndex >= 0;
}

inline bool rentsProperty(const PropertyState& state, int houseIndex) {
    return state.rentedHouseIndex == houseIndex && houseIndex >= 0 &&
        state.rentalMinutesRemaining > 0.0f;
}

inline bool hasHouseKey(const PropertyState& state, int houseIndex) {
    return ownsProperty(state, houseIndex) || rentsProperty(state, houseIndex);
}

inline bool canAccessHouse(const PropertyState& state, int houseIndex, bool doorLocked) {
    return !doorLocked || hasHouseKey(state, houseIndex);
}

inline bool purchaseProperty(PropertyState& state, int houseIndex, int& wallet) {
    if (state.ownedHouseIndex >= 0 || state.rentedHouseIndex >= 0 ||
        state.purchaseValue != 0 || state.rentalMinutesRemaining != 0.0f ||
        houseIndex < 0 || houseIndex >= 20000)
        return false;
    const int price = propertyPrice(houseIndex);
    if (price <= 0 || wallet < price) return false;
    wallet -= price;
    state.ownedHouseIndex = houseIndex;
    state.purchaseValue = price;
    return true;
}

inline bool rentProperty(PropertyState& state, int houseIndex, int& wallet) {
    if (state.ownedHouseIndex >= 0 || state.rentedHouseIndex >= 0 ||
        state.purchaseValue != 0 || state.rentalMinutesRemaining != 0.0f ||
        houseIndex < 0 || houseIndex >= 20000)
        return false;
    const int cost = weeklyRentPrice(houseIndex);
    if (cost <= 0 || wallet < cost) return false;
    wallet -= cost;
    state.rentedHouseIndex = houseIndex;
    state.rentalMinutesRemaining = 7.0f * 24.0f * 60.0f;
    return true;
}

inline bool advancePropertyTime(PropertyState& state, float gameMinutes) {
    if (!std::isfinite(gameMinutes) || gameMinutes < 0.0f ||
        state.rentalMinutesRemaining < 0.0f)
        return false;
    if (state.rentedHouseIndex < 0) return false;
    state.rentalMinutesRemaining = std::max(0.0f, state.rentalMinutesRemaining - gameMinutes);
    if (state.rentalMinutesRemaining > 0.0f) return false;
    state.rentedHouseIndex = -1;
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

inline bool endRental(PropertyState& state, int houseIndex) {
    if (!rentsProperty(state, houseIndex)) return false;
    state.rentedHouseIndex = -1;
    state.rentalMinutesRemaining = 0.0f;
    return true;
}

inline bool validPropertyState(const PropertyState& state) {
    if (state.ownedHouseIndex >= 0)
        return state.ownedHouseIndex < 20000 &&
            state.purchaseValue == propertyPrice(state.ownedHouseIndex) &&
            state.rentedHouseIndex == -1 && state.rentalMinutesRemaining == 0.0f;
    if (state.rentedHouseIndex >= 0)
        return state.rentedHouseIndex < 20000 && state.purchaseValue == 0 &&
            state.rentalMinutesRemaining > 0.0f &&
            state.rentalMinutesRemaining <= 10080.0f;
    return state.ownedHouseIndex == -1 && state.rentedHouseIndex == -1 &&
        state.purchaseValue == 0 && state.rentalMinutesRemaining == 0.0f;
}

} // namespace open_world
