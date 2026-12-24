function imageUrl(path as dynamic, size as string) as string
    if path = invalid or path = "" then return ""
    return m.global.imageBase + "/" + size + path
end function

' Turns a title from ApiTask or the watchlist into a list item
function titleNode(item as object) as object
    node = CreateObject("roSGNode", "ContentNode")
    node.title = item.title
    node.HDPosterUrl = imageUrl(item.poster, "w342")
    node.addFields({ item: item })
    return node
end function

function metaText(item as object) as string
    parts = []
    if item.type = "tv" then parts.push("TV show") else parts.push("Movie")
    if item.year <> "" then parts.push(item.year)
    if item.rating > 0 then parts.push("Rated " + oneDecimal(item.rating))
    return parts.join("   |   ")
end function

function oneDecimal(value as dynamic) as string
    tenths = Int(value * 10 + 0.5)
    return (tenths \ 10).toStr() + "." + (tenths mod 10).toStr()
end function
