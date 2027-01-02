-- The game associates file access with the local mod's source path.
-- Event registration needs to happen after reloadLuaFile returns.
if not isServer() or PZTrackerLoaded then return end

local info = getModInfoByID("PZTracker")
local common = info and info:getCommonDir()
if not common then
    print("[PZTracker] Local mod missing")
    return
end
local source = string.gsub(tostring(common), "\\", "/") .. "/media/lua/server/PZTracker.lua"
local start = reloadLuaFile(source)
if type(start) == "function" then
    start()
    PZTrackerLoaded = true
else
    print("[PZTracker] Could not load position writer")
end
