#include "vehicle_damage.hpp"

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
    const auto pristine=damageVisualsFor(0.0f);
    check(pristine.bodyDent==0.0f&&!pristine.glassCracked,
          "undamaged vehicle should have clean body and glass");
    const auto worn=damageVisualsFor(35.0f);
    check(worn.bodyDent==.35f&&worn.hoodSag>0.0f&&worn.glassCracked,
          "medium damage should deform the body and crack glass");
    check(!worn.leftHeadlightBroken&&!worn.rightHeadlightBroken,
          "medium damage should leave headlights intact");
    const auto severe=damageVisualsFor(90.0f);
    check(severe.bumperSag>0.0f&&severe.leftHeadlightBroken&&severe.rightHeadlightBroken,
          "severe damage should sag bumpers and break both headlights");
    check(repairCostForDamage(35.0f)==70.0f,"repair cost should scale with damage");
    check(repairCostForDamage(-4.0f)==0.0f&&repairCostForDamage(0.0f)==0.0f,
          "undamaged vehicles should not incur repair cost");
    check(repairCostForDamage(200.0f)==200.0f,
          "repair cost should clamp invalid over-range damage safely");
    if(failures){std::cerr<<failures<<" vehicle damage test(s) failed.\n";return 1;}
    std::cout<<"Open world vehicle damage tests passed.\n";
    return 0;
}
