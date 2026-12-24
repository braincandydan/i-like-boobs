' The homepage rows, based on the website's (src/data/homeLists.ts): same themes, and new picks every day.
sub loadHome()
    m.seen = {}
    m.sent = 0
    m.day = CreateObject("roDateTime").asSeconds() \ 86400

    picks("movie", "Hidden gems you probably missed", { "vote_average.gte": 7, "vote_count.gte": 300, "vote_count.lte": 2000 })
    if m.failure = "key"
        m.top.result = { error: "key" }
        return
    end if
    picks("movie", "Good, and over in under 100 minutes", { "vote_average.gte": 7, "vote_count.gte": 150, "with_runtime.gte": 40, "with_runtime.lte": 99 })
    director()
    ranked("movie", today([
        ["Thrillers, best first", { with_genres: "53", without_genres: "27" }]
        ["Comedies, best first", { with_genres: "35", without_genres: "16" }]
        ["Crime movies, best first", { with_genres: "80" }]
        ["Sci-fi, best first", { with_genres: "878" }]
        ["Mysteries, best first", { with_genres: "9648" }]
        ["Westerns, best first", { with_genres: "37" }]
    ]))
    decadeRow = today([
        ["One good scare from each decade", "27"]
        ["One good laugh from each decade", "35"]
        ["One strange future from each decade", "878"]
        ["One great crime story from each decade", "80"]
    ])
    decades("movie", decadeRow[0], { with_genres: decadeRow[1] })

    notSeries = "10764,10767,10763,10762,10766" ' reality, talk, news, kids, soap
    picks("tv", "Start Friday, finish Sunday", { "vote_average.gte": 7, "vote_count.gte": 50, with_type: "2" })
    ranked("tv", today([
        ["Funny shows, best first", { with_genres: "35", without_genres: notSeries }]
        ["Crime shows, best first", { with_genres: "80", without_genres: notSeries }]
        ["Mystery shows, best first", { with_genres: "9648", without_genres: notSeries }]
    ]))
    decades("tv", "One great show from each decade", { "vote_average.gte": 7, "vote_count.gte": 50, without_genres: notSeries })
    recommendations()

    if m.sent = 0 then m.top.result = { error: m.failure }
end sub

sub sendRow(title as string, items as object)
    if items.count() < 4 then return
    m.sent++
    m.top.result = { title: title, items: items }
end sub

function today(options as object) as object
    return options[m.day mod options.count()]
end function

' The same order all day, a new one tomorrow
function shuffled(items as object, seed as integer) as object
    out = []
    out.append(items)
    state& = seed
    for i = out.count() - 1 to 1 step -1
        state& = (state& * 1103515245& + 12345&) mod 2147483648&
        j = (state& \ 65536&) mod (i + 1)
        swap = out[i]
        out[i] = out[j]
        out[j] = swap
    end for
    return out
end function

function discover(kind as string, filters as object, page = 1 as integer) as object
    params = { with_original_language: "en", sort_by: "vote_count.desc", include_adult: "false", page: page }
    params.append(filters)
    data = tmdb("/discover/" + kind, params)
    if data = invalid then return []
    return usable(data.results)
end function

function usable(results as object) as object
    out = []
    for each raw in results
        if text(raw.poster_path) <> "" and text(raw.backdrop_path) <> "" and text(raw.overview) <> "" and raw.vote_count >= 50 then out.push(raw)
    end for
    return out
end function

' Skips titles already shown in a row above
function take(results as object, kind as string, limit as integer) as object
    out = []
    for each raw in results
        key = kind + raw.id.toStr()
        if out.count() < limit and not m.seen.doesExist(key)
            m.seen[key] = true
            out.push(slim(raw, kind))
        end if
    end for
    return out
end function

sub picks(kind as string, title as string, filters as object)
    results = discover(kind, filters, 1 + m.day mod 4)
    if results.count() = 0 and m.day mod 4 > 0 then results = discover(kind, filters)
    sendRow(title, take(shuffled(results, m.day), kind, 20))
end sub

sub director()
    name = today([
        "Denis Villeneuve", "David Fincher", "Christopher Nolan", "Greta Gerwig", "Stanley Kubrick", "Alfred Hitchcock", "Kathryn Bigelow"
        "John Carpenter", "Guillermo del Toro", "Spike Lee", "Quentin Tarantino", "Steven Spielberg", "Wes Anderson", "Ridley Scott"
    ])
    people = tmdb("/search/person", { query: name })
    if people = invalid then return
    for each person in people.results
        if person.name = name
            credits = tmdb("/person/" + person.id.toStr() + "/movie_credits")
            if credits = invalid then return
            directed = []
            for each credit in credits.crew
                if credit.job = "Director" then directed.push(credit)
            end for
            directed = usable(directed)
            directed.sortBy("vote_count", "r")
            sendRow(name + " directs", take(directed, "movie", 20))
            return
        end if
    end for
end sub

' Ratings from few votes are pulled towards the average, as in weightedRating (src/lib/browseRanking.ts)
sub ranked(kind as string, row as object)
    results = []
    for page = 1 to 3
        results.append(discover(kind, row[1], page))
    end for
    if results.count() = 0 then return
    results.sortBy("vote_count")
    middle = results[results.count() \ 2].vote_count
    total = 0
    for each raw in results
        total += raw.vote_average
    end for
    mean = total / results.count()
    for each raw in results
        raw.score = (raw.vote_count * raw.vote_average + middle * mean) / (raw.vote_count + middle)
    end for
    results.sortBy("score", "r")
    sendRow(row[0], take(results, kind, 20))
end sub

sub decades(kind as string, title as string, filters as object)
    field = "primary_release_date"
    if kind = "tv" then field = "first_air_date"
    start = (CreateObject("roDateTime").getYear() \ 10) * 10
    items = []
    for decade = start to start - 50 step -10
        mix = {}
        mix.append(filters)
        mix[field + ".gte"] = decade.toStr() + "-01-01"
        mix[field + ".lte"] = (decade + 9).toStr() + "-12-31"
        best = discover(kind, mix)
        while best.count() > 10
            best.pop()
        end while
        items.append(take(shuffled(best, m.day + decade), kind, 1))
    end for
    sendRow(title, items)
end sub

' recommendations.json is copied from src/data by roku/package.mjs
sub recommendations()
    list = ParseJson(ReadAsciiFile("pkg:/recommendations.json"))
    if list = invalid then return
    items = []
    for each pick in list
        raw = tmdb("/" + pick.type + "/" + pick.tmdb_id.toStr())
        if raw <> invalid then items.push(slim(raw, pick.type))
    end for
    sendRow("NotFlix Recommendations", items)
end sub
