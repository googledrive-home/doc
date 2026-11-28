#include "animal_system.hpp"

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
    const auto population=makeStarterAnimalPopulation();
    check(population.size()==27,"starter wildlife and pets should be populated");
    bool foundCompanion=false;
    for(const auto& animal:population)
        if(animal.companion&&animal.species==AnimalSpecies::Dog)foundCompanion=true;
    check(foundCompanion,"starter population should include a dog companion");

    AnimalAgent deer;
    deer.id=3;deer.species=AnimalSpecies::Deer;deer.position={2.0f,0.0f};
    check(updateAnimal(deer,.1f,{0.0f,0.0f},false),"deer should update");
    check(deer.behaviour==AnimalBehaviour::Fleeing&&deer.speed>0.0f,
          "deer should flee a nearby player");

    AnimalAgent bird;
    bird.id=4;bird.species=AnimalSpecies::Bird;bird.position={2.0f,0.0f};bird.height=5.0f;
    check(updateAnimal(bird,.2f,{0.0f,0.0f},false),"bird should update");
    check(bird.behaviour==AnimalBehaviour::Flying&&bird.height>5.0f,
          "bird should gain altitude when startled");

    AnimalAgent dog;
    dog.id=5;dog.species=AnimalSpecies::Dog;dog.position={30.0f,0.0f};dog.companion=true;
    check(updateAnimal(dog,.1f,{0.0f,0.0f},false),"dog companion should update");
    check(dog.behaviour==AnimalBehaviour::Following&&dog.speed>0.0f,
          "companion dog should follow the player");

    AnimalAgent invalid;
    invalid.position={10.0f,20.0f};
    const Point2 before=invalid.position;
    check(!updateAnimal(invalid,-1.0f,{0.0f,0.0f},false),"negative time step should be rejected");
    check(invalid.position.x==before.x&&invalid.position.z==before.z,
          "invalid update must not move the animal");

    if(failures){std::cerr<<failures<<" animal test(s) failed.\n";return 1;}
    std::cout<<"Open world animal tests passed.\n";
    return 0;
}
