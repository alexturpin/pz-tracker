local last, failed = nil, false

local function row(player)
    if not player or not player:isAlive() then return nil end
    local name = string.gsub(tostring(player:getUsername()), "[%c]", " ")
    local heading = ""
    local ok, dir = pcall(function() return tostring(player:getDir()) end)
    if ok then heading = dir end
    return table.concat({name, tostring(player:getX()), tostring(player:getY()),
        tostring(player:getZ()), heading}, "\t")
end

local function publish(now)
    local players = getOnlinePlayers()
    if not players then return end
    local lines = {string.format("%.0f", now)}
    for i = 0, players:size() - 1 do
        local ok, line = pcall(row, players:get(i))
        if ok and line then table.insert(lines, line) end
    end
    -- A final record lets the relay reject a read during truncation.
    table.insert(lines, "END")
    local text = table.concat(lines, "\n")
    local file = getFileWriter("positions.txt", true, false)
    if not file then error("Storage unavailable") end
    local ok = pcall(function() file:write(text) end)
    file:close()
    if not ok then error("Write failed") end
end

local function tick()
    local now = getTimestampMs()
    if last and now >= last and now - last < 2000 then return end
    last = now
    local ok = pcall(publish, now)
    if not ok and not failed then print("[PZTracker] Position write failed") end
    failed = not ok
end

return function()
    Events.OnServerStarted.Add(tick)
    Events.OnTickEvenPaused.Add(tick)
end
