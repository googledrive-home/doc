#pragma once

#include "water_system.hpp"

#include <algorithm>
#include <cstddef>
#include <cmath>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <locale>
#include <string>
#include <system_error>
#include <vector>

namespace open_world {

enum class WorldObjectType : int { Tree = 0, Bench = 1, StreetLamp = 2, SmallBuilding = 3 };

struct WorldObject {
    WorldObjectType type = WorldObjectType::Tree;
    Point2 position{};
    float yaw = 0.0f;
    float scale = 1.0f;
};

inline constexpr std::size_t kWorldEditorObjectLimit = 512;

inline const char* worldObjectName(WorldObjectType type) {
    switch(type) {
        case WorldObjectType::Tree: return "Tree";
        case WorldObjectType::Bench: return "Park bench";
        case WorldObjectType::StreetLamp: return "Street lamp";
        case WorldObjectType::SmallBuilding: return "Small building";
    }
    return "Unknown";
}

inline float worldObjectFootprint(WorldObjectType type) {
    switch(type) {
        case WorldObjectType::Tree: return 2.3f;
        case WorldObjectType::Bench: return 2.2f;
        case WorldObjectType::StreetLamp: return 1.2f;
        case WorldObjectType::SmallBuilding: return 9.0f;
    }
    return 2.0f;
}

inline bool validWorldObject(const WorldObject& object) {
    const int type=static_cast<int>(object.type);
    return type>=0&&type<=3&&inBounds(object.position)&&
        std::isfinite(object.yaw)&&std::isfinite(object.scale)&&
        object.scale>=0.5f&&object.scale<=2.5f&&
        !isInWater(object.position);
}

inline bool canPlaceWorldObject(WorldObjectType type,Point2 position,float yaw,
                                float scale,const std::vector<WorldObject>& objects) {
    const WorldObject candidate{type,position,yaw,scale};
    if(objects.size()>=kWorldEditorObjectLimit||!validWorldObject(candidate))return false;
    const float candidateRadius=worldObjectFootprint(type)*scale;
    for(const WorldObject& object:objects) {
        const float dx=position.x-object.position.x;
        const float dz=position.z-object.position.z;
        const float minimumDistance=(candidateRadius+worldObjectFootprint(object.type)*object.scale)*0.5f;
        if(dx*dx+dz*dz<minimumDistance*minimumDistance)return false;
    }
    return true;
}

inline bool placeWorldObject(std::vector<WorldObject>& objects,WorldObjectType type,
                             Point2 position,float yaw=0.0f,float scale=1.0f) {
    if(!canPlaceWorldObject(type,position,yaw,scale,objects))return false;
    objects.push_back({type,position,yaw,scale});
    return true;
}

inline bool removeNearestWorldObject(std::vector<WorldObject>& objects,Point2 position,
                                     float maximumDistance=8.0f) {
    if(!std::isfinite(position.x)||!std::isfinite(position.z)||
       !std::isfinite(maximumDistance)||maximumDistance<0.0f)return false;
    std::size_t found=objects.size();
    float best=maximumDistance*maximumDistance;
    for(std::size_t i=0;i<objects.size();++i) {
        const float dx=objects[i].position.x-position.x;
        const float dz=objects[i].position.z-position.z;
        const float distance=dx*dx+dz*dz;
        if(distance<best){best=distance;found=i;}
    }
    if(found==objects.size())return false;
    objects.erase(objects.begin()+static_cast<std::ptrdiff_t>(found));
    return true;
}

inline bool saveWorldEditorLayout(const std::string& path,
                                  const std::vector<WorldObject>& objects,
                                  std::string* error=nullptr) {
    const auto fail=[&](const char* message){
        if(error)*error=message;
        return false;
    };
    if(path.empty()||objects.size()>kWorldEditorObjectLimit)
        return fail("World editor layout path or object count is invalid.");
    std::vector<WorldObject> validated;
    validated.reserve(objects.size());
    for(const WorldObject& object:objects) {
        if(!canPlaceWorldObject(object.type,object.position,object.yaw,object.scale,validated))
            return fail("World editor layout contains an invalid or overlapping object.");
        validated.push_back(object);
    }

    const std::string temporary=path+".tmp";
    std::ofstream out(temporary,std::ios::out|std::ios::trunc);
    out.imbue(std::locale::classic());
    if(!out)return fail("Could not open temporary world editor layout.");
    out.precision(9);
    out<<"OPEN_WORLD_EDITOR 1\n";
    out<<"OBJECTS "<<objects.size()<<'\n';
    for(const WorldObject& object:objects)
        out<<"O "<<static_cast<int>(object.type)<<' '<<object.position.x<<' '
           <<object.position.z<<' '<<object.yaw<<' '<<object.scale<<'\n';
    out<<"END\n";
    out.flush();
    out.close();
    if(!out){std::remove(temporary.c_str());return fail("Could not finish writing world editor layout.");}

    std::error_code ec;
    std::filesystem::rename(temporary,path,ec);
    if(!ec)return true;

    const std::string backup=path+".bak";
    std::error_code existsError;
    const bool hasOriginal=std::filesystem::exists(path,existsError)&&!existsError;
    if(hasOriginal){
        std::error_code cleanup;
        std::filesystem::remove(backup,cleanup);
        ec.clear();
        std::filesystem::rename(path,backup,ec);
        if(ec){std::remove(temporary.c_str());return fail("Could not preserve the previous world editor layout.");}
    }
    ec.clear();
    std::filesystem::rename(temporary,path,ec);
    if(ec){
        if(hasOriginal){
            std::error_code restore;
            std::filesystem::rename(backup,path,restore);
        }
        std::remove(temporary.c_str());
        return fail("Could not replace the previous world editor layout.");
    }
    if(hasOriginal){
        std::error_code cleanup;
        std::filesystem::remove(backup,cleanup);
    }
    return true;
}

inline bool loadWorldEditorLayout(const std::string& path,std::vector<WorldObject>& objects,
                                  std::string* error=nullptr) {
    const auto fail=[&](const char* message){
        if(error)*error=message;
        return false;
    };
    if(path.empty())return fail("World editor layout path is empty.");
    std::error_code sizeError;
    const auto size=std::filesystem::file_size(path,sizeError);
    if(sizeError||size>256u*1024u)return fail("World editor layout is missing or too large.");
    std::ifstream in(path);
    in.imbue(std::locale::classic());
    if(!in)return fail("Could not open world editor layout.");

    std::string tag,magic;
    int version=0;
    std::size_t count=0;
    if(!(in>>magic>>version)||magic!="OPEN_WORLD_EDITOR"||version!=1)
        return fail("World editor layout version is not supported.");
    if(!(in>>tag>>count)||tag!="OBJECTS"||count>kWorldEditorObjectLimit)
        return fail("World editor layout object count is invalid.");

    std::vector<WorldObject> candidate;
    candidate.reserve(count);
    for(std::size_t i=0;i<count;++i) {
        int type=0;
        WorldObject object;
        if(!(in>>tag>>type>>object.position.x>>object.position.z>>object.yaw>>object.scale)||tag!="O"||
           type<0||type>3)
            return fail("World editor layout contains a malformed object.");
        object.type=static_cast<WorldObjectType>(type);
        if(!validWorldObject(object))return fail("World editor layout object is outside valid world bounds.");
        candidate.push_back(object);
    }
    if(!(in>>tag)||tag!="END")return fail("World editor layout is incomplete.");
    std::string trailing;
    if(in>>trailing)return fail("World editor layout contains unexpected trailing data.");
    for(std::size_t i=0;i<candidate.size();++i) {
        std::vector<WorldObject> earlier(candidate.begin(),candidate.begin()+static_cast<std::ptrdiff_t>(i));
        if(!canPlaceWorldObject(candidate[i].type,candidate[i].position,candidate[i].yaw,
                                candidate[i].scale,earlier))
            return fail("World editor layout contains overlapping objects.");
    }
    objects=std::move(candidate);
    return true;
}

} // namespace open_world
