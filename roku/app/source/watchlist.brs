' The watchlist is kept on this Roku. The website keeps its own in each browser, so the two are separate.
function readWatchlist() as object
    text = CreateObject("roRegistrySection", "watchlist").Read("items")
    if text = "" then return []
    items = ParseJson(text)
    if items = invalid then return []
    return items
end function

function inWatchlist(item as object) as boolean
    for each saved in readWatchlist()
        if saved.id = item.id and saved.type = item.type then return true
    end for
    return false
end function

' Adds or removes a title. Returns false if the Roku couldn't save it (storage is limited to a few hundred titles).
function toggleWatchlist(item as object) as boolean
    items = []
    removed = false
    for each saved in readWatchlist()
        if saved.id = item.id and saved.type = item.type then removed = true else items.push(saved)
    end for
    if not removed
        items.unshift({ id: item.id, type: item.type, title: item.title, year: item.year, rating: item.rating, poster: item.poster, backdrop: item.backdrop })
    end if
    section = CreateObject("roRegistrySection", "watchlist")
    return section.Write("items", FormatJson(items)) and section.Flush()
end function
