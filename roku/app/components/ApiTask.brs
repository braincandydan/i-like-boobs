sub init()
    m.top.functionName = "runJob"
end sub

sub runJob()
    if m.top.job = "home"
        loadHome()
    else if m.top.job = "search"
        search(m.top.params.query)
    else if m.top.job = "details"
        details(m.top.params.type, m.top.params.id)
    end if
end sub

' Returns the parsed reply, or invalid. m.failure then says what went wrong.
function tmdb(path as string, params = {} as object) as dynamic
    http = CreateObject("roUrlTransfer")
    port = CreateObject("roMessagePort")
    http.setMessagePort(port)
    http.setCertificatesFile("common:/certs/ca-bundle.crt")
    http.initClientCertificates()
    http.enableEncodings(true)

    url = m.global.apiBase + path + "?api_key=" + http.escape(m.global.tmdbKey)
    for each name in params
        url += "&" + name + "=" + http.escape(params[name].toStr())
    end for
    http.setUrl(url)

    m.failure = "NotFlix couldn't reach TMDB. Check this Roku's internet connection."
    if not http.asyncGetToString() then return invalid
    msg = wait(15000, port)
    if type(msg) <> "roUrlEvent"
        http.asyncCancel()
        return invalid
    end if
    code = msg.getResponseCode()
    if code = 401
        m.failure = "key"
        return invalid
    else if code <> 200
        if code > 0 then m.failure = "TMDB returned an error (" + code.toStr() + ")."
        return invalid
    end if
    return ParseJson(msg.getString())
end function

function text(value as dynamic) as string
    if value = invalid then return ""
    return value
end function

' The parts of a TMDB movie or show that the app uses
function slim(raw as object, kind as string) as object
    title = raw.title
    released = raw.release_date
    if kind = "tv"
        title = raw.name
        released = raw.first_air_date
    end if
    rating = 0
    if raw.vote_average <> invalid then rating = raw.vote_average
    return {
        id: raw.id, type: kind, title: text(title), year: Left(text(released), 4), rating: rating
        poster: text(raw.poster_path), backdrop: text(raw.backdrop_path), overview: text(raw.overview)
    }
end function

sub search(query as string)
    found = tmdb("/search/multi", { query: query, include_adult: "false" })
    if found = invalid
        m.top.result = { error: m.failure, query: query }
        return
    end if
    items = []
    seen = {}
    for each entry in found.results
        ' For a person, show what they're known for
        matches = [entry]
        if entry.media_type = "person" then matches = entry.known_for
        if matches <> invalid
            for each match in matches
                kind = text(match.media_type)
                key = kind + match.id.toStr()
                if (kind = "movie" or kind = "tv") and not seen.doesExist(key)
                    seen[key] = true
                    items.push(slim(match, kind))
                end if
            end for
        end if
    end for
    m.top.result = { items: items, query: query }
end sub

sub details(kind as string, id as integer)
    data = tmdb("/" + kind + "/" + id.toStr(), { append_to_response: "credits,watch/providers" })
    if data = invalid
        m.top.result = { error: m.failure }
        return
    end if

    facts = []
    if kind = "movie"
        if data.runtime <> invalid and data.runtime > 0
            hours = data.runtime \ 60
            length = (data.runtime mod 60).toStr() + "m"
            if hours > 0 then length = hours.toStr() + "h " + length
            facts.push(length)
        end if
    else if data.number_of_seasons <> invalid
        if data.number_of_seasons = 1 then facts.push("1 season") else facts.push(data.number_of_seasons.toStr() + " seasons")
    end if
    genres = names(data.genres, 3)
    if genres <> "" then facts.push(genres)

    cast = ""
    if data.credits <> invalid then cast = names(data.credits.cast, 5)

    m.top.result = { item: slim(data, kind), facts: facts, cast: cast, services: services(data["watch/providers"]) }
end sub

function names(list as dynamic, limit as integer) as string
    found = []
    if list <> invalid
        for each entry in list
            if found.count() < limit then found.push(entry.name)
        end for
    end if
    return found.join(", ")
end function

' Where a title can be watched in the US. One entry per service, with every way to watch it there.
function services(providers as dynamic) as object
    out = []
    if providers = invalid or providers.results = invalid or providers.results["US"] = invalid then return out
    ways = [["flatrate", "Subscription"], ["free", "Free"], ["ads", "Free with ads"], ["rent", "Rent"], ["buy", "Buy"]]
    byName = {}
    for each way in ways
        list = providers.results["US"][way[0]]
        if list <> invalid
            for each provider in list
                known = rokuApp(provider.provider_id)
                name = provider.provider_name
                if known.name <> "" then name = known.name
                if byName[name] = invalid
                    byName[name] = { name: name, appId: known.appId, logo: text(provider.logo_path), ways: [] }
                    out.push(byName[name])
                end if
                entry = byName[name]
                if entry.ways.count() = 0 or entry.ways.peek() <> way[1] then entry.ways.push(way[1])
            end for
        end if
    end for
    return out
end function

' TMDB provider IDs (the same groups as SERVICES in src/lib/searchFilters.ts) and each service's Roku app ID
function rokuApp(providerId as integer) as object
    apps = [
        { name: "Netflix", ids: [8, 1796], appId: "12" }
        { name: "Prime Video", ids: [9, 119], appId: "13" }
        { name: "Disney+", ids: [337], appId: "291097" }
        { name: "HBO Max", ids: [1899, 384], appId: "61322" }
        { name: "Hulu", ids: [15], appId: "2285" }
        { name: "Apple TV", ids: [350], appId: "551012" }
        { name: "Paramount+", ids: [531, 2303, 2616], appId: "31440" }
        { name: "Peacock", ids: [386, 387], appId: "593099" }
    ]
    for each app in apps
        for each id in app.ids
            if id = providerId then return app
        end for
    end for
    return { name: "", appId: "" }
end function
