#include "world_layout.hpp"

#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main() {
    using namespace open_world;
    check(kWorldSize==5000.0f,"world size should remain 5 km");
    check(inBounds({-2500.0f,-2500.0f}),"south-west world corner should be in bounds");
    check(inBounds({2500.0f,2500.0f}),"north-east world corner should be in bounds");
    check(!inBounds({2500.1f,0.0f}),"positions outside world should be rejected");
    check(zoneAt({0.0f,0.0f})==Zone::Downtown,"city centre should be downtown");
    check(zoneAt({1250.0f,1120.0f})==Zone::Residential,"housing centre should be residential");
    check(zoneAt({1850.0f,1750.0f})==Zone::Airport,"airport centre should be airport");
    check(zoneAt({-1850.0f,1250.0f})==Zone::Woodland,"forest centre should be woodland");
    check(zoneAt({-2501.0f,0.0f})==Zone::OutOfBounds,"outside zone should be out of bounds");
    check(distanceSquared({0.0f,0.0f},{3.0f,4.0f})==25.0f,"squared distance should be correct");
    if(failures){std::cerr<<failures<<" world-layout test(s) failed.\n";return 1;}
    std::cout<<"Open world 5 km layout tests passed.\n";
    return 0;
}
