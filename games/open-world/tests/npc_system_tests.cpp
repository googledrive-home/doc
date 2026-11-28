#include "npc_system.hpp"

#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    check(planForMinute(120).activity==NpcActivity::Sleeping,"NPCs should sleep overnight");
    check(planForMinute(420).activity==NpcActivity::AtHome,"NPCs should start their morning at home");
    check(planForMinute(465).destination==NpcDestination::Workplace,"morning commute should target work");
    check(planForMinute(600).activity==NpcActivity::Working,"NPCs should be at work during the morning");
    check(planForMinute(750).activity==NpcActivity::LunchBreak,"midday should be lunch break");
    check(planForMinute(1040).destination==NpcDestination::Shop,"after-work activity should target shops");
    check(planForMinute(1095).activity==NpcActivity::CommutingHome,"NPCs should commute home after shopping");
    check(planForMinute(1200).activity==NpcActivity::Leisure,"NPCs should have evening leisure time");
    check(planForMinute(120).destination==NpcDestination::Home,"overnight destination should be home");
    check(planForMinute(0,450).activity==NpcActivity::CommutingToWork,
          "individual schedule offsets should shift the daily routine");
    check(wrappedMinute(30,-60)==1410,"negative offsets should wrap across midnight");
    check(activityName(NpcActivity::Shopping)[0]=='S',"activities should have readable labels");
    if(failures){std::cerr<<failures<<" NPC schedule test(s) failed.\n";return 1;}
    std::cout<<"Open world NPC schedule tests passed.\n";
    return 0;
}
