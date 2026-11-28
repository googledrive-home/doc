#pragma once

namespace open_world {

enum class NpcActivity : int {
    Sleeping = 0,
    AtHome = 1,
    CommutingToWork = 2,
    Working = 3,
    LunchBreak = 4,
    Shopping = 5,
    CommutingHome = 6,
    Leisure = 7
};

enum class NpcDestination : int { Home = 0, Workplace = 1, Cafe = 2, Shop = 3 };

struct NpcPlan {
    NpcActivity activity = NpcActivity::AtHome;
    NpcDestination destination = NpcDestination::Home;
    bool visible = false;
    bool walking = false;
};

inline int wrappedMinute(int minuteOfDay, int offsetMinutes = 0) {
    const int total = (minuteOfDay + offsetMinutes) % 1440;
    return total < 0 ? total + 1440 : total;
}

// A repeatable weekday routine. Individual NPCs receive a small deterministic
// offset so the whole population does not change activity on the same frame.
inline NpcPlan planForMinute(int minuteOfDay, int offsetMinutes = 0) {
    const int minute = wrappedMinute(minuteOfDay, offsetMinutes);
    if (minute < 390 || minute >= 1320)
        return {NpcActivity::Sleeping, NpcDestination::Home, false, false};
    if (minute < 450)
        return {NpcActivity::AtHome, NpcDestination::Home, false, false};
    if (minute < 480)
        return {NpcActivity::CommutingToWork, NpcDestination::Workplace, true, true};
    if (minute < 720)
        return {NpcActivity::Working, NpcDestination::Workplace, false, false};
    if (minute < 780)
        return {NpcActivity::LunchBreak, NpcDestination::Cafe, true, true};
    if (minute < 1020)
        return {NpcActivity::Working, NpcDestination::Workplace, false, false};
    if (minute < 1080)
        return {NpcActivity::Shopping, NpcDestination::Shop, true, true};
    if (minute < 1110)
        return {NpcActivity::CommutingHome, NpcDestination::Home, true, true};
    return {NpcActivity::Leisure, NpcDestination::Home, true, false};
}

inline const char* activityName(NpcActivity activity) {
    switch (activity) {
        case NpcActivity::Sleeping: return "Sleeping";
        case NpcActivity::AtHome: return "At home";
        case NpcActivity::CommutingToWork: return "Commuting to work";
        case NpcActivity::Working: return "Working";
        case NpcActivity::LunchBreak: return "Lunch break";
        case NpcActivity::Shopping: return "Shopping";
        case NpcActivity::CommutingHome: return "Commuting home";
        case NpcActivity::Leisure: return "Leisure";
        default: return "Unknown";
    }
}

} // namespace open_world
