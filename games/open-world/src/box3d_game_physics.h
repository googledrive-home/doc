// SPDX-License-Identifier: MIT
// Game-facing C ABI for the pinned Box3D dependency.
// Positions and dimensions are metres; velocities are metres/second.
#ifndef OPEN_WORLD_BOX3D_GAME_PHYSICS_H
#define OPEN_WORLD_BOX3D_GAME_PHYSICS_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define OW_PHYSICS_BODY_STATE_FLOATS 14
#define OW_PHYSICS_RAY_RESULT_FLOATS 8
uint32_t ow_physics_create_world(float gravity_x, float gravity_y, float gravity_z);
void ow_physics_destroy_world(uint32_t world_handle);
uint32_t ow_physics_create_box_body(uint32_t world_handle,float x,float y,float z,float yaw,float half_x,float half_y,float half_z,float density,float friction,float restitution,int dynamic_body);
uint32_t ow_physics_create_sphere_body(uint32_t world_handle,float x,float y,float z,float radius,float density,float friction,float restitution,int dynamic_body);
int ow_physics_add_sphere_shape(uint32_t world_handle,uint32_t body_handle,float local_x,float local_y,float local_z,float radius,float density,float friction,float restitution);
int ow_physics_set_gear_contact_shape(uint32_t world_handle,uint32_t body_handle,int gear_index,int enabled,
    float local_x,float local_y,float local_z,float radius,float friction,float restitution);
int ow_physics_destroy_body(uint32_t world_handle,uint32_t body_handle);
int ow_physics_apply_force(uint32_t world_handle,uint32_t body_handle,float force_x,float force_y,float force_z);
int ow_physics_apply_torque(uint32_t world_handle,uint32_t body_handle,float torque_x,float torque_y,float torque_z);
int ow_physics_set_body_damping(uint32_t world_handle,uint32_t body_handle,float linear_damping,float angular_damping);
int ow_physics_set_body_velocity(uint32_t world_handle,uint32_t body_handle,float vx,float vy,float vz,float wx,float wy,float wz);
int ow_physics_set_body_transform(uint32_t world_handle,uint32_t body_handle,float x,float y,float z,float qx,float qy,float qz,float qw);
int ow_physics_get_body_state(uint32_t world_handle,uint32_t body_handle,float* output14);
int ow_physics_get_body_state_interpolated(uint32_t world_handle,uint32_t body_handle,float* output14);
int ow_physics_step_world(uint32_t world_handle,float frame_delta_seconds);
int ow_physics_step_body_forces(uint32_t world_handle,uint32_t body_handle,float frame_delta_seconds,
    float force_x,float force_y,float force_z,float torque_x,float torque_y,float torque_z);
int ow_physics_step_car(uint32_t world_handle,uint32_t body_handle,float frame_delta_seconds,float throttle,float steering,float brake,float tyre_grip);
int ow_physics_cast_ray(uint32_t world_handle,float origin_x,float origin_y,float origin_z,float translation_x,float translation_y,float translation_z,float* output8);
int ow_physics_get_contact_counts(uint32_t world_handle,int* output3);
#ifdef __cplusplus
}
#endif
#endif
