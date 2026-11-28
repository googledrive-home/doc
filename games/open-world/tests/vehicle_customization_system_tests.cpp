#include "vehicle_customization_system.hpp"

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
    VehicleCustomization car;
    int wallet=2000;
    check(repaintVehicle(car,wallet),"paint should be purchasable");
    check(car.paintId==1&&wallet==1950,"paint selection and cost should update");
    check(upgradeEngine(car,wallet),"engine upgrade should be purchasable");
    check(car.engineUpgrade==1&&wallet==1600,"engine level and cost should update");
    check(upgradeTyres(car,wallet),"tyre upgrade should be purchasable");
    check(car.tyreUpgrade==1&&wallet==1400,"tyre level and cost should update");
    check(upgradeSuspension(car,wallet),"suspension upgrade should be purchasable");
    check(car.suspensionUpgrade==1&&wallet==1100,"suspension level and cost should update");
    check(enginePowerMultiplier(car)>1.0f,"engine upgrade should improve power");
    check(tyreGripMultiplier(car)>1.0f,"tyre upgrade should improve grip");
    check(suspensionStabilityMultiplier(car)>1.0f,"suspension upgrade should improve stability");
    check(vehiclePaintColour(car).g==178,"paint colour should match the selected preset");

    VehicleCustomization invalid;
    invalid.engineUpgrade=9;
    int emptyWallet=0;
    check(!upgradeEngine(invalid,emptyWallet),"invalid customization state should be rejected");
    check(!repaintVehicle(car,emptyWallet),"insufficient funds should reject paint purchase");
    if(failures){std::cerr<<failures<<" vehicle customization test(s) failed.\n";return 1;}
    std::cout<<"Open world vehicle customization tests passed.\n";
    return 0;
}
