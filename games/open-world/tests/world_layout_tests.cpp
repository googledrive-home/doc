#include "world_layout.hpp"

#include <cassert>
#include <iostream>

int main() {
    using namespace open_world;
    assert(kWorldSize == 2000.0f);
    assert(inBounds({-1000.0f, -1000.0f}));
    assert(inBounds({1000.0f, 1000.0f}));
    assert(!inBounds({1000.1f, 0.0f}));
    assert(zoneAt({0.0f, 0.0f}) == Zone::Downtown);
    assert(zoneAt({370.0f, -80.0f}) == Zone::Residential);
    assert(zoneAt({650.0f, 650.0f}) == Zone::Airport);
    assert(zoneAt({-720.0f, 520.0f}) == Zone::Woodland);
    assert(zoneAt({-1001.0f, 0.0f}) == Zone::OutOfBounds);
    assert(distanceSquared({0.0f, 0.0f}, {3.0f, 4.0f}) == 25.0f);
    std::cout << "Open world layout tests passed.\n";
    return 0;
}
