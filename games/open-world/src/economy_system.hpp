#pragma once

#include "world_layout.hpp"

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <limits>

namespace open_world {

enum class BusinessKind : int { GroceryStore = 0, Cafe = 1, Garage = 2 };
enum class JobRole : int { Unemployed = 0, ShopAssistant = 1, CafeStaff = 2, Mechanic = 3 };
enum class Product : int { Groceries = 0, Meal = 1, RepairParts = 2 };

struct BusinessSite {
    BusinessKind kind;
    Point2 location;
    int openingMinute;
    int closingMinute;
};

inline constexpr BusinessSite kBusinessSites[] = {
    {BusinessKind::GroceryStore,{0.0f,-90.0f},6*60,23*60},
    {BusinessKind::Cafe,{250.0f,90.0f},7*60,20*60},
    {BusinessKind::Garage,{-250.0f,90.0f},8*60,18*60}
};

struct EconomyState {
    int money = 2500;
    int groceries = 0;
    int meals = 0;
    int repairParts = 0;
    JobRole job = JobRole::Unemployed;
    BusinessKind employer = BusinessKind::GroceryStore;
    bool hasEmployer = false;
    int shiftsCompleted = 0;
    int lifetimeEarnings = 0;
    float shiftProgressSeconds = 0.0f;
    bool shiftActive = false;
};

inline const char* businessName(BusinessKind kind) {
    switch(kind){
        case BusinessKind::GroceryStore:return "Corner Shop";
        case BusinessKind::Cafe:return "Town Cafe";
        case BusinessKind::Garage:return "Motor Garage";
    }
    return "Business";
}

inline const char* jobName(JobRole job) {
    switch(job){
        case JobRole::ShopAssistant:return "Shop Assistant";
        case JobRole::CafeStaff:return "Cafe Staff";
        case JobRole::Mechanic:return "Mechanic";
        default:return "Unemployed";
    }
}

inline int nearestBusiness(Point2 point,float maximumDistance=18.0f) {
    int found=-1;
    float best=maximumDistance;
    for(std::size_t i=0;i<sizeof(kBusinessSites)/sizeof(kBusinessSites[0]);++i){
        const float dx=point.x-kBusinessSites[i].location.x;
        const float dz=point.z-kBusinessSites[i].location.z;
        const float distance=std::sqrt(dx*dx+dz*dz);
        if(distance<best){best=distance;found=static_cast<int>(i);}
    }
    return found;
}

inline bool businessIsOpen(BusinessKind kind,int minuteOfDay) {
    minuteOfDay=(minuteOfDay%1440+1440)%1440;
    for(const BusinessSite& site:kBusinessSites)
        if(site.kind==kind)return minuteOfDay>=site.openingMinute&&minuteOfDay<site.closingMinute;
    return false;
}

inline JobRole jobForBusiness(BusinessKind kind) {
    switch(kind){
        case BusinessKind::GroceryStore:return JobRole::ShopAssistant;
        case BusinessKind::Cafe:return JobRole::CafeStaff;
        case BusinessKind::Garage:return JobRole::Mechanic;
    }
    return JobRole::Unemployed;
}

inline int productPrice(Product product) {
    switch(product){
        case Product::Groceries:return 10;
        case Product::Meal:return 14;
        case Product::RepairParts:return 35;
    }
    return 0;
}

inline bool purchaseProduct(EconomyState& state,BusinessKind business,Product product,
                            int quantity,int minuteOfDay) {
    if(quantity<=0||quantity>50||!businessIsOpen(business,minuteOfDay))return false;
    const bool soldHere=
        (business==BusinessKind::GroceryStore&&product==Product::Groceries)||
        (business==BusinessKind::Cafe&&product==Product::Meal)||
        (business==BusinessKind::Garage&&product==Product::RepairParts);
    if(!soldHere)return false;
    const int price=productPrice(product);
    if(quantity>std::numeric_limits<int>::max()/price)return false;
    const int cost=quantity*price;
    if(state.money<cost)return false;
    int* stock=product==Product::Groceries?&state.groceries:
        product==Product::Meal?&state.meals:&state.repairParts;
    if(*stock>10000-quantity)return false;
    state.money-=cost;
    *stock+=quantity;
    return true;
}

inline bool applyForJob(EconomyState& state,BusinessKind business,int minuteOfDay) {
    const JobRole role=jobForBusiness(business);
    if(role==JobRole::Unemployed||state.job!=JobRole::Unemployed||
       state.shiftActive||!businessIsOpen(business,minuteOfDay))return false;
    state.job=role;
    state.employer=business;
    state.hasEmployer=true;
    return true;
}

inline bool startWorkShift(EconomyState& state,BusinessKind business,int minuteOfDay) {
    if(state.shiftActive||!state.hasEmployer||state.employer!=business||
       state.job!=jobForBusiness(business)||!businessIsOpen(business,minuteOfDay))return false;
    minuteOfDay=(minuteOfDay%1440+1440)%1440;
    for(const BusinessSite& site:kBusinessSites){
        if(site.kind==business&&site.closingMinute-minuteOfDay<120)return false;
    }
    state.shiftProgressSeconds=0.0f;
    state.shiftActive=true;
    return true;
}

// A short playable shift lasts two real-time minutes. Since one in-game minute
// advances each real second, this represents a two-hour work period in the world.
inline bool advanceWorkShift(EconomyState& state,float dt,int* wagePaid=nullptr) {
    if(wagePaid)*wagePaid=0;
    if(!state.shiftActive)return false;
    if(!std::isfinite(dt)||dt<0.0f||dt>0.1f)return false;
    state.shiftProgressSeconds=std::min(120.0f,state.shiftProgressSeconds+dt);
    if(state.shiftProgressSeconds<120.0f)return false;

    const int wage=state.job==JobRole::Mechanic?110:
        state.job==JobRole::ShopAssistant?85:75;
    if(state.money>std::numeric_limits<int>::max()-wage||
       state.lifetimeEarnings>std::numeric_limits<int>::max()-wage||
       state.shiftsCompleted==std::numeric_limits<int>::max()){
        state.shiftActive=false;
        state.shiftProgressSeconds=0.0f;
        return false;
    }
    state.money+=wage;
    state.lifetimeEarnings+=wage;
    ++state.shiftsCompleted;
    state.shiftActive=false;
    state.shiftProgressSeconds=0.0f;
    if(wagePaid)*wagePaid=wage;
    return true;
}

inline bool repairVehicle(EconomyState& state,BusinessKind business,float& damage,
                          int minuteOfDay) {
    if(business!=BusinessKind::Garage||!businessIsOpen(business,minuteOfDay)||
       !std::isfinite(damage)||damage<0.0f||damage>100.0f||damage<=0.0f||state.repairParts<=0)return false;
    const int cost=static_cast<int>(std::ceil(damage*2.0f));
    if(state.money<cost)return false;
    state.money-=cost;
    --state.repairParts;
    damage=0.0f;
    return true;
}

} // namespace open_world
