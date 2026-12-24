sub init()
    m.top.backgroundUri = ""
    m.top.backgroundColor = "0x141414FF"
    m.views = m.top.findNode("views")
    if m.global.tmdbKey = "" then askForKey() else startHome()
end sub

sub startHome()
    m.views.removeChildrenIndex(m.views.getChildCount(), 0)
    pushView("HomeView")
end sub

function pushView(name as string) as object
    count = m.views.getChildCount()
    if count > 0 then m.views.getChild(count - 1).visible = false
    view = m.views.createChild(name)
    view.callFunc("takeFocus")
    return view
end function

function showDetails(item as object) as void
    pushView("DetailsView").item = item
end function

function showSearch() as void
    pushView("SearchView")
end function

function onKeyEvent(key as string, press as boolean) as boolean
    count = m.views.getChildCount()
    if not press or key <> "back" or count < 2 then return false
    m.views.removeChildIndex(count - 1)
    view = m.views.getChild(count - 2)
    view.visible = true
    view.callFunc("takeFocus")
    return true
end function

function showMessage(title as string, lines as object) as void
    dialog = CreateObject("roSGNode", "StandardMessageDialog")
    dialog.title = title
    dialog.message = lines
    dialog.buttons = ["OK"]
    dialog.observeField("buttonSelected", "closeDialog")
    m.top.dialog = dialog
end function

sub closeDialog()
    m.top.dialog.close = true
end sub

' Asks for the TMDB key when the package was built without one, or when TMDB refuses it
function askForKey() as void
    dialog = CreateObject("roSGNode", "StandardKeyboardDialog")
    dialog.title = "Enter your TMDB API key"
    message = ["It's the 32-character API key from themoviedb.org, under Settings, then API. The Roku phone app lets you paste it."]
    if m.global.tmdbKey <> "" then message.unshift("TMDB didn't accept the key. Check it and try again.")
    dialog.message = message
    dialog.buttons = ["Save"]
    dialog.observeField("buttonSelected", "saveKey")
    dialog.observeField("wasClosed", "onKeyClosed")
    m.keySaved = false
    m.top.dialog = dialog
end function

sub saveKey()
    key = m.top.dialog.text.trim()
    if key = "" then return
    m.global.tmdbKey = key
    settings = CreateObject("roRegistrySection", "settings")
    settings.Write("tmdbKey", key)
    settings.Flush()
    m.keySaved = true
    m.top.dialog.close = true
    startHome()
end sub

' Nothing works without a key, so pressing Back here leaves the app
sub onKeyClosed()
    if not m.keySaved then m.top.exitApp = true
end sub
