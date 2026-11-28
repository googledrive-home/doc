#include "world_layout.hpp"
#include <cassert>
#include <iostream>

int main() {
    using namespace open_world;
    assert(kWorldSize == 5000.0f);
    assert(inBounds({-2500.0f, -2500.0f}));
    assert(inBounds({2500.0f, 2500.0f}));
    assert(!inBounds({2500.1f, 0.0f}));
    assert(zoneAt({0.0f, 0.0f}) == Zone::Downtown);
    assert(zoneAt({1250.0f, 1120.0f}) == Zone::Residential);
    assert(zoneAt({1850.0f, 1750.0f}) == Zone::Airport);
    assert(zoneAt({-1850.0f, 1250.0f}) == Zone::Woodland);
    assert(zoneAt({-2501.0f, 0.0f}) == Zone::OutOfBounds);
    assert(distanceSquared({0.0f, 0.0f}, {3.0f, 4.0f}) == 25.0f);
    std::cout << "Open world 5 km layout tests passed.\n";
    return 0;
}
