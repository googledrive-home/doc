#pragma once

#include <algorithm>
#include <array>
#include <cmath>

namespace open_world {

struct CarTuning {
    float massKg = 1420.0f;
    float peakPowerWatts = 95000.0f;
    float wheelbaseMetres = 2.68f;
    float wheelRadiusMetres = 0.32f;
    float maxSteeringRadians = 0.48f;
    float frontalDragArea = 0.68f;
    float rollingResistance = 0.014f;
    float maxBrakeDeceleration = 8.2f;
    float maxForwardSpeed = 52.0f;
    float maxReverseSpeed = 8.0f;
};

struct CarControls {
    float throttle = 0.0f; // -1 reverse, +1 accelerate
    float steering = 0.0f; // -1 left, +1 right
    float brake = 0.0f;   // 0 to 1
};

struct CarDynamicsState {
    float speed = 0.0f;
    float yaw = 0.0f;
    float lateralSpeed = 0.0f;
    float engineRpm = 850.0f;
    float wheelRotation = 0.0f;
    float steeringAngle = 0.0f;
    int gear = 1; // 0 is reverse, 1..6 are forward gears
};

inline float approach(float value, float target, float maximumDelta) {
    if (value < target) return std::min(target, value + maximumDelta);
    return std::max(target, value - maximumDelta);
}

inline bool stepCarDynamics(CarDynamicsState& state, const CarControls& controls,
                            const CarTuning& tuning, float dt, float tyreGrip) {
    static constexpr std::array<float, 6> gearRatios{{3.40f, 2.25f, 1.58f, 1.22f, 1.00f, 0.82f}};
    static constexpr std::array<float, 5> upshiftSpeed{{12.0f,20.0f,29.0f,38.0f,46.0f}};
    static constexpr std::array<float, 5> downshiftSpeed{{9.0f,16.0f,24.0f,33.0f,41.0f}};
    if (!std::isfinite(dt) || dt < 0.0f || dt > 0.1f ||
        !std::isfinite(controls.throttle) || !std::isfinite(controls.steering) ||
        !std::isfinite(controls.brake) || !std::isfinite(tyreGrip) ||
        !std::isfinite(state.speed) || !std::isfinite(state.yaw) ||
        !std::isfinite(state.lateralSpeed) || !std::isfinite(state.engineRpm) ||
        state.gear < 0 || state.gear > 6 ||
        !std::isfinite(tuning.massKg) || !std::isfinite(tuning.peakPowerWatts) ||
        !std::isfinite(tuning.wheelbaseMetres) || !std::isfinite(tuning.wheelRadiusMetres) ||
        !std::isfinite(tuning.maxSteeringRadians) || !std::isfinite(tuning.frontalDragArea) ||
        !std::isfinite(tuning.rollingResistance) || !std::isfinite(tuning.maxBrakeDeceleration) ||
        !std::isfinite(tuning.maxForwardSpeed) || !std::isfinite(tuning.maxReverseSpeed) ||
        tuning.massKg <= 0.0f || tuning.peakPowerWatts <= 0.0f ||
        tuning.wheelbaseMetres <= 0.1f || tuning.wheelRadiusMetres <= 0.05f ||
        tuning.maxSteeringRadians <= 0.0f || tuning.frontalDragArea < 0.0f ||
        tuning.rollingResistance < 0.0f || tuning.maxBrakeDeceleration < 0.0f ||
        tuning.maxForwardSpeed <= 0.0f || tuning.maxReverseSpeed < 0.0f)
        return false;

    const float throttle = std::max(-1.0f, std::min(1.0f, controls.throttle));
    const float steering = std::max(-1.0f, std::min(1.0f, controls.steering));
    const float brake = std::max(0.0f, std::min(1.0f, controls.brake));
    const float grip = std::max(0.35f, std::min(1.0f, tyreGrip));

    if (state.speed < -0.25f) {
        state.gear = 0;
    } else {
        state.gear = std::max(1, std::min(6, state.gear));
        while (state.gear < 6 && state.speed > upshiftSpeed[static_cast<std::size_t>(state.gear-1)])
            ++state.gear;
        while (state.gear > 1 && state.speed < downshiftSpeed[static_cast<std::size_t>(state.gear-2)])
            --state.gear;
    }

    const float absoluteSpeed = std::abs(state.speed);
    const float engineForce = throttle * (1.0f - brake) * tuning.peakPowerWatts /
        (tuning.massKg * std::max(absoluteSpeed, 4.0f));
    const float rollingAcceleration = tuning.rollingResistance * 9.81f;
    constexpr float airDensity = 1.225f;
    const float aerodynamicAcceleration = 0.5f * airDensity * tuning.frontalDragArea *
        state.speed * absoluteSpeed / tuning.massKg;
    const float brakingAcceleration = brake * tuning.maxBrakeDeceleration;
    float acceleration = engineForce - aerodynamicAcceleration -
        (state.speed > 0.1f ? rollingAcceleration : state.speed < -0.1f ? -rollingAcceleration : 0.0f);

    const float previousSpeed = state.speed;
    if (brakingAcceleration > 0.0f && std::abs(state.speed) > 0.001f)
        acceleration -= std::copysign(brakingAcceleration, state.speed);

    state.speed += acceleration * dt;
    if (brake > 0.0f && previousSpeed * state.speed < 0.0f)
        state.speed = 0.0f;
    state.speed = std::max(-tuning.maxReverseSpeed,
                           std::min(tuning.maxForwardSpeed, state.speed));
    if (std::abs(state.speed) < 0.025f && (brake > 0.0f || std::abs(throttle) < 0.01f))
        state.speed = 0.0f;

    state.steeringAngle = steering * tuning.maxSteeringRadians;
    const float gripLimitedYawRate = state.speed / tuning.wheelbaseMetres *
        std::tan(state.steeringAngle) * grip;
    const float maximumYawRate = (grip * 9.81f) / std::max(2.0f, absoluteSpeed);
    const float yawRate = std::max(-maximumYawRate,
                                   std::min(maximumYawRate, gripLimitedYawRate));
    state.yaw += yawRate * dt;

    const float desiredLateralSpeed = steering * absoluteSpeed * (1.0f - grip) * 0.07f;
    state.lateralSpeed = approach(state.lateralSpeed, desiredLateralSpeed, grip * 9.81f * dt);
    state.lateralSpeed *= std::max(0.0f, 1.0f - (1.2f + grip * 2.4f) * dt);

    const float ratio = state.gear == 0 ? 3.1f : gearRatios[static_cast<std::size_t>(state.gear - 1)];
    const float wheelRpm = absoluteSpeed / (2.0f * 3.14159265358979323846f * tuning.wheelRadiusMetres) * 60.0f;
    const float coupledRpm = wheelRpm * ratio * 3.42f;
    state.engineRpm = std::max(850.0f, std::min(6800.0f, coupledRpm + std::abs(throttle) * 240.0f));

    state.wheelRotation += state.speed / tuning.wheelRadiusMetres * dt;
    return true;
}

} // namespace open_world
