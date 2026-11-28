#include "mission_system.hpp"

#include <iostream>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    MissionState mission;
    int wallet=100;
    check(missionDefinition(0)!=nullptr,"city mission should be available");
    check(missionDefinition(99)==nullptr,"unknown mission should not be available");
    check(startMission(mission,0),"player should be able to start city loop");
    check(!startMission(mission,1),"active mission should block another start");
    check(updateMission(mission,{0.0f,0.0f},.04f,wallet)==MissionEvent::CheckpointReached,
          "first city checkpoint should be reached");
    check(mission.currentCheckpoint==1&&wallet==100,
          "checkpoint should progress without paying early");
    check(updateMission(mission,{600.0f,0.0f},.04f,wallet)==MissionEvent::CheckpointReached,
          "second checkpoint should be reached");
    updateMission(mission,{600.0f,400.0f},.04f,wallet);
    updateMission(mission,{0.0f,400.0f},.04f,wallet);
    updateMission(mission,{-600.0f,400.0f},.04f,wallet);
    check(updateMission(mission,{-600.0f,0.0f},.04f,wallet)==MissionEvent::Completed,
          "city loop should complete at its final checkpoint");
    check(mission.completed&&!mission.active&&wallet==220,
          "mission completion should award the configured cash reward");

    MissionState timed;
    check(startMission(timed,2),"woodland trip should start");
    check(updateMission(timed,{500.0f,500.0f},.1f,wallet)==MissionEvent::None,
          "wrong location should not advance a checkpoint");
    timed.elapsedSeconds=420.0f;
    check(updateMission(timed,{500.0f,500.0f},.04f,wallet)==MissionEvent::Failed,
          "mission should fail when the time limit expires");

    MissionState invalid;
    check(!startMission(invalid,12),"invalid mission index should be rejected");
    check(updateMission(invalid,{0.0f,0.0f},-.1f,wallet)==MissionEvent::None,
          "negative time step should be rejected");
    cancelMission(mission);
    check(!mission.active&&mission.missionId==-1,"cancel should clear mission state");
    if(failures){std::cerr<<failures<<" mission test(s) failed.\n";return 1;}
    std::cout<<"Open world mission tests passed.\n";
    return 0;
}
