sub init()
    m.rows = m.top.findNode("rows")
    m.rows.content = CreateObject("roSGNode", "ContentNode")
    m.rows.observeField("rowItemFocused", "onFocused")
    m.rows.observeField("rowItemSelected", "onSelected")
    m.searchButton = m.top.findNode("searchButton")
    m.status = m.top.findNode("status")
    m.hasWatchlist = false
    m.failed = false
    load()
end sub

sub load()
    m.failed = false
    m.status.text = "Loading..."
    m.status.visible = true
    m.task = CreateObject("roSGNode", "ApiTask")
    m.task.job = "home"
    m.task.observeField("result", "onRow")
    m.task.control = "RUN"
end sub

sub onRow(event as object)
    result = event.getData()
    if result.error = "key"
        m.top.getScene().callFunc("askForKey")
        return
    else if result.error <> invalid
        if m.rows.content.getChildCount() > 0 ' only the watchlist is showing
            m.top.getScene().callFunc("showMessage", "Couldn't load the home page", [result.error])
        else
            m.failed = true
            m.status.text = result.error + " Press OK to try again."
        end if
        return
    end if
    m.status.visible = false
    first = m.rows.content.getChildCount() = 0
    m.rows.content.appendChild(rowNode(result.title, result.items))
    if first and m.top.visible and m.top.isInFocusChain() then focusSearch(false)
end sub

function rowNode(title as string, items as object) as object
    row = CreateObject("roSGNode", "ContentNode")
    row.title = title
    for each item in items
        row.appendChild(titleNode(item))
    end for
    return row
end function

' Called when this screen opens, and again when the viewer comes back to it
function takeFocus() as void
    onSearch = m.searchButton.hasFocus()
    refreshWatchlist()
    if not onSearch then focusSearch(m.wasOnSearch = true)
end function

sub refreshWatchlist()
    items = readWatchlist()
    position = m.rows.rowItemFocused
    shift = 0
    if m.hasWatchlist
        m.rows.content.removeChildIndex(0)
        shift = -1
    end if
    m.hasWatchlist = items.count() > 0
    if m.hasWatchlist
        m.rows.content.insertChild(rowNode("My Watchlist", items), 0)
        shift++
        if m.rows.content.getChildCount() > 0 then m.status.visible = false
    end if
    if position <> invalid and position.count() = 2 and m.rows.content.getChildCount() > 0
        row = position[0]
        ' The list may have just appeared, disappeared or lost its last title
        if row > 0 or shift > 0 then row += shift
        if row < 0 then row = 0
        last = m.rows.content.getChild(row).getChildCount() - 1
        column = position[1]
        if column > last then column = last
        m.rows.jumpToRowItem = [row, column]
    end if
end sub

sub focusSearch(on as boolean)
    m.wasOnSearch = on
    if on
        m.searchButton.color = "0xE50914FF"
        m.searchButton.setFocus(true)
    else
        m.searchButton.color = "0x333333FF"
        if m.rows.content.getChildCount() > 0 then m.rows.setFocus(true) else m.top.setFocus(true)
    end if
end sub

function itemAt(position as object) as dynamic
    if position = invalid or position.count() < 2 then return invalid
    row = m.rows.content.getChild(position[0])
    if row = invalid then return invalid
    node = row.getChild(position[1])
    if node = invalid then return invalid
    return node.item
end function

sub onFocused()
    item = itemAt(m.rows.rowItemFocused)
    if item = invalid then return
    m.top.findNode("title").text = item.title
    m.top.findNode("meta").text = metaText(item)
    overview = ""
    if item.overview <> invalid then overview = item.overview
    m.top.findNode("overview").text = overview
    m.top.findNode("backdrop").uri = imageUrl(item.backdrop, "w1280")
end sub

sub onSelected()
    item = itemAt(m.rows.rowItemSelected)
    if item <> invalid then m.top.getScene().callFunc("showDetails", item)
end sub

function onKeyEvent(key as string, press as boolean) as boolean
    if not press then return false
    if key = "OK" and m.searchButton.hasFocus()
        m.top.getScene().callFunc("showSearch")
        return true
    else if key = "OK" and m.failed
        load()
        return true
    else if key = "up" and not m.searchButton.hasFocus()
        focusSearch(true)
        return true
    else if key = "down" and m.searchButton.hasFocus()
        focusSearch(false)
        return true
    end if
    return false
end function
