#include "water_system.hpp"

#include <cmath>
#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    check(isInWater({2100.0f,-1700.0f}),"main lake should be navigable water");
    check(isInWater({-1550.0f,-1600.0f}),"woodland pond should be water");
    check(!isInWater({0.0f,0.0f}),"town centre should remain dry");
    check(waterDepthAt({2100.0f,-1700.0f})>0.0f,"water should have depth");
    check(waterDepthAt({2100.0f,-1360.0f})==0.0f,"outside shore should have no depth");
    check(swimmingSpeed(0.0f,0.0f)>swimmingSpeed(1.0f,1.0f),
          "snow and wetness should modestly affect swimming speed");
    check(boatSpeedLimit(Weather::Storm,Season::Winter)<
          boatSpeedLimit(Weather::Clear,Season::Summer),
          "storms and winter conditions should reduce boat speed");
    check(boatTurnRate(Weather::Storm,.6f)<boatTurnRate(Weather::Clear,.6f),
          "storms should make boat steering less responsive");
    if(failures){std::cerr<<failures<<" water test(s) failed.\n";return 1;}
    std::cout<<"Open world water tests passed.\n";
    return 0;
}
