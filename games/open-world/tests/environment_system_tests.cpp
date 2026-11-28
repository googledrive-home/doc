#include "environment_system.hpp"

#include <cmath>
#include <iostream>
#include <string>

namespace {
int failures = 0;
void check(bool condition, const char* message) {
    if (!condition) {
        std::cerr << "FAILED: " << message << '\n';
        ++failures;
    }
}
}

int main() {
    using namespace open_world;

    check(nextSeason(Season::Winter) == Season::Spring, "seasons should cycle across year boundary");
    check(nextWeather(Weather::Storm) == Weather::Clear, "weather cycle should wrap to clear");
    check(std::string(seasonName(Season::Autumn)) == "AUTUMN", "season names should be stable");
    check(std::string(weatherName(Weather::Snow)) == "SNOW", "snow weather should have a label");

    float wetness = 0.0f;
    float snow = 0.0f;
    check(updateSurfaceConditions(Season::Summer, Weather::Rain, 10.0f, wetness, snow),
          "rain update should accept a valid time step");
    check(wetness > 0.0f && wetness <= 1.0f, "rain should make surfaces wet");
    check(updateSurfaceConditions(Season::Winter, Weather::Snow, 10.0f, wetness, snow),
          "snow update should accept a valid time step");
    check(snow > 0.0f, "winter snow should accumulate");
    const float winterGrip = roadGrip(Season::Winter, Weather::Snow, wetness, snow);
    check(winterGrip < 1.0f && winterGrip >= 0.42f, "wet winter roads should reduce grip safely");

    const float winterDay = daylightIntensity(9.0f, Season::Winter);
    const float summerDay = daylightIntensity(9.0f, Season::Summer);
    check(std::isfinite(winterDay) && winterDay >= 0.08f && winterDay <= 1.0f,
          "winter daylight should remain in range");
    check(summerDay > winterDay, "summer should have longer daylight at 9am");
    check(visibilityFactor(Weather::Fog) < visibilityFactor(Weather::Clear),
          "fog should reduce visibility");

    const float oldWetness = wetness;
    const float oldSnow = snow;
    check(!updateSurfaceConditions(Season::Winter, Weather::Snow, -1.0f, wetness, snow),
          "negative time steps should be rejected");
    check(wetness == oldWetness && snow == oldSnow, "rejected environment updates should not mutate state");

    if (failures != 0) {
        std::cerr << failures << " environment test(s) failed.\n";
        return 1;
    }
    std::cout << "Open world environment tests passed.\n";
    return 0;
}
