sub init()
    m.keyboard = m.top.findNode("keyboard")
    m.grid = m.top.findNode("grid")
    m.status = m.top.findNode("status")
    m.pause = m.top.findNode("pause")
    m.keyboard.observeField("text", "onTyping")
    m.pause.observeField("fire", "runSearch")
    m.grid.observeField("itemSelected", "onSelected")
    m.onGrid = false
end sub

function takeFocus() as void
    if m.onGrid then m.grid.setFocus(true) else m.keyboard.setFocus(true)
end function

' Search once typing pauses
sub onTyping()
    m.pause.control = "stop"
    m.pause.control = "start"
end sub

sub runSearch()
    m.query = m.keyboard.text.trim()
    if m.query.len() < 2 then return
    m.status.text = "Searching..."
    m.task = CreateObject("roSGNode", "ApiTask")
    m.task.job = "search"
    m.task.params = { query: m.query }
    m.task.observeField("result", "onResult")
    m.task.control = "RUN"
end sub

sub onResult(event as object)
    result = event.getData()
    if result.query <> m.query then return ' an older search finishing late
    content = CreateObject("roSGNode", "ContentNode")
    if result.error = "key"
        m.status.text = "TMDB didn't accept the API key."
    else if result.error <> invalid
        m.status.text = result.error
    else
        for each item in result.items
            content.appendChild(titleNode(item))
        end for
        if result.items.count() = 0 then m.status.text = "Nothing found for " + chr(34) + m.query + chr(34) else m.status.text = "Results for " + chr(34) + m.query + chr(34)
    end if
    m.grid.content = content
end sub

sub onSelected()
    node = m.grid.content.getChild(m.grid.itemSelected)
    if node <> invalid then m.top.getScene().callFunc("showDetails", node.item)
end sub

' Only sees keys the keyboard and grid didn't use, which is when the viewer reaches their edge
function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    hasResults = m.grid.content <> invalid and m.grid.content.getChildCount() > 0
    if key = "right" and not m.onGrid and hasResults
        m.onGrid = true
        takeFocus()
        return true
    else if key = "left" and m.onGrid
        m.onGrid = false
        takeFocus()
        return true
    end if
    return false
end function
