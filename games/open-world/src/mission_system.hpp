#pragma once

#include "world_layout.hpp"

#include <array>
#include <cmath>
#include <cstddef>
#include <limits>

namespace open_world {

struct MissionCheckpoint {
    Point2 position;
    float radius;
};

struct MissionDefinition {
    const char* title;
    const char* description;
    int reward;
    float timeLimitSeconds;
    const MissionCheckpoint* checkpoints;
    int checkpointCount;
};

inline constexpr MissionCheckpoint kCityLoopCheckpoints[] = {
    {{0.0f,0.0f},18.0f}, {{600.0f,0.0f},22.0f}, {{600.0f,400.0f},22.0f},
    {{0.0f,400.0f},22.0f}, {{-600.0f,400.0f},22.0f}, {{-600.0f,0.0f},22.0f}
};
inline constexpr MissionCheckpoint kAirportRunCheckpoints[] = {
    {{200.0f,0.0f},24.0f}, {{1000.0f,800.0f},30.0f}, {{1850.0f,1750.0f},35.0f}
};
inline constexpr MissionCheckpoint kWoodlandTripCheckpoints[] = {
    {{-800.0f,0.0f},30.0f}, {{-1500.0f,800.0f},35.0f}, {{-1900.0f,1400.0f},35.0f}
};

inline constexpr std::array<MissionDefinition,3> kMissions{{
    {"City Loop","Visit six marked points around downtown",120,240.0f,kCityLoopCheckpoints,6},
    {"Airport Run","Drive across town to the airport",220,360.0f,kAirportRunCheckpoints,3},
    {"Woodland Trip","Explore the western woodland route",180,420.0f,kWoodlandTripCheckpoints,3}
}};

struct MissionState {
    int missionId = -1;
    int currentCheckpoint = 0;
    float elapsedSeconds = 0.0f;
    bool active = false;
    bool completed = false;
    bool failed = false;
};

enum class MissionEvent : int { None, CheckpointReached, Completed, Failed };

inline const MissionDefinition* missionDefinition(int id) {
    if (id < 0 || id >= static_cast<int>(kMissions.size())) return nullptr;
    return &kMissions[static_cast<std::size_t>(id)];
}

inline bool startMission(MissionState& state,int missionId) {
    if (state.active || missionDefinition(missionId)==nullptr) return false;
    state.missionId=missionId;
    state.currentCheckpoint=0;
    state.elapsedSeconds=0.0f;
    state.active=true;
    state.completed=false;
    state.failed=false;
    return true;
}

inline void cancelMission(MissionState& state) {
    state.active=false;
    state.failed=false;
    state.completed=false;
    state.missionId=-1;
    state.currentCheckpoint=0;
    state.elapsedSeconds=0.0f;
}

inline MissionEvent updateMission(MissionState& state,Point2 player,float dt,int& wallet) {
    if (!std::isfinite(dt)||dt<0.0f||dt>0.1f||
        !std::isfinite(player.x)||!std::isfinite(player.z)||
        !std::isfinite(state.elapsedSeconds))
        return MissionEvent::None;
    if(!state.active)return MissionEvent::None;
    const MissionDefinition* mission=missionDefinition(state.missionId);
    if(!mission||state.currentCheckpoint<0||state.currentCheckpoint>=mission->checkpointCount||
       state.elapsedSeconds<0.0f)
        return MissionEvent::Failed;

    state.elapsedSeconds+=dt;
    if(state.elapsedSeconds>mission->timeLimitSeconds){
        state.active=false;
        state.failed=true;
        return MissionEvent::Failed;
    }

    const MissionCheckpoint& checkpoint=mission->checkpoints[state.currentCheckpoint];
    const float dx=player.x-checkpoint.position.x;
    const float dz=player.z-checkpoint.position.z;
    if(dx*dx+dz*dz<=checkpoint.radius*checkpoint.radius){
        ++state.currentCheckpoint;
        if(state.currentCheckpoint>=mission->checkpointCount){
            if(wallet>std::numeric_limits<int>::max()-mission->reward){
                state.active=false;
                state.failed=true;
                return MissionEvent::Failed;
            }
            wallet+=mission->reward;
            state.active=false;
            state.completed=true;
            return MissionEvent::Completed;
        }
        return MissionEvent::CheckpointReached;
    }
    return MissionEvent::None;
}

} // namespace open_world
