#pragma once

#include <algorithm>
#include <cmath>

namespace open_world {

enum class Season : int { Spring = 0, Summer = 1, Autumn = 2, Winter = 3 };
enum class Weather : int { Clear = 0, Cloudy = 1, Rain = 2, Fog = 3, Snow = 4, Storm = 5 };

struct Rgb { unsigned char r, g, b; };
struct SeasonPalette {
    Rgb ground;
    Rgb leaf;
    Rgb leafLight;
    Rgb leafDark;
};

inline const char* seasonName(Season season) {
    switch (season) {
        case Season::Spring: return "SPRING";
        case Season::Summer: return "SUMMER";
        case Season::Autumn: return "AUTUMN";
        case Season::Winter: return "WINTER";
        default: return "UNKNOWN";
    }
}

inline const char* weatherName(Weather weather) {
    switch (weather) {
        case Weather::Cloudy: return "CLOUDY";
        case Weather::Rain: return "RAIN";
        case Weather::Fog: return "FOG";
        case Weather::Snow: return "SNOW";
        case Weather::Storm: return "STORM";
        default: return "CLEAR";
    }
}

inline Season nextSeason(Season season) {
    const int value = static_cast<int>(season);
    return static_cast<Season>((value + 1) % 4);
}

inline Weather nextWeather(Weather weather) {
    const int value = static_cast<int>(weather);
    return static_cast<Weather>((value + 1) % 6);
}

inline SeasonPalette paletteFor(Season season) {
    switch (season) {
        case Season::Spring:
            return {{113, 151, 101}, {83, 139, 83}, {113, 163, 102}, {65, 120, 75}};
        case Season::Autumn:
            return {{137, 132, 82}, {175, 105, 49}, {199, 139, 58}, {128, 75, 41}};
        case Season::Winter:
            return {{145, 153, 145}, {119, 135, 123}, {151, 164, 157}, {94, 111, 103}};
        case Season::Summer:
        default:
            return {{104, 137, 91}, {54, 105, 65}, {64, 119, 72}, {61, 112, 68}};
    }
}

// Values evolve in simulation seconds. dt is deliberately bounded to avoid
// a long pause causing an instant change in the entire environment.
inline bool updateSurfaceConditions(Season season, Weather weather, float dt,
                                    float& wetness, float& snowCover) {
    if (!std::isfinite(dt) || dt < 0.0f || dt > 10.0f ||
        !std::isfinite(wetness) || !std::isfinite(snowCover) ||
        wetness < 0.0f || wetness > 1.0f || snowCover < 0.0f || snowCover > 1.0f)
        return false;

    if (weather == Weather::Rain || weather == Weather::Storm) {
        const float rainRate = weather == Weather::Storm ? 0.055f : 0.032f;
        wetness = std::min(1.0f, wetness + rainRate * dt);
    } else {
        const float dryingRate = season == Season::Winter ? 0.003f : 0.009f;
        wetness = std::max(0.0f, wetness - dryingRate * dt);
    }

    if (weather == Weather::Snow) {
        const float accumulationRate = season == Season::Winter ? 0.012f : 0.002f;
        snowCover = std::min(1.0f, snowCover + accumulationRate * dt);
    } else {
        const float meltRate = season == Season::Winter ? 0.0015f : 0.035f;
        snowCover = std::max(0.0f, snowCover - meltRate * dt);
    }
    return true;
}

inline float roadGrip(Season season, Weather weather, float wetness, float snowCover) {
    if (!std::isfinite(wetness) || !std::isfinite(snowCover)) return 0.45f;
    const float winterPenalty = season == Season::Winter ? 0.04f : 0.0f;
    const float stormPenalty = weather == Weather::Storm ? 0.04f : 0.0f;
    const float grip = 1.0f - wetness * 0.20f - snowCover * 0.46f - winterPenalty - stormPenalty;
    return std::max(0.42f, std::min(1.0f, grip));
}

inline float daylightIntensity(float hour, Season season) {
    if (!std::isfinite(hour)) return 0.1f;
    float dayLength = 12.0f;
    switch (season) {
        case Season::Spring: dayLength = 13.0f; break;
        case Season::Summer: dayLength = 16.0f; break;
        case Season::Autumn: dayLength = 11.0f; break;
        case Season::Winter: dayLength = 8.0f; break;
    }
    constexpr float pi = 3.14159265358979323846f;
    const float sun = std::cos((hour - 12.0f) * pi / dayLength);
    return 0.08f + 0.92f * std::max(0.0f, std::min(1.0f, sun));
}

inline float visibilityFactor(Weather weather) {
    switch (weather) {
        case Weather::Fog: return 0.42f;
        case Weather::Storm: return 0.58f;
        case Weather::Rain: return 0.78f;
        case Weather::Snow: return 0.72f;
        case Weather::Cloudy: return 0.92f;
        default: return 1.0f;
    }
}

} // namespace open_world
