# The authors' guide

This guide is for anyone who writes an almanac in the [Open Football Almanac format](format.md). For each part of the format it says what Football Reborn does with it and what you should know to make an almanac play well. The format document says what is valid; this guide says what each valid value does in the game.

Every example comes from the fixture almanac in [`fixtures/valid`](../fixtures/valid), whose people and clubs are invented.

## How Football Reborn uses an almanac

Each person in an almanac is a legend. The game keeps the legends in a DNA bank, and their clones play: a clone takes his legend's ratings, slightly weakened and shuffled, starts at an age the game chooses, grows, peaks, declines and retires on his own curve, and may become a better or worse player than his legend. A player's profile makes player clones, a coach's profile coach clones and a referee's profile referee clones.

The clubs of the almanac become the clubs of the world. The game shows each club and each person in one of two views, which the player switches at any time:

- **Legends** shows the real names: a club's `name` and colours, a person's known name and look.
- **Clones** shows invented names: a name for each club, and each clone as a first name followed by a three-letter code of his legend and a number, such as `Kofi DSV-1`. Football Reborn reads these names and codes from its own key under `extensions` when an almanac gives them, and invents the rest (see [Sources and extensions](#sources-and-extensions)).

The Almanac screen shows every legend's record as the almanac gives it: names, nationality, careers, national-team caps, honours, awards and prose.

## The manifest

`year` is the Almanac's present. The game reads a legend whose last season ends in that year as still playing, and computes his age in that year. No date may be later than `year`.

`areas` names the almanac's own areas ([below](#areas-of-your-own)).

`name`, `description`, `license` and `authors` describe the almanac to the people who use it. `language` names the language of the prose fields; the game shows the prose as written.

## Ids and saved games

The game numbers the people and the clubs of an almanac in the code point order of their ids, afresh for each commit. A saved game records the almanac's repository and commit, so a career reopens on the almanac it was started with, whatever later commits add, remove or correct.

Ids still never change once an almanac is published. Tools, links between almanacs and any later way of carrying a career to a newer commit follow a person or a club by its id. Fix a typo inside the file and leave the id as it is.

## Ratings and stars

Every rating is an integer from 0 to 255: the 60 sub-attributes, the six categories, a player's stature and a coach's stature. The game shows a rating as stars, from half a star to seven in half-steps:

| Stars | Rating | Stars | Rating |
|---|---|---|---|
| 0.5 | 0–13 | 4 | 128–146 |
| 1 | 14–32 | 4.5 | 147–165 |
| 1.5 | 33–51 | 5 | 166–184 |
| 2 | 52–70 | 5.5 | 185–203 |
| 2.5 | 71–89 | 6 | 204–222 |
| 3 | 90–108 | 6.5 | 223–241 |
| 3.5 | 109–127 | 7 | 242–255 |

A rating describes the legend at his peak, the year of `primeYear`, on one scale across every era: seven stars in a skill means among the best ever at that skill. A rating in the middle of its band and one at its edge show the same stars but give the clone a different value, so use the full range when you know the difference.

## People

### Names

The Legends view and the Almanac show `known`. `given` is the person's first name and `family` his surname; when they are absent the game takes the first word of `known` as the first name and the rest as the surname, and a one-word name stands for both. The Almanac shows `full` under the known name when the two differ.

Every clone, coach clone and referee clone takes the first name of a legend drawn at random, so the first names of your almanac become the first names of its clones. Give `given` when the first word of the known name is not a first name.

### Born and nationality

The game reads the year of `born` for each age it computes: the age at the prime year and at the career's end (below). The Almanac, the news and the clone's card show `nationality`. A club's area depends on the club's country, never on its players' nationality.

### Appearance

Under Legends the game paints each clone with his legend's look: `skinTone`, `hairStyle`, `hairColour`, `beardStyle` and `beardColour` on his figure and his card. Under Clones every figure is grey, with one haircut and no beard. Every field is optional: the game draws an empty value from a seed, so the same career always draws the same look. Give a value only when you know it, from a photograph of the person in his playing years; a beard colour needs a beard.

The game carries `height` but does not use it in play today. A player with no height takes the median height of his role in the almanac. `build` and `features` are kept for other tools.

## Players

### Role, positions and foot

`role` sets the line a clone is drafted for and counted in: a squad needs goalkeepers, defenders, midfielders and forwards in set numbers (below). Football Reborn's own almanac counts wingers and wide attackers as forwards.

`mainPosition` is the slot the clone plays best, at the level Natural. Each row of `otherPositions` gives another slot at a level from 1 to 4. The level multiplies the clone's ability in that slot:

| Level | Word on the card | Factor |
|---|---|---|
| 4 | Natural | 1.00 |
| 3 | Accomplished | 0.96 |
| 2 | Competent | 0.90 |
| 1 | Awkward | 0.75 |

A slot you do not list takes a fallback: 2 on the main position's line, 2 on the adjacent line on the same side, 1 elsewhere, and 1 between goal and any outfield slot. `foot` raises a fallback of 2 into a side slot to 3 when the foot matches the side, and `both` matches either side. List the slots the player truly played, at their level; leave the rest to the fallback.

`LIB`, the libero, may only appear in `otherPositions`. Unlisted, it is one level below the clone's level in the central defensive slot, `CDF`. A player whose `playingStyle` or `careerSummary` calls him a sweeper or a libero plays `LIB` at Natural.

Dario Selvanotte plays `CMF` at Natural, `CAM` at Natural and `CDM` at Competent; his foot is left, so the left midfield slot reads Accomplished.

### Stature

`stature` is how great the player was at his peak, on the same 0–255 scale. The game keeps it hidden and uses it twice:

- **The draw.** The game draws its pool, its academies and the free agents it creates during a career only from players of four stars or more of stature, 128 and up. A player below enters a world only as an ex-player of his club at the start of a career (below).
- **Popularity.** A clone's starting popularity follows his legend's stature: a clone aged 25 or more of a seven-star legend starts near 4.5 stars of popularity, one of a four-star legend near 1.5. Popularity raises a clone's price and wage and lends his club some of his following.

A clone's ability comes from his sub-attributes alone. A stature that disagrees with the sub-attributes gives a clone priced and followed as a star who plays as an ordinary player, or the reverse. Ivo Pellacane's stature of 156 is 4.5 stars.

### The 60 sub-attributes and the six categories

A clone's ability is his 60 sub-attributes. At creation each one takes his legend's value times his fidelity, a single number per clone between 0.80 and 1.00, most often 0.92, and times a small change of up to 6% either way, sub-attribute by sub-attribute. A clone at his peak is therefore on average half a star below his legend, and two clones of one legend differ in shape.

The card shows five categories, technical, physical, mental, tactical and goalkeeping, as stars, and their 50 sub-attributes. The game computes each category it shows from the clone's current sub-attributes. A category you store is the legend's summary for the record; when you leave one out, the game takes the mean of its ten sub-attributes.

The ten intangibles stay hidden and never change with age. They decide how a clone develops: `professionalism` and `ambition` how much he gains from playing, `naturalFitness` and `professionalism` how fast he declines and recovers, `injuryResistance` how often he is injured, `ambition` how much he asks to be paid. A player finds them out only by watching how the clone grows.

The game reads every sub-attribute of every clone, so rate an outfield player's goalkeeping low: Football Reborn's own almanac gives every outfield player half a star in goalkeeping, and no goalkeeper more than three stars in the outfield technical skills.

### Prime year, career end and the clone's life

A clone enters the world at an age the game draws: from 18 to 34 in the starting pool (two in five aged 18–23, two in five 24–29, one in five 30–34), at 14 or 15 in an academy. Each category grows from 55–70% of its value at 16 to its full value on a plateau, then declines each year:

| Category | Plateau | Decline a year after it |
|---|---|---|
| Physical | 23–27 | 3.0% |
| Technical | 25–29 | 2.0% |
| Mental and tactical | 27–32 | 1.2% |
| Goalkeeping | 27–32 | 2.0% |

Two numbers from the legend move that curve:

- **The prime year** moves the plateau. Half the years between the legend's age at `primeYear` and 26, up to two years either way, shift his clone's rise: a legend who peaked at 30 gives a clone who reaches his plateau two years late, one who peaked at 22 a clone who reaches it two years early. Tobiah Quillane, born in 1985 with his prime in 2012, peaked at 27: his clones rise half a year late.
- **The career end** moves the decline and the retirement. The end year of his last career row, a comeback row left out, gives his age at the end; half the years between that age and 35.7 for an outfield player, or 38 for a goalkeeper, up to three years either way, delay or advance both his clone's decline and the age at which he retires. Tobiah Quillane's last row is 2025/26, so he is still playing at 41 in the almanac's year: his clones decline and retire 2.65 years later than most. A player with no career rows takes no shift.

From 30 a clone may retire at each season's end, with a chance by age and role that rises each year and never reaches certainty. When a clone retires, his person waits three seasons before the game can draw him again.

### Prose

The Almanac shows `playingStyle` and `careerSummary` on the legend's page. Football Reborn's own almanac writes each in present-tense prose of up to 280 characters, with no lists or arrows. The words sweeper and libero in either of them give the player the libero slot (above).

### Careers

Each row of `career` is a season at a club. The game uses the rows four ways:

- the Almanac shows them, with their appearances and goals;
- a row at a club of the almanac, with figures or without, makes the player one of that club's ex-players (below);
- the last row that is not a comeback sets the career end (above);
- a coach's ability to develop young players is counted from the players' seasons at his clubs (below).

Give a row for each season you know, in order; a row with no figures still says that he was at the club. Name a club the almanac does not hold with `clubName`: the Almanac shows it, and it counts for the career end, but it makes no ex-player.

`nationalTeam` rows are shown in the Almanac, a spell as its years with the caps and goals of the whole spell.

### Main club and heritage

`mainClub` is the club the player is most linked to, and the only field that counts for the club's heritage (below). Choose the club where his name is remembered, which is usually where he played longest or won most.

### Honours and awards

A team trophy is written once, on its club's or nation's file, and each person who won it points to it from `honours`. The game counts a player's honours by competition into his palmarès, shown on his Almanac page and in the news, which tells what the original of a clone won: Dario Selvanotte's clones carry the Atlantic League of 2003/04 that Sporting Valdenza won with him. `awards` join the palmarès by their name. A player with neither shows that he won nothing; leave both empty only when you know he won nothing.

## Coaches

A person with a coach profile can be drawn as a coach clone. At the start of a career the player chooses any coach of the almanac as his own manager; the four-league world then draws 200 coach clones at random among the rest, aged 35 to 70. The coaches with the most stars take the clubs of the first divisions, the next those of the second divisions, and the 41 left start without a club. A coach who retires is replaced by a new coach clone. A person with both a player and a coach profile, such as Dario Selvanotte, lives either as a player clone or as a coach clone, never both at once. A coach's formations and characteristics act at the clubs the computer runs; at his own club the player decides.

- **`stature`** gives the coach's stars, and the stars decide which clubs he manages. Football Reborn's own almanac puts most coaches between 2.5 and 4.5 stars and keeps seven stars for a handful; Lazlo Tervenko's 175 is five stars.
- **`formation`** is the formation he plays first, and `otherFormations` the others he knows. His team gets a small bonus in a formation he knows. A coach with none takes formations of his era, the median year of his spells.
- **`characteristics`.** `tempo`, `width`, `pressing`, `lineHeight`, `passingStyle` and `mentality`, from 1 to 5, set how his team plays; an absent one reads 3. `mentality` runs from 1, a team that defends deep and sends few men forward, to 5, one that attacks with many. It came with version 1.1 of the format, so an almanac that holds it declares `"formatVersion": "1.1"`; Football Reborn reads it from its version 0.6.3, and earlier versions skip it. `discipline` and `reading`, from −2 to +2, place him around the level his stars give; absent, the game draws them. `developing` makes his side field its clones aged 21 or less more often, and playing makes them grow; `motivating` lifts his whole side at each kick-off. When those two are absent the game measures them from the almanac: developing from the share of young players in his seasons at each club, motivating from the trophies his clubs and nations won while he was there against those of as many seasons before. Store a characteristic only when a source states it.
- **`spells`** feed that measure. A spell at a club or a nation of the almanac counts; a `teamName` spell is shown and counts for nothing else, and a `caretaker` spell is left out.
- **`honours`** won as coach join his record, and a trophy his club won during his spell counts for his motivating.

## Referees

The game makes one referee clone for each person who holds a referee profile and neither a player nor a coach profile. A referee clone is named as a coach clone is, never ages or retires, and referees the matches of the career in turn. Mirela Vantoor is the fixture's referee.

## Clubs

### Names and the two views

Under Legends a club shows `name`, and `shortName` on the scoreboard; a club without a short name takes three letters of its name that no other club holds. Under Clones it shows an invented name and short name, so no club's real name appears there.

### Country and area

A club's `country` places it in one of the world's four areas, and each area makes one league:

| Area | Countries |
|---|---|
| Mare Nostrum | ITA ESP POR AND SMR GIB GRE CYP MLT TUR BUL ROU SRB CRO BIH MNE MKD ALB KVX SVN ISR LBN SYR JOR PLE EGY LBY TUN ALG MAR |
| Oceanus | ENG SCO WAL NIR IRL FRA MON BEL NED LUX |
| Septentrio | GER AUT SUI LIE SWE NOR DEN FIN ISL FRO POL CZE SVK HUN RUS UKR BLR MDA LTU LVA EST GEO ARM AZE KAZ |
| Novus Orbis | every other country |

### Areas of your own

An almanac of one country fills one of these areas and leaves the others to invented clubs. Format 1.2 lets an almanac name 2 to 4 areas of its own in the manifest's `areas`, each with an `id` and the `name` of its league, and each club its `area`:

```json
"areas": [{ "id": "north", "name": "Northern League" }, { "id": "south", "name": "Southern League" }]
```

- Give an `area` to every club that is some player's `mainClub`; the validator refuses an almanac that gives it to some of them only.
- Give each area at least 20 clubs with a heritage of 1 or more, or 43 for a world with second divisions: the 40 that play and the 3 that enter at the end of each season. An almanac with two areas holds the clubs of two leagues.
- The name is shown as you write it, in every language.

A game or a version of it written before the field ignores it and places the clubs by country, so choose each club's `country` with care all the same.

### Clubs kept out of the game

`"playable": false` keeps a club in its people's careers and honours and out of every world. Use it for a club that your players passed through and that does not belong in your leagues. It holds also when the club is some player's main club, and such a club needs no area. A game or a version of it written before the field ignores it, and may draw the club.

### Heritage

A club's heritage is the number of players whose `mainClub` it is. Heritage decides whether and where the club plays, and how big it is:

- only a club with a heritage of 1 or more can be drawn into a world, and the more heritage, the likelier;
- the clubs with the most heritage in a league form its first division;
- a club starts with a popularity of 51 + 15.3 × √heritage, between 26 and 230, and a stadium of 5,500 × √heritage seats, rounded to the hundred.

| Heritage | Starting popularity | Capacity |
|---|---|---|
| 4 | 82 (2.5 stars) | 11,000 |
| 25 | 128 (4 stars) | 27,500 |
| 100 | 204 (6 stars) | 55,000 |

A club with no player whose main club it is never enters a world. Popularity then moves with results, season by season.

### Colours, crest and kits

The game draws a club in two named colours, the nearest of its 14 to `colours.primary` and `colours.secondary`: white, black, grey, red, maroon, orange, yellow, green, sky, blue, navy, purple, pink and brown. With no `colours`, it takes them from the home kit; with one colour only, the second is white, or black on a white club; with none, it draws two. Both views use the real club's colours.

The crest is a shield divided by `partition` with a `charge` on it, drawn in those colours. A club with no crest gets one drawn from its id.

A match dresses each side in the home or the away kit of the kit era that holds the almanac's year, or of the latest era when none does. The kit keeps its exact colours; an absent `trim` takes the shirt's colour, and a pattern needs its second colour. `third` and `description` are kept for other tools. Give the kits a club wore in the almanac's year.

### Trophies

`trophies` lists each competition and season the club won, once; the players and coaches who won it point to it from their honours. The trophies feed the palmarès, the news and a coach's motivating.

## Nations

A file in `nations/` is needed only for a national team that holds trophies a person's honours point to, or that has sources. A national-team trophy works as a club's.

## Sources and extensions

The game reads no source. Sources tell the next author where a fact comes from; a Wikidata QID is held by one person or one club only, so the same person is never in an almanac twice.

Keep your editor's or your tool's own fields under `extensions`, under a key of your own. An application reads only its own key there and documents it on a page of its own; Football Reborn's page, `docs/almanac-extensions.md` in the game's repository, is one example. The built file carries only the members of `extensions` that the manifest's `buildExtensions` names ([format](format.md#extensions)).

## The world and the size of an almanac

### How a career starts

At the start of a career Football Reborn builds its world from the almanac in this order:

1. **The clubs.** Each league draws 40 clubs among its area's clubs with a heritage of 1 or more, weighted by heritage. The 20 with the most heritage form its first division, the other 20 its second.
2. **The ex-players.** Each club takes up to 18 clones, 2 goalkeepers, 6 defenders, 6 midfielders and 4 forwards, of people with a career row at it, one at a time in turns by heritage. These are the only player clones the game makes without regard to stature.
3. **The pool.** The game draws the rest of the players of four stars or more of stature at random, by role, so that the world holds 1.2 players for each place of the squads. Each club's open places among its 18 take clones from the pool.
4. **The draft.** Each club adds 1 goalkeeper, 2 defenders, 2 midfielders and 2 forwards in a draft by role, for 25. The clones left in the pool start as free agents.
5. **The academies.** Each league seeds two cohorts of 80 youngsters aged 14 and 15, drawn by the same rule as the pool. Every season brings 80 more per league, 10 goalkeepers, 26 defenders, 26 midfielders and 18 forwards; a youngster joins his club's squad at 16.
6. **The coaches and the referees**, as above.

### The DNA bank

A person can live as one clone at a time, a player clone and a coach clone counted together, and waits three seasons after his clone retires before the game draws him again. So a world keeps busy, for each of its clubs, about 40 people: the pool's 30, two seasons of academy intake and three seasons of people cooling down. Per club, that is 4.85 goalkeepers, 12.85 defenders, 12.85 midfielders and 9.45 forwards of four stars or more.

Football Reborn plays worlds of 2, 3 or 4 leagues of 20 clubs, each with or without a second division of 20 more. The players of four stars or more each size needs:

| World | Clubs | Goalkeepers | Defenders | Midfielders | Forwards | Players |
|---|---|---|---|---|---|---|
| 2 leagues | 40 | 194 | 514 | 514 | 378 | 1,600 |
| 2 leagues with second divisions | 80 | 388 | 1,028 | 1,028 | 756 | 3,200 |
| 3 leagues | 60 | 291 | 771 | 771 | 567 | 2,400 |
| 3 leagues with second divisions | 120 | 582 | 1,542 | 1,542 | 1,134 | 4,800 |
| 4 leagues | 80 | 388 | 1,028 | 1,028 | 756 | 3,200 |
| 4 leagues with second divisions | 160 | 776 | 2,056 | 2,056 | 1,512 | 6,400 |

`ofa validate` prints this table for your almanac with what it holds and, for each size it does not fill alone, the players and clubs the game would generate. On the fixture almanac it reads:

```
The almanac holds 1 goalkeeper, 2 defenders, 1 midfielder, 2 forwards, 2 coaches, 1 referee and 4 clubs.
4 of its players have a stature of 4 stars or more (128), the ones the game draws: 1 goalkeeper, 1 defender, 1 midfielder, 1 forward.
```

and for two leagues, `no: the game generates 193 goalkeepers, 513 defenders, 513 midfielders, 377 forwards, 36 clubs`. The validator refuses no almanac for its size.

### A small almanac

Football Reborn plays any almanac in any of the six sizes, and fills what a small almanac lacks:

- the player chooses 2, 3 or 4 leagues, with or without second divisions;
- when the almanac holds too few players of a role, the game adds generated players, each copying the profile of a player of Football Reborn's own almanac under an invented name;
- when an area holds too few clubs, the game invents clubs in that area;
- every generated player and club comes from the career's seed, and a save records the almanac, the size and the seed, so the same choices give the same world.

An almanac that fills the size you have in mind plays only its own people. One that fills a part of it plays its people beside generated ones, and its people are still drawn first as ex-players of their clubs.

## Publishing a version

Football Reborn finds almanacs by GitHub's topic `open-football-almanac` and lists one only once it has a published release. It reads the latest published release alone: drafts and pre-releases are skipped, and a player cannot choose an older version.

- **The list** shows the release's name as the almanac's version, or its tag when the release has no name. Under it the game shows the manifest's `description` as it reads at the release's tag, cut to two lines, about 120 characters on a phone; with no description, the repository's description on GitHub. Let the opening sentence say what the almanac holds.
- **The choice.** When a player chooses the almanac, the game asks GitHub for the latest release again, downloads the committed `build/almanac.json` at the commit its tag points to, and records the repository, the commit and the version in the saved game.
- **No release files.** A file attached to a release is never read, because GitHub serves release files in a way a browser cannot download. The built file in the repository is the one the game plays.

To publish a version, rebuild and commit `build/almanac.json` with the change, push, then publish a release on that commit with a tag such as `v1.2`, and a name if you want one shown in the tag's place. A release whose commit lacks a valid built file is refused by the game with its reason.

## Before you publish

- Run `ofa validate` until it passes, and `ofa build`; commit `build/almanac.json` with the change that produced it, and publish each version as a release on that commit.
- Give each player his main club, his career rows at the almanac's clubs, his prime year and his stature, because the draw, the ex-players, heritage and the clone's life all depend on them.
- Give each club its colours, and each person a first name that reads well on a scoreboard.
- Declare in `formatVersion` the version of the newest field you use; `ofa migrate` sets it.
- Read the size report, and count the players of four stars or more of each role against the world you want.
- Once published, never change an id.
