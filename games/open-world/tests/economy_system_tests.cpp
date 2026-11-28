#include "economy_system.hpp"

#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    EconomyState account;
    check(nearestBusiness({0.0f,-90.0f})==0,"shop should be found by its location");
    check(businessIsOpen(BusinessKind::GroceryStore,12*60),"shop should be open at midday");
    check(!businessIsOpen(BusinessKind::Garage,22*60),"garage should close in the evening");

    check(purchaseProduct(account,BusinessKind::GroceryStore,Product::Groceries,3,12*60),
          "player should be able to buy groceries");
    check(account.groceries==3&&account.money==2470,"purchase should update inventory and cash");
    check(!purchaseProduct(account,BusinessKind::GroceryStore,Product::Meal,1,12*60),
          "shop should not sell cafe meals");
    check(!purchaseProduct(account,BusinessKind::Cafe,Product::Meal,1,22*60),
          "closed cafe should reject purchases");

    check(applyForJob(account,BusinessKind::Cafe,12*60),"player should be able to apply for a cafe job");
    check(!applyForJob(account,BusinessKind::Garage,12*60),"a second job should not replace the current job");
    check(startWorkShift(account,BusinessKind::Cafe,12*60),"player should be able to start a shift");
    check(!startWorkShift(account,BusinessKind::Cafe,12*60),"duplicate shift should be rejected");
    int paid=0;
    check(!advanceWorkShift(account,0.5f,&paid),"a partial shift should not pay");
    check(!advanceWorkShift(account,0.04f,&paid),"a partial shift should not pay");
    check(account.shiftProgressSeconds>0.0f,"partial shift time should be recorded");
    bool shiftCompleted=false;
    for(int frame=0;frame<3000&&!shiftCompleted;++frame)
        shiftCompleted=advanceWorkShift(account,0.04f,&paid);
    check(shiftCompleted,"a 120-second shift should complete using normal frame-sized updates");
    check(paid==75&&account.money==2545&&account.shiftsCompleted==1,
          "completed shift should pay correct wage and update statistics");

    float damage=35.0f;
    check(!repairVehicle(account,BusinessKind::Garage,damage,12*60),
          "repair should require a repair part");
    account.repairParts=1;
    check(repairVehicle(account,BusinessKind::Garage,damage,12*60),
          "garage should repair a damaged vehicle when affordable");
    check(damage==0.0f&&account.money==2475&&account.repairParts==0,"repair should restore condition, deduct cost and consume a part");
    if(failures){std::cerr<<failures<<" economy test(s) failed.\n";return 1;}
    std::cout<<"Open world economy tests passed.\n";
    return 0;
}
