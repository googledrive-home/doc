#include "box3d_vehicle_simulation.hpp"
#include <cmath>
#include <iostream>
namespace {int failures=0;void check(bool ok,const char* why){if(!ok){std::cerr<<"FAILED: "<<why<<'\n';++failures;}}}
int main(){
    open_world::Box3DVehicleSimulation physics;
    check(physics.initialize(),"Box3D world should initialize through its public API");
    if(!physics.ready())return 1;
    const auto ground=physics.createBox(0,-1,0,0,50,1,50,0,.9f,0,false);
    const auto body=physics.createBox(0,5,0,0,.5f,.5f,.5f,20,.65f,.05f,true);
    check(ground!=0,"static collision hull should be created");
    check(body!=0,"dynamic rigid body should be created");
    check(physics.applyForce(body,90,0,0),"force should be applied");
    check(physics.applyTorque(body,0,8,0),"torque should be applied");
    int steps=0;for(int frame=0;frame<180;++frame){
        physics.applyForce(body,90.0f,0.0f,0.0f);
        physics.applyTorque(body,0.0f,8.0f,0.0f);
        steps+=physics.stepFrame(1.0f/60.0f);
    }
    check(steps==180,"fixed-step accumulator should advance once per 60 Hz frame");
    open_world::Box3DBodyState state;
    check(physics.getBodyState(body,state),"body position, orientation and velocities should be readable");
    check(state.mass>0,"shape density should produce body mass");
    check(state.y>.25f&&state.y<1.2f,"collision response should settle the body onto the ground");
    check(state.x>.05f,"applied force should produce horizontal displacement");
    check(std::abs(state.qy)>.0001f||std::abs(state.wy)>.0001f,"applied torque should produce angular motion");
    float ray[OW_PHYSICS_RAY_RESULT_FLOATS]{};
    check(physics.castRay(state.x,state.y+8,state.z,0,-20,0,ray),"ray query should execute");
    check(ray[0]>.5f,"ray should hit the body or the ground");
    check(physics.stepFrame(-.1f)<0,"negative frame time should be rejected");
    check(physics.setTransform(body,2,4,3,.25f),"body transform should be set");
    check(physics.setVelocity(body,0,0,0),"body velocity should be cleared after teleport");
    check(physics.getBodyState(body,state)&&std::abs(state.x-2)<.001f,"teleport should update body position");
    check(physics.setGearContactShape(body,0,true,0.7f,-.7f,0.0f,.18f),
          "landing gear contact shape should deploy onto the rigid body");
    float gearRay[OW_PHYSICS_RAY_RESULT_FLOATS]{};
    check(physics.castRay(2.7f,4.2f,3.0f,0.0f,-1.8f,0.0f,gearRay),
          "ray query should run against deployed gear");
    check(gearRay[0]>.5f,"deployed gear contact sphere should be part of the rigid-body collision");
    check(physics.setGearContactShape(body,0,false,0.7f,-.7f,0.0f,.18f),
          "landing gear collision shape should retract from the rigid body");
    check(physics.stepFrame(1.0f/60.0f)==1,"a physics step should refresh the broad-phase after gear retraction");
    float retractedRay[OW_PHYSICS_RAY_RESULT_FLOATS]{};
    check(physics.castRay(2.7f,4.2f,3.0f,0.0f,-1.8f,0.0f,retractedRay),
          "ray query should run against retracted gear");
    check(retractedRay[0]<.5f,"retracted gear contact sphere should no longer collide");
    check(physics.setGearContactShape(body,0,false,0.7f,-.7f,0.0f,.18f),
          "retracting already-retracted gear should be safe");
    // Interpolation runs after gear collision assertions so this test's body
    // movement cannot shift the expected landing-gear raycast location.
    check(physics.setVelocity(body,12,0,0),"body should accept a render interpolation velocity");
    open_world::Box3DBodyState previous;
    check(physics.getBodyState(body,previous),"previous fixed-step body state should be readable");
    check(physics.stepFrame(1.0f/60.0f,0)==1,"render interpolation should advance one fixed step");
    check(physics.stepFrame(1.0f/120.0f,0)==0,"half frame should remain in the fixed step accumulator");
    open_world::Box3DBodyState interpolated;
    check(physics.getInterpolatedBodyState(body,interpolated),"interpolated body pose should be readable");
    check(physics.getBodyState(body,state),"authoritative body state should remain readable");
    check(interpolated.x>previous.x&&interpolated.x<state.x,
          "render X position should fall between previous and current fixed-step positions");
    check(interpolated.y<=previous.y&&interpolated.y>=state.y-.001f,
          "render Y position should fall between previous and current fixed-step positions");
    if(failures){std::cerr<<failures<<" Box3D integration test(s) failed.\n";return 1;}
    std::cout<<"Open world Box3D integration tests passed.\n";return 0;
}
