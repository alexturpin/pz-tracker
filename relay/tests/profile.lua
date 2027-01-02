-- Run from the repository root with a standalone Lua interpreter.
local hook = "relay/profile/spawnregions.append.lua"
local bootstrap = "PZTrackerBootstrap.lua"
local regions = {{name = "Example", file = "example.lua"}}
function SpawnRegions() return regions end

local server, installed, failReload = false, false, false
local checks, reloads = 0, 0
function isServer() return server end
function serverFileExists(name)
    assert(name == bootstrap)
    checks = checks + 1
    return installed
end
function reloadServerLuaFile(name)
    assert(name == bootstrap)
    reloads = reloads + 1
    if failReload then error("Simulated startup failure") end
    dofile("relay/data/Server/" .. name)
end
function getModInfoByID(id)
    assert(id == "PZTracker")
    return {getCommonDir = function() return "relay/data/mods/PZTracker/common" end}
end
function reloadLuaFile(path) return dofile(path) end

local start, tick, registrations
registrations = 0
Events = {
    OnServerStarted = {Add = function(fn) start = fn; registrations = registrations + 1 end},
    OnTickEvenPaused = {Add = function(fn) tick = fn; registrations = registrations + 1 end},
}
local function loadProfile()
    dofile(hook)
    assert(SpawnRegions() == regions)
end

assert(not loadfile("relay/game/media/lua/server/" .. bootstrap))
loadProfile()
assert(checks == 0 and not PZTrackerLoaded)
server = true
loadProfile()
assert(checks == 1 and reloads == 0 and not PZTrackerLoaded)
installed, failReload = true, true
loadProfile()
assert(reloads == 1 and registrations == 0 and not PZTrackerLoaded)
failReload = false
loadProfile()
loadProfile()
assert(PZTrackerLoaded and reloads == 2 and registrations == 2)

local now, online, snapshot = 10000, true, nil
local player = {
    isAlive = function() return true end,
    getUsername = function() return "Test\tUser" end,
    getX = function() return 1.25 end,
    getY = function() return 2 end,
    getZ = function() return -1 end,
    getDir = function() return "SW" end,
}
function getTimestampMs() return now end
function getOnlinePlayers()
    return {
        size = function() return online and 1 or 0 end,
        get = function() return player end,
    }
end
function getFileWriter(name, create, append)
    assert(name == "positions.txt" and create and not append)
    return {write = function(_, text) snapshot = text end, close = function() end}
end
start()
local first = "10000\nTest User\t1.25\t2\t-1\tSW\nEND"
assert(snapshot == first)
online, now = false, 11999
tick()
assert(snapshot == first)
now = 12000
tick()
assert(snapshot == "12000\nEND")
now = 14000
tick()
assert(snapshot == "14000\nEND")
print("Profile hook and position writer checks passed")
