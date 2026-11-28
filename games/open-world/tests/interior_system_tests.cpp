#include "interior_system.hpp"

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
    const Point2 centre{100.0f,200.0f};
    check(!blocksInteriorMovement(centre,{100.0f,200.0f},.5f,false),
          "room centre should be walkable");
    check(blocksInteriorMovement(centre,{84.0f,200.0f},.5f,false),
          "side walls should block movement");
    check(blocksInteriorMovement(centre,{100.0f,219.0f},.5f,false),
          "closed front door should block movement");
    check(!blocksInteriorMovement(centre,{100.0f,219.0f},.5f,true),
          "open front doorway should permit movement");
    check(animateDoorAngle(0.0f,true,.1f)>0.0f,
          "door should animate towards open");
    check(std::abs(animateDoorAngle(78.0f,true,.1f)-78.0f)<.001f,
          "door animation should stop at its open angle");
    check(animateDoorAngle(78.0f,false,.1f)<78.0f,
          "door should animate towards closed");
    check(blocksInteriorMovement(centre,{100.0f,219.0f},.5f,false),
          "closing the door should block the doorway again");
    if(failures){std::cerr<<failures<<" interior test(s) failed.\n";return 1;}
    std::cout<<"Open world interior tests passed.\n";
    return 0;
}
