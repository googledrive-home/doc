#pragma once

#include "world_layout.hpp"

#include <algorithm>
#include <cmath>
#include <vector>

namespace open_world {

enum class AnimalSpecies : int { Deer, Fox, Rabbit, Bird, Dog, Cat };
enum class AnimalBehaviour : int { Idle, Roaming, Fleeing, Following, Flying };

struct AnimalAgent {
    int id = 0;
    AnimalSpecies species = AnimalSpecies::Rabbit;
    Point2 position{};
    float heading = 0.0f;
    float speed = 0.0f;
    float height = 0.0f;
    float moveTimer = 0.0f;
    AnimalBehaviour behaviour = AnimalBehaviour::Idle;
    bool companion = false;
};

inline float animalDetectionRadius(AnimalSpecies species) {
    switch (species) {
        case AnimalSpecies::Deer: return 34.0f;
        case AnimalSpecies::Fox: return 24.0f;
        case AnimalSpecies::Rabbit: return 18.0f;
        case AnimalSpecies::Bird: return 13.0f;
        case AnimalSpecies::Dog: return 10.0f;
        case AnimalSpecies::Cat: return 7.0f;
    }
    return 12.0f;
}

inline float animalRoamSpeed(AnimalSpecies species) {
    switch (species) {
        case AnimalSpecies::Deer: return 1.8f;
        case AnimalSpecies::Fox: return 1.5f;
        case AnimalSpecies::Rabbit: return 1.1f;
        case AnimalSpecies::Bird: return 2.8f;
        case AnimalSpecies::Dog: return 1.6f;
        case AnimalSpecies::Cat: return 0.8f;
    }
    return 1.0f;
}

inline std::vector<AnimalAgent> makeStarterAnimalPopulation() {
    std::vector<AnimalAgent> animals;
    int id = 0;
    const auto add = [&](AnimalSpecies species, float x, float z, bool companion = false) mutable {
        AnimalAgent animal;
        animal.id = id++;
        animal.species = species;
        animal.position = {x, z};
        animal.heading = std::fmod(static_cast<float>(animal.id) * 1.618f, 6.2831853f);
        animal.companion = companion;
        animal.height = species == AnimalSpecies::Bird ? 5.0f : 0.0f;
        animal.moveTimer = 0.5f + static_cast<float>(animal.id % 5) * 0.35f;
        animals.push_back(animal);
    };
    for (int i = 0; i < 5; ++i)
        add(AnimalSpecies::Deer, -2050.0f + i * 92.0f, 820.0f + (i % 3) * 115.0f);
    for (int i = 0; i < 4; ++i)
        add(AnimalSpecies::Fox, -1660.0f + i * 85.0f, 430.0f + (i % 2) * 150.0f);
    for (int i = 0; i < 8; ++i)
        add(AnimalSpecies::Rabbit, -1050.0f + (i % 4) * 120.0f, -950.0f + (i / 4) * 150.0f);
    for (int i = 0; i < 6; ++i)
        add(AnimalSpecies::Bird, -1920.0f + i * 110.0f, 1050.0f + (i % 2) * 110.0f);
    add(AnimalSpecies::Dog, -42.0f, 48.0f, true);
    add(AnimalSpecies::Dog, 1190.0f, 1090.0f);
    add(AnimalSpecies::Cat, 1300.0f, 1170.0f);
    add(AnimalSpecies::Cat, 1040.0f, 980.0f);
    return animals;
}

inline bool updateAnimal(AnimalAgent& animal, float dt, Point2 player, bool playerInVehicle) {
    if (!std::isfinite(dt) || dt < 0.0f || dt > 1.0f ||
        !std::isfinite(player.x) || !std::isfinite(player.z) ||
        !std::isfinite(animal.position.x) || !std::isfinite(animal.position.z) ||
        !std::isfinite(animal.heading) || !std::isfinite(animal.height))
        return false;

    const float dx = animal.position.x - player.x;
    const float dz = animal.position.z - player.z;
    const float distance = std::sqrt(dx * dx + dz * dz);
    const float detection = animalDetectionRadius(animal.species) * (playerInVehicle ? 1.45f : 1.0f);

    if (animal.companion && animal.species == AnimalSpecies::Dog) {
        if (distance > 7.0f) {
            animal.behaviour = AnimalBehaviour::Following;
            animal.heading = std::atan2(-dx, -dz);
            animal.speed = 2.6f;
        } else {
            animal.behaviour = AnimalBehaviour::Idle;
            animal.speed = 0.0f;
        }
        animal.height = 0.0f;
    } else if (distance < detection) {
        animal.behaviour = animal.species == AnimalSpecies::Bird
            ? AnimalBehaviour::Flying : AnimalBehaviour::Fleeing;
        animal.heading = std::atan2(dx, dz);
        animal.speed = animal.species == AnimalSpecies::Bird ? 7.0f :
            animal.species == AnimalSpecies::Deer ? 5.5f :
            animal.species == AnimalSpecies::Rabbit ? 4.8f : 3.7f;
        if (animal.species == AnimalSpecies::Bird)
            animal.height = std::min(12.0f, animal.height + dt * 3.0f);
    } else {
        if (animal.moveTimer <= 0.0f) {
            const float turn = std::sin(static_cast<float>(animal.id + 1) * 1.73f +
                                        animal.position.x * 0.001f + animal.position.z * 0.0013f);
            animal.heading += turn * 1.35f;
            animal.moveTimer = 1.8f + std::abs(turn) * 3.8f;
            animal.behaviour = AnimalBehaviour::Roaming;
            animal.speed = animalRoamSpeed(animal.species);
        } else {
            animal.moveTimer = std::max(0.0f, animal.moveTimer - dt);
            if (animal.moveTimer <= 0.0f) {
                animal.behaviour = AnimalBehaviour::Idle;
                animal.speed = 0.0f;
            }
        }
        if (animal.species == AnimalSpecies::Bird) {
            animal.height = std::max(3.5f, animal.height - dt * 0.7f);
            animal.behaviour = AnimalBehaviour::Flying;
        }
    }

    animal.position.x += std::sin(animal.heading) * animal.speed * dt;
    animal.position.z += std::cos(animal.heading) * animal.speed * dt;
    animal.position.x = std::max(-open_world::kWorldHalfExtent + 12.0f,
                                 std::min(open_world::kWorldHalfExtent - 12.0f, animal.position.x));
    animal.position.z = std::max(-open_world::kWorldHalfExtent + 12.0f,
                                 std::min(open_world::kWorldHalfExtent - 12.0f, animal.position.z));
    return true;
}

} // namespace open_world
