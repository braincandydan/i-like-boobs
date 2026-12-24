sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)

    config = readConfig()
    screen.getGlobalNode().addFields({
        tmdbKey: config.tmdbKey
        apiBase: config.apiBase
        imageBase: config.imageBase
    })

    scene = screen.CreateScene("MainScene")
    screen.show()
    scene.observeField("openApp", port)
    scene.observeField("exitApp", port)

    while true
        msg = wait(0, port)
        if type(msg) = "roSGScreenEvent"
            if msg.isScreenClosed() then return
        else if type(msg) = "roSGNodeEvent"
            if msg.getField() = "exitApp" then return
            if msg.getField() = "openApp" then scene.openAppResult = openApp(msg.getData())
        end if
    end while
end sub

' config.json is written by roku/package.mjs. Without a key in it, the app asks for one and keeps it.
function readConfig() as object
    config = { tmdbKey: "", apiBase: "https://api.themoviedb.org/3", imageBase: "https://image.tmdb.org/t/p" }
    text = ReadAsciiFile("pkg:/config.json")
    if text <> ""
        saved = ParseJson(text)
        if saved <> invalid then config.append(saved)
    end if
    if config.tmdbKey = "" then config.tmdbKey = CreateObject("roRegistrySection", "settings").Read("tmdbKey")
    return config
end function

' Roku doesn't allow LaunchApp in apps published to its store, and may refuse it here too.
' The details screen tells the viewer how to get there by hand whenever this doesn't work.
function openApp(appId as string) as string
    try
        apps = CreateObject("roAppManager")
        if not apps.IsAppInstalled(appId, "") then return "missing"
        if apps.LaunchApp(appId, "", {}) then return "opening"
    catch e
        print "LaunchApp failed: "; e.message
    end try
    return "blocked"
end function
