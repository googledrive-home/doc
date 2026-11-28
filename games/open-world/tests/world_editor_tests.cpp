#include "world_editor.hpp"

#include <cstdio>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

namespace {
int failures=0;
void check(bool value,const char* message){
    if(!value){std::cerr<<"FAILED: "<<message<<'\n';++failures;}
}
}

int main(){
    using namespace open_world;
    std::vector<WorldObject> objects;
    check(placeWorldObject(objects,WorldObjectType::Tree,{-1200.0f,600.0f}),
          "valid tree should be placeable");
    check(placeWorldObject(objects,WorldObjectType::Bench,{-1185.0f,600.0f}),
          "bench with enough clearance should be placeable");
    check(!placeWorldObject(objects,WorldObjectType::SmallBuilding,{-1200.0f,600.0f}),
          "overlapping building should be rejected");
    check(!placeWorldObject(objects,WorldObjectType::Bench,{2100.0f,-1700.0f}),
          "objects should not be placed in the lake");
    check(!placeWorldObject(objects,WorldObjectType::StreetLamp,{2600.0f,0.0f}),
          "objects outside map bounds should be rejected");
    check(!placeWorldObject(objects,WorldObjectType::Tree,{0.0f,0.0f},0.0f,9.0f),
          "invalid object scale should be rejected");
    check(removeNearestWorldObject(objects,{-1185.0f,600.0f}),
          "nearest object should be removable");
    check(objects.size()==1,"remove should change object count");

    const std::string path="open_world_editor_test.dat";
    std::string error;
    check(saveWorldEditorLayout(path,objects,&error),"valid editor layout should save");
    std::vector<WorldObject> loaded;
    check(loadWorldEditorLayout(path,loaded,&error),"saved editor layout should load");
    check(loaded.size()==1&&loaded[0].type==WorldObjectType::Tree&&
          loaded[0].position.x==-1200.0f&&loaded[0].scale==1.0f,
          "object type position and scale should round-trip");

    {
        std::ofstream corrupt(path,std::ios::trunc);
        corrupt<<"OPEN_WORLD_EDITOR 1\nOBJECTS 1\nO 8 0 0 0 1\nEND\n";
    }
    const std::size_t preserved=loaded.size();
    check(!loadWorldEditorLayout(path,loaded,&error),
          "invalid object types should be rejected");
    check(loaded.size()==preserved,"failed layout load should preserve current objects");

    std::remove(path.c_str());
    std::remove((path+".tmp").c_str());
    std::remove((path+".bak").c_str());
    if(failures){std::cerr<<failures<<" world editor test(s) failed.\n";return 1;}
    std::cout<<"Open world editor tests passed.\n";
    return 0;
}
