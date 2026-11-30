#include "box3d_vehicle_simulation.hpp"
#include "world_layout.hpp"
#include "save_system.hpp"
#include "environment_system.hpp"
#include "npc_system.hpp"
#include "animal_system.hpp"
#include "interior_system.hpp"
#include "water_system.hpp"
#include "vehicle_physics.hpp"
#include "economy_system.hpp"
#include "public_transport_system.hpp"
#include "mission_system.hpp"
#include "vehicle_customization_system.hpp"
#include "emergency_system.hpp"
#include "property_system.hpp"
#include "aircraft_physics.hpp"
#include "vehicle_damage.hpp"
#include "world_editor.hpp"

#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"

#include <algorithm>
#include <cmath>
#include <string>
#include <vector>

namespace {
constexpr int kWidth=1440,kHeight=900;

enum class VehicleKind { Car, Bicycle, Plane, Boat };
using open_world::Season;
using open_world::Weather;

struct Building {
    float x,z,w,d,h;
    float health=100.0f;
    float doorAngle=0.0f;
    bool doorOpen=false,lightsOn=true,doorLocked=true;
};
struct Tree {
    float x,z,scale,phase;
    float sway=0.0f,fall=0.0f;
    bool falling=false,fallen=false;
};
struct Vehicle {
    VehicleKind kind;
    Vector3 position;
    float yaw=0.0f,speed=0.0f,lean=0.0f,pedalPhase=0.0f,damage=0.0f;
    float axis=0.0f,direction=1.0f,lane=0.0f;
    bool usable=true,traffic=false;
    float lateralSpeed=0.0f,engineRpm=850.0f,wheelRotation=0.0f,steeringAngle=0.0f;
    int gear=1;
    int paintId=0,engineUpgrade=0,tyreUpgrade=0,suspensionUpgrade=0;
    float aircraftPitch=0.0f,aircraftRoll=0.0f,aircraftVerticalSpeed=0.0f;
    float aircraftThrottle=0.0f,aircraftEngineRpm=0.0f;
    std::uint32_t box3dBody=0;
    float bodyPitch=0.0f,bodyRoll=0.0f;
    bool aircraftEngineOn=false,landingGearDown=true,flapsExtended=false;
};
struct Walker {
    Vector3 position;
    float phase=0.0f;
    int scheduleOffset=0;
    open_world::Point2 home{},workplace{},cafe{},shop{};
    bool visible=true;
    bool alongX=true;
};

std::vector<Building> gBuildings;
std::vector<Tree> gTrees;
std::vector<open_world::WorldObject> gEditorObjects;

Vector3 forward(float yaw){return {std::sin(yaw),0.0f,std::cos(yaw)};}

void box(Vector3 p,Vector3 size,Color color,float yaw=0.0f){
    rlPushMatrix();
    rlTranslatef(p.x,p.y,p.z);
    rlRotatef(yaw*RAD2DEG,0.0f,1.0f,0.0f);
    DrawCube({0,0,0},size.x,size.y,size.z,color);
    rlPopMatrix();
}


void makeWorldData(){
    gBuildings.clear();gTrees.clear();
    for(int x=-800;x<=600;x+=200){
        for(int z=-800;z<=600;z+=200){
            const float cx=static_cast<float>(x)+100.0f;
            const float cz=static_cast<float>(z)+100.0f;
            const bool downtown=std::abs(cx)<500.0f&&std::abs(cz)<500.0f;
            const float h=downtown?18.0f+static_cast<float>((std::abs(x/200)+std::abs(z/200))%5)*7.0f:7.0f;
            gBuildings.push_back({cx,cz,downtown?54.0f:43.0f,downtown?55.0f:43.0f,h,100.0f});
        }
    }
    for(int x=850;x<1650;x+=140){
        for(int z=600;z<1640;z+=140){
            gBuildings.push_back({static_cast<float>(x)+70.0f,static_cast<float>(z)+70.0f,34.0f,38.0f,6.0f,100.0f});
        }
    }
    unsigned int seed=321;
    auto random01=[&seed](){seed=seed*1664525u+1013904223u;return static_cast<float>(seed&0x00ffffffu)/16777216.0f;};
    for(int i=0;i<420;++i){
        float x=0,z=0;
        if(i<240){x=-2250.0f+random01()*550.0f;z=250.0f+random01()*1900.0f;}
        else if(i<320){x=900.0f+random01()*1100.0f;z=-2200.0f+random01()*800.0f;}
        else{x=-2350.0f+random01()*4700.0f;z=-2350.0f+random01()*4700.0f;}
        if(std::abs(x)<850.0f&&std::abs(z)<850.0f)continue;
        if(x>780&&x<1700&&z>530&&z<1700)continue;
        if(std::hypot(x-1850.0f,z-1750.0f)<430.0f)continue;
        if(open_world::isInWater({x,z}))continue;
        gTrees.push_back({x,z,0.75f+random01()*1.1f,random01()*6.28f});
    }
}

void drawCar(const Vehicle& v,Color base){
    const auto damage=open_world::damageVisualsFor(v.damage);
    const float d=damage.bodyDent;
    Color paint={static_cast<unsigned char>(base.r+(80-base.r)*d*.78f),static_cast<unsigned char>(base.g+(49-base.g)*d*.78f),static_cast<unsigned char>(base.b+(42-base.b)*d*.78f),255};
    rlPushMatrix();
    rlTranslatef(v.position.x,v.position.y,v.position.z);
    rlRotatef(v.yaw*RAD2DEG,0,1,0);
    rlRotatef(v.bodyRoll*RAD2DEG,0,0,1);
    rlRotatef(-v.bodyPitch*RAD2DEG,1,0,0);
    DrawCube({0,.70f,0},4.55f,.68f,2.05f,paint);
    // Hood and boot compress progressively as collision damage accumulates.
    DrawCube({-damage.bodyDent*.13f,1.10f-damage.hoodSag*.45f,.75f},
        1.65f-damage.bodyDent*.18f,.42f-damage.hoodSag*.22f,.52f,paint);
    DrawCube({damage.bodyDent*.06f,1.08f,-.75f},1.05f-damage.bodyDent*.08f,
        .38f-damage.hoodSag*.08f,.5f,paint);
    DrawCube({0,1.58f,-.06f},2.28f,.9f,1.7f,{115,155,164,255});
    DrawCube({0,2.04f,-.06f},2.04f,.12f,1.54f,paint);
    DrawCube({0,.42f-damage.bumperSag,1.04f},4.15f-damage.bodyDent*.15f,.18f,.15f,{27,31,34,255});
    DrawCube({0,.42f-damage.bumperSag,-1.04f},4.15f-damage.bodyDent*.15f,.18f,.15f,{27,31,34,255});
    DrawCube({0,.73f,1.10f},1.18f,.29f,.08f,{28,31,34,255});
    DrawCube({0,.50f,1.12f},1.55f,.13f,.14f,{171,183,185,255});
    for(float side:{-1.0f,1.0f}){
        DrawCube({side*1.2f,1.53f,.02f},.14f,.28f,.3f,paint);
        const bool brokenHeadlight=side<0?damage.leftHeadlightBroken:damage.rightHeadlightBroken;
        DrawCube({side*1.65f,.91f,1.08f},.47f,.18f,.09f,
            brokenHeadlight?Color{54,57,58,255}:Color{230,229,202,255});
        DrawCube({side*1.65f,.91f,-1.08f},.44f,.14f,.08f,{177,55,43,255});
        DrawCube({side*2.29f,.84f,.68f},.08f,.2f,.32f,{225,226,208,255});
        for(float z:{-.95f,.95f}){
            const float wx=side*1.58f;
            DrawCylinderEx({wx-.16f,.43f,z},{wx+.16f,.43f,z},.43f,.43f,16,BLACK);
            DrawCylinderEx({wx-.17f,.43f,z},{wx+.17f,.43f,z},.23f,.23f,12,{155,166,170,255});
        }
    }
    DrawCube({0,.77f,1.15f-damage.bumperSag},3.8f-damage.bodyDent*.25f,.11f,.09f,
        ColorLerp(paint,{95,55,48,255},d));
    if(damage.glassCracked){
        // Stylised crack lines show damaged glass without obscuring the cabin.
        DrawLine3D({-.82f,1.88f,.79f},{-.18f,1.52f,.82f},Color{46,53,57,255});
        DrawLine3D({-.18f,1.52f,.82f},{.16f,1.88f,.79f},Color{46,53,57,255});
        DrawLine3D({.16f,1.88f,.79f},{.58f,1.68f,.81f},Color{46,53,57,255});
        DrawLine3D({-.18f,1.52f,.82f},{-.48f,1.35f,.80f},Color{46,53,57,255});
    }
    rlPopMatrix();
}

void drawBike(const Vehicle& v,bool ridden){
    rlPushMatrix();
    rlTranslatef(v.position.x,v.position.y,v.position.z);
    rlRotatef(v.yaw*RAD2DEG,0,1,0);
    rlRotatef(v.lean*RAD2DEG,0,0,1);
    const Color frame={48,150,164,255};
    for(float z:{-1.05f,1.05f}){
        DrawCylinderEx({-.09f,.52f,z},{.09f,.52f,z},.46f,.46f,16,BLACK);
        DrawCylinderEx({-.1f,.52f,z},{.1f,.52f,z},.07f,.07f,10,{166,177,178,255});
    }
    DrawLine3D({0,.52f,-1.05f},{0,.52f,1.05f},frame);
    DrawLine3D({0,.52f,-1.05f},{0,1.08f,0},frame);
    DrawLine3D({0,.52f,1.05f},{0,1.08f,0},frame);
    DrawLine3D({0,1.08f,0},{0,1.15f,-.65f},frame);
    DrawCylinder({0,1.22f,-.48f},.06f,.06f,.35f,8,BLACK);
    DrawLine3D({-.35f,1.35f,.95f},{.35f,1.35f,.95f},BLACK);
    if(ridden){
        DrawCylinder({0,1.55f,-.12f},.25f,.22f,.68f,8,{48,102,121,255});
        DrawSphere({0,2.02f,-.18f},.19f,{220,185,151,255});
        if(std::abs(v.speed)>.8f){
            const float swing=std::sin(v.pedalPhase)*.48f;
            DrawLine3D({-.13f,1.38f,-.12f},{-.22f,1.00f+swing,-.42f},DARKBLUE);
            DrawLine3D({.13f,1.38f,-.12f},{.22f,1.00f-swing,.42f},DARKBLUE);
            DrawLine3D({-.22f,1.00f+swing,-.42f},{-.22f,.62f,-.2f},BLACK);
            DrawLine3D({.22f,1.00f-swing,.42f},{.22f,.62f,.22f},BLACK);
        }else{
            DrawLine3D({-.13f,1.38f,-.12f},{-.24f,.92f,-.33f},DARKBLUE);
            DrawLine3D({-.24f,.92f,-.33f},{-.3f,.08f,-.48f},BLACK);
            DrawLine3D({.13f,1.38f,-.12f},{.22f,.98f,.25f},DARKBLUE);
            DrawLine3D({.22f,.98f,.25f},{.22f,.62f,.48f},BLACK);
        }
        DrawLine3D({-.2f,1.72f,.12f},{-.34f,1.38f,.84f},BEIGE);
        DrawLine3D({.2f,1.72f,.12f},{.34f,1.38f,.84f},BEIGE);
    }
    rlPopMatrix();
}


void drawAnimal(const open_world::AnimalAgent& animal){
    rlPushMatrix();
    rlTranslatef(animal.position.x,animal.height,animal.position.z);
    rlRotatef(animal.heading*RAD2DEG,0,1,0);
    const float scale=animal.species==open_world::AnimalSpecies::Deer?.72f:
        animal.species==open_world::AnimalSpecies::Rabbit?.28f:
        animal.species==open_world::AnimalSpecies::Bird?.18f:.42f;
    Color coat=animal.species==open_world::AnimalSpecies::Deer?Color{133,105,73,255}:
        animal.species==open_world::AnimalSpecies::Fox?Color{182,101,53,255}:
        animal.species==open_world::AnimalSpecies::Rabbit?Color{158,151,137,255}:
        animal.species==open_world::AnimalSpecies::Dog?Color{181,151,111,255}:
        animal.species==open_world::AnimalSpecies::Cat?Color{116,125,132,255}:Color{82,91,94,255};
    if(animal.species==open_world::AnimalSpecies::Bird){
        DrawSphere({0,0,0},scale,coat);
        DrawSphere({0,.08f,scale*.75f},scale*.55f,coat);
        DrawLine3D({-.08f,.04f,0},{-.55f,.12f,.05f},coat);
        DrawLine3D({.08f,.04f,0},{.55f,.12f,.05f},coat);
    }else{
        const float bodyY=scale*.78f;
        DrawSphere({0,bodyY,0},scale,coat);
        DrawSphere({0,bodyY+scale*.48f,scale*.8f},scale*.47f,coat);
        const Color leg={67,62,57,255};
        for(float sx:{-.52f,.52f})for(float sz:{-.55f,.55f})
            DrawCylinder({sx*scale,scale*.35f,sz*scale},scale*.10f,scale*.08f,scale*.62f,6,leg);
        if(animal.species==open_world::AnimalSpecies::Deer){
            DrawLine3D({-.12f*scale,bodyY+scale,.9f*scale},{-.2f*scale,bodyY+scale*1.55f,1.05f*scale},leg);
            DrawLine3D({.12f*scale,bodyY+scale,.9f*scale},{.2f*scale,bodyY+scale*1.55f,1.05f*scale},leg);
        }
        if(animal.species==open_world::AnimalSpecies::Fox||animal.species==open_world::AnimalSpecies::Cat)
            DrawLine3D({0,bodyY, -scale},{0,bodyY+scale*.3f,-scale*1.7f},coat);
    }
    rlPopMatrix();
}


void drawBoat(const Vehicle& v){
    rlPushMatrix();
    rlTranslatef(v.position.x,v.position.y,v.position.z);
    rlRotatef(v.yaw*RAD2DEG,0,1,0);
    DrawCube({0,.15f,0},2.6f,.55f,6.4f,{49,89,112,255});
    DrawCube({0,.44f,-.25f},2.2f,.22f,4.7f,{218,223,219,255});
    DrawCube({0,.86f,-.65f},1.45f,.78f,1.65f,{225,228,222,255});
    DrawCube({0,1.30f,-.65f},1.2f,.08f,1.35f,{52,83,96,255});
    DrawCube({0,.92f,1.25f},1.5f,.18f,.65f,{55,68,73,255});
    DrawCylinder({0,.75f,-.35f},.08f,.08f,.65f,8,{180,183,179,255});
    DrawSphere({0,1.19f,-.65f},.13f,{205,206,195,255});
    rlPopMatrix();
}

void drawWaterBody(const open_world::WaterBody& body,Weather weather,Season season,float windTime){
    const Color shore=season==Season::Winter?Color{170,181,179,255}:Color{122,118,91,255};
    const Color water=weather==Weather::Storm?Color{38,68,80,255}:
        weather==Weather::Fog?Color{88,119,129,255}:Color{49,119,145,255};
    rlPushMatrix();
    rlTranslatef(body.centre.x,-1.42f,body.centre.z);
    rlScalef(body.radiusX,1.0f,body.radiusZ);
    DrawCylinder({0,0,0},1.0f,1.0f,1.28f,64,shore);
    DrawCylinder({0,.03f,0},.96f,.96f,1.32f,64,water);
    for(int i=0;i<6;++i){
        const float offset=std::fmod(windTime*.22f+i*.17f,1.2f)-.6f;
        DrawCubeV({offset,1.34f,.16f+i*.09f},{.34f,.008f,.012f},Fade(WHITE,.13f));
    }
    rlPopMatrix();
}


void drawTownBus(const open_world::BusState& bus){
    rlPushMatrix();
    rlTranslatef(bus.position.x,0.0f,bus.position.z);
    rlRotatef(bus.yaw*RAD2DEG,0.0f,1.0f,0.0f);
    const Color body={215,221,216,255};
    DrawCubeV({0,1.45f,0},{2.55f,2.7f,9.0f},body);
    DrawCubeV({0,2.42f,-.3f},{2.58f,.32f,8.5f},{58,117,137,255});
    DrawCubeV({0,2.9f,0},{2.55f,.18f,8.5f},{53,70,76,255});
    DrawCubeV({0,.62f,4.52f},{2.15f,.18f,.18f},{43,48,51,255});
    DrawCubeV({0,.62f,-4.52f},{2.15f,.18f,.18f},{43,48,51,255});
    for(float side:{-1.0f,1.0f}){
        for(float z:{-3.35f,-1.75f,-.15f,1.45f,3.05f}){
            DrawCubeV({side*1.29f,2.0f,z},{.07f,.85f,1.15f},{56,91,103,255});
        }
        for(float z:{-3.0f,3.0f}){
            DrawCylinderEx({side*1.12f,.54f,z},{side*1.3f,.54f,z},.48f,.48f,16,BLACK);
            DrawCylinderEx({side*1.13f,.54f,z},{side*1.31f,.54f,z},.24f,.24f,12,{145,154,157,255});
        }
    }
    DrawCubeV({0,1.0f,4.57f},{1.7f,.65f,.12f},{230,232,216,255});
    DrawCubeV({0,1.0f,-4.57f},{1.7f,.65f,.12f},{175,65,56,255});
    rlPopMatrix();
}


void drawEmergencyVehicle(const open_world::EmergencyResponse& response,float visualTime){
    if(!response.active)return;
    rlPushMatrix();
    rlTranslatef(response.position.x,.0f,response.position.z);
    rlRotatef(response.heading*RAD2DEG,0.0f,1.0f,0.0f);
    const Color body=response.service==open_world::EmergencyService::Police?Color{39,62,91,255}:
        response.service==open_world::EmergencyService::Ambulance?Color{226,231,224,255}:Color{170,48,43,255};
    DrawCubeV({0,.78f,0},{2.25f,1.2f,4.7f},body);
    DrawCubeV({0,1.45f,-.35f},{2.0f,1.05f,2.35f},
        response.service==open_world::EmergencyService::Ambulance?Color{177,202,208,255}:body);
    DrawCubeV({0,1.20f,1.22f},{1.9f,.18f,.12f},WHITE);
    for(float side:{-1.0f,1.0f})for(float z:{-1.45f,1.45f})
        DrawCylinderEx({side*1.13f,.43f,z},{side*1.25f,.43f,z},.39f,.39f,12,BLACK);
    const bool flash=std::fmod(visualTime*4.0f,1.0f)<.5f;
    const Color leftLight=flash?RED:Color{42,51,60,255};
    const Color rightLight=flash?Color{42,51,60,255}:SKYBLUE;
    DrawCubeV({-.42f,2.08f,-.35f},{.64f,.16f,.28f},leftLight);
    DrawCubeV({.42f,2.08f,-.35f},{.64f,.16f,.28f},rightLight);
    if(response.service==open_world::EmergencyService::Ambulance){
        DrawCubeV({0,1.48f,-.35f},{.22f,.62f,.09f},RED);
        DrawCubeV({0,1.48f,-.35f},{.62f,.22f,.09f},RED);
    }
    rlPopMatrix();
}

void drawPlane(const Vehicle& v,float visualTime){
    rlPushMatrix();
    rlTranslatef(v.position.x,v.position.y,v.position.z);
    rlRotatef(v.yaw*RAD2DEG,0.0f,1.0f,0.0f);
    rlRotatef(v.aircraftRoll*RAD2DEG,0.0f,0.0f,1.0f);
    rlRotatef(-v.aircraftPitch*RAD2DEG,1.0f,0.0f,0.0f);

    // Fuselage, wings, tail plane and stabiliser.
    DrawCubeV({0,0,0},{1.28f,1.0f,9.8f},WHITE);
    DrawCubeV({0,.06f,.25f},{15.5f,.19f,1.75f},{100,153,164,255});
    DrawCubeV({0,.08f,-4.05f},{5.0f,.16f,1.12f},{100,153,164,255});
    DrawCubeV({0,.52f,-4.05f},{.18f,1.5f,1.08f},{100,153,164,255});

    // Cabin and windscreen.
    DrawCubeV({0,.62f,-1.15f},{1.32f,.95f,2.28f},{105,148,159,255});
    DrawCubeV({0,1.0f,-.45f},{1.18f,.16f,.82f},{55,100,116,255});
    DrawCubeV({-.64f,.68f,-1.15f},{.05f,.58f,1.3f},{62,112,128,255});
    DrawCubeV({.64f,.68f,-1.15f},{.05f,.58f,1.3f},{62,112,128,255});

    // Ailerons and flaps move with the flight-control surfaces.
    const float flapAngle=v.flapsExtended?-.18f:0.0f;
    rlPushMatrix();
    rlTranslatef(-5.0f,.01f,.82f);
    rlRotatef(flapAngle*RAD2DEG,1,0,0);
    DrawCubeV({0,0,.28f},{4.6f,.11f,.62f},{65,105,119,255});
    rlPopMatrix();
    rlPushMatrix();
    rlTranslatef(5.0f,.01f,.82f);
    rlRotatef(flapAngle*RAD2DEG,1,0,0);
    DrawCubeV({0,0,.28f},{4.6f,.11f,.62f},{65,105,119,255});
    rlPopMatrix();

    // Landing gear retracts into the wings and nose.
    if(v.landingGearDown){
        for(float side:{-1.0f,1.0f}){
            DrawCylinderEx({side*3.5f,-.08f,-.1f},{side*3.5f,-.82f,-.1f},
                           .07f,.06f,8,{70,76,79,255});
            DrawCylinderEx({side*3.5f-.14f,-.82f,-.1f},{side*3.5f+.14f,-.82f,-.1f},
                           .28f,.28f,14,BLACK);
            DrawCylinderEx({side*3.5f-.15f,-.82f,-.1f},{side*3.5f+.15f,-.82f,-.1f},
                           .13f,.13f,12,{160,168,170,255});
        }
        DrawCylinderEx({0,-.05f,3.65f},{0,-.65f,3.65f},.055f,.05f,8,{70,76,79,255});
        DrawCylinderEx({-.1f,-.65f,3.65f},{.1f,-.65f,3.65f},.2f,.2f,12,BLACK);
    }

    // Nose propeller visibly spins while the engine is running.
    if(v.aircraftEngineOn){
        rlPushMatrix();
        rlTranslatef(0,0,4.98f);
        rlRotatef(std::fmod(visualTime*1800.0f,360.0f),0,0,1);
        DrawCubeV({0,0,0},{.12f,2.2f,.12f},{45,53,57,255});
        rlPopMatrix();
    }else{
        DrawCylinder({0,0,4.98f},.11f,.11f,.25f,10,{45,53,57,255});
    }
    rlPopMatrix();
}


void drawTree(const Tree& tree,float windTime,float windStrength,Season season,float snowCover);

void drawEditorObjects(float windTime,float windStrength,Season season,float snowCover){
    for(const open_world::WorldObject& object:gEditorObjects){
        const Vector3 p{object.position.x,0.0f,object.position.z};
        if(object.type==open_world::WorldObjectType::Tree){
            Tree tree{p.x,p.z,object.scale,object.yaw};
            drawTree(tree,windTime,windStrength,season,snowCover);
        }else if(object.type==open_world::WorldObjectType::Bench){
            const float scale=object.scale;
            box({p.x,.58f*scale,p.z},{1.9f*scale,.16f*scale,.48f*scale},{135,95,57,255},object.yaw);
            box({p.x,.98f*scale,p.z-.18f*scale},{1.9f*scale,.66f*scale,.14f*scale},{116,79,48,255},object.yaw);
            for(float side:{-1.0f,1.0f}){
                box({p.x+side*.72f*scale,.28f*scale,p.z},{.12f*scale,.58f*scale,.38f*scale},{62,66,67,255},object.yaw);
            }
        }else if(object.type==open_world::WorldObjectType::StreetLamp){
            DrawCylinder({p.x,3.7f*object.scale,p.z},.09f*object.scale,.065f*object.scale,
                         7.4f*object.scale,8,{64,72,76,255});
            box({p.x,7.25f*object.scale,p.z},{1.25f*object.scale,.12f*object.scale,.18f*object.scale},
                {63,71,75,255},object.yaw);
            DrawSphere({p.x+.48f*object.scale,7.1f*object.scale,p.z},
                       .22f*object.scale,{224,210,151,255});
        }else if(object.type==open_world::WorldObjectType::SmallBuilding){
            const float scale=object.scale;
            box({p.x,3.8f*scale,p.z},{9.0f*scale,7.6f*scale,9.0f*scale},
                {161,151,132,255},object.yaw);
            box({p.x,7.75f*scale,p.z},{9.35f*scale,.3f*scale,9.35f*scale},
                {78,69,62,255},object.yaw);
            box({p.x,2.0f*scale,p.z+4.56f*scale},{1.35f*scale,2.7f*scale,.12f*scale},
                {63,92,103,255},object.yaw);
            box({p.x-2.5f*scale,4.2f*scale,p.z+4.58f*scale},{1.55f*scale,1.35f*scale,.1f*scale},
                {69,111,128,255},object.yaw);
            box({p.x+2.5f*scale,4.2f*scale,p.z+4.58f*scale},{1.55f*scale,1.35f*scale,.1f*scale},
                {69,111,128,255},object.yaw);
        }
    }
}

void drawWalker(const Walker& w){
    const Vector3 p=w.position;
    DrawCylinder({p.x,p.y+.96f,p.z},.27f,.21f,.98f,8,{72,126,155,255});
    DrawSphere({p.x,p.y+1.66f,p.z},.2f,{221,185,151,255});
    const float step=std::sin(w.phase)*.25f;
    DrawLine3D({p.x-.12f,p.y+.55f,p.z},{p.x-.12f+step,p.y+.05f,p.z},DARKBLUE);
    DrawLine3D({p.x+.12f,p.y+.55f,p.z},{p.x+.12f-step,p.y+.05f,p.z},DARKBLUE);
}

void drawTree(const Tree& tree,float windTime,float windStrength,Season season,float snowCover){
    rlPushMatrix();
    rlTranslatef(tree.x,0,tree.z);
    const float fallAngle=tree.falling?tree.fall*1.25f:0.0f;
    rlRotatef(fallAngle*RAD2DEG,1,0,0);
    DrawCylinder({0,1.8f*tree.scale,0},.27f*tree.scale,.18f*tree.scale,3.6f*tree.scale,7,{109,79,53,255});
    rlPushMatrix();
    const float sway=tree.falling?0.0f:std::sin(windTime*.8f+tree.phase)*.055f*windStrength;
    rlRotatef(sway*RAD2DEG*8.0f,0,0,1);
    const auto palette=open_world::paletteFor(season);
    const Color leaf=ColorLerp(Color{palette.leaf.r,palette.leaf.g,palette.leaf.b,255},WHITE,
                               season==Season::Winter?snowCover*.72f:0.0f);
    const Color leafLight=ColorLerp(Color{palette.leafLight.r,palette.leafLight.g,palette.leafLight.b,255},WHITE,
                                    season==Season::Winter?snowCover*.8f:0.0f);
    const Color leafDark=ColorLerp(Color{palette.leafDark.r,palette.leafDark.g,palette.leafDark.b,255},WHITE,
                                   season==Season::Winter?snowCover*.65f:0.0f);
    DrawSphere({0,4.3f*tree.scale,0},2.45f*tree.scale,leaf);
    DrawSphere({.5f*tree.scale,5.35f*tree.scale,.1f},1.65f*tree.scale,leafLight);
    DrawSphere({-.55f*tree.scale,5.0f*tree.scale,-.25f},1.7f*tree.scale,leafDark);
    rlPopMatrix();
    rlPopMatrix();
}


bool isEnterableHouse(const Building& building){
    return building.h<=10.0f &&
        open_world::zoneAt({building.x,building.z})==open_world::Zone::Residential;
}

int starterHomeIndex(){
    for(std::size_t i=0;i<gBuildings.size();++i)
        if(isEnterableHouse(gBuildings[i]))return static_cast<int>(i);
    return -1;
}

int nearestHouseDoor(Vector3 position){
    float nearest=3.2f;
    int found=-1;
    for(std::size_t i=0;i<gBuildings.size();++i){
        const Building& building=gBuildings[i];
        if(!isEnterableHouse(building))continue;
        const float doorZ=building.z+building.d*.5f+.65f;
        const float distance=std::hypot(position.x-building.x,position.z-doorZ);
        if(distance<nearest){nearest=distance;found=static_cast<int>(i);}
    }
    return found;
}

void drawWorld(float windTime,float windStrength,Weather weather,Season season,float wetness,float snowCover,int interiorHouse){
    const auto palette=open_world::paletteFor(season);
    const Color ground=ColorLerp(Color{palette.ground.r,palette.ground.g,palette.ground.b,255},WHITE,
                                 season==Season::Winter?snowCover*.78f:0.0f);
    DrawPlane({0,-.15f,0},{open_world::kWorldSize,open_world::kWorldSize},ground);
    Color asphalt=(weather==Weather::Rain||weather==Weather::Storm)?Color{35,45,51,255}:Color{49,56,61,255};
    asphalt=ColorLerp(asphalt,Color{153,161,164,255},snowCover*.34f);
    asphalt=ColorLerp(asphalt,Color{25,35,42,255},wetness*.62f);
    const Color lane={205,198,160,255};
    for(int i=-8;i<=8;++i){
        const float p=static_cast<float>(i)*200.0f;
        box({p,0,0},{16,.1f,1700},asphalt);
        box({0,0,p},{1700,.1f,16},asphalt);
        for(int j=-8;j<=8;++j){
            const float m=static_cast<float>(j)*96.0f;
            box({p,.06f,m},{.16f,.025f,7},lane);
            box({m,.06f,p},{7,.025f,.16f},lane);
        }
    }
    // Residential district streets and connecting lanes.
    for(int x=850;x<=1650;x+=140)box({static_cast<float>(x),0,1120},{12,.1f,1120},asphalt);
    for(int z=600;z<=1640;z+=140)box({1250,0,static_cast<float>(z)},{1000,.1f,12},asphalt);
    box({1650,0,1120},{12,.1f,1100},asphalt);
    box({1820,0,1380},{620,.1f,12},asphalt);

    for(std::size_t buildingIndex=0;buildingIndex<gBuildings.size();++buildingIndex){
        const Building& b=gBuildings[buildingIndex];
        if(static_cast<int>(buildingIndex)==interiorHouse)continue;
        Color wall=b.h>10?Color{135,151,157,255}:Color{194,181,151,255};
        const float damage=1.0f-b.health/100.0f;
        wall={static_cast<unsigned char>(wall.r+(77-wall.r)*damage),static_cast<unsigned char>(wall.g+(59-wall.g)*damage),static_cast<unsigned char>(wall.b+(51-wall.b)*damage),255};
        box({b.x,b.h*.5f,b.z},{b.w,b.h,b.d},wall);
        box({b.x,b.h+.15f,b.z},{b.w*1.05f,.3f,b.d*1.05f},{69,77,80,255});
        if(isEnterableHouse(b)){
            box({b.x,1.2f,b.z+b.d*.5f+.07f},{2.5f,2.35f,.16f},
                b.lightsOn?Color{94,65,43,255}:Color{65,55,48,255},b.doorAngle*DEG2RAD);
            for(float side:{-1.0f,1.0f}){
                box({b.x+side*b.w*.29f,2.6f,b.z+b.d*.5f+.055f},{2.0f,1.45f,.08f},
                    Color{95,153,166,255});
                box({b.x+side*b.w*.29f,2.6f,b.z+b.d*.5f+.11f},{.12f,1.5f,.1f},
                    Color{218,218,198,255});
            }
        }
        if(season==Season::Winter&&snowCover>.03f)
            box({b.x,b.h+.32f,b.z},{b.w*.98f,.06f,b.d*.98f},
                ColorLerp(Color{210,220,224,255},WHITE,snowCover*.45f));
        if(b.health<65){
            box({b.x,b.h*.42f,b.z+b.d*.51f},{b.w*.22f,b.h*.12f,.08f},{54,49,47,255});
        }
    }
    // Emergency service stations are placed near the main road network.
    for(const open_world::EmergencyService service:{open_world::EmergencyService::Police,
            open_world::EmergencyService::Ambulance,open_world::EmergencyService::FireEngine}){
        const auto location=open_world::emergencyStation(service);
        const Color sign=service==open_world::EmergencyService::Police?Color{57,91,130,255}:
            service==open_world::EmergencyService::Ambulance?Color{219,226,218,255}:Color{169,54,49,255};
        box({location.x,2.8f,location.z},{20.0f,5.6f,15.0f},sign);
        box({location.x,5.75f,location.z},{21.0f,.3f,16.0f},{56,62,66,255});
        box({location.x,1.4f,location.z+7.55f},{8.0f,2.5f,.16f},{49,57,62,255});
        DrawSphere({location.x,6.2f,location.z},.7f,sign);
    }
    // Bus stop poles and boards make the route locations visible to pedestrians.
    for(const open_world::BusStop& stop:open_world::kTownBusStops){
        box({stop.position.x,1.0f,stop.position.z+3.0f},{.12f,2.0f,.12f},{69,77,79,255});
        box({stop.position.x,2.25f,stop.position.z+3.0f},{1.25f,.85f,.16f},{41,94,119,255});
    }
    // Small signposts mark the three usable town businesses.
    for(const open_world::BusinessSite& site:open_world::kBusinessSites){
        const Color sign=site.kind==open_world::BusinessKind::GroceryStore?Color{79,145,102,255}:
            site.kind==open_world::BusinessKind::Cafe?Color{177,112,67,255}:Color{76,119,157,255};
        DrawCylinder({site.location.x,.08f,site.location.z},2.0f,2.0f,.16f,16,sign);
        box({site.location.x,2.0f,site.location.z},{.28f,3.8f,.28f},{58,64,65,255});
        box({site.location.x,4.2f,site.location.z},{5.4f,1.45f,.42f},sign);
        box({site.location.x,4.2f,site.location.z+.25f},{4.6f,.12f,.04f},WHITE);
    }
    // Freshwater lake and woodland pond, with gently animated surface highlights.
    drawWaterBody(open_world::kMainLake,weather,season,windTime);
    drawWaterBody(open_world::kWoodlandPond,weather,season,windTime);
    // Runway, apron, terminal and hangars, kept clear of the road network.
    box({1850,.02f,1750},{720,.12f,68},asphalt);
    for(int i=-12;i<=12;++i)box({1850.0f+i*27.0f,.09f,1750},{13,.025f,.35f},WHITE);
    box({1510,.02f,1810},{180,.1f,17},asphalt);
    box({1530,4.0f,1680},{68,8,43},{156,174,180,255});
    box({2150,6.0f,1780},{76,12,58},{145,155,161,255});
    for(const Tree& t:gTrees)drawTree(t,windTime,windStrength,season,snowCover);

    // Main junction traffic signal housings and phase lamps.
    const float phase=std::fmod(windTime,24.0f);
    const bool eastWestGreen=phase<10.0f;
    for(const Vector3 p: {Vector3{-22,0,-22},Vector3{22,0,22}}){
        box({p.x,3,p.z},{.3f,6,.3f},{44,52,55,255});
        box({p.x,6.1f,p.z},{.85f,1.9f,.85f},{26,29,31,255});
        DrawSphere({p.x,6.6f,p.z+.45f},.22f,eastWestGreen?DARKGRAY:RED);
        DrawSphere({p.x,5.7f,p.z+.45f},.22f,eastWestGreen?GREEN:DARKGRAY);
    }
    // Low rolling terrain away from the built-up districts.
    DrawSphere({-2050,2,-1600},190,{111,146,95,255});
    DrawSphere({-1850,2,-1920},230,{106,139,90,255});

}


void drawHouseInterior(const Building& house){
    const float halfW=house.w*.5f-0.65f;
    const float halfD=house.d*.5f-0.65f;
    const float front=house.z+halfD;
    const Color wall=house.lightsOn?Color{185,174,151,255}:Color{77,78,82,255};
    const Color floor=house.lightsOn?Color{112,91,72,255}:Color{47,48,51,255};
    const Color wood={100,70,48,255};
    const Color fabric={75,111,124,255};
    const Color trim={65,59,53,255};

    box({house.x,.05f,house.z},{halfW*2,.18f,halfD*2},floor);
    box({house.x,3.0f,house.z-halfD},{halfW*2,6.0f,.42f},wall);
    box({house.x-halfW,3.0f,house.z},{.42f,6.0f,halfD*2},wall);
    box({house.x+halfW,3.0f,house.z},{.42f,6.0f,halfD*2},wall);
    const float doorSide=(halfW*2-open_world::kInteriorDoorWidth)*.5f;
    box({house.x-(open_world::kInteriorDoorWidth*.5f+doorSide*.5f),3.0f,front},{doorSide,6.0f,.42f},wall);
    box({house.x+(open_world::kInteriorDoorWidth*.5f+doorSide*.5f),3.0f,front},{doorSide,6.0f,.42f},wall);
    box({house.x,5.65f,front},{open_world::kInteriorDoorWidth,.7f,.42f},wall);
    box({house.x,1.2f,front-.22f},{2.5f,2.35f,.14f},wood,house.doorAngle*DEG2RAD);

    // Open-plan kitchen and living room, with a partition leading to the bedrooms.
    box({house.x+4.2f,2.7f,house.z+1.2f},{.22f,5.4f,halfD*.72f},wall);
    box({house.x-3.5f,2.7f,house.z-2.7f},{halfW*.58f,5.4f,.2f},wall);
    box({house.x+7.5f,.72f,house.z-halfD+4.0f},{7.0f,1.25f,.7f},wood);
    box({house.x+7.5f,1.55f,house.z-halfD+4.0f},{7.0f,.18f,.82f},{70,78,82,255});
    box({house.x+12.0f,1.45f,house.z-halfD+8.5f},{1.8f,2.8f,2.0f},{169,174,174,255});
    box({house.x+6.5f,.78f,house.z-1.0f},{4.0f,.18f,2.4f},wood);
    for(float sx:{-1.0f,1.0f}){
        box({house.x+6.5f+sx*2.5f,.48f,house.z-1.0f},{.7f,.85f,.7f},fabric);
    }

    // Living room.
    box({house.x-8.0f,.62f,house.z-7.0f},{7.2f,1.15f,1.55f},fabric);
    box({house.x-8.0f,1.25f,house.z-7.65f},{7.2f,1.2f,.35f},fabric);
    for(float sx:{-1.0f,1.0f})box({house.x-8.0f+sx*3.4f,.95f,house.z-7.0f},{.45f,1.1f,1.8f},trim);
    box({house.x-3.0f,.42f,house.z-5.0f},{3.6f,.32f,2.0f},wood);
    box({house.x-13.0f,1.8f,house.z-5.0f},{.22f,2.1f,3.0f},trim);
    box({house.x-12.85f,1.8f,house.z-5.0f},{.05f,1.55f,2.45f},{52,112,139,255});

    // Bedroom and bathroom furniture.
    box({house.x-8.0f,.55f,house.z+9.0f},{6.8f,.7f,7.2f},wood);
    box({house.x-8.0f,1.0f,house.z+9.0f},{6.5f,.28f,6.9f},{205,201,185,255});
    box({house.x-8.0f,1.18f,house.z+11.6f},{5.8f,.38f,1.5f},{225,220,204,255});
    box({house.x-13.2f,1.1f,house.z+8.5f},{1.5f,2.1f,1.6f},wood);
    box({house.x+9.0f,.95f,house.z+10.0f},{2.8f,1.9f,2.2f},{178,183,181,255});
    DrawCylinder({house.x+9.0f,.45f,house.z+7.5f},.55f,.58f,.9f,12,WHITE);
    box({house.x+11.8f,1.0f,house.z+7.0f},{1.3f,1.8f,1.3f},{210,215,214,255});

    // Warm ceiling lamps and switches.
    const Color bulb=house.lightsOn?Color{255,228,160,255}:Color{68,70,73,255};
    for(const Vector3 lamp:{Vector3{house.x-8.0f,5.45f,house.z-5.0f},
                            Vector3{house.x+8.0f,5.45f,house.z-5.0f},
                            Vector3{house.x-8.0f,5.45f,house.z+10.0f},
                            Vector3{house.x+8.0f,5.45f,house.z+10.0f}}){
        DrawSphere(lamp,.22f,bulb);
    }
    box({house.x+halfW-.35f,1.45f,house.z+halfD-2.0f},{.12f,.25f,.25f},
        house.lightsOn?Color{210,190,118,255}:trim);
}


bool editorPlacementClear(open_world::WorldObjectType type,open_world::Point2 position,float scale){
    const float half=open_world::worldObjectFootprint(type)*scale*.5f;
    for(const Building& building:gBuildings){
        if(std::abs(position.x-building.x)<building.w*.5f+half&&
           std::abs(position.z-building.z)<building.d*.5f+half)return false;
    }
    for(const Tree& tree:gTrees){
        if(!tree.fallen&&!tree.falling&&
           std::hypot(position.x-tree.x,position.z-tree.z)<half+tree.scale*1.8f)return false;
    }
    return true;
}

bool collidesBuilding(Vector3 p,float radius){
    for(const Building& b:gBuildings){
        if(std::abs(p.x-b.x)<b.w*.5f+radius&&std::abs(p.z-b.z)<b.d*.5f+radius)return true;
    }
    return false;
}

bool collidesTree(Vector3 p,float radius,Vehicle* vehicle){
    for(Tree& t:gTrees){
        if(t.fallen||t.falling)continue;
        if(std::hypot(p.x-t.x,p.z-t.z)<radius+1.0f){
            if(vehicle&&std::abs(vehicle->speed)>16.0f){
                t.falling=true;t.fall=0.0f;t.fallen=false;
                vehicle->damage=Clamp(vehicle->damage+8.0f,0.0f,100.0f);
                return false;
            }
            return true;
        }
    }
    return false;
}


bool collidesEditorObjects(Vector3 p,float radius,Vehicle* vehicle){
    for(const open_world::WorldObject& object:gEditorObjects){
        const float dx=p.x-object.position.x;
        const float dz=p.z-object.position.z;
        const float half=open_world::worldObjectFootprint(object.type)*object.scale*.5f;
        bool hit=false;
        if(object.type==open_world::WorldObjectType::SmallBuilding)
            hit=std::abs(dx)<half+radius&&std::abs(dz)<half+radius;
        else
            hit=std::hypot(dx,dz)<half+radius;
        if(hit){
            if(vehicle&&std::abs(vehicle->speed)>1.0f)
                vehicle->damage=Clamp(vehicle->damage+std::abs(vehicle->speed)*.18f,0.0f,100.0f);
            return true;
        }
    }
    return false;
}

bool blocked(Vector3 p,float radius,Vehicle* vehicle){
    if(collidesBuilding(p,radius)){
        if(vehicle&&std::abs(vehicle->speed)>1.0f){
            vehicle->damage=Clamp(vehicle->damage+std::abs(vehicle->speed)*.32f,0.0f,100.0f);
            for(Building& b:gBuildings){
                if(std::abs(p.x-b.x)<b.w*.5f+radius&&std::abs(p.z-b.z)<b.d*.5f+radius){
                    b.health=std::max(0.0f,b.health-std::abs(vehicle->speed)*.12f);break;
                }
            }
        }
        return true;
    }
    return collidesTree(p,radius,vehicle)||collidesEditorObjects(p,radius,vehicle);
}

void drawMinimap(Vector2 player){
    const int x=GetScreenWidth()-180,y=18,s=160;
    DrawRectangle(x,y,s,s,{16,31,36,235});
    for(int p=-800;p<=800;p+=200){
        const float a=(p+2500.0f)/5000.0f*s;
        DrawRectangle(x+static_cast<int>(a)-1,y,2,s,{70,83,82,255});
        DrawRectangle(x,y+static_cast<int>(a)-1,s,2,{70,83,82,255});
    }
    const int px=x+static_cast<int>((player.x+2500.0f)/5000.0f*s);
    const int pz=y+static_cast<int>((player.y+2500.0f)/5000.0f*s);
    DrawCircle(px,pz,4,{146,227,231,255});
    DrawRectangleLines(x,y,s,s,{120,155,160,255});
}

} // namespace

int main(){
    SetConfigFlags(FLAG_WINDOW_RESIZABLE|FLAG_MSAA_4X_HINT);
    InitWindow(kWidth,kHeight,"Open world | 5 km C++ prototype");
    SetTargetFPS(60);SetExitKey(KEY_NULL);
    makeWorldData();
    std::string editorLoadError;
    open_world::loadWorldEditorLayout("open_world_world_edit.dat",gEditorObjects,&editorLoadError);
    const int starterHome=starterHomeIndex();
    for(std::size_t i=0;i<gBuildings.size();++i)
        if(isEnterableHouse(gBuildings[i]))gBuildings[i].doorLocked=static_cast<int>(i)!=starterHome;

    Camera3D camera{};
    camera.position={0,7,-14};camera.target={0,1,0};camera.up={0,1,0};
    camera.fovy=70;camera.projection=CAMERA_PERSPECTIVE;

    Vector3 player{-35,0,28};
    float cameraYaw=0,cameraPitch=.24f,walkSpeed=0,windTime=0,trafficClock=0;
    float timeOfDay=12.0f,population=.65f,trafficDensity=.6f,windStrength=.45f;
    float wetness=0.0f,snowCover=0.0f;
    Season season=Season::Summer;
    int cameraMode=0;bool captured=false,settingsOpen=false,helpOpen=true;
    Weather weather=Weather::Clear;
    int activeVehicle=-1,mountTicks=0;
    bool mounting=false;
    Vector3 mountStart=player;

    std::vector<Vehicle> vehicles;
    Vehicle playerCar{};
    playerCar.kind=VehicleKind::Car;playerCar.position={-18,0,0};playerCar.usable=true;
    vehicles.push_back(playerCar);
    Vehicle playerBike{};
    playerBike.kind=VehicleKind::Bicycle;playerBike.position={-28,0,25};playerBike.usable=true;
    vehicles.push_back(playerBike);
    Vehicle playerPlane{};
    playerPlane.kind=VehicleKind::Plane;playerPlane.position={1850,1,1750};
    playerPlane.yaw=1.5708f;playerPlane.usable=true;
    vehicles.push_back(playerPlane);
    for(int i=0;i<14;++i){
        Vehicle v{};
        v.kind=i%3==0?VehicleKind::Bicycle:VehicleKind::Car;
        v.traffic=true;v.usable=false;v.axis=i%2==0?0.0f:1.0f;
        v.direction=i%4<2?1.0f:-1.0f;v.lane=(i/2%2==0?4.0f:-4.0f);
        v.position=v.axis==0?Vector3{-900.0f+i*130.0f,0,v.lane}:Vector3{v.lane,0,-900.0f+i*130.0f};
        v.speed=v.kind==VehicleKind::Car?7.0f+(i%4)*1.5f:3.4f+(i%3)*.5f;
        vehicles.push_back(v);
    }
    Vehicle starterBoat{};
    starterBoat.kind=VehicleKind::Boat;
    starterBoat.position={2100.0f,0.0f,-1700.0f};
    starterBoat.usable=true;
    vehicles.push_back(starterBoat);

    // Box3D owns collision and rigid-body motion for the player car.
    // Static collision is kept coarse: a ground slab and building hulls.
    open_world::Box3DVehicleSimulation box3d;
    bool box3dReady=box3d.initialize();
    if(box3dReady){
        box3d.createBox(0.0f,-0.5f,0.0f,0.0f,2500.0f,0.5f,2500.0f,0.0f,0.9f,0.0f,false);
        std::size_t staticBodyCount=0;
        for(const Building& building:gBuildings){
            if(staticBodyCount>=1800)break;
            box3d.createBox(building.x,building.h*0.5f,building.z,0.0f,
                building.w*0.5f,building.h*0.5f,building.d*0.5f,0.0f,0.8f,0.0f,false);
            ++staticBodyCount;
        }
        vehicles[0].box3dBody=box3d.createCar(vehicles[0].position.x,vehicles[0].position.y,
            vehicles[0].position.z,vehicles[0].yaw);
        if(vehicles[0].box3dBody==0)box3dReady=false;
    }

    std::vector<Walker> walkers;
    for(int i=0;i<40;++i){
        Walker w{};
        w.alongX=i%2==0;
        const float lane=(i/2%2==0?14.0f:-14.0f);
        w.position=w.alongX?Vector3{-700.0f+(i*83)%1400,0,lane}:Vector3{lane,0,-700.0f+(i*71)%1400};
        w.home={w.position.x,w.position.z};
        const float sign=i%4<2?1.0f:-1.0f;
        if(w.alongX){
            w.workplace={sign*520.0f,lane};
            w.cafe={sign*260.0f,lane};
            w.shop={sign*180.0f,lane};
        }else{
            w.workplace={lane,sign*520.0f};
            w.cafe={lane,sign*260.0f};
            w.shop={lane,sign*180.0f};
        }
        w.scheduleOffset=(i*17)%90;
        w.phase=static_cast<float>(i);
        walkers.push_back(w);
    }

    std::vector<open_world::AnimalAgent> animals=open_world::makeStarterAnimalPopulation();
    bool insideHouse=false;
    int currentHouse=-1;
    Vector3 houseReturnPosition=player;
    open_world::EconomyState economy;
    open_world::BusState townBus;
    bool onBus=false;
    open_world::MissionState mission;
    bool missionMenuOpen=false;
    int selectedMission=0;
    open_world::EmergencyResponse emergency;
    bool emergencyMenuOpen=false;
    open_world::PropertyState property;
    bool propertyMenuOpen=false;
    bool worldEditorOpen=false;
    int selectedEditorType=0;
    float editorObjectScale=1.0f;
    float editorObjectYaw=0.0f;
    std::string editorMessage;
    float editorMessageTimer=0.0f;
    int selectedPropertyHouse=-1;
    std::string propertyMessage;
    float propertyMessageTimer=0.0f;
    int selectedEmergencyService=0;
    std::string emergencyMessage;
    float emergencyMessageTimer=0.0f;
    std::string missionMessage;
    float missionMessageTimer=0.0f;
    bool businessMenuOpen=false;
    bool tuningMenuOpen=false;
    int activeBusiness=-1;
    std::string businessMessage;
    float businessMessageTimer=0.0f;

    // Versioned save/load for the native simulation. The static layout is regenerated
    // deterministically, while mutable vehicle, building and tree state is restored.
    constexpr const char* kSavePath = "open_world_save.dat";
    std::string saveMessage;
    float saveMessageTimer = 0.0f;
    auto captureSave = [&]() {
        open_world::SaveGameData data;
        const Vector3 savePosition=insideHouse?houseReturnPosition:player;
        data.playerX=savePosition.x; data.playerY=savePosition.y; data.playerZ=savePosition.z;
        data.cameraYaw=cameraYaw; data.cameraPitch=cameraPitch; data.walkSpeed=walkSpeed;
        data.timeOfDay=timeOfDay; data.population=population; data.trafficDensity=trafficDensity;
        data.season=static_cast<int>(season);data.wetness=wetness;data.snowCover=snowCover;
        data.windStrength=windStrength; data.windTime=windTime; data.trafficClock=trafficClock;
        data.cameraMode=cameraMode; data.weather=static_cast<int>(weather); data.activeVehicle=activeVehicle;
        data.money=economy.money;data.groceries=economy.groceries;data.meals=economy.meals;
        data.repairParts=economy.repairParts;data.jobRole=static_cast<int>(economy.job);
        data.jobBusiness=static_cast<int>(economy.employer);data.hasEmployer=economy.hasEmployer;
        data.shiftsCompleted=economy.shiftsCompleted;data.lifetimeEarnings=economy.lifetimeEarnings;
        data.shiftProgressSeconds=economy.shiftProgressSeconds;data.shiftActive=economy.shiftActive;
        data.busX=townBus.position.x;data.busZ=townBus.position.z;data.busYaw=townBus.yaw;
        data.busSpeed=townBus.speed;data.busDwellSeconds=townBus.dwellSeconds;
        data.busRouteProgress=townBus.routeProgress;data.busCurrentStop=townBus.currentStop;
        data.busPassengers=townBus.passengers;data.playerOnBus=onBus;
        data.missionId=mission.missionId;data.missionCheckpoint=mission.currentCheckpoint;
        data.missionElapsedSeconds=mission.elapsedSeconds;data.missionActive=mission.active;
        data.missionCompleted=mission.completed;data.missionFailed=mission.failed;
        data.emergencyService=emergency.active?static_cast<int>(emergency.service):-1;
        data.emergencyX=emergency.position.x;data.emergencyZ=emergency.position.z;
        data.emergencyTargetX=emergency.destination.x;data.emergencyTargetZ=emergency.destination.z;
        data.emergencyHeading=emergency.heading;data.emergencySpeed=emergency.speed;
        data.emergencyElapsedSeconds=emergency.elapsedSeconds;
        data.emergencyActive=emergency.active;data.emergencyArrived=emergency.arrived;
        data.ownedHouseIndex=property.ownedHouseIndex;
        data.propertyPurchaseValue=property.purchaseValue;
        data.rentedHouseIndex=property.rentedHouseIndex;
        data.rentalMinutesRemaining=property.rentalMinutesRemaining;
        for(const Vehicle& v:vehicles){
            data.vehicles.push_back({static_cast<int>(v.kind),v.position.x,v.position.y,v.position.z,
                v.yaw,v.speed,v.lean,v.pedalPhase,v.damage,v.axis,v.direction,v.lane,v.usable,v.traffic,
                v.paintId,v.engineUpgrade,v.tyreUpgrade,v.suspensionUpgrade,
                v.aircraftPitch,v.aircraftRoll,v.aircraftVerticalSpeed,v.aircraftThrottle,v.aircraftEngineRpm,
                v.aircraftEngineOn,v.landingGearDown,v.flapsExtended});
        }
        for(const Building& b:gBuildings)data.buildings.push_back({b.health,b.doorAngle,b.doorOpen,b.lightsOn,b.doorLocked});
        for(const Tree& t:gTrees)data.trees.push_back({t.fall,t.falling,t.fallen});
        return data;
    };
    auto applySave = [&](const open_world::SaveGameData& data) {
        if(data.vehicles.size()!=vehicles.size() || data.buildings.size()!=gBuildings.size() ||
           data.trees.size()!=gTrees.size()) return false;
        player={data.playerX,data.playerY,data.playerZ};
        insideHouse=false;currentHouse=-1;houseReturnPosition=player;
        cameraYaw=data.cameraYaw;cameraPitch=data.cameraPitch;walkSpeed=data.walkSpeed;
        timeOfDay=data.timeOfDay;population=data.population;trafficDensity=data.trafficDensity;
        season=static_cast<Season>(data.season);wetness=data.wetness;snowCover=data.snowCover;
        windStrength=data.windStrength;windTime=data.windTime;trafficClock=data.trafficClock;
        cameraMode=data.cameraMode;weather=static_cast<Weather>(data.weather);activeVehicle=data.activeVehicle;
        economy.money=data.money;economy.groceries=data.groceries;economy.meals=data.meals;
        economy.repairParts=data.repairParts;economy.job=static_cast<open_world::JobRole>(data.jobRole);
        economy.employer=static_cast<open_world::BusinessKind>(data.jobBusiness);
        economy.hasEmployer=data.hasEmployer;economy.shiftsCompleted=data.shiftsCompleted;
        economy.lifetimeEarnings=data.lifetimeEarnings;economy.shiftProgressSeconds=data.shiftProgressSeconds;
        economy.shiftActive=data.shiftActive;
        townBus.position={data.busX,data.busZ};townBus.yaw=data.busYaw;
        townBus.speed=data.busSpeed;townBus.dwellSeconds=data.busDwellSeconds;
        townBus.routeProgress=data.busRouteProgress;townBus.currentStop=data.busCurrentStop;
        townBus.passengers=data.busPassengers;onBus=data.playerOnBus;
        mission.missionId=data.missionId;mission.currentCheckpoint=data.missionCheckpoint;
        mission.elapsedSeconds=data.missionElapsedSeconds;mission.active=data.missionActive;
        mission.completed=data.missionCompleted;mission.failed=data.missionFailed;
        emergency.service=data.emergencyService<0?open_world::EmergencyService::Police:
            static_cast<open_world::EmergencyService>(data.emergencyService);
        emergency.position={data.emergencyX,data.emergencyZ};
        emergency.destination={data.emergencyTargetX,data.emergencyTargetZ};
        emergency.heading=data.emergencyHeading;emergency.speed=data.emergencySpeed;
        emergency.elapsedSeconds=data.emergencyElapsedSeconds;
        emergency.active=data.emergencyActive;emergency.arrived=data.emergencyArrived;
        property.ownedHouseIndex=data.ownedHouseIndex;
        property.purchaseValue=data.propertyPurchaseValue;
        property.rentedHouseIndex=data.rentedHouseIndex;
        property.rentalMinutesRemaining=data.rentalMinutesRemaining;
        propertyMenuOpen=false;selectedPropertyHouse=-1;
        emergencyMenuOpen=false;
        selectedEmergencyService=data.emergencyService>=0?data.emergencyService:0;
        missionMenuOpen=false;
        selectedMission=mission.missionId>=0?mission.missionId:0;
        businessMenuOpen=economy.shiftActive;
        activeBusiness=economy.hasEmployer?static_cast<int>(economy.employer):-1;
        mounting=false;mountTicks=0;
        for(std::size_t i=0;i<vehicles.size();++i){
            const auto& saved=data.vehicles[i];Vehicle& v=vehicles[i];
            v.kind=static_cast<VehicleKind>(saved.kind);v.position={saved.x,saved.y,saved.z};
            v.yaw=saved.yaw;v.speed=saved.speed;v.lean=saved.lean;v.pedalPhase=saved.pedalPhase;
            v.damage=saved.damage;v.axis=saved.axis;v.direction=saved.direction;v.lane=saved.lane;
            v.lateralSpeed=0.0f;v.engineRpm=850.0f;v.wheelRotation=0.0f;v.steeringAngle=0.0f;v.gear=1;
            v.usable=saved.usable;v.traffic=saved.traffic;
            v.paintId=saved.paintId;v.engineUpgrade=saved.engineUpgrade;
            v.tyreUpgrade=saved.tyreUpgrade;v.suspensionUpgrade=saved.suspensionUpgrade;
            v.aircraftPitch=saved.aircraftPitch;v.aircraftRoll=saved.aircraftRoll;
            v.aircraftVerticalSpeed=saved.aircraftVerticalSpeed;v.aircraftThrottle=saved.aircraftThrottle;
            v.aircraftEngineRpm=saved.aircraftEngineRpm;v.aircraftEngineOn=saved.aircraftEngineOn;
            v.landingGearDown=saved.landingGearDown;v.flapsExtended=saved.flapsExtended;
        }
        if(box3dReady&&vehicles[0].box3dBody){
            const Vehicle& car=vehicles[0];
            box3d.setTransform(car.box3dBody,car.position.x,car.position.y+1.0f,car.position.z,car.yaw);
            const float fx=std::sin(car.yaw),fz=std::cos(car.yaw);
            box3d.setVelocity(car.box3dBody,fx*car.speed,0.0f,fz*car.speed);
        }
        for(std::size_t i=0;i<gBuildings.size();++i){
            gBuildings[i].health=data.buildings[i].health;
            gBuildings[i].doorAngle=data.buildings[i].doorAngle;
            gBuildings[i].doorOpen=data.buildings[i].doorOpen;
            gBuildings[i].lightsOn=data.buildings[i].lightsOn;
            gBuildings[i].doorLocked=data.buildings[i].doorLocked;
        }
        for(std::size_t i=0;i<gTrees.size();++i){
            gTrees[i].fall=data.trees[i].fall;gTrees[i].falling=data.trees[i].falling;
            gTrees[i].fallen=data.trees[i].fallen;
        }
        return true;
    };
    auto saveNow = [&]() {
        const auto data=captureSave();
        std::string error;
        const bool ok=open_world::saveGame(kSavePath,data,&error);
        saveMessage=ok?"GAME SAVED":("SAVE FAILED: "+error);
        saveMessageTimer=4.0f;
        return ok;
    };
    auto loadNow = [&]() {
        open_world::SaveGameData data;
        std::string error;
        bool ok=open_world::loadGame(kSavePath,data,&error);
        if(ok&&!applySave(data)){ok=false;error="Save belongs to a different world layout.";}
        saveMessage=ok?"GAME LOADED":("LOAD FAILED: "+error);
        saveMessageTimer=4.0f;
        return ok;
    };
    // Restore the last session automatically when its save is present.
    open_world::SaveGameData startupSave;
    std::string startupError;
    if(open_world::loadGame(kSavePath,startupSave,&startupError)){
        if(applySave(startupSave))saveMessage="LAST SESSION RESTORED";
        else saveMessage="SAVE IGNORED: WORLD LAYOUT CHANGED";
        saveMessageTimer=4.0f;
    }

    while(!WindowShouldClose()){
        const float dt=std::min(GetFrameTime(),.04f);
        windTime+=dt;trafficClock+=dt;
        timeOfDay=std::fmod(timeOfDay+dt/60.0f,24.0f); // One in-game minute per real second.
        const int minuteOfDay=static_cast<int>(timeOfDay*60.0f)%1440;
        open_world::updateSurfaceConditions(season,weather,dt,wetness,snowCover);
        open_world::advanceBus(townBus,dt);
        saveMessageTimer=std::max(0.0f,saveMessageTimer-dt);
        businessMessageTimer=std::max(0.0f,businessMessageTimer-dt);
        missionMessageTimer=std::max(0.0f,missionMessageTimer-dt);
        emergencyMessageTimer=std::max(0.0f,emergencyMessageTimer-dt);
        propertyMessageTimer=std::max(0.0f,propertyMessageTimer-dt);
        editorMessageTimer=std::max(0.0f,editorMessageTimer-dt);
        if(property.rentedHouseIndex>=0){
            const int expiredHouse=property.rentedHouseIndex;
            if(open_world::advancePropertyTime(property,dt)){
                if(expiredHouse!=starterHomeIndex()&&
                   static_cast<std::size_t>(expiredHouse)<gBuildings.size())
                    gBuildings[static_cast<std::size_t>(expiredHouse)].doorLocked=true;
                propertyMessage="RENTAL EXPIRED - HOUSE KEY RETURNED";
                propertyMessageTimer=5.0f;
            }
        }
        if(emergency.active&&!emergency.arrived){
            if(open_world::advanceEmergency(emergency,dt)&&emergency.arrived){
                emergencyMessage=TextFormat("%s ARRIVED AT THE INCIDENT",
                    open_world::emergencyServiceName(emergency.service));
                emergencyMessageTimer=5.0f;
            }
        }
        if(economy.shiftActive){
            int wage=0;
            if(open_world::advanceWorkShift(economy,dt,&wage)){
                businessMessage=TextFormat("SHIFT COMPLETE  +$%d",wage);
                businessMessageTimer=5.0f;
            }
        }
        if(IsKeyPressed(KEY_F5))saveNow();
        if(IsKeyPressed(KEY_F9))loadNow();
        const Vector2 mouse=GetMouseDelta();
        if(IsMouseButtonPressed(MOUSE_BUTTON_RIGHT)){captured=!captured;if(captured)DisableCursor();else EnableCursor();}
        if(captured&&!settingsOpen){cameraYaw-=mouse.x*.0025f;cameraPitch=Clamp(cameraPitch+mouse.y*.002f,.08f,.85f);}
        if(IsKeyPressed(KEY_ESCAPE)){if(captured){captured=false;EnableCursor();}}
        if(IsKeyPressed(KEY_O)){settingsOpen=!settingsOpen;if(settingsOpen){missionMenuOpen=false;emergencyMenuOpen=false;propertyMenuOpen=false;tuningMenuOpen=false;businessMenuOpen=false;activeBusiness=-1;captured=false;EnableCursor();}}
        if(IsKeyPressed(KEY_F2)&&!settingsOpen&&!businessMenuOpen&&!tuningMenuOpen&&!emergencyMenuOpen&&!propertyMenuOpen&&!worldEditorOpen)missionMenuOpen=!missionMenuOpen;
        if(missionMenuOpen){
            if(IsKeyPressed(KEY_LEFT))selectedMission=(selectedMission+static_cast<int>(open_world::kMissions.size())-1)%static_cast<int>(open_world::kMissions.size());
            if(IsKeyPressed(KEY_RIGHT))selectedMission=(selectedMission+1)%static_cast<int>(open_world::kMissions.size());
            if(IsKeyPressed(KEY_K)){
                if(open_world::startMission(mission,selectedMission)){
                    missionMessage=TextFormat("ACTIVITY STARTED: %s",open_world::missionDefinition(selectedMission)->title);
                    missionMessageTimer=4.0f;
                    missionMenuOpen=false;
                }else{
                    missionMessage="CANCEL YOUR CURRENT ACTIVITY FIRST";
                    missionMessageTimer=3.0f;
                }
            }
        }
        if(IsKeyPressed(KEY_M)&&mission.active){
            open_world::cancelMission(mission);
            missionMessage="ACTIVITY CANCELLED";
            missionMessageTimer=3.0f;
        }
        if(IsKeyPressed(KEY_F3)&&!settingsOpen&&!missionMenuOpen&&!businessMenuOpen&&!tuningMenuOpen&&!propertyMenuOpen&&!worldEditorOpen)
            emergencyMenuOpen=!emergencyMenuOpen;
        if(propertyMenuOpen&&selectedPropertyHouse>=0&&static_cast<std::size_t>(selectedPropertyHouse)<gBuildings.size()){
            const bool ownsSelected=open_world::ownsProperty(property,selectedPropertyHouse);
            const int price=open_world::propertyPrice(selectedPropertyHouse);
            const Building& house=gBuildings[static_cast<std::size_t>(selectedPropertyHouse)];
            DrawRectangle(GetScreenWidth()/2-245,GetScreenHeight()/2-145,490,290,Fade({5,14,23,255},.97f));
            DrawRectangleLines(GetScreenWidth()/2-245,GetScreenHeight()/2-145,490,290,{105,171,181,255});
            DrawText("PROPERTY",GetScreenWidth()/2-215,GetScreenHeight()/2-120,20,RAYWHITE);
            DrawText(TextFormat("House #%d",selectedPropertyHouse),GetScreenWidth()/2-215,GetScreenHeight()/2-78,18,{244,210,130,255});
            DrawText(TextFormat("Location: %.0f / %.0f",house.x,house.z),GetScreenWidth()/2-215,GetScreenHeight()/2-45,12,LIGHTGRAY);
            if(ownsSelected){
                DrawText("YOU OWN THIS HOME - YOU HAVE THE KEY",GetScreenWidth()/2-215,GetScreenHeight()/2-5,13,GREEN);
                DrawText(TextFormat("Purchase value: $%d",property.purchaseValue),GetScreenWidth()/2-215,GetScreenHeight()/2+25,13,RAYWHITE);
                DrawText(TextFormat("S  Sell for $%d",property.purchaseValue*7/10),GetScreenWidth()/2-215,GetScreenHeight()/2+67,13,{244,210,130,255});
                DrawText("K  Lock / unlock your front door",GetScreenWidth()/2-215,GetScreenHeight()/2+95,12,LIGHTGRAY);
            }else if(open_world::rentsProperty(property,selectedPropertyHouse)){
                DrawText("YOU RENT THIS HOME - TEMPORARY KEY ACTIVE",GetScreenWidth()/2-215,GetScreenHeight()/2-5,13,GREEN);
                DrawText(TextFormat("Lease remaining: %.1f in-game days",property.rentalMinutesRemaining/1440.0f),
                    GetScreenWidth()/2-215,GetScreenHeight()/2+25,13,RAYWHITE);
                DrawText("X  End rental early (no refund)",GetScreenWidth()/2-215,GetScreenHeight()/2+67,13,{244,210,130,255});
                DrawText("K  Lock / unlock the front door",GetScreenWidth()/2-215,GetScreenHeight()/2+95,12,LIGHTGRAY);
            }else{
                DrawText(TextFormat("Purchase price: $%d",price),GetScreenWidth()/2-215,GetScreenHeight()/2-5,15,RAYWHITE);
                DrawText(TextFormat("R  Rent for 7 in-game days ($%d)",open_world::weeklyRentPrice(selectedPropertyHouse)),
                    GetScreenWidth()/2-215,GetScreenHeight()/2+25,13,SKYBLUE);
                if(property.ownedHouseIndex>=0||property.rentedHouseIndex>=0)
                    DrawText("You already have a home. Sell or end it first.",GetScreenWidth()/2-215,GetScreenHeight()/2+53,12,YELLOW);
                else
                    DrawText("B  Buy this house and receive its key",GetScreenWidth()/2-215,GetScreenHeight()/2+53,13,GREEN);
            }
            DrawText("E  Close property panel",GetScreenWidth()/2-215,GetScreenHeight()/2+116,12,SKYBLUE);
            if(propertyMessageTimer>0.0f)
                DrawText(propertyMessage.c_str(),GetScreenWidth()/2-215,GetScreenHeight()/2+139,10,YELLOW);
        }
        if(emergencyMenuOpen){
            if(IsKeyPressed(KEY_LEFT))selectedEmergencyService=(selectedEmergencyService+2)%3;
            if(IsKeyPressed(KEY_RIGHT))selectedEmergencyService=(selectedEmergencyService+1)%3;
            if(IsKeyPressed(KEY_K)){
                const Vector3 callLocation=onBus?Vector3{townBus.position.x,0.0f,townBus.position.z}:
                    activeVehicle>=0?vehicles[static_cast<std::size_t>(activeVehicle)].position:player;
                const auto service=static_cast<open_world::EmergencyService>(selectedEmergencyService);
                if(open_world::dispatchEmergency(emergency,service,{callLocation.x,callLocation.z},weather)){
                    emergencyMessage=TextFormat("%s dispatched",open_world::emergencyServiceName(service));
                    emergencyMessageTimer=3.5f;
                    emergencyMenuOpen=false;
                }else{
                    emergencyMessage=emergency.active&&!emergency.arrived?
                        "AN EMERGENCY UNIT IS ALREADY RESPONDING":"INVALID DISPATCH LOCATION";
                    emergencyMessageTimer=3.5f;
                }
            }
        }

        if(IsKeyPressed(KEY_P)&&!settingsOpen&&!missionMenuOpen&&!emergencyMenuOpen&&!worldEditorOpen&&
           !businessMenuOpen&&!tuningMenuOpen&&!onBus&&activeVehicle<0&&!insideHouse){
            const int houseIndex=nearestHouseDoor(player);
            if(houseIndex>=0){selectedPropertyHouse=houseIndex;propertyMenuOpen=true;}
        }
        if(propertyMenuOpen&&selectedPropertyHouse>=0&&
           static_cast<std::size_t>(selectedPropertyHouse)<gBuildings.size()){
            if(IsKeyPressed(KEY_B)){
                if(open_world::purchaseProperty(property,selectedPropertyHouse,economy.money)){
                    gBuildings[static_cast<std::size_t>(selectedPropertyHouse)].doorLocked=false;
                    propertyMessage="HOUSE PURCHASED - KEY ADDED";
                }else if(property.ownedHouseIndex>=0){
                    propertyMessage="YOU ALREADY OWN A HOUSE - SELL IT FIRST";
                }else{
                    propertyMessage="NOT ENOUGH CASH TO BUY THIS HOUSE";
                }
                propertyMessageTimer=4.0f;
            }
            if(IsKeyPressed(KEY_R)){
                if(open_world::rentProperty(property,selectedPropertyHouse,economy.money)){
                    gBuildings[static_cast<std::size_t>(selectedPropertyHouse)].doorLocked=false;
                    propertyMessage="HOUSE RENTED FOR SEVEN IN-GAME DAYS";
                }else if(property.ownedHouseIndex>=0||property.rentedHouseIndex>=0){
                    propertyMessage="YOU ALREADY HAVE A HOME - MOVE OUT FIRST";
                }else{
                    propertyMessage="NOT ENOUGH CASH TO PAY THE RENT";
                }
                propertyMessageTimer=4.0f;
            }
            if(IsKeyPressed(KEY_X)){
                const int rented=property.rentedHouseIndex;
                if(open_world::endRental(property,rented)){
                    if(rented!=starterHomeIndex()&&static_cast<std::size_t>(rented)<gBuildings.size())
                        gBuildings[static_cast<std::size_t>(rented)].doorLocked=true;
                    propertyMessage="RENTAL ENDED - NO REFUND";
                }else propertyMessage="NO ACTIVE RENTAL TO END";
                propertyMessageTimer=4.0f;
            }
            if(IsKeyPressed(KEY_S)){
                if(property.ownedHouseIndex>=0){
                    const int sold=property.ownedHouseIndex;
                    const bool soldOk=open_world::sellProperty(property,sold,economy.money);
                    if(soldOk){
                        gBuildings[static_cast<std::size_t>(sold)].doorLocked=sold!=starterHomeIndex();
                        propertyMessage="HOUSE SOLD - 70% RESALE VALUE";
                    }else propertyMessage="PROPERTY COULD NOT BE SOLD";
                }else propertyMessage="YOU DO NOT OWN A HOUSE";
                propertyMessageTimer=4.0f;
            }
        }
        if(IsKeyPressed(KEY_F1))helpOpen=!helpOpen;

        if(IsKeyPressed(KEY_F4)&&!settingsOpen&&!missionMenuOpen&&!emergencyMenuOpen&&
           !propertyMenuOpen&&!businessMenuOpen&&!tuningMenuOpen){
            worldEditorOpen=!worldEditorOpen;
            if(worldEditorOpen){captured=false;EnableCursor();editorMessage="WORLD EDITOR OPEN";}
            else editorMessage="WORLD EDITOR CLOSED";
            editorMessageTimer=2.5f;
        }
        if(worldEditorOpen){
            if(IsKeyPressed(KEY_LEFT))selectedEditorType=(selectedEditorType+3)%4;
            if(IsKeyPressed(KEY_RIGHT))selectedEditorType=(selectedEditorType+1)%4;
            if(IsKeyPressed(KEY_UP))editorObjectScale=std::min(2.5f,editorObjectScale+.1f);
            if(IsKeyPressed(KEY_DOWN))editorObjectScale=std::max(.5f,editorObjectScale-.1f);
            if(IsKeyPressed(KEY_A))editorObjectYaw-=15.0f*DEG2RAD;
            if(IsKeyPressed(KEY_D))editorObjectYaw+=15.0f*DEG2RAD;
            if(IsKeyPressed(KEY_E)){
                const Vector3 direction=forward(cameraYaw);
                const open_world::Point2 target{player.x+direction.x*14.0f,player.z+direction.z*14.0f};
                const auto type=static_cast<open_world::WorldObjectType>(selectedEditorType);
                if(editorPlacementClear(type,target,editorObjectScale)&&
                   open_world::placeWorldObject(gEditorObjects,type,target,editorObjectYaw,editorObjectScale))
                    editorMessage=TextFormat("PLACED: %s",open_world::worldObjectName(type));
                else editorMessage="CANNOT PLACE HERE: CHECK SPACE, WATER OR OBJECT LIMIT";
                editorMessageTimer=3.0f;
            }
            if(IsKeyPressed(KEY_U)){
                if(open_world::removeNearestWorldObject(gEditorObjects,{player.x,player.z},30.0f))
                    editorMessage="NEAREST EDITOR OBJECT REMOVED";
                else editorMessage="NO EDITOR OBJECT NEARBY";
                editorMessageTimer=3.0f;
            }
            if(IsKeyPressed(KEY_K)){
                std::string error;
                if(open_world::saveWorldEditorLayout("open_world_world_edit.dat",gEditorObjects,&error))
                    editorMessage="WORLD LAYOUT SAVED";
                else editorMessage="LAYOUT SAVE FAILED";
                editorMessageTimer=3.5f;
            }
        }

        for(Building& b:gBuildings)if(isEnterableHouse(b))
            b.doorAngle=open_world::animateDoorAngle(b.doorAngle,b.doorOpen,dt);
        if(activeVehicle<0&&!worldEditorOpen&&(IsKeyPressed(KEY_F)||IsKeyPressed(KEY_L)||IsKeyPressed(KEY_K))){
            int targetHouse=insideHouse?currentHouse:nearestHouseDoor(player);
            if(targetHouse>=0&&static_cast<std::size_t>(targetHouse)<gBuildings.size()){
                Building& b=gBuildings[static_cast<std::size_t>(targetHouse)];
                const bool hasAccess=open_world::canAccessHouse(property,targetHouse,b.doorLocked);
                if(IsKeyPressed(KEY_F)&&hasAccess)b.doorOpen=!b.doorOpen;
                if(IsKeyPressed(KEY_L)&&hasAccess)b.lightsOn=!b.lightsOn;
                if(IsKeyPressed(KEY_K)&&open_world::ownsProperty(property,targetHouse)&&b.doorAngle<5.0f){
                    b.doorLocked=!b.doorLocked;
                    propertyMessage=b.doorLocked?"HOUSE LOCKED":"HOUSE UNLOCKED";
                    propertyMessageTimer=2.5f;
                }
            }
        }
        if(IsKeyPressed(KEY_C))cameraMode=(cameraMode+1)%3;
        if(IsKeyPressed(KEY_ONE))weather=open_world::nextWeather(weather);
        if(IsKeyPressed(KEY_SEVEN))season=open_world::nextSeason(season);
        if(IsKeyPressed(KEY_TWO))timeOfDay=std::fmod(timeOfDay+1.0f,24.0f);
        if(IsKeyPressed(KEY_THREE))population=std::max(0.0f,population-.1f);
        if(IsKeyPressed(KEY_FOUR))population=std::min(1.0f,population+.1f);
        if(IsKeyPressed(KEY_FIVE))trafficDensity=std::max(0.0f,trafficDensity-.1f);
        if(IsKeyPressed(KEY_SIX))trafficDensity=std::min(1.0f,trafficDensity+.1f);
        if(settingsOpen){if(IsKeyPressed(KEY_LEFT))timeOfDay=std::fmod(timeOfDay+23.75f,24.0f);if(IsKeyPressed(KEY_RIGHT))timeOfDay=std::fmod(timeOfDay+.25f,24.0f);}

        if(tuningMenuOpen){
            const open_world::VehicleCustomization custom{vehicles[0].paintId,vehicles[0].engineUpgrade,
                vehicles[0].tyreUpgrade,vehicles[0].suspensionUpgrade};
            const auto paint=open_world::vehiclePaintColour(custom);
            DrawRectangle(GetScreenWidth()/2-245,GetScreenHeight()/2-150,490,300,Fade({5,14,23,255},.97f));
            DrawRectangleLines(GetScreenWidth()/2-245,GetScreenHeight()/2-150,490,300,{105,171,181,255});
            DrawText("VEHICLE CUSTOMISATION",GetScreenWidth()/2-215,GetScreenHeight()/2-125,20,RAYWHITE);
            DrawText(TextFormat("Cash: $%d",economy.money),GetScreenWidth()/2+110,GetScreenHeight()/2-121,13,GREEN);
            DrawRectangle(GetScreenWidth()/2-212,GetScreenHeight()/2-82,58,28,Color{paint.r,paint.g,paint.b,255});
            DrawText(TextFormat("Paint preset %d / %d  (P  $50)",custom.paintId+1,
                static_cast<int>(open_world::kVehiclePaints.size())),GetScreenWidth()/2-140,GetScreenHeight()/2-77,13,RAYWHITE);
            DrawText(TextFormat("G  Engine upgrade  %d / 3",custom.engineUpgrade),GetScreenWidth()/2-212,GetScreenHeight()/2-34,13,RAYWHITE);
            DrawText(TextFormat("Y  Tyre upgrade  %d / 3",custom.tyreUpgrade),GetScreenWidth()/2-212,GetScreenHeight()/2-4,13,RAYWHITE);
            DrawText(TextFormat("I  Suspension upgrade  %d / 2",custom.suspensionUpgrade),GetScreenWidth()/2-212,GetScreenHeight()/2+26,13,RAYWHITE);
            DrawText("Engine upgrades increase power and top speed; tyres improve grip.",GetScreenWidth()/2-212,GetScreenHeight()/2+67,11,LIGHTGRAY);
            DrawText("E  Return to garage",GetScreenWidth()/2-212,GetScreenHeight()/2+112,12,SKYBLUE);
            if(businessMessageTimer>0.0f)
                DrawText(businessMessage.c_str(),GetScreenWidth()/2-212,GetScreenHeight()/2+133,10,YELLOW);
        }
        if(businessMenuOpen&&activeBusiness>=0&&activeBusiness<3){
            const auto business=static_cast<open_world::BusinessKind>(activeBusiness);
            if(business==open_world::BusinessKind::Garage&&IsKeyPressed(KEY_U)){
                if(Vector3Distance(player,vehicles[0].position)<=12.0f){
                    businessMenuOpen=false;tuningMenuOpen=true;
                    businessMessage="GARAGE CUSTOMISATION OPEN";
                    businessMessageTimer=2.5f;
                }else{
                    businessMessage="PARK YOUR CAR NEAR THE GARAGE FIRST";
                    businessMessageTimer=3.0f;
                }
            }
            if(IsKeyPressed(KEY_B)){
                const auto product=business==open_world::BusinessKind::GroceryStore?open_world::Product::Groceries:
                    business==open_world::BusinessKind::Cafe?open_world::Product::Meal:open_world::Product::RepairParts;
                const int quantity=business==open_world::BusinessKind::GroceryStore?3:1;
                const bool bought=open_world::purchaseProduct(economy,business,product,quantity,minuteOfDay);
                businessMessage=bought?"PURCHASE COMPLETE":open_world::businessIsOpen(business,minuteOfDay)?
                    "NOT ENOUGH CASH OR STOCK LIMIT":"BUSINESS IS CLOSED";
                businessMessageTimer=3.0f;
            }
            if(IsKeyPressed(KEY_J)){
                if(!economy.hasEmployer){
                    if(open_world::applyForJob(economy,business,minuteOfDay))
                        businessMessage=TextFormat("HIRED: %s",open_world::jobName(economy.job));
                    else businessMessage="JOB APPLICATION NOT AVAILABLE RIGHT NOW";
                }else if(economy.employer!=business){
                    businessMessage="YOU ALREADY HAVE A DIFFERENT JOB";
                }else if(open_world::startWorkShift(economy,business,minuteOfDay)){
                    businessMessage="SHIFT STARTED  (2 MINUTES)";
                }else{
                    businessMessage="SHIFT CANNOT START: CHECK OPENING HOURS";
                }
                businessMessageTimer=4.0f;
            }
            if(IsKeyPressed(KEY_R)){
                if(business==open_world::BusinessKind::Garage){
                    float& damage=vehicles[0].damage;
                    if(damage<=0.0f){
                        businessMessage="YOUR CAR DOES NOT NEED REPAIR";
                    }else if(open_world::repairVehicle(economy,business,damage,minuteOfDay)){
                        businessMessage="VEHICLE REPAIRED";
                    }else{
                        businessMessage=economy.repairParts<=0?"BUY A REPAIR PART FIRST":"REPAIR UNAVAILABLE OR NOT ENOUGH CASH";
                    }
                }else businessMessage="REPAIRS ARE ONLY AVAILABLE AT THE GARAGE";
                businessMessageTimer=4.0f;
            }
        }
        if(tuningMenuOpen){
            open_world::VehicleCustomization custom{vehicles[0].paintId,vehicles[0].engineUpgrade,
                vehicles[0].tyreUpgrade,vehicles[0].suspensionUpgrade};
            bool changed=false;
            if(IsKeyPressed(KEY_P))changed=open_world::repaintVehicle(custom,economy.money);
            if(IsKeyPressed(KEY_G))changed=open_world::upgradeEngine(custom,economy.money);
            if(IsKeyPressed(KEY_Y))changed=open_world::upgradeTyres(custom,economy.money);
            if(IsKeyPressed(KEY_I))changed=open_world::upgradeSuspension(custom,economy.money);
            vehicles[0].paintId=custom.paintId;vehicles[0].engineUpgrade=custom.engineUpgrade;
            vehicles[0].tyreUpgrade=custom.tyreUpgrade;vehicles[0].suspensionUpgrade=custom.suspensionUpgrade;
            if(changed){
                businessMessage="VEHICLE UPGRADE PURCHASED";
                businessMessageTimer=3.0f;
            }else if(IsKeyPressed(KEY_P)||IsKeyPressed(KEY_G)||IsKeyPressed(KEY_Y)||IsKeyPressed(KEY_I)){
                businessMessage="UPGRADE UNAVAILABLE OR NOT ENOUGH CASH";
                businessMessageTimer=3.0f;
            }
        }
        const float throttle=(IsKeyDown(KEY_W)?1.0f:0.0f)-(IsKeyDown(KEY_S)?1.0f:0.0f);
        // Requested reversed horizontal mapping: A is right, D is left.
        const float steering=(IsKeyDown(KEY_A)?1.0f:0.0f)-(IsKeyDown(KEY_D)?1.0f:0.0f);

        // Box3D is stepped at 60 Hz (four solver substeps) independently of rendering.
        // Only the player-owned starter car is migrated here; distant traffic retains its
        // existing lightweight path and does not share the player body's state.
        if(box3dReady&&vehicles[0].box3dBody){
            const bool drivePlayerCar=activeVehicle==0&&!mounting&&!settingsOpen&&!businessMenuOpen&&
                !tuningMenuOpen&&!propertyMenuOpen&&!worldEditorOpen&&!missionMenuOpen&&!emergencyMenuOpen;
            const open_world::VehicleCustomization custom{vehicles[0].paintId,vehicles[0].engineUpgrade,
                vehicles[0].tyreUpgrade,vehicles[0].suspensionUpgrade};
            const float grip=open_world::roadGrip(season,weather,wetness,snowCover)*
                open_world::tyreGripMultiplier(custom);
            box3d.stepFrame(dt,vehicles[0].box3dBody,drivePlayerCar?throttle:0.0f,
                drivePlayerCar?steering:0.0f,drivePlayerCar&&IsKeyDown(KEY_SPACE)?1.0f:0.0f,grip);
            open_world::Box3DBodyState state;
            Vehicle& car=vehicles[0];
            if(box3d.getBodyState(car.box3dBody,state)){
                car.position={state.x,state.y-1.0f,state.z};
                const float sinPitch=Clamp(2.0f*(state.qw*state.qx-state.qy*state.qz),-1.0f,1.0f);
                car.bodyPitch=std::asin(sinPitch);
                car.bodyRoll=std::atan2(2.0f*(state.qw*state.qz+state.qx*state.qy),
                    1.0f-2.0f*(state.qx*state.qx+state.qz*state.qz));
                car.yaw=std::atan2(2.0f*(state.qw*state.qy+state.qx*state.qz),
                    1.0f-2.0f*(state.qy*state.qy+state.qz*state.qz));
                const float fx=std::sin(car.yaw),fz=std::cos(car.yaw);
                car.speed=state.vx*fx+state.vz*fz;
                car.lateralSpeed=state.vx*fz-state.vz*fx;
                car.wheelRotation+=std::abs(car.speed)*dt/.43f;
                car.engineRpm=Clamp(850.0f+std::abs(car.speed)*115.0f+
                    (drivePlayerCar?std::abs(throttle)*900.0f:0.0f),850.0f,6200.0f);
                car.gear=Clamp(1+static_cast<int>(std::abs(car.speed)/8.0f),1,6);
                car.steeringAngle=drivePlayerCar?steering*.38f:0.0f;
                if(activeVehicle==0)player=car.position;
            }
        }

        if(!settingsOpen&&!missionMenuOpen&&!emergencyMenuOpen&&!worldEditorOpen&&IsKeyPressed(KEY_E)&&propertyMenuOpen){
            propertyMenuOpen=false;selectedPropertyHouse=-1;
        }else if(!settingsOpen&&!missionMenuOpen&&!emergencyMenuOpen&&!worldEditorOpen&&IsKeyPressed(KEY_E)&&tuningMenuOpen){
            tuningMenuOpen=false;businessMenuOpen=true;
        }else if(!settingsOpen&&!missionMenuOpen&&!emergencyMenuOpen&&!worldEditorOpen&&IsKeyPressed(KEY_E)&&onBus){
            if(open_world::leaveBus(townBus)){
                onBus=false;
                player={townBus.position.x+2.8f,0.0f,townBus.position.z};
                businessMessage="YOU LEFT THE BUS";
                businessMessageTimer=2.0f;
            }
        }else if(!settingsOpen&&!emergencyMenuOpen&&!worldEditorOpen&&!propertyMenuOpen&&IsKeyPressed(KEY_E)&&!onBus&&activeVehicle<0&&!insideHouse&&
                 !businessMenuOpen&&open_world::canBoardBus(townBus,{player.x,player.z})){
            if(open_world::boardBus(townBus,{player.x,player.z},economy.money)){
                onBus=true;
                player={townBus.position.x,0.0f,townBus.position.z};
                businessMessage="BUS TICKET -$3  |  NEXT STOP: MARKET STREET";
                businessMessageTimer=3.0f;
            }
        }else if(!settingsOpen&&!emergencyMenuOpen&&!worldEditorOpen&&!propertyMenuOpen&&IsKeyPressed(KEY_E)&&businessMenuOpen){
            if(economy.shiftActive){
                businessMessage="FINISH YOUR ACTIVE SHIFT BEFORE LEAVING";
                businessMessageTimer=3.0f;
            }else{businessMenuOpen=false;activeBusiness=-1;}
        }else if(!settingsOpen&&!emergencyMenuOpen&&!worldEditorOpen&&!propertyMenuOpen&&IsKeyPressed(KEY_E)&&insideHouse&&currentHouse>=0){
            Building& house=gBuildings[static_cast<std::size_t>(currentHouse)];
            if(house.doorAngle>=65.0f){
                insideHouse=false;currentHouse=-1;player=houseReturnPosition;cameraMode=0;
            }else house.doorOpen=true;
        }else if(!settingsOpen&&!emergencyMenuOpen&&!worldEditorOpen&&IsKeyPressed(KEY_E)&&activeVehicle<0){
            float nearest=12.0f;int found=-1;
            for(std::size_t i=0;i<vehicles.size();++i){
                const Vehicle& candidate=vehicles[i];
                if(!candidate.usable||candidate.traffic)continue;
                const float d=Vector3Distance(player,candidate.position);
                if(d<nearest){nearest=d;found=static_cast<int>(i);}
            }
            if(found>=0){
                activeVehicle=found;
                if(vehicles[static_cast<std::size_t>(found)].kind==VehicleKind::Bicycle){mounting=true;mountTicks=0;mountStart=player;}
            }else{
                const int houseIndex=nearestHouseDoor(player);
                if(houseIndex>=0){
                    Building& house=gBuildings[static_cast<std::size_t>(houseIndex)];
                    if(!open_world::canAccessHouse(property,houseIndex,house.doorLocked)){
                        selectedPropertyHouse=houseIndex;
                        propertyMenuOpen=true;
                    }else if(!house.doorOpen||house.doorAngle<65.0f)house.doorOpen=true;
                    else{
                        houseReturnPosition=player;
                        insideHouse=true;currentHouse=houseIndex;cameraMode=0;
                        player={house.x,0.0f,house.z+house.d*.5f-5.0f};
                    }
                }else{
                    const int businessIndex=open_world::nearestBusiness({player.x,player.z});
                    if(businessIndex>=0){
                        activeBusiness=businessIndex;
                        businessMenuOpen=true;
                    }
                }
            }
        }else if(!settingsOpen&&!emergencyMenuOpen&&!worldEditorOpen&&IsKeyPressed(KEY_E)&&activeVehicle>=0){
            Vehicle& v=vehicles[static_cast<std::size_t>(activeVehicle)];
            if(v.kind!=VehicleKind::Plane||v.position.y<5.0f){
                const Vector3 f=forward(v.yaw);
                player=Vector3Add(v.position,{f.z*2.4f,0,-f.x*2.4f});
                activeVehicle=-1;mounting=false;cameraMode=0;
            }
        }

        if(activeVehicle<0&&!onBus&&!businessMenuOpen&&!tuningMenuOpen&&!propertyMenuOpen&&!worldEditorOpen&&!economy.shiftActive&&!missionMenuOpen&&!emergencyMenuOpen){
            const Vector3 f=forward(cameraYaw),right{f.z,0,-f.x};
            Vector3 wish=Vector3Zero();
            if(IsKeyDown(KEY_W))wish=Vector3Add(wish,f);
            if(IsKeyDown(KEY_S))wish=Vector3Subtract(wish,f);
            if(IsKeyDown(KEY_A))wish=Vector3Add(wish,right);
            if(IsKeyDown(KEY_D))wish=Vector3Subtract(wish,right);
            if(Vector3LengthSqr(wish)>.001f){
                wish=Vector3Normalize(wish);
                const bool swimming=!insideHouse&&open_world::isInWater({player.x,player.z});
                const float maxSpeed=swimming?open_world::swimmingSpeed(wetness,snowCover):
                    (IsKeyDown(KEY_LEFT_SHIFT)?8.0f:4.8f);
                walkSpeed=Lerp(walkSpeed,maxSpeed,7.0f*dt);
                Vector3 next=Vector3Add(player,Vector3Scale(wish,walkSpeed*dt));
                if(insideHouse&&currentHouse>=0){
                    const Building& house=gBuildings[static_cast<std::size_t>(currentHouse)];
                    if(!open_world::blocksInteriorMovement({house.x,house.z},{next.x,next.z},.65f,house.doorOpen)){
                        player=next;
                        if(next.z>house.z+house.d*.5f+.5f&&std::abs(next.x-house.x)<1.4f){
                            houseReturnPosition={house.x,0.0f,house.z+house.d*.5f+2.0f};
                            insideHouse=false;currentHouse=-1;player=houseReturnPosition;
                        }
                    }
                }else if(!blocked(next,.65f,nullptr))player=next;
            }else walkSpeed=Lerp(walkSpeed,0.0f,6.0f*dt);
        }else if(activeVehicle>=0&&!mounting&&!settingsOpen&&!businessMenuOpen&&!tuningMenuOpen&&!propertyMenuOpen&&!worldEditorOpen&&!missionMenuOpen&&!emergencyMenuOpen){
            Vehicle& v=vehicles[static_cast<std::size_t>(activeVehicle)];
            if(v.kind==VehicleKind::Plane){
                if(IsKeyPressed(KEY_I))v.aircraftEngineOn=!v.aircraftEngineOn;
                if(IsKeyPressed(KEY_G)){
                    if(!v.landingGearDown || (v.position.y>5.0f && v.speed>open_world::AircraftTuning{}.stallSpeed*1.15f))
                        v.landingGearDown=!v.landingGearDown;
                }
                if(IsKeyPressed(KEY_F))v.flapsExtended=!v.flapsExtended;
                open_world::AircraftDynamicsState flight;
                flight.speed=v.speed;flight.altitude=v.position.y;flight.yaw=v.yaw;
                flight.pitch=v.aircraftPitch;flight.roll=v.aircraftRoll;
                flight.verticalSpeed=v.aircraftVerticalSpeed;flight.throttle=v.aircraftThrottle;
                flight.engineRpm=v.aircraftEngineRpm;flight.wheelRotation=v.wheelRotation;
                flight.engineOn=v.aircraftEngineOn;flight.landingGearDown=v.landingGearDown;
                flight.flapsExtended=v.flapsExtended;
                const float pitchInput=(IsKeyDown(KEY_UP)?1.0f:0.0f)-(IsKeyDown(KEY_DOWN)?1.0f:0.0f);
                const open_world::AircraftControls flightControls{throttle,pitchInput,steering};
                if(open_world::stepAircraftDynamics(flight,flightControls,open_world::AircraftTuning{},
                                                     dt,weather,windStrength)){
                    v.speed=flight.speed;v.position.y=flight.altitude;v.yaw=flight.yaw;
                    v.aircraftPitch=flight.pitch;v.aircraftRoll=flight.roll;
                    v.aircraftVerticalSpeed=flight.verticalSpeed;v.aircraftThrottle=flight.throttle;
                    v.aircraftEngineRpm=flight.engineRpm;v.wheelRotation=flight.wheelRotation;
                }
            }else if(v.kind==VehicleKind::Boat){
                const float top=open_world::boatSpeedLimit(weather,season);
                v.speed=Clamp(v.speed+throttle*5.2f*dt,-top*.45f,top);
                const float drag=(IsKeyDown(KEY_W)||IsKeyDown(KEY_S))?.08f:.42f;
                v.speed*=std::max(0.0f,1.0f-drag*dt);
                v.yaw+=steering*dt*open_world::boatTurnRate(weather,windStrength)*
                    Clamp(std::abs(v.speed)/4.0f,0.0f,1.0f)*(v.speed<0?-1.0f:1.0f);
            }else if(v.kind==VehicleKind::Car){
                // The player-owned car was advanced by Box3D above. Keep the legacy
                // dynamics only for cars that have not yet been migrated.
                if(v.box3dBody==0){
                    open_world::CarDynamicsState dynamics{v.speed,v.yaw,v.lateralSpeed,
                        v.engineRpm,v.wheelRotation,v.steeringAngle,v.gear};
                    const open_world::CarControls controls{throttle,steering,IsKeyDown(KEY_SPACE)?1.0f:0.0f};
                    open_world::VehicleCustomization custom{v.paintId,v.engineUpgrade,v.tyreUpgrade,v.suspensionUpgrade};
                    open_world::CarTuning tuning{};
                    tuning.peakPowerWatts*=open_world::enginePowerMultiplier(custom);
                    tuning.maxForwardSpeed+=static_cast<float>(v.engineUpgrade)*2.5f;
                    tuning.maxBrakeDeceleration*=open_world::suspensionStabilityMultiplier(custom);
                    const float tyreGrip=open_world::roadGrip(season,weather,wetness,snowCover)*
                        open_world::tyreGripMultiplier(custom);
                    if(open_world::stepCarDynamics(dynamics,controls,tuning,dt,tyreGrip)){
                        v.speed=dynamics.speed;v.yaw=dynamics.yaw;v.lateralSpeed=dynamics.lateralSpeed;
                        v.engineRpm=dynamics.engineRpm;v.gear=dynamics.gear;
                        v.wheelRotation=dynamics.wheelRotation;v.steeringAngle=dynamics.steeringAngle;
                    }
                }
            }else{
                const float top=23.0f;
                const float accel=7.5f;
                v.speed=Clamp(v.speed+throttle*accel*dt,-8.0f,top);
                const float drag=(IsKeyDown(KEY_W)||IsKeyDown(KEY_S))?.14f:1.6f;
                v.speed*=std::max(0.0f,1.0f-drag*dt);
                const float grip=0.78f*open_world::roadGrip(season,weather,wetness,snowCover);
                v.yaw+=steering*dt*(.16f+std::abs(v.speed)*.018f)*(v.speed<0?-1.0f:1.0f)*grip;
                v.lean=Lerp(v.lean,-steering*Clamp(std::abs(v.speed)/8.0f,0.0f,1.0f)*.38f,dt*6.0f);
                v.pedalPhase+=std::abs(v.speed)*dt*1.8f;
            }
            if(v.kind==VehicleKind::Car&&v.box3dBody!=0&&activeVehicle==0){
                // Box3D is authoritative for this car's transform and collision response.
                player=v.position;
            }else{
                const Vector3 f=forward(v.yaw);
                Vector3 next=v.position;
                const Vector3 right{f.z,0.0f,-f.x};
                const float forwardSpeed=v.kind==VehicleKind::Plane?
                    v.speed*std::cos(v.aircraftPitch):v.speed;
                next.x+=(f.x*forwardSpeed+right.x*v.lateralSpeed)*dt;
                next.z+=(f.z*forwardSpeed+right.z*v.lateralSpeed)*dt;
                if(v.kind==VehicleKind::Plane){
                    next.x=Clamp(next.x,-2490,2490);next.z=Clamp(next.z,-2490,2490);v.position=next;
                }else if(v.kind==VehicleKind::Boat){
                    if(open_world::isInWater({next.x,next.z})){v.position=next;}
                    else{v.speed=0.0f;}
                }else if(!open_world::isInWater({next.x,next.z})&&!blocked(next,v.kind==VehicleKind::Car?2.3f:.9f,&v)){v.position=next;}
                else{v.speed=-v.speed*.12f;v.yaw+=steering*.10f;}
                if(v.kind==VehicleKind::Bicycle&&v.speed<.8f)v.lean=Lerp(v.lean,0.0f,dt*4.0f);
                player=v.position;
            }
        }
        if(mounting){
            ++mountTicks;
            const Vehicle& bikeVehicle=vehicles[static_cast<std::size_t>(activeVehicle)];
            const float mountT=Clamp(static_cast<float>(mountTicks)/45.0f,0.0f,1.0f);
            const Vector3 seat={bikeVehicle.position.x,bikeVehicle.position.y,bikeVehicle.position.z-.15f};
            player=Vector3Lerp(mountStart,seat,mountT);
            if(mountTicks>45)mounting=false;
        }

        // Lightweight traffic that cruises on marked lanes and waits for its turn at the main signal.
        const float phase=std::fmod(trafficClock,24.0f);
        for(std::size_t i=3;i<vehicles.size();++i){
            Vehicle& ai=vehicles[i];
            if(!ai.traffic)continue;
            const bool horizontal=ai.axis==0.0f;
            const float along=horizontal?ai.position.x:ai.position.z;
            const float across=horizontal?ai.position.z:ai.position.x;
            const bool green=horizontal?phase<10.0f:(phase>=12.0f&&phase<22.0f);
            float speed=ai.speed;
            if(open_world::emergencyIsNear({ai.position.x,ai.position.z},emergency,28.0f))speed*=.28f;
            if(std::abs(across)<12&&std::abs(along)<48&&!green){speed=0.0f; if(horizontal)ai.position.x=ai.direction>0?-24.0f:24.0f; else ai.position.z=ai.direction>0?-24.0f:24.0f;}
            if(horizontal){
                ai.position.x+=ai.direction*speed*dt;ai.position.z=ai.lane;
                ai.yaw=ai.direction>0?1.5708f:-1.5708f;
                if(ai.position.x>980)ai.position.x=-980;if(ai.position.x< -980)ai.position.x=980;
            }else{
                ai.position.z+=ai.direction*speed*dt;ai.position.x=ai.lane;
                ai.yaw=ai.direction>0?0.0f:3.14159f;
                if(ai.position.z>980)ai.position.z=-980;if(ai.position.z< -980)ai.position.z=980;
            }
            if(ai.kind==VehicleKind::Bicycle)ai.pedalPhase+=ai.speed*dt*1.8f;
        }
        if(onBus)player={townBus.position.x,0.0f,townBus.position.z};
        const Vector3 animalFocus=activeVehicle>=0?vehicles[static_cast<std::size_t>(activeVehicle)].position:player;
        for(open_world::AnimalAgent& animal:animals)
            open_world::updateAnimal(animal,dt,{animalFocus.x,animalFocus.z},activeVehicle>=0);
        const Vector3 missionFocus=onBus?Vector3{townBus.position.x,0.0f,townBus.position.z}:
            activeVehicle>=0?vehicles[static_cast<std::size_t>(activeVehicle)].position:player;
        if(mission.active){
            const open_world::MissionEvent event=open_world::updateMission(
                mission,{missionFocus.x,missionFocus.z},dt,economy.money);
            if(event==open_world::MissionEvent::CheckpointReached){
                missionMessage=TextFormat("CHECKPOINT %d / %d",mission.currentCheckpoint,
                    open_world::missionDefinition(mission.missionId)->checkpointCount);
                missionMessageTimer=2.5f;
            }else if(event==open_world::MissionEvent::Completed){
                missionMessage=TextFormat("ACTIVITY COMPLETE  +$%d",
                    open_world::missionDefinition(mission.missionId)->reward);
                missionMessageTimer=6.0f;
            }else if(event==open_world::MissionEvent::Failed){
                mission.failed=true;mission.active=false;
                missionMessage="ACTIVITY FAILED";
                missionMessageTimer=5.0f;
            }
        }
        const int activeWalkers=static_cast<int>(walkers.size()*population);
        const float pedestrianSpeed=1.05f*(1.0f-wetness*.12f-snowCover*.18f);
        for(std::size_t i=0;i<walkers.size();++i){
            Walker& w=walkers[i];
            if(static_cast<int>(i)>=activeWalkers){w.visible=false;continue;}
            const open_world::NpcPlan plan=open_world::planForMinute(minuteOfDay,w.scheduleOffset);
            w.visible=plan.visible;
            open_world::Point2 target=w.home;
            switch(plan.destination){
                case open_world::NpcDestination::Workplace: target=w.workplace;break;
                case open_world::NpcDestination::Cafe: target=w.cafe;break;
                case open_world::NpcDestination::Shop: target=w.shop;break;
                default: target=w.home;break;
            }
            if(plan.walking){
                const float dx=target.x-w.position.x,dz=target.z-w.position.z;
                const float distance=std::sqrt(dx*dx+dz*dz);
                const float step=pedestrianSpeed*dt;
                if(distance>0.01f){
                    const float move=std::min(distance,step);
                    w.position.x+=dx/distance*move;
                    w.position.z+=dz/distance*move;
                }
            }else if(plan.activity==open_world::NpcActivity::Leisure){
                w.position.x=Lerp(w.position.x,w.home.x,dt*.18f);
                w.position.z=Lerp(w.position.z,w.home.z,dt*.18f);
            }else{
                w.position.x=target.x;
                w.position.z=target.z;
            }
            w.phase+=dt*5.0f;
        }
        for(Tree& t:gTrees)if(t.falling&&!t.fallen){t.fall=Clamp(t.fall+dt*1.2f,0.0f,1.0f);if(t.fall>=1)t.fallen=true;}

        if(onBus){
            const Vector3 f{std::sin(townBus.yaw),0.0f,std::cos(townBus.yaw)};
            camera.position=Vector3Add({townBus.position.x,0.0f,townBus.position.z},{-f.x*12.0f,4.0f,-f.z*12.0f});
            camera.target={townBus.position.x,1.5f,townBus.position.z};
        }else if(activeVehicle>=0){
            const Vehicle& v=vehicles[static_cast<std::size_t>(activeVehicle)];
            const Vector3 f=forward(v.yaw);
            if(cameraMode==1){
                camera.position=Vector3Add(v.position,{0,v.kind==VehicleKind::Boat?1.35f:v.kind==VehicleKind::Car?1.55f:1.7f,0});
                camera.target=Vector3Add(camera.position,Vector3Scale(f,10.0f));
            }else{
                const float distance=cameraMode==2?14.0f:9.5f;
                camera.position=Vector3Add(v.position,Vector3{-f.x*distance,4.2f,-f.z*distance});
                camera.target=Vector3Add(v.position,{0,1.1f,0});
            }
        }else{
            if(cameraMode==1){
                camera.position=Vector3Add(player,{0,1.65f,0});
                camera.target=Vector3Add(camera.position,Vector3Scale(forward(cameraYaw),12.0f));
            }else{
                const float distance=cameraMode==2?13.0f:8.2f;
                const Vector3 back{-std::sin(cameraYaw)*distance,3.8f+cameraPitch*3.0f,-std::cos(cameraYaw)*distance};
                camera.position=Vector3Add(player,back);camera.target=Vector3Add(player,{0,1.2f,0});
            }
        }

        const float daylight=open_world::daylightIntensity(timeOfDay,season);
        const bool lightning=weather==Weather::Storm&&std::fmod(windTime,9.0f)<.12f;
        const Color sky=lightning?Color{210,218,224,255}:weather==Weather::Fog?Color{140,153,151,255}:
            (weather==Weather::Cloudy||weather==Weather::Storm)?Color{91,111,125,255}:
            daylight<.25f?Color{23,37,57,255}:Color{151,190,210,255};
        BeginDrawing();
        ClearBackground(sky);
        BeginMode3D(camera);
        drawWorld(windTime,windStrength,weather,season,wetness,snowCover,currentHouse);
        drawEditorObjects(windTime,windStrength,season,snowCover);
        drawTownBus(townBus);
        drawEmergencyVehicle(emergency,windTime);
        if(insideHouse&&currentHouse>=0)drawHouseInterior(gBuildings[static_cast<std::size_t>(currentHouse)]);
        for(std::size_t i=0;i<walkers.size();++i)if(static_cast<int>(i)<activeWalkers&&walkers[i].visible)drawWalker(walkers[i]);
        for(const open_world::AnimalAgent& animal:animals)drawAnimal(animal);
        for(std::size_t i=0;i<vehicles.size();++i){
            const Vehicle& v=vehicles[i];
            if(v.traffic&&i>=3){
                const int trafficIndex=static_cast<int>(i)-3;
                if(v.kind==VehicleKind::Car&&trafficIndex>=static_cast<int>(14*trafficDensity))continue;
                if(v.kind==VehicleKind::Bicycle&&trafficIndex>=static_cast<int>(14*trafficDensity))continue;
            }
            if(v.kind==VehicleKind::Car){
                if(v.traffic)drawCar(v,Color{135,145,148,255});
                else{
                    const auto paint=open_world::vehiclePaintColour(
                        {v.paintId,v.engineUpgrade,v.tyreUpgrade,v.suspensionUpgrade});
                    drawCar(v,Color{paint.r,paint.g,paint.b,255});
                }
            }
            else if(v.kind==VehicleKind::Bicycle)drawBike(v,(i==1&&activeVehicle==1&&!mounting)||(i>=3&&v.traffic));
            else if(v.kind==VehicleKind::Boat)drawBoat(v);
            else drawPlane(v,windTime);
        }
        if((activeVehicle<0&&!onBus)||mounting){
            const bool swimming=!insideHouse&&open_world::isInWater({player.x,player.z});
            const float step=(mounting||walkSpeed>.2f)?std::sin(windTime*8.0f)*.24f:0.0f;
            if(swimming){
                const float stroke=std::sin(windTime*5.0f)*.25f;
                DrawCubeV({player.x,.16f,player.z},{.46f,.24f,1.08f},{54,116,139,255});
                DrawSphere({player.x,.29f,player.z-.62f},.18f,{224,188,153,255});
                DrawLine3D({player.x-.2f,.22f,player.z-.22f},{player.x-.48f+stroke,.12f,player.z+.42f},BEIGE);
                DrawLine3D({player.x+.2f,.22f,player.z-.22f},{player.x+.48f-stroke,.12f,player.z+.42f},BEIGE);
                DrawLine3D({player.x-.14f,.08f,player.z+.55f},{player.x-.25f,.02f,player.z+.98f},DARKBLUE);
                DrawLine3D({player.x+.14f,.08f,player.z+.55f},{player.x+.25f,.02f,player.z+.98f},DARKBLUE);
            }else{
                DrawCylinder({player.x,.95f,player.z},.26f,.2f,1.0f,8,{50,126,146,255});
                DrawSphere({player.x,1.65f,player.z},.2f,{224,188,153,255});
                DrawLine3D({player.x-.12f,.55f,player.z},{player.x-.12f+step,.05f,player.z},DARKBLUE);
                DrawLine3D({player.x+.12f,.55f,player.z},{player.x+.12f-step,.05f,player.z},DARKBLUE);
            }
        }
        EndMode3D();
        const float fogWash=(1.0f-open_world::visibilityFactor(weather))*.24f;
        if(fogWash>0.001f)DrawRectangle(0,0,GetScreenWidth(),GetScreenHeight(),Fade(Color{184,196,202,255},fogWash));

        const Vector3 shown=activeVehicle>=0?vehicles[static_cast<std::size_t>(activeVehicle)].position:player;
        const auto zone=open_world::zoneAt({shown.x,shown.z});
        DrawRectangle(14,14,520,245,Fade({5,15,23,255},.88f));
        DrawText("OPEN WORLD",28,25,23,RAYWHITE);
        DrawText(open_world::zoneName(zone),30,55,13,SKYBLUE);
        DrawText(TextFormat("MAP  5,000 x 5,000 m   POS  %.0f / %.0f",shown.x,shown.z),30,77,12,LIGHTGRAY);
        DrawText(TextFormat("TIME  %02.0f:%02.0f   WEATHER  %s",std::floor(timeOfDay),std::floor((timeOfDay-std::floor(timeOfDay))*60),weatherName(weather)),30,98,12,LIGHTGRAY);
        DrawText(TextFormat("SEASON  %s   WET  %.0f%%   SNOW  %.0f%%",open_world::seasonName(season),wetness*100,snowCover*100),30,119,12,LIGHTGRAY);
        DrawText(TextFormat("MODE  %s   CAMERA  %s",onBus?"BUS PASSENGER":insideHouse?"INTERIOR":activeVehicle<0?(open_world::isInWater({shown.x,shown.z})?"SWIMMING":"WALK"):vehicles[static_cast<std::size_t>(activeVehicle)].kind==VehicleKind::Car?"CAR":vehicles[static_cast<std::size_t>(activeVehicle)].kind==VehicleKind::Bicycle?"BICYCLE":vehicles[static_cast<std::size_t>(activeVehicle)].kind==VehicleKind::Boat?"BOAT":"AIRCRAFT",cameraMode==0?"FOLLOW":cameraMode==1?"FIRST PERSON":"CINEMATIC"),30,140,12,SKYBLUE);
        DrawText(TextFormat("CASH $%d   GROCERIES %d   MEALS %d",economy.money,economy.groceries,economy.meals),30,162,12,{184,226,186,255});
        if(onBus)DrawText(TextFormat("BUS  NEXT: %s   PASSENGERS %d",open_world::nextBusStop(townBus).name,townBus.passengers),30,181,10,SKYBLUE);
        if(emergency.active){
            const char* emergencyStatus=emergency.arrived?"ON SCENE":"RESPONDING";
            DrawText(TextFormat("EMERGENCY  %s  %s",open_world::emergencyServiceName(emergency.service),emergencyStatus),
                30,230,11,emergency.arrived?GREEN:Color{255,185,130,255});
        }
        if(mission.active){
            const auto* currentMission=open_world::missionDefinition(mission.missionId);
            DrawText(TextFormat("ACTIVITY  %s   CHECKPOINT %d/%d   %.0f sec",
                currentMission?currentMission->title:"UNKNOWN",mission.currentCheckpoint+1,
                currentMission?currentMission->checkpointCount:0,mission.elapsedSeconds),30,202,11,{244,210,130,255});
        }
        if(economy.shiftActive)
            DrawText(TextFormat("WORK SHIFT  %.0f / 120 sec",economy.shiftProgressSeconds),30,179,10,SKYBLUE);
        if(property.ownedHouseIndex>=0)
            DrawText(TextFormat("HOME OWNED  HOUSE %d  KEY IN INVENTORY",property.ownedHouseIndex),30,246,10,{191,220,165,255});
        else if(property.rentedHouseIndex>=0)
            DrawText(TextFormat("HOME RENTED  HOUSE %d  %.1f DAYS LEFT",property.rentedHouseIndex,property.rentalMinutesRemaining/1440.0f),30,246,10,{191,220,165,255});
        if(activeVehicle==0||tuningMenuOpen)
            DrawText(TextFormat("CAR UPGRADES  ENGINE %d  TYRES %d  SUSPENSION %d",
                vehicles[0].engineUpgrade,vehicles[0].tyreUpgrade,vehicles[0].suspensionUpgrade),30,218,10,LIGHTGRAY);
        const float shownSpeed=onBus?townBus.speed*3.6f:activeVehicle>=0?std::abs(vehicles[static_cast<std::size_t>(activeVehicle)].speed)*3.6f:walkSpeed*3.6f;
        DrawRectangle(GetScreenWidth()-192,GetScreenHeight()-100,176,80,Fade({5,15,23,255},.9f));
        DrawText(TextFormat("%03.0f",shownSpeed),GetScreenWidth()-170,GetScreenHeight()-89,34,RAYWHITE);
        DrawText("KM/H",GetScreenWidth()-66,GetScreenHeight()-64,12,SKYBLUE);
        if(activeVehicle>=0&&vehicles[static_cast<std::size_t>(activeVehicle)].kind==VehicleKind::Plane){
            const Vehicle& plane=vehicles[static_cast<std::size_t>(activeVehicle)];
            DrawText(TextFormat("ENGINE %s  RPM %04.0f  THROTTLE %.0f%%",
                plane.aircraftEngineOn?"ON":"OFF",plane.aircraftEngineRpm,plane.aircraftThrottle*100.0f),
                GetScreenWidth()-360,GetScreenHeight()-58,11,RAYWHITE);
            DrawText(TextFormat("ALTITUDE %.0f m  SPEED %.0f km/h  GEAR %s  FLAPS %s",
                plane.position.y,plane.speed*3.6f,plane.landingGearDown?"DOWN":"UP",
                plane.flapsExtended?"EXTENDED":"RETRACTED"),
                GetScreenWidth()-360,GetScreenHeight()-38,11,SKYBLUE);
        }
        if(activeVehicle>=0&&vehicles[static_cast<std::size_t>(activeVehicle)].kind==VehicleKind::Car){
            const Vehicle& car=vehicles[static_cast<std::size_t>(activeVehicle)];
            const float condition=100.0f-car.damage;
            DrawText(TextFormat("GEAR %s   RPM %04.0f",car.gear==0?"R":TextFormat("%d",car.gear),car.engineRpm),
                GetScreenWidth()-275,GetScreenHeight()-34,11,RAYWHITE);
            DrawText(TextFormat("CAR CONDITION  %.0f%%",condition),GetScreenWidth()-275,GetScreenHeight()-18,11,condition<45?RED:GREEN);
        }
        drawMinimap({shown.x,shown.z});
        if(helpOpen){
            DrawRectangle(14,GetScreenHeight()-90,960,72,Fade({5,15,23,255},.88f));
            DrawText("W/S MOVE    A RIGHT    D LEFT    E INTERACT    F DOOR/FLAPS    L LIGHTS    K LOCK    P PROPERTY",26,GetScreenHeight()-80,11,RAYWHITE);
            DrawText(activeVehicle>=0&&vehicles[static_cast<std::size_t>(activeVehicle)].kind==VehicleKind::Plane?
                "PLANE: I ENGINE    G LANDING GEAR    F FLAPS    UP/DOWN PITCH    A/D BANK":
                "O SETTINGS    F2 ACTIVITIES    F3 EMERGENCY    K DISPATCH    1 WEATHER    7 SEASON",
                26,GetScreenHeight()-58,11,LIGHTGRAY);
            DrawText("F5 SAVE GAME    F9 LOAD GAME    SAVE FILE: open_world_save.dat",26,GetScreenHeight()-36,11,SKYBLUE);
        }
        if(saveMessageTimer>0.0f){
            const int width=MeasureText(saveMessage.c_str(),15)+34;
            DrawRectangle(GetScreenWidth()/2-width/2,22,width,34,Fade({5,15,23,255},.94f));
            DrawRectangleLines(GetScreenWidth()/2-width/2,22,width,34,{105,171,181,255});
            DrawText(saveMessage.c_str(),GetScreenWidth()/2-width/2+17,32,15,RAYWHITE);
        }

        if(worldEditorOpen){
            const auto type=static_cast<open_world::WorldObjectType>(selectedEditorType);
            DrawRectangle(18,GetScreenHeight()-176,590,145,Fade({5,14,23,255},.94f));
            DrawRectangleLines(18,GetScreenHeight()-176,590,145,{105,171,181,255});
            DrawText("WORLD EDITOR",34,GetScreenHeight()-158,19,RAYWHITE);
            DrawText(TextFormat("Object: %s",open_world::worldObjectName(type)),34,GetScreenHeight()-127,14,{244,210,130,255});
            DrawText(TextFormat("Scale: %.1f   Rotation: %.0f deg   Objects: %d / %d",
                editorObjectScale,editorObjectYaw*RAD2DEG,static_cast<int>(gEditorObjects.size()),
                static_cast<int>(open_world::kWorldEditorObjectLimit)),
                34,GetScreenHeight()-102,12,LIGHTGRAY);
            DrawText("LEFT/RIGHT TYPE   UP/DOWN SCALE   A/D ROTATE   E PLACE   U REMOVE   K SAVE",
                34,GetScreenHeight()-76,11,SKYBLUE);
            DrawText("F4 CLOSE EDITOR",34,GetScreenHeight()-52,11,RAYWHITE);
        }
        if(editorMessageTimer>0.0f){
            const int width=MeasureText(editorMessage.c_str(),14)+34;
            DrawRectangle(GetScreenWidth()/2-width/2,146,width,32,Fade({5,15,23,255},.93f));
            DrawText(editorMessage.c_str(),GetScreenWidth()/2-width/2+17,155,14,RAYWHITE);
        }
        if(emergencyMenuOpen){
            const auto service=static_cast<open_world::EmergencyService>(selectedEmergencyService);
            const auto station=open_world::emergencyStation(service);
            DrawRectangle(GetScreenWidth()/2-245,GetScreenHeight()/2-145,490,290,Fade({5,14,23,255},.97f));
            DrawRectangleLines(GetScreenWidth()/2-245,GetScreenHeight()/2-145,490,290,{105,171,181,255});
            DrawText("EMERGENCY DISPATCH",GetScreenWidth()/2-215,GetScreenHeight()/2-120,20,RAYWHITE);
            DrawText(open_world::emergencyServiceName(service),GetScreenWidth()/2-215,GetScreenHeight()/2-75,20,{244,210,130,255});
            DrawText(TextFormat("Station: %.0f / %.0f",station.x,station.z),GetScreenWidth()/2-215,GetScreenHeight()/2-38,12,LIGHTGRAY);
            DrawText(TextFormat("Response speed: %.0f m/s",open_world::emergencyVehicleSpeed(service,weather)),
                GetScreenWidth()/2-215,GetScreenHeight()/2-12,12,LIGHTGRAY);
            DrawText("LEFT / RIGHT  choose police, ambulance or fire engine",GetScreenWidth()/2-215,GetScreenHeight()/2+32,12,SKYBLUE);
            DrawText("K  dispatch to your current location",GetScreenWidth()/2-215,GetScreenHeight()/2+61,13,RAYWHITE);
            DrawText("F3  close dispatch",GetScreenWidth()/2-215,GetScreenHeight()/2+97,12,SKYBLUE);
            if(emergency.active&&!emergency.arrived)
                DrawText("A unit is already responding; dispatch another after it arrives.",
                    GetScreenWidth()/2-215,GetScreenHeight()/2+121,10,YELLOW);
        }
        if(emergencyMessageTimer>0.0f){
            const int width=MeasureText(emergencyMessage.c_str(),14)+34;
            DrawRectangle(GetScreenWidth()/2-width/2,102,width,32,Fade({5,15,23,255},.93f));
            DrawText(emergencyMessage.c_str(),GetScreenWidth()/2-width/2+17,111,14,RAYWHITE);
        }
        if(missionMenuOpen){
            const auto& definition=open_world::kMissions[static_cast<std::size_t>(selectedMission)];
            DrawRectangle(GetScreenWidth()/2-250,GetScreenHeight()/2-155,500,310,Fade({5,14,23,255},.97f));
            DrawRectangleLines(GetScreenWidth()/2-250,GetScreenHeight()/2-155,500,310,{105,171,181,255});
            DrawText("ACTIVITIES",GetScreenWidth()/2-218,GetScreenHeight()/2-130,22,RAYWHITE);
            DrawText(TextFormat("%d / %d",selectedMission+1,static_cast<int>(open_world::kMissions.size())),
                GetScreenWidth()/2+170,GetScreenHeight()/2-126,12,SKYBLUE);
            DrawText(definition.title,GetScreenWidth()/2-218,GetScreenHeight()/2-78,20,{244,210,130,255});
            DrawText(definition.description,GetScreenWidth()/2-218,GetScreenHeight()/2-45,13,LIGHTGRAY);
            DrawText(TextFormat("Reward: $%d",definition.reward),GetScreenWidth()/2-218,GetScreenHeight()/2-5,14,GREEN);
            DrawText(TextFormat("Time limit: %.0f seconds",definition.timeLimitSeconds),GetScreenWidth()/2-218,GetScreenHeight()/2+24,13,RAYWHITE);
            DrawText("LEFT / RIGHT  choose activity",GetScreenWidth()/2-218,GetScreenHeight()/2+70,12,SKYBLUE);
            DrawText("K  start activity",GetScreenWidth()/2-218,GetScreenHeight()/2+98,13,RAYWHITE);
            DrawText("F2  close panel",GetScreenWidth()/2-218,GetScreenHeight()/2+127,12,SKYBLUE);
        }
        if(missionMessageTimer>0.0f){
            const int width=MeasureText(missionMessage.c_str(),14)+34;
            DrawRectangle(GetScreenWidth()/2-width/2,64,width,32,Fade({5,15,23,255},.93f));
            DrawText(missionMessage.c_str(),GetScreenWidth()/2-width/2+17,73,14,RAYWHITE);
        }
        if(settingsOpen){
            DrawRectangle(GetScreenWidth()/2-235,GetScreenHeight()/2-165,470,330,Fade({5,14,23,255},.96f));
            DrawRectangleLines(GetScreenWidth()/2-235,GetScreenHeight()/2-165,470,330,{105,171,181,255});
            DrawText("WORLD SETTINGS",GetScreenWidth()/2-205,GetScreenHeight()/2-142,20,RAYWHITE);
            DrawText("LEFT / RIGHT  change time by 15 minutes",GetScreenWidth()/2-205,GetScreenHeight()/2-108,13,SKYBLUE);
            DrawText("1  cycle weather",GetScreenWidth()/2-205,GetScreenHeight()/2-78,13,LIGHTGRAY);
            DrawText("7  cycle season",GetScreenWidth()/2-205,GetScreenHeight()/2-48,13,LIGHTGRAY);
            DrawText("3 / 4  reduce / increase pedestrians",GetScreenWidth()/2-205,GetScreenHeight()/2-18,13,LIGHTGRAY);
            DrawText("5 / 6  reduce / increase traffic",GetScreenWidth()/2-205,GetScreenHeight()/2+12,13,LIGHTGRAY);
            DrawText(TextFormat("%s | Wet %.0f%% | Snow %.0f%%",open_world::seasonName(season),wetness*100,snowCover*100),GetScreenWidth()/2-205,GetScreenHeight()/2+48,12,RAYWHITE);
            DrawText(TextFormat("Time %.2f | %s | Population %.0f%% | Traffic %.0f%%",timeOfDay,weatherName(weather),population*100,trafficDensity*100),GetScreenWidth()/2-205,GetScreenHeight()/2+72,12,RAYWHITE);
            DrawText("Press O to close",GetScreenWidth()/2-205,GetScreenHeight()/2+125,12,SKYBLUE);
        }
        if(businessMenuOpen&&activeBusiness>=0&&activeBusiness<3){
            const auto business=static_cast<open_world::BusinessKind>(activeBusiness);
            const bool isOpen=open_world::businessIsOpen(business,minuteOfDay);
            const char* stock=business==open_world::BusinessKind::GroceryStore?"Groceries x3 ($30)":
                business==open_world::BusinessKind::Cafe?"Meal x1 ($14)":"Repair parts x1 ($35)";
            DrawRectangle(GetScreenWidth()/2-245,GetScreenHeight()/2-155,490,310,Fade({5,14,23,255},.97f));
            DrawRectangleLines(GetScreenWidth()/2-245,GetScreenHeight()/2-155,490,310,{105,171,181,255});
            DrawText(open_world::businessName(business),GetScreenWidth()/2-215,GetScreenHeight()/2-130,22,RAYWHITE);
            DrawText(isOpen?"OPEN NOW":"CLOSED",GetScreenWidth()/2+125,GetScreenHeight()/2-125,12,isOpen?GREEN:RED);
            DrawText(TextFormat("Cash: $%d",economy.money),GetScreenWidth()/2-215,GetScreenHeight()/2-91,15,{184,226,186,255});
            DrawText(TextFormat("Inventory: groceries %d | meals %d | repair parts %d",
                economy.groceries,economy.meals,economy.repairParts),GetScreenWidth()/2-215,GetScreenHeight()/2-65,12,LIGHTGRAY);
            DrawText(TextFormat("Your job: %s",open_world::jobName(economy.job)),GetScreenWidth()/2-215,GetScreenHeight()/2-38,13,SKYBLUE);
            if(economy.hasEmployer)
                DrawText(TextFormat("Employer: %s",open_world::businessName(economy.employer)),GetScreenWidth()/2-215,GetScreenHeight()/2-15,12,LIGHTGRAY);
            DrawText(TextFormat("B  Buy %s",stock),GetScreenWidth()/2-215,GetScreenHeight()/2+22,13,RAYWHITE);
            DrawText("J  Apply for a job / start your next shift",GetScreenWidth()/2-215,GetScreenHeight()/2+50,13,RAYWHITE);
            if(business==open_world::BusinessKind::Garage)
                DrawText("R  Repair your starter car (cost depends on damage)",GetScreenWidth()/2-215,GetScreenHeight()/2+78,12,RAYWHITE);
            if(economy.shiftActive)
                DrawText(TextFormat("SHIFT IN PROGRESS  %.0f / 120 seconds",economy.shiftProgressSeconds),
                    GetScreenWidth()/2-215,GetScreenHeight()/2+104,12,SKYBLUE);
            if(business==open_world::BusinessKind::Garage)
                DrawText("U  Customise your parked car",GetScreenWidth()/2-215,GetScreenHeight()/2+104,12,{244,210,130,255});
            DrawText("E  Close business",GetScreenWidth()/2-215,GetScreenHeight()/2+131,12,SKYBLUE);
            if(businessMessageTimer>0.0f)
                DrawText(businessMessage.c_str(),GetScreenWidth()/2-215,GetScreenHeight()/2+151,11,YELLOW);
        }
        if(weather==Weather::Rain||weather==Weather::Storm){
            const int drops=weather==Weather::Storm?150:90;
            for(int i=0;i<drops;++i){const int x=GetRandomValue(0,GetScreenWidth()),y=GetRandomValue(0,GetScreenHeight());DrawLine(x,y,x-3,y+9,Fade(SKYBLUE,.32f));}
        }else if(weather==Weather::Snow){
            for(int i=0;i<70;++i){const int x=GetRandomValue(0,GetScreenWidth()),y=GetRandomValue(0,GetScreenHeight());DrawCircle(x,y,GetRandomValue(1,3),Fade(WHITE,.72f));}
        }
        EndDrawing();
    }

    saveNow();
    EnableCursor();CloseWindow();return 0;
}
