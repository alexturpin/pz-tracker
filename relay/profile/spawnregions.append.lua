-- PZTracker: load from the server profile only. Leave SpawnRegions intact.
if isServer() and not PZTrackerLoaded then
    local ok = pcall(function()
        if serverFileExists("PZTrackerBootstrap.lua") then
            reloadServerLuaFile("PZTrackerBootstrap.lua")
        end
    end)
    if ok and PZTrackerLoaded then
        print("[PZTracker] Server profile writer registered")
    else
        print("[PZTracker] Server profile bootstrap unavailable")
    end
end
