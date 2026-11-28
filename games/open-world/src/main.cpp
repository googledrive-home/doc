#include "world_layout.hpp"

#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"

#include <algorithm>
#include <cmath>
#include <vector>

namespace {
constexpr int kWidth = 1440;
constexpr int kHeight = 900;
constexpr float kPi = 3.14159265f;

enum class VehicleKind { Car, Bicycle, Plane };

struct Vehicle {
    VehicleKind kind;
    Vector3 position;
    float yaw = 0.0f;
    float speed = 0.0f;
    bool usable = true;
    bool traffic = false;
};

struct Walker {
    Vector3 position;
    float phase = 0.0f;
    float direction = 1.0f;
};

Vector3 forward(float yaw) {
    return {std::sin(yaw), 0.0f, std::cos(yaw)};
}

void box(Vector3 p, Vector3 size, Color color, float yaw = 0.0f) {
    rlPushMatrix();
    rlTranslatef(p.x, p.y, p.z);
    rlRotatef(yaw * RAD2DEG, 0.0f, 1.0f, 0.0f);
    DrawCube({0, 0, 0}, size.x, size.y, size.z, color);
    rlPopMatrix();
}

void drawCar(const Vehicle& v, Color paint) {
    box({v.position.x, v.position.y + 0.72f, v.position.z}, {4.2f, 0.9f, 1.95f}, paint, v.yaw);
    box({v.position.x, v.position.y + 1.35f, v.position.z - 0.12f}, {2.2f, 0.7f, 1.55f}, {133, 183, 195, 255}, v.yaw);
    const Vector3 f = forward(v.yaw);
    const Vector3 r{f.z, 0.0f, -f.x};
    for (float side : {-1.0f, 1.0f}) {
        for (float end : {-1.0f, 1.0f}) {
            const Vector3 p = Vector3Add(v.position, Vector3Add(Vector3Scale(f, end * 1.28f), Vector3Scale(r, side * 1.0f)));
            box({p.x, v.position.y + 0.42f, p.z}, {0.28f, 0.76f, 0.44f}, BLACK, v.yaw);
        }
    }
}

void drawBicycle(const Vehicle& v) {
    const Vector3 f = forward(v.yaw);
    const Vector3 rear = Vector3Subtract(v.position, f);
    const Vector3 front = Vector3Add(v.position, f);
    DrawCylinderEx({rear.x - 0.08f, 0.55f, rear.z}, {rear.x + 0.08f, 0.55f, rear.z}, 0.47f, 0.47f, 12, DARKGRAY);
    DrawCylinderEx({front.x - 0.08f, 0.55f, front.z}, {front.x + 0.08f, 0.55f, front.z}, 0.47f, 0.47f, 12, DARKGRAY);
    DrawLine3D({rear.x, 0.55f, rear.z}, {v.position.x, 1.05f, v.position.z}, BLUE);
    DrawLine3D({front.x, 0.55f, front.z}, {v.position.x, 1.05f, v.position.z}, BLUE);
    DrawLine3D({v.position.x, 1.05f, v.position.z}, {rear.x, 0.55f, rear.z}, BLUE);
    DrawCylinder({v.position.x, 1.22f, v.position.z}, 0.1f, 0.1f, 0.15f, 8, MAROON);
}

void drawPlane(const Vehicle& v) {
    box(v.position, {1.3f, 0.9f, 10.0f}, WHITE, v.yaw);
    box({v.position.x, v.position.y + 0.08f, v.position.z + 0.3f}, {16.0f, 0.22f, 1.8f}, SKYBLUE, v.yaw);
    box({v.position.x, v.position.y + 0.12f, v.position.z - 4.1f}, {5.0f, 0.18f, 1.1f}, SKYBLUE, v.yaw);
    box({v.position.x, v.position.y + 0.58f, v.position.z - 1.2f}, {1.1f, 0.72f, 2.0f}, {82, 126, 150, 255}, v.yaw);
}

void drawWorld() {
    DrawPlane({0, -0.08f, 0}, {open_world::kWorldSize, open_world::kWorldSize}, {99, 137, 94, 255});
    const Color asphalt{49, 56, 61, 255};
    const Color centreLine{204, 197, 157, 255};

    for (int i = -4; i <= 4; ++i) {
        const float p = static_cast<float>(i) * 140.0f;
        box({p, 0.0f, 0}, {open_world::kRoadWidth, 0.08f, 1180.0f}, asphalt);
        box({0, 0.0f, p}, {1180.0f, 0.08f, open_world::kRoadWidth}, asphalt);
        for (int d = -5; d <= 5; ++d) {
            const float mark = static_cast<float>(d) * 92.0f;
            box({p, 0.06f, mark}, {0.16f, 0.025f, 7.0f}, centreLine);
            box({mark, 0.06f, p}, {7.0f, 0.025f, 0.16f}, centreLine);
        }
    }

    // Downtown buildings and a ring of smaller homes.
    for (int x = -4; x <= 4; ++x) {
        for (int z = -4; z <= 4; ++z) {
            const float px = static_cast<float>(x) * 78.0f + 34.0f;
            const float pz = static_cast<float>(z) * 78.0f + 34.0f;
            const bool central = std::abs(px) < 190.0f && std::abs(pz) < 190.0f;
            const float h = central ? 18.0f + static_cast<float>((x * x + z * z) % 5) * 5.0f : 6.2f;
            const Color wall = central ? Color{125, 143, 154, 255} : Color{199, 178, 143, 255};
            box({px, h * 0.5f, pz}, central ? Vector3{29, h, 27} : Vector3{23, h, 24}, wall);
            box({px, h + 0.15f, pz}, {central ? 29.0f : 23.0f, 0.3f, central ? 27.0f : 24.0f}, {66, 78, 87, 255});
        }
    }

    // The residential district has short pavements and front gardens.
    for (int i = 0; i < 28; ++i) {
        const float x = 240.0f + static_cast<float>(i % 7) * 48.0f;
        const float z = -260.0f + static_cast<float>(i / 7) * 105.0f;
        box({x, 3.0f, z}, {19, 6, 22}, {194, 177, 144, 255});
        box({x, 6.15f, z}, {20, 0.3f, 23}, {77, 68, 60, 255});
    }

    // Airport runway, taxi lane, terminal and hangar.
    box({650, 0.0f, 650}, {390, 0.06f, 36}, asphalt);
    for (int i = -8; i <= 8; ++i)
        box({650.0f + static_cast<float>(i) * 20.0f, 0.06f, 650}, {10, 0.025f, 0.28f}, WHITE);
    box({580, 0.0f, 690}, {145, 0.06f, 14}, asphalt);
    box({480, 3.0f, 610}, {42, 6, 28}, {156, 174, 180, 255});
    box({810, 5.0f, 650}, {56, 10, 40}, {145, 155, 161, 255});

    // Woodland belt, with a deterministic scatter for repeatable layouts.
    for (int i = 0; i < 210; ++i) {
        const float x = -920.0f + static_cast<float>((i * 37) % 390);
        const float z = 250.0f + static_cast<float>((i * 61) % 660);
        DrawCylinder({x, 1.4f, z}, 0.34f, 0.25f, 2.8f, 7, {105, 77, 52, 255});
        DrawSphere({x, 3.55f, z}, 2.25f + static_cast<float>(i % 4) * 0.25f, {53, 105, 65, 255});
    }

    DrawSphere({-760, 1, -610}, 110, {111, 146, 95, 255});
    DrawSphere({-620, 1, -760}, 145, {106, 139, 90, 255});
    DrawSphere({880, 1, -650}, 120, {116, 149, 98, 255});
}

void drawWalker(const Walker& w) {
    DrawCylinder({w.position.x, 0.92f, w.position.z}, 0.26f, 0.2f, 0.95f, 7, {67, 127, 158, 255});
    DrawSphere({w.position.x, 1.63f, w.position.z}, 0.2f, {221, 185, 151, 255});
    const float step = std::sin(w.phase) * 0.22f;
    DrawLine3D({w.position.x - 0.12f, 0.55f, w.position.z}, {w.position.x - 0.12f + step, 0.05f, w.position.z}, DARKBLUE);
    DrawLine3D({w.position.x + 0.12f, 0.55f, w.position.z}, {w.position.x + 0.12f - step, 0.05f, w.position.z}, DARKBLUE);
}
} // namespace

int main() {
    SetConfigFlags(FLAG_WINDOW_RESIZABLE | FLAG_MSAA_4X_HINT);
    InitWindow(kWidth, kHeight, "Open world | C++ prototype");
    SetTargetFPS(60);
    SetExitKey(KEY_NULL);

    Camera3D camera{};
    camera.position = {0.0f, 7.0f, -14.0f};
    camera.target = {0.0f, 1.0f, 0.0f};
    camera.up = {0.0f, 1.0f, 0.0f};
    camera.fovy = 70.0f;
    camera.projection = CAMERA_PERSPECTIVE;

    Vector3 player{-10.0f, 0.0f, 5.0f};
    float playerYaw = 0.0f;
    float cameraYaw = 0.0f;
    float cameraPitch = 0.25f;
    float walkSpeed = 0.0f;
    int activeVehicle = -1;
    bool captured = false;

    std::vector<Vehicle> vehicles{
        {VehicleKind::Car, {0, 0, 0}, 0.0f, 0.0f, true, false},
        {VehicleKind::Bicycle, {-4, 0, 10}, 0.0f, 0.0f, true, false},
        {VehicleKind::Plane, {650, 1, 650}, 1.5708f, 0.0f, true, false},
    };
    for (int i = 0; i < 8; ++i) {
        vehicles.push_back({VehicleKind::Car, {-420.0f + i * 115.0f, 0, -280.0f}, 1.5708f, 5.0f + (i % 3), false, true});
    }

    std::vector<Walker> walkers;
    for (int i = 0; i < 24; ++i) {
        const float x = -330.0f + static_cast<float>((i * 53) % 660);
        const float z = -310.0f + static_cast<float>((i * 71) % 620);
        walkers.push_back({{x, 0, z}, static_cast<float>(i), (i % 2) ? 1.0f : -1.0f});
    }

    while (!WindowShouldClose()) {
        const float dt = std::min(GetFrameTime(), 0.04f);
        const Vector2 mouse = GetMouseDelta();

        if (IsMouseButtonPressed(MOUSE_BUTTON_RIGHT)) {
            captured = !captured;
            if (captured) DisableCursor(); else EnableCursor();
        }
        if (captured) {
            cameraYaw -= mouse.x * 0.0025f;
            cameraPitch = Clamp(cameraPitch + mouse.y * 0.002f, 0.08f, 0.85f);
        }

        const float throttle = (IsKeyDown(KEY_W) ? 1.0f : 0.0f) - (IsKeyDown(KEY_S) ? 1.0f : 0.0f);
        const float steering = (IsKeyDown(KEY_D) ? 1.0f : 0.0f) - (IsKeyDown(KEY_A) ? 1.0f : 0.0f);

        if (IsKeyPressed(KEY_E)) {
            if (activeVehicle >= 0) {
                const Vehicle& v = vehicles[static_cast<std::size_t>(activeVehicle)];
                const Vector3 f = forward(v.yaw);
                player = Vector3Add(v.position, Vector3{f.z * 2.5f, 0.0f, -f.x * 2.5f});
                activeVehicle = -1;
            } else {
                float nearest = 10.0f;
                for (std::size_t i = 0; i < 3; ++i) {
                    const float d = Vector3Distance(player, vehicles[i].position);
                    if (d < nearest && (vehicles[i].kind != VehicleKind::Plane || vehicles[i].position.y < 3.0f)) {
                        nearest = d;
                        activeVehicle = static_cast<int>(i);
                    }
                }
            }
        }

        if (activeVehicle < 0) {
            const Vector3 f = forward(cameraYaw);
            const Vector3 r{f.z, 0.0f, -f.x};
            Vector3 wish = Vector3Zero();
            if (IsKeyDown(KEY_W)) wish = Vector3Add(wish, f);
            if (IsKeyDown(KEY_S)) wish = Vector3Subtract(wish, f);
            if (IsKeyDown(KEY_D)) wish = Vector3Add(wish, r);
            if (IsKeyDown(KEY_A)) wish = Vector3Subtract(wish, r);
            if (Vector3LengthSqr(wish) > 0.001f) {
                wish = Vector3Normalize(wish);
                const float maximum = IsKeyDown(KEY_LEFT_SHIFT) ? 8.0f : 4.8f;
                walkSpeed = Lerp(walkSpeed, maximum, 7.0f * dt);
                player = Vector3Add(player, Vector3Scale(wish, walkSpeed * dt));
                playerYaw = Lerp(playerYaw, std::atan2(wish.x, wish.z), 10.0f * dt);
            } else {
                walkSpeed = Lerp(walkSpeed, 0.0f, 6.0f * dt);
            }
        } else {
            Vehicle& v = vehicles[static_cast<std::size_t>(activeVehicle)];
            if (v.kind == VehicleKind::Plane) {
                v.speed = Clamp(v.speed + throttle * 9.0f * dt, 0.0f, 70.0f);
                v.yaw += steering * dt * (v.position.y > 3.0f ? 0.5f : 0.22f);
                if (IsKeyDown(KEY_SPACE) && v.speed > 18.0f) v.position.y += 7.0f * dt;
                if (IsKeyDown(KEY_LEFT_CONTROL)) v.position.y -= 7.0f * dt;
                v.position.y = Clamp(v.position.y, 1.0f, 420.0f);
            } else {
                const float accel = v.kind == VehicleKind::Car ? 14.0f : 7.0f;
                const float limit = v.kind == VehicleKind::Car ? 42.0f : 18.0f;
                v.speed = Clamp(v.speed + throttle * accel * dt, -5.0f, limit);
                v.speed *= std::max(0.0f, 1.0f - (std::abs(throttle) < 0.1f ? 0.8f : 0.16f) * dt);
                v.yaw += steering * dt * (0.35f + std::abs(v.speed) * 0.035f) * (v.speed < 0 ? -1.0f : 1.0f);
            }
            const Vector3 f = forward(v.yaw);
            v.position.x += f.x * v.speed * dt;
            v.position.z += f.z * v.speed * dt;
            v.position.x = Clamp(v.position.x, -990.0f, 990.0f);
            v.position.z = Clamp(v.position.z, -990.0f, 990.0f);
            player = v.position;
            playerYaw = v.yaw;
        }

        for (std::size_t i = 3; i < vehicles.size(); ++i) {
            Vehicle& ai = vehicles[i];
            ai.position.x += ai.speed * dt;
            if (ai.position.x > 500.0f) ai.position.x = -500.0f;
        }
        for (Walker& w : walkers) {
            w.position.x += w.direction * dt * 0.8f;
            if (w.position.x > 360.0f || w.position.x < -360.0f) w.direction *= -1.0f;
            w.phase += dt * 5.0f;
        }

        if (activeVehicle >= 0) {
            const Vehicle& v = vehicles[static_cast<std::size_t>(activeVehicle)];
            const Vector3 back = Vector3Scale(forward(cameraYaw), -10.0f);
            camera.position = Vector3Add(v.position, Vector3{back.x, 5.5f + v.position.y * 0.15f, back.z});
            camera.target = Vector3Add(v.position, {0, 1.1f, 0});
        } else {
            const Vector3 back{-std::sin(cameraYaw) * 8.0f, 3.8f + cameraPitch * 3.0f, -std::cos(cameraYaw) * 8.0f};
            camera.position = Vector3Add(player, back);
            camera.target = Vector3Add(player, {0, 1.2f, 0});
        }

        BeginDrawing();
        ClearBackground({151, 190, 210, 255});
        BeginMode3D(camera);
        drawWorld();
        for (const Walker& w : walkers) drawWalker(w);
        for (std::size_t i = 0; i < vehicles.size(); ++i) {
            const Vehicle& v = vehicles[i];
            if (v.kind == VehicleKind::Car) drawCar(v, i == 0 ? Color{43, 153, 183, 255} : RED);
            else if (v.kind == VehicleKind::Bicycle) drawBicycle(v);
            else drawPlane(v);
        }
        if (activeVehicle < 0) {
            DrawCylinder({player.x, 0.95f, player.z}, 0.26f, 0.2f, 1.0f, 8, GREEN);
            DrawSphere({player.x, 1.65f, player.z}, 0.2f, {224, 188, 153, 255});
        }
        EndMode3D();

        const open_world::Zone zone = open_world::zoneAt({player.x, player.z});
        DrawRectangle(16, 16, 330, 112, Fade({5, 15, 26, 255}, 0.9f));
        DrawText("OPEN WORLD", 30, 26, 22, RAYWHITE);
        DrawText(open_world::zoneName(zone), 32, 56, 13, SKYBLUE);
        DrawText(TextFormat("POSITION  %.0f / %.0f", player.x, player.z), 32, 82, 13, LIGHTGRAY);
        const float shownSpeed = activeVehicle >= 0 ? std::abs(vehicles[static_cast<std::size_t>(activeVehicle)].speed) * 3.6f : walkSpeed * 3.6f;
        DrawRectangle(GetScreenWidth() - 188, GetScreenHeight() - 88, 170, 70, Fade({5, 15, 26, 255}, 0.9f));
        DrawText(TextFormat("%03.0f", shownSpeed), GetScreenWidth() - 168, GetScreenHeight() - 76, 34, RAYWHITE);
        DrawText("KM/H", GetScreenWidth() - 62, GetScreenHeight() - 51, 12, SKYBLUE);
        DrawText("WASD move / drive   E enter or exit   Shift sprint   Right mouse look", 18, GetScreenHeight() - 29, 13, RAYWHITE);
        EndDrawing();
    }

    EnableCursor();
    CloseWindow();
    return 0;
}
