sub onContent()
    m.top.findNode("logo").uri = m.top.itemContent.HDPosterUrl
    m.top.findNode("name").text = m.top.itemContent.title
    m.top.findNode("ways").text = m.top.itemContent.description
end sub
