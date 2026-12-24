sub onContent()
    m.top.findNode("name").text = m.top.itemContent.title
    m.top.findNode("poster").uri = m.top.itemContent.HDPosterUrl
end sub

sub onSize()
    for each id in ["back", "poster"]
        m.top.findNode(id).width = m.top.width
        m.top.findNode(id).height = m.top.height
    end for
    if m.top.width > 24 and m.top.height > 24
        m.top.findNode("name").width = m.top.width - 24
        m.top.findNode("name").height = m.top.height - 24
    end if
end sub
