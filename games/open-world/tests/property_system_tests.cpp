#include "property_system.hpp"

#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    PropertyState property;
    int wallet=2500;
    const int home=12;
    const int price=propertyPrice(home);
    check(price==1400,"property price should be deterministic");
    check(canAccessHouse(property,home,false),"unlocked starter home should be accessible");
    check(!canAccessHouse(property,home,true),"locked home should require a key");
    check(!hasHouseKey(property,home),"player should not start with a key for a locked home");
    check(purchaseProperty(property,home,wallet),"player should be able to purchase an affordable house");
    check(wallet==2500-price,"purchase should deduct the house price");
    check(ownsProperty(property,home)&&hasHouseKey(property,home),
          "purchased property should grant a house key");
    check(canAccessHouse(property,home,true),"owned locked house should be accessible");
    check(!purchaseProperty(property,13,wallet),"player should not own a second house in this first pass");
    const int resale=(price*7)/10;
    check(sellProperty(property,home,wallet),"player should be able to sell their house");
    check(wallet==2500-price+resale,"selling should return seventy percent of the purchase value");
    check(!hasHouseKey(property,home)&&validPropertyState(property),
          "selling should remove the key and reset property state");

    const int rentHome=14;
    const int rentCost=weeklyRentPrice(rentHome);
    check(rentProperty(property,rentHome,wallet),"player should be able to rent a home");
    check(wallet==2500-price+resale-rentCost,"weekly rent should be charged upfront");
    check(rentsProperty(property,rentHome)&&hasHouseKey(property,rentHome),
          "rental should provide temporary key access");
    check(!rentProperty(property,15,wallet),"player should not start a second rental");
    check(!advancePropertyTime(property,100.0f),"rental should remain active before expiry");
    check(property.rentalMinutesRemaining==9980.0f,"rental time should decrease with the game clock");
    check(advancePropertyTime(property,9980.0f),"rental should expire after seven in-game days");
    check(!hasHouseKey(property,rentHome)&&validPropertyState(property),
          "expired rental should remove the key");
    check(rentProperty(property,15,wallet),"another rental should be possible after expiry");
    check(endRental(property,15)&&validPropertyState(property),"rental should be cancellable");
    check(!rentProperty(property,-1,wallet),"invalid rental house index should be rejected");
    if(failures){std::cerr<<failures<<" property test(s) failed.\n";return 1;}
    std::cout<<"Open world property tests passed.\n";
    return 0;
}
