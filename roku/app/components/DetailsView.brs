sub init()
    m.services = m.top.findNode("services")
    m.services.observeField("itemSelected", "onService")
    m.button = m.top.findNode("listButton")
    m.status = m.top.findNode("status")
    m.onServices = false
end sub

function takeFocus() as void
    if m.onServices
        m.button.color = "0x333333FF"
        m.services.setFocus(true)
    else
        m.button.color = "0xE50914FF"
        m.button.setFocus(true)
    end if
end function

sub onItem()
    item = m.top.item
    m.top.findNode("title").text = item.title
    m.top.findNode("meta").text = metaText(item)
    m.top.findNode("poster").uri = imageUrl(item.poster, "w500")
    m.top.findNode("backdrop").uri = imageUrl(item.backdrop, "w1280")
    updateButton()

    m.task = CreateObject("roSGNode", "ApiTask")
    m.task.job = "details"
    m.task.params = { type: item.type, id: item.id }
    m.task.observeField("result", "onResult")
    m.task.control = "RUN"
end sub

sub onResult(event as object)
    result = event.getData()
    if result.error = "key"
        m.status.text = "TMDB didn't accept the API key."
        return
    else if result.error <> invalid
        m.status.text = result.error
        return
    end if

    meta = [metaText(result.item)]
    meta.append(result.facts)
    m.top.findNode("meta").text = meta.join("   |   ")
    m.top.findNode("overview").text = result.item.overview
    if result.cast <> "" then m.top.findNode("cast").text = "Starring " + result.cast

    content = CreateObject("roSGNode", "ContentNode")
    for each service in result.services
        node = content.createChild("ContentNode")
        node.title = service.name
        node.description = service.ways.join(", ")
        node.HDPosterUrl = imageUrl(service.logo, "w92")
        node.addFields({ appId: service.appId })
    end for
    m.services.content = content
    if result.services.count() > 0 then m.status.visible = false else m.status.text = "Not on any US streaming service right now."
end sub

sub updateButton()
    label = "Add to Watchlist"
    if inWatchlist(m.top.item) then label = "Remove from Watchlist"
    m.top.findNode("listLabel").text = label
end sub

sub onService()
    m.service = m.services.content.getChild(m.services.itemSelected)
    if m.service = invalid then return
    if m.service.appId = ""
        explain("blocked")
        return
    end if
    scene = m.top.getScene()
    scene.unobserveField("openAppResult")
    scene.observeField("openAppResult", "onOpened")
    scene.openApp = m.service.appId
end sub

sub onOpened(event as object)
    m.top.getScene().unobserveField("openAppResult")
    explain(event.getData())
end sub

' Shown even when the app is opening: a service can't be told which title to show, and Roku may ignore the request
sub explain(outcome as string)
    name = m.service.title
    find = "Then search " + name + " for " + chr(34) + m.top.item.title + chr(34) + "."
    if outcome = "opening"
        title = "Opening " + name
        lines = ["If nothing happens, press Home and open " + name + " yourself.", find]
    else if outcome = "missing"
        title = name + " isn't installed"
        lines = ["Press Home and add " + name + " to your Roku first.", find]
    else
        title = "Watch on " + name
        lines = ["Press Home and open " + name + ".", find]
    end if
    m.top.getScene().callFunc("showMessage", title, lines)
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if key = "OK" and not m.onServices
        if toggleWatchlist(m.top.item)
            updateButton()
        else
            m.top.getScene().callFunc("showMessage", "Watchlist is full", ["Remove some titles, then try again."])
        end if
        return true
    else if key = "down" and not m.onServices and m.services.content <> invalid and m.services.content.getChildCount() > 0
        m.onServices = true
        takeFocus()
        return true
    else if key = "up" and m.onServices
        m.onServices = false
        takeFocus()
        return true
    end if
    return false
end function
