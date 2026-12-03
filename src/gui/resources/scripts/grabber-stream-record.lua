local options = require "mp.options"

local opts = {
    complete_file = "",
    record_file = "",
}

options.read_options(opts, "grabber-stream-record")

local completion_signaled = false
local recording_started = false
local recording_failed = false
local eof_reached = false

local function signal_complete()
    if completion_signaled or opts.complete_file == "" then
        return
    end
    completion_signaled = true

    local file, err = io.open(opts.complete_file, "w")
    if not file then
        mp.msg.error("Could not signal recording completion: " .. tostring(err))
        return
    end

    file:write("eof\n")
    file:close()
end

local function start_recording()
    if recording_started or opts.record_file == "" then
        return
    end
    recording_started = true

    local success, err = pcall(mp.command_native_async, {
        "dump-cache",
        "0",
        "no",
        opts.record_file,
    }, function(command_success, _, command_error)
        if not command_success then
            recording_failed = true
            mp.msg.error("Cache recording failed: " .. tostring(command_error))
        end
        if eof_reached then
            signal_complete()
        end
    end)
    if not success then
        recording_failed = true
        mp.msg.error("Could not start cache recording: " .. tostring(err))
    end
end

mp.register_event("playback-restart", function()
    start_recording()
end)

mp.observe_property("eof-reached", "bool", function(_, reached)
    if not reached or eof_reached then
        return
    end
    eof_reached = true
    if recording_started then
        local success, err = pcall(mp.commandv, "dump-cache", "0", "0", "")
        if not success then
            mp.msg.error("Could not stop cache recording: " .. tostring(err))
            recording_failed = true
        end
        if recording_failed then
            signal_complete()
        end
    else
        signal_complete()
    end
end)
