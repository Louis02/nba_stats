// The words and phrases the Search tab knows, besides the names of the stats (ALSO_CALLED in graphs.py). How they go
// together is in search_words.js.
//
// Each list is a text with commas, so that a new way to say something only has to be added to it. Numbers can be
// written either way: "three" is "3" and "first" is "1st" everywhere, also in what is typed.

const list = (text) => text.split(",").map((phrase) => phrase.trim());

export const NUMBERS = Object.fromEntries([
  ..."zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ").entries(),
  ..."twenty thirty forty fifty sixty seventy eighty ninety".split(" ").map((word, i) => [20 + 10 * i, word]),
  ...["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"].map((word, i) => [`${i + 1}${["st", "nd", "rd"][i] ?? "th"}`, word]),
].map(([number, word]) => [word, String(number)]));
export const DECADES = { fifties: 1950, sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990 };

export const AGES_IN_TENS = { twenties: 20, thirties: 30, forties: 40 };

export const SHORT_STATS = { p: "points", r: "rebounds", a: "assists", b: "blocks" };  // Right after a number: "25p 5r"

export const AVERAGING = list("average, averages, averaging, averaged, avg, scoring");  // "Averaging 20" is about points.

// --- How much

export const COMPARISONS = {
  ">": list("over, above, more than, greater than, higher than, better than, north of, upwards of, exceeding, bigger than, >"),
  ">=": list("at least, minimum, minimum of, min, a minimum of, no less than, no fewer than, not less than, not under, >="),
  "<": list("under, below, less than, fewer than, lower than, worse than, south of, sub, smaller than, u, <"),
  "<=": list("at most, up to, maximum, maximum of, max, a maximum of, no more than, not more than, not over, no higher than, <="),
  "=": list("exactly, precisely, equal to, ="),
  "~": list("around, about, roughly, approximately, approx, close to, nearly, almost, near, circa, ~"),
};
// The same, but these say which stat they are about.
export const COMPARED = {
  "over the age of": ["age", ">"], "under the age of": ["age", "<"], "above the age of": ["age", ">"], "below the age of": ["age", "<"],
  "older than": ["age", ">"], "younger than": ["age", "<"],
  "taller than": ["height", ">"], "shorter than": ["height", "<"],
  "heavier than": ["weight", ">"], "lighter than": ["weight", "<"],
  "making over": ["salary", ">"], "making more than": ["salary", ">"], "earning over": ["salary", ">"], "earning more than": ["salary", ">"],
  "making under": ["salary", "<"], "making less than": ["salary", "<"], "earning under": ["salary", "<"], "earning less than": ["salary", "<"],
  "drafted after": ["draft_pick", ">"], "picked after": ["draft_pick", ">"], "drafted before": ["draft_pick", "<"], "picked before": ["draft_pick", "<"],
};
// After a number: "20 or more", "30 and over".
export const OR_MORE = list("more, above, over, higher, greater, up, older, taller, bigger, heavier, beyond");
export const OR_LESS = list("less, fewer, under, below, lower, younger, shorter, smaller, lighter");

export const ORDERS = {
  top: list("top, tpo, leading, no 1, number 1"),
  best: list("best, bst, bets, greatest, good, great, elite, excellent, amazing, strong, solid, finest, premier, really good, very good"),
  worst: list("worst, bad, poor, terrible, awful, weak, horrible, poorest, weakest, bottom, really bad, very bad"),
  high: list("most, mots, msot, mst, highest, biggest, largest, max, high, higher, the most, a lot of, lots of, many, tons of"),
  low: list("fewest, lowest, least, smallest, low, lower, the least, few, not many, no, zero, rarely"),
  without: list("dont, doesnt, do not, does not, cant, cannot, can not, never, wont, non, not good at, bad at"),
};
export const SUPERLATIVES = Object.entries({
  "age high": "who is older, whos older, oldest, most senior", "age low": "who is younger, whos younger, youngest",
  "height high": "biggest, who is taller, whos taller, who is bigger, tallest, biggest players, longest", "height low": "who is shorter, whos shorter, shortest, smallest players, smallest",
  "weight high": "who is heavier, whos heavier, heaviest", "weight low": "lightest, skinniest",
  "experience high": "most experienced, longest career, longest careers, most seasons", "experience low": "least experienced, newest",
  "salary high": "who makes more, who earns more, who is paid more, who gets paid more, highest paid, best paid, richest, most expensive, most money, biggest contract, biggest contracts, biggest salary, top paid, highest earning, highest earners, top earners",
  "salary low": "lowest paid, cheapest, least paid, poorest paid, least money, smallest contract, smallest contracts, least expensive, worst paid",
  "free_throw_percent low": "cant shoot free throws, cant make free throws, cant hit free throws, bad at free throws",
  "three_percent low": "cant shoot threes, cant shoot 3s, cant shoot from three, cant shoot from deep, cant shoot, can not shoot, cannot shoot, non shooter, non shooters, bad shooters, bad shooter, bricklayer, bricklayers",
  "turnovers low": "without turnovers, without turning it over, careful, careful with the ball, take care of the ball, takes care of the ball, good with the ball, sure handed",
  "shots_made high": "most fg, most fgs, most shots that go in",
  "free_throws_made high": "most ft, most fts, ft leaders, ft leader",
  "three_percent high": "shoots the best, shoot the best, shoots best, shoot best, best shot, best shots, best shooter, best shooters",
  "game_score high": "best draft pick, best draft picks, highest rated, best rated, top rated, most valuable, best overall, most impressive, most talented, most skilled",
  "free_throw_percent high": "best ft, best fts, never miss free throws, never misses free throws, automatic from the line, automatic at the line",
  "true_shooting low": "inefficient, least accurate",
  "turnovers high": "turnover prone, careless, sloppy, most careless, turnover machine, turnover machines",
  "points_change high": "hot, hottest, heating up, on fire, trending up, most improved lately, surging, hot streak, on a run, hot right now, on a hot streak, on a heater, getting hot, red hot",
  "points_change low": "cold, coldest, cooling off, slumping, in a slump, struggling, ice cold, trending down, cold streak, cooling down, gone cold, going cold, on a cold streak, falling off",
  "points_spread high": "streaky, streakiest, inconsistent, least consistent, most inconsistent, unpredictable, boom or bust",
  "points_high high": "highest scoring game, highest scoring games, biggest scoring game, biggest game, biggest games, best game, best games",
  "minutes high": "busiest, workhorse, workhorses", "games high": "most durable, healthiest, iron man, iron men, ironman",
}).flatMap(([order, words]) => list(words).map((word) => [word, order.split(" ")]));

// What can be made or missed, by the stat that says how often it goes in, and the words that ask for that stat.
export const SHOTS = {
  shot_percent: list("field goal, field goals, fg, fgs, shot, shots, 2 point, 2 pointer, overall shooting, basket"),
  three_percent: list("3, 3s, threes, 3 point, 3 points, 3 pointer, 3 pointers, 3pt, 3pts, 3 ball, deep, long range, long distance, beyond the arc"),
  free_throw_percent: list("free throw, free throws, ft, fts, foul shot, foul shots, foul line, free throw line, charity stripe"),
};
export const ACCURACY_WORDS = list("accuracy, %, percentage, percentages, percent, pct, perc, percentile, shooting, shooting percentage, shooter, shooters, efficiency, success, conversion");

// --- Who

export const POSITIONS = {
  Guard: list("guard, guards, point guard, point guards, shooting guard, shooting guards, pg, pgs, sg, sgs, combo guard, combo guards, lead guard, lead guards, backcourt, 1 guard, 2 guard, 2 guards, ball handler, ball handlers"),
  Forward: list("forward, forwards, small forward, small forwards, power forward, power forwards, sf, sfs, pf, pfs, combo forward, combo forwards"),
  Center: list("center, centers, centre, centres, big, bigs, big man, big men, bigman, bigmen, 5s, true center, true centers, pivot, pivots, post player, post players"),
};

// What people call a team besides its city and name, by the abbreviation it has now.
export const TEAM_NICKNAMES = {
  ATL: "atl", BOS: "celts, cs, bean town, beantown", BKN: "bk, bkn, brooklyn", CHA: "buzz city, charlotte", CHI: "chi town, chitown, da bulls",
  CLE: "cavs, cle, the land", DAL: "mavs, dal", DEN: "nugs, mile high", DET: "motor city, motown", GSW: "dubs, warriors, gs, golden state, bay area", HOU: "rox, h town",
  IND: "indy, cers", LAC: "clips, la clippers, lob city", LAL: "la lakers, lakeshow, lake show, l a lakers", MEM: "grizz, grizzlies, grind city, griz", MIA: "heat culture", MIL: "bucks, cream city",
  MIN: "wolves, t wolves, twolves, timberpups, minny, sota", NOP: "pels, nola", NYK: "knickerbockers, ny, new york, nyc", OKC: "okc, okc thunder, oklahoma", ORL: "orlando", PHI: "sixers, philly, 76ers, 7 6ers",
  PHX: "phx, the valley", POR: "blazers, trailblazers, rip city", SAC: "sactown, beam team, sacto", SAS: "san antonio", TOR: "raps, the north, 6ix", UTA: "utah", WAS: "wiz, dc",
};
// How NBA.com wrote a team in earlier seasons, also when it had another name or city.
export const TEAM_WAS = {
  ATL: "STL, MIH", BKN: "NJN, NYN", CHA: "CHH", DET: "FTW", GSW: "SFW, PHW, GOS", HOU: "SDR", LAC: "SDC, BUF", LAL: "MNL", MEM: "VAN",
  NOP: "NOH, NOK", OKC: "SEA", PHI: "PHL, SYR", SAC: "KCK, CIN, ROC", SAS: "SAN", UTA: "UTH, NOJ", WAS: "BLT, CAP, CHZ, CHP",
};
// Teams that can be asked for by a name they no longer have, and the years in which their first and last season as that began.
export const FORMER_TEAMS = {
  "Seattle SuperSonics": ["SEA", "seattle supersonics, supersonics, super sonics, sonics, seattle", 1967, 2007],
  "New Jersey Nets": ["NJN, NYN", "new jersey nets, new jersey, nj nets", 1977, 2011],
  "Vancouver Grizzlies": ["VAN", "vancouver grizzlies, vancouver", 1995, 2000],
  "Washington Bullets": ["BLT, CAP, WAS", "washington bullets, bullets, baltimore bullets", 1963, 1996],
  "Buffalo Braves": ["BUF", "buffalo braves, buffalo, braves", 1970, 1977],
  "Kansas City Kings": ["KCK", "kansas city kings, kansas city", 1972, 1984],
  "Cincinnati Royals": ["CIN", "cincinnati royals, royals", 1957, 1971],
  "San Diego Clippers": ["SDC", "san diego clippers, san diego", 1978, 1983],
  "Minneapolis Lakers": ["MNL", "minneapolis lakers, minneapolis", 1948, 1959],
  "Syracuse Nationals": ["SYR", "syracuse nationals, syracuse nats", 1949, 1962],
  "St. Louis Hawks": ["STL", "st louis hawks, saint louis hawks", 1955, 1967],
  "New Orleans Jazz": ["NOJ", "new orleans jazz", 1974, 1978],
  "New Orleans Hornets": ["NOH, NOK", "new orleans hornets", 2002, 2012],
  "Charlotte Bobcats": ["CHA", "charlotte bobcats, bobcats", 2004, 2013],
};
export const TEAM_PLACES = {
  "Los Angeles teams": ["LAL, LAC", "los angeles, la, la teams, los angeles teams"],
  "New York teams": ["NYK, BKN", "new york teams, nyc teams"],
  "Texas teams": ["DAL, HOU, SAS", "texas teams, teams in texas, texas triangle"],
  "Florida teams": ["MIA, ORL", "florida teams, teams in florida"],
  "California teams": ["LAL, LAC, GSW, SAC", "california teams, teams in california"],
};
export const TEAM_GROUPS = {
  "Eastern Conference": list("eastern conference, east, eastern, the east, out east, eastern teams"),
  "Western Conference": list("western conference, west, western, the west, out west, western teams"),
  ...Object.fromEntries(["Atlantic", "Central", "Southeast", "Northwest", "Pacific", "Southwest"].map((name) =>
    [`${name} Division`, [name, `${name} division`]])),
};

// Only what someone's own name doesn't have in it. A last name alone goes to the best known who has it.
export const PLAYER_NICKNAMES = {
  "LeBron James": "king james, lbj, bron, bron bron, the king, the chosen one, lebron", "Kevin Durant": "kd, slim reaper, easy money sniper, durantula", "Stephen Curry": "steph, steph curry, chef curry, the chef, baby faced assassin",
  "Giannis Antetokounmpo": "greek freak, the greek freak, giannis", "Nikola Jokić": "joker, the joker, big honey, jokic", "Luka Dončić": "luka magic, the don, luka doncic, luka", "Joel Embiid": "the process, jojo embiid",
  "Shai Gilgeous-Alexander": "sga, shai", "James Harden": "the beard, harden", "Kawhi Leonard": "the klaw, the claw, klaw, kawhi", "Paul George": "pg13, playoff p, pg 13", "Anthony Davis": "the brow, ad",
  "Victor Wembanyama": "wemby, the alien, wemb", "Anthony Edwards": "ant man, antman, ant", "Damian Lillard": "dame, dame time, dame dolla", "Donovan Mitchell": "spida, spida mitchell",
  "Jayson Tatum": "jt, the deuce", "Karl-Anthony Towns": "kat, big kat", "Chris Paul": "cp3, point god, the point god", "Kyrie Irving": "uncle drew, kyrie", "Jimmy Butler III": "jimmy buckets, jimmy butler", "Russell Westbrook": "russ, brodie, the brodie, mr triple double",
  "Trae Young": "ice trae, trae", "Ja Morant": "ja", "Tyrese Haliburton": "hali", "Jaren Jackson Jr.": "jjj, triple j", "De'Aaron Fox": "swipa", "Jalen Williams": "jdub, j dub", "Fred VanVleet": "fvv, steady freddie", "Kristaps Porziņģis": "the unicorn, kp, zinger",
  "Jalen Brunson": "captain clutch", "Austin Reaves": "hillbilly kobe", "Klay Thompson": "klay, game 6 klay", "Draymond Green": "draymond, dray", "Zion Williamson": "zion", "LaMelo Ball": "lamelo, melo ball", "Chet Holmgren": "chet", "Cade Cunningham": "cade", "Cooper Flagg": "flagg",
  "Michael Jordan": "mj, jordan, air jordan, his airness", "Kobe Bryant": "kobe, black mamba, the black mamba, mamba, kb24", "Shaquille O'Neal": "shaq, diesel, the diesel, shaq diesel, superman shaq", "Magic Johnson": "earvin johnson, showtime magic", "Larry Bird": "bird, larry legend",
  "Allen Iverson": "ai, the answer, iverson", "Tim Duncan": "timmy, the big fundamental, big fundamental, duncan", "Dirk Nowitzki": "dirk, the big german, tall baller from the g", "Kevin Garnett": "kg, the big ticket, big ticket, garnett", "Dwyane Wade": "dwade, d wade, flash, wade",
  "Carmelo Anthony": "melo, carmelo", "World Free": "world b free, world b", "Vince Carter": "vinsanity, half man half amazing, air canada", "Tracy McGrady": "tmac, t mac", "Ray Allen": "jesus shuttlesworth", "Paul Pierce": "the truth", "Gary Payton": "the glove", "Karl Malone": "the mailman, mailman", "John Stockton": "stockton",
  "David Robinson": "the admiral, admiral", "Hakeem Olajuwon": "hakeem, the dream, akeem olajuwon", "Charles Barkley": "sir charles, chuck, the round mound of rebound, barkley", "Scottie Pippen": "pip, pippen", "Dennis Rodman": "the worm, rodman", "Clyde Drexler": "clyde the glide, the glide", "Dominique Wilkins": "nique, the human highlight film, human highlight reel",
  "Julius Erving": "dr j, doctor j", "Wilt Chamberlain": "wilt, wilt the stilt, the big dipper", "Kareem Abdul-Jabbar": "kareem, lew alcindor", "Oscar Robertson": "the big o, big o", "Jerry West": "the logo, mr clutch", "George Gervin": "iceman, the iceman", "Pete Maravich": "pistol pete, pistol", "Isiah Thomas": "zeke",
  "Anfernee Hardaway": "penny, penny hardaway", "Shawn Kemp": "reign man, reignman", "Shawn Marion": "the matrix", "Jason Williams": "white chocolate", "Chris Andersen": "birdman", "Gilbert Arenas": "agent 0", "Stephon Marbury": "starbury", "Nick Young": "swaggy p", "Glen Davis": "big baby", "DeMarcus Cousins": "boogie", "Steve Nash": "nash",
  "Vinnie Johnson": "the microwave", "Robert Parish": "the chief", "Yao Ming": "yao", "Manu Ginobili": "manu", "Dwight Howard": "superman, dwight", "Derrick Rose": "d rose, drose", "Reggie Miller": "reggie miller time, knick killer", "Walt Frazier": "clyde frazier",
};

const COUNTRY_WORDS = {
  USA: "american, americans, united states, us born, the us, america", France: "french, frenchmen, frenchman", Canada: "canadian, canadians", Australia: "australian, australians, aussie, aussies", Nigeria: "nigerian, nigerians", Germany: "german, germans",
  Spain: "spanish, spaniard, spaniards", Serbia: "serbian, serbians, serb, serbs", "United Kingdom": "british, uk, england, english, great britain, brits", Israel: "israeli, israelis", "Bosnia and Herzegovina": "bosnian, bosnians, bosnia", Switzerland: "swiss",
  Senegal: "senegalese", Cameroon: "cameroonian, cameroonians", Netherlands: "dutch, holland, the netherlands", Bahamas: "bahamian, the bahamas", Georgia: "georgian, georgians", Belgium: "belgian, belgians", Russia: "russian, russians", Italy: "italian, italians", Japan: "japanese",
  Croatia: "croatian, croatians, croat", "Dominican Republic": "dominican, dominicans", Lithuania: "lithuanian, lithuanians", DRC: "congolese, congo, democratic republic of the congo", "South Sudan": "south sudanese, sudanese, sudan", "New Zealand": "new zealander, new zealanders, kiwi, kiwis", Greece: "greek, greeks",
  Guinea: "guinean", Slovenia: "slovenian, slovenians, slovene", Uganda: "ugandan", "Czech Republic": "czech, czechia", Sweden: "swedish, swede, swedes", Mexico: "mexican, mexicans", Finland: "finnish, finn, finns", Ukraine: "ukrainian, ukrainians", Nicaragua: "nicaraguan", Austria: "austrian, austrians", Latvia: "latvian, latvians",
  Portugal: "portuguese", Jamaica: "jamaican, jamaicans", Brazil: "brazilian, brazilians", Turkey: "turkish, turk, turks, turkiye", Estonia: "estonian", Montenegro: "montenegrin", China: "chinese", Poland: "polish", Argentina: "argentine, argentinian, argentinians", Mali: "malian", Angola: "angolan", "Puerto Rico": "puerto rican, puerto ricans", Egypt: "egyptian", Haiti: "haitian", "Cabo Verde": "cape verdean, cape verde", Philippines: "filipino, filipinos", "South Korea": "korean, korea", Colombia: "colombian", Venezuela: "venezuelan", Panama: "panamanian", Ghana: "ghanaian", Gabon: "gabonese", Hungary: "hungarian", Romania: "romanian", Denmark: "danish", Norway: "norwegian", Iceland: "icelandic", Ireland: "irish", Bulgaria: "bulgarian", "North Macedonia": "macedonian",
};
const COLLEGE_WORDS = {
  "North Carolina": "unc, tar heels, tar heel, carolina", Connecticut: "uconn, huskies", "Southern California": "usc, trojans", "Louisiana State": "lsu", "Brigham Young": "byu", Kentucky: "uk wildcats, kentucky wildcats, big blue", Duke: "blue devils, blue devil", UCLA: "bruins",
  Gonzaga: "zags, bulldogs", Kansas: "jayhawks, jayhawk, ku", Michigan: "wolverines, umich", "Michigan State": "msu, spartans, spartan", Villanova: "nova", Arizona: "zona", Arkansas: "razorbacks", Alabama: "bama, crimson tide", Florida: "gators", "Florida State": "fsu, seminoles", Texas: "longhorns, ut austin",
  Tennessee: "vols, volunteers", Virginia: "uva, cavaliers of virginia", Baylor: "baylor bears", Houston: "uh cougars", "Ohio State": "osu, buckeyes", Pittsburgh: "pitt", "Central Florida": "ucf", "Virginia Commonwealth": "vcu", "Southern Methodist": "smu", Mississippi: "ole miss", "Texas Christian": "tcu", California: "cal, uc berkeley, berkeley", "California-Santa Barbara": "ucsb",
  "Illinois-Urbana-Champaign": "illinois, fighting illini", "North Carolina State": "nc state", "Texas A&M": "texas a and m, tamu", "St. John's": "saint johns", "Wake Forest": "demon deacons", Syracuse: "syracuse orange, cuse", "NBA G League Ignite": "g league ignite, ignite, g league", "Overtime Elite": "ote", Indiana: "hoosiers", Louisville: "cardinals", Purdue: "boilermakers",
  "Real Madrid": "madrid", "FC Barcelona": "barcelona, barca", "Mega Basket": "mega", "Metropolitans 92": "metropolitans", "New Zealand Breakers": "breakers",
};
const EUROPE = list("France, Germany, Spain, Serbia, United Kingdom, Bosnia and Herzegovina, Switzerland, Netherlands, Georgia, Belgium, Russia, Italy, Croatia, Lithuania, Greece, Slovenia, Czech Republic, Sweden, Finland, Ukraine, Austria, Latvia, Portugal, Turkey, Estonia, Montenegro, Poland, Hungary, Romania, Denmark, Norway, Iceland, Ireland, Bulgaria, North Macedonia, Slovakia, Luxembourg, Cyprus, Belarus, Albania, Kosovo");
const AFRICA = list("Nigeria, Senegal, Cameroon, DRC, South Sudan, Guinea, Uganda, Mali, Angola, Egypt, Ghana, Gabon, Cabo Verde, Sudan, Tunisia, Morocco, Republic of the Congo, Congo, Tanzania, Kenya, Ivory Coast, Côte d'Ivoire, Benin, Central African Republic, Rwanda");

/** Where players are from, as [phrases, {field, values, not}, label], from what NBA.com says of those who play now. */
export function originsOf(players) {
  const all = (field) => [...new Set(players.map((player) => player.facts?.[field]).filter((value) => /[a-z]/i.test(value ?? "")))];
  const countries = all("country");
  return [
    ...countries.map((name) => [[name, ...list(COUNTRY_WORDS[name] ?? name)], { field: "country", values: [name] }, `From ${name}`]),
    [list("european, europeans, europe, euros, euro"), { field: "country", values: EUROPE }, "From Europe"],
    [list("african, africans, africa"), { field: "country", values: AFRICA }, "From Africa"],
    [list("international, internationals, foreign, foreigners, foreign born, non american, non americans, overseas, not american, outside the us, international players, foreign players"), { field: "country", values: ["USA"], not: true }, "From outside the USA"],
  ];
}

export function collegesOf(players) {
  const came = players.map(({ facts }) => ({ from: facts?.before_nba?.trim(), country: facts?.country })).filter(({ from }) => /[a-z]/i.test(from ?? ""));
  // For a few, NBA.com only has their country there.
  const names = [...new Set(came.filter(({ from, country }) => from !== country).map(({ from }) => from))];
  const called = (name) => [name, ...list(COLLEGE_WORDS[name] ?? name)].map((word) => word.toLowerCase());
  // Some are in it under two names, such as "USC" and "Southern California".
  const same = (name, other) => called(name).includes(other.toLowerCase()) || called(other).includes(name.toLowerCase());
  return names.map((name) => [called(name), { field: "before_nba", values: names.filter((other) => same(name, other)) }, `Came from ${name}`]);
}
export const COLLEGE_CUES = list("went to, attended, played at, played for the university of, college, university of, university, alumni of, alum of, out of, who went to, products of, product of");
export const COLLEGE_AFTER = list("alumni, alum, alums, university, college, products, grads, graduates");

// --- What kind of player. Each says, on its chip, what it is taken to mean. The numbers are from what about the top or
// bottom quarter of those who play regularly has. A height depends on the position that is asked for.

const about = (stat, sign, value, most) => ({ stat, sign, value, most });
const first = (stat, low = false) => ({ order: stat, low });
const GOOD_DEFENSE = 112;  // What the opponents score in 100 possessions while someone plays: better than about half.
const position = (name) => ({ position: name });
export const KINDS_OF_PLAYERS = [
  ["Tall", "tall, big sized, huge, giant, giants, long, lengthy, towering", [{ height: ">=", Guard: 78, Forward: 81, Center: 84, other: 82 }]],
  ["Short", "short, small, undersized, little, tiny, smaller", [{ height: "<=", Guard: 74, Forward: 78, Center: 81, other: 75 }]],
  ["Big guard", "big guard, big guards", [position("Guard"), about("height", ">=", 78)]],
  ["Big forward", "big forward, big forwards", [position("Forward"), about("height", ">=", 81)]],
  ["Wing", "wing, wings, wing player, wing players, 3s and 4s", [about("height", ">=", 77, 81), { position: "Center", not: true }]],
  ["Big wing", "big wing, big wings, tall wing, tall wings, long wing, long wings", [about("height", ">=", 80, 82), { position: "Center", not: true }]],
  ["Small wing", "small wing, small wings, short wing, short wings", [about("height", ">=", 75, 77), { position: "Center", not: true }]],
  ["Frontcourt", "frontcourt, front court, frontcourt players", [position("Forward"), position("Center")]],
  ["Young", "young, young guys, youth, youngster, youngsters, kids, prospects, up and coming, up and comers", [about("age", "<=", 23)]],
  ["Teenager", "teenager, teenagers, teens, teenage", [about("age", "<=", 19)]],
  ["Prime", "prime, in their prime, prime age", [about("age", ">=", 26, 30)]],
  ["Old", "old, older, old guys, old heads, aging, ageing, old man, old men, elderly", [about("age", ">=", 33)]],
  ["Veteran", "veteran, veterans, vet, vets, experienced", [about("experience", ">=", 10)]],
  ["Rookie", "rookie, rookies, rook, rooks, 1st year, 1st year player, 1st year players, newcomers, freshman, freshmen", [about("experience", "<=", 1)]],
  ["Second year", "2nd year, 2nd year player, 2nd year players, sophomore, sophomores", [about("experience", "=", 2)]],
  ["Third year", "3rd year, 3rd year player, 3rd year players", [about("experience", "=", 3)]],
  ["Expensive", "expensive, rich, highly paid, well paid, big money, high salary, big contract, big contracts, pricey", [about("salary", ">=", 30)]],
  ["Cheap", "cheap, inexpensive, low paid, low salary, small contract, affordable", [about("salary", "<=", 5)]],
  ["Bargain", "bargain, bargains, underpaid, best value, good value, best contracts, best contract, value contracts, steals of a contract, bang for the buck, bang for your buck, best bang for your buck, best bang for the buck", [about("salary", "<=", 10), first("game_score")]],
  ["Overpaid", "overpaid, worst contracts, worst contract, bad contracts, bad contract, worst value", [about("salary", ">=", 30), first("game_score", true)]],
  ["First overall", "1st overall, 1st overall pick, 1st overall picks, number 1 pick, number 1 picks, number 1 overall pick, number 1 overall picks, no 1 pick, no 1 picks, no 1 overall pick, 1 overall pick, 1 overall, 1st pick, 1st picks, top pick, top overall pick", [about("draft_pick", "<=", 1)]],
  ["Lottery pick", "lottery pick, lottery picks, lottery, lottery talent", [about("draft_pick", "<=", 14)]],
  ["First-rounder", "1st rounder, 1st rounders, 1st round, 1st round pick, 1st round picks", [about("draft_pick", "<=", 30)]],
  ["Second-rounder", "2nd rounder, 2nd rounders, 2nd round, 2nd round pick, 2nd round picks", [about("draft_pick", ">=", 31, 60)]],
  ["Late first-rounder", "late 1st round, late 1st round pick, late 1st round picks, late 1st rounder, late 1st rounders", [about("draft_pick", ">=", 21, 30)]],
  ["Late second-rounder", "late 2nd round, late 2nd round pick, late 2nd round picks, late 2nd rounder, late 2nd rounders", [about("draft_pick", ">=", 46, 60)]],
  ["Draft steal", "draft steal, draft steals, steal of the draft, steals of the draft, late bloomers, hidden gem, hidden gems", [about("draft_pick", ">=", 21, 60), first("game_score")]],
  ["Draft bust", "draft bust, draft busts, bust, busts, draft disappointments", [about("draft_pick", "<=", 14), about("experience", ">=", 3), first("game_score", true)]],
  ["Star", "star, stars, allstar caliber, star player, star players, big name, big names", [about("game_score", ">=", 18)]],
  ["Superstar", "superstar, superstars, megastar, megastars, mvp caliber", [about("game_score", ">=", 22)]],
  ["Role player", "role player, role players, roleplayers", [about("minutes", ">=", 15, 28), about("points", "<=", 12)]],
  ["All-around", "all around, all round, allaround, versatile, do it all, stat sheet stuffer, stat sheet stuffers, stat stuffer, stat stuffers, well rounded, complete, jack of all trades, swiss army knife, triple threat, triple threats", [about("points", ">=", 15), about("rebounds", ">=", 5), about("assists", ">=", 5)]],
  ["Two-way", "2 way, 2 way player, 2 way players, both ends, both sides", [about("points", ">=", 15), about("steals", ">=", 1), about("defense", "<=", GOOD_DEFENSE)]],
  ["Positive plus-minus", "positive plus minus, positive +/-", [about("plus_minus", ">", 0)]],
  ["Negative plus-minus", "negative plus minus, negative +/-", [about("plus_minus", "<", 0)]],
  ["3-and-D", "3 and d, 3 n d, 3 & d, 3d wing, 3d wings, 3 and defense", [about("three_percent", ">=", 36), about("threes_made", ">=", 1), about("points", "<=", 18), about("defense", "<=", GOOD_DEFENSE)]],
  ["Stretch big", "stretch big, stretch bigs, stretch 5, stretch 5s, stretch fives, stretch center, stretch centers, shooting bigs, shooting big man, floor spacing big, floor spacing bigs, bigs who can shoot, big men who can shoot, centers who can shoot, centers who shoot 3s, bigs who shoot 3s", [position("Center"), about("threes_made", ">=", 1), first("three_percent")]],
  ["Stretch four", "stretch 4, stretch 4s, stretch fours, stretch forward, stretch forwards", [position("Forward"), about("height", ">=", 80), about("threes_made", ">=", 1.5), first("three_percent")]],
  ["Playmaking big", "playmaking big, playmaking bigs, point center, point centers, passing big, passing bigs, passing big man, bigs who can pass, bigs who pass", [position("Center"), about("assists", ">=", 3), first("assists")]],
  ["Point forward", "point forward, point forwards", [position("Forward"), about("assists", ">=", 5), first("assists")]],
  ["Scoring guard", "scoring guard, scoring guards", [position("Guard"), about("points", ">=", 20)]],
  ["Steady", "steady, consistent, most consistent, reliable, dependable, least streaky", [about("points", ">=", 10), first("points_spread", true)]],
  ["Volume shooter", "shoot first, volume shooter, volume shooters, volume scorer, volume scorers, chucker, chuckers, ball hog, ball hogs, gunner, gunners", [first("shots")]],
  ["50/40/90", "50 40 90, 50 40 90 club", [about("shot_percent", ">=", 50), about("three_percent", ">=", 40), about("free_throw_percent", ">=", 90)]],
  ["Double-double", "averaging a double double, averages a double double, average a double double, averaged a double double, double double average, double double averages, double double per game", [{ tens: 2 }]],
  ["Triple-double", "averaging a triple double, averages a triple double, average a triple double, averaged a triple double, triple double average, triple double averages, triple double per game", [{ tens: 3 }]],
  ["GOAT", "goat, goats, greatest of all time, greatest player of all time, greatest players of all time, best player ever, best players ever, best player of all time, best players of all time, greatest ever, best ever, greatest player ever, greatest players ever, all time greats, legends", [first("game_score"), { when: true, from: -Infinity, to: Infinity, label: "Any season" }]],
  ["Undrafted", "undrafted, undrafted player, undrafted players, went undrafted, udfa, not drafted, never drafted", [{ fact: { field: "draft", values: ["Undrafted"] } }]],
].map(([label, words, parts]) => ({ label, words: list(words), parts }));

// --- When

export const ANY_SEASON = list("any season, any year, every season, every year, all seasons, all years, in a season, in 1 season, single season, in a single season, in a year, ever, all time, of all time, in history, in nba history, league history, nba history, best season, best seasons, best season ever, seasons, seasons ever, season record, any given season, historically, history, in any season, all eras, any era");
export const CAREER = list("career, careers, in a career, for a career, for their career, in their career, over their career, over his career, for his career, in his career, career average, career averages, career numbers, career stats, lifetime, whole career, entire career, career leaders, all time leading, all time leader, all time leaders");
export const PLAYOFFS = list("playoffs, playoff, postseason, post season, last playoffs, latest playoffs, the playoffs, in the postseason, playoff games, playoff run");
export const LATELY = list("lately, recently, recent, recent games, of late, past few games, last few games, in recent games, these days, last couple weeks, last few weeks");
export const NOW = list("this season, this year, this years, this seasons, current season, current, currently, right now, now, so far, so far this season, at the moment, present, todays nba, todays game");
export const LAST_SEASON = list("last season, last year, last years, last seasons, previous season, the previous season, prior season, season before");
export const SEASON_BEFORE = list("season before last, the season before last, year before last, the year before last");
export const ACTIVE = list("active, active players, still playing, still active, who still play, still in the league, current players");
export const RETIRED = list("retired, retired players, former players, no longer playing, not playing anymore, players of the past");
export const EVERYONE = list("including few games, with few games, including everyone, include everyone, no minimum, without a minimum, any minutes");
export const EVERYBODY = list("everyone, everybody, all players, every player");  // Only if nothing else is asked.

// --- What the app has no numbers for. Saying where to look, or why not, helps more than "didn't understand".

export const NOT_COUNTED = "How often someone had such a game isn't counted, except double-doubles and the best scoring game.";
export const NOT_HERE = Object.entries({
  "Awards and titles aren't in this app.": "mvp, mvps, all star, all stars, allstar, allstars, all nba, championship, championships, champion, champions, title, titles, ring, rings, award, awards, dpoy, roty, defensive player of the year, rookie of the year, most valuable player, finals mvp, hall of fame, hall of famer, hall of famers, hof",
  "Who starts isn't in this app. Try minutes, such as “under 20 minutes”.": "starter, starters, starting, starts, started, starting 5, starting lineup, starting lineups, bench, bench player, bench players, off the bench, reserve, reserves, backup, backups, bench warmers, 6th man, 6th men, sixth man of the year, spark plugs",
  "Who is hurt is on each team's page, under Players.": "injured, injury, injuries, hurt, healthy, injury report, out tonight, playing tonight, questionable, sidelined",
  "Games and scores are on the Schedule tab.": "today, tonight, yesterday, last night, tomorrow, schedule, score, scores today, games today, games tonight, next game, last game, tv, channel, this weekend, who won",
  "These lists are of players. How teams compare is on the Stats and Graphs tabs, and their records are on the Teams tab.": "best team, worst team, best teams, worst teams, good team, bad team, good teams, bad teams, winning team, losing team, winning teams, losing teams, playoff team, playoff teams, contender, contenders, teams, which team, what team, franchise, franchises, roster, rosters, wins, losses, win, loss, record, records, standings, winning, losing, seed, seeds",
  "NBA.com's list here doesn't count dunks or layups.": "dunk, dunks, dunker, dunkers, dunking, layup, layups, alley oops, alley oop, posterizers",
  "Only whole games are counted, not quarters, halves or the last minutes.": "clutch, 4th quarter, 1st quarter, 2nd quarter, 3rd quarter, quarter, quarters, 1st half, 2nd half, halftime, overtime, ot, buzzer beaters, buzzer beater, game winners, game winner, crunch time, closers, closer",
  "The Finals aren't apart from the rest of the playoffs here. Try “playoffs”.": "finals, nba finals, conference finals, final, semifinals, semi finals, play in, 1st round of the playoffs",
  "Home and road games aren't split for players.": "at home, home games, on the road, road games, away games, home, away",
  "The app has the last 5, 10 or 20 games, but not a week or a month.": "last week, last month, this month, this week, past week, past month, on christmas, christmas day, on christmas day, christmas games, opening night, in january, in february, in march, in april, in october, in november, in december, january, february, march, april, october, november, december",
  "The numbers are averages per game, not totals.": "total, totals, in total, altogether, combined, cumulative,  in all",
  [NOT_COUNTED]: "triple double, triple doubles, 50 point games, 50 point game, 40 point games, 40 point game, 30 point games, 60 point games, quadruple double, quadruple doubles",
  "Fouls made aren't in this app, only fouls drawn.": "fouls, foul, foul trouble, fouls committed, personal fouls, technicals, technical fouls, techs, tech fouls, shooting fouls, offensive fouls, ejections",
  "Nothing in this app compares a player with last season. For the last 10 games, try “heating up”.": "improved, most improved, improvement, breakout, breakouts, breakout player, breakout players, improving, leap, regressed, declining",
  "Which hand someone shoots with, wingspan and jumping aren't in this app.": "left handed, lefty, lefties, right handed, wingspan, vertical, athletic, most athletic, jumpers, fastest, quickest, strongest, speed",
  "Player Efficiency Rating, win shares and similar aren't in this app. “Game Score” is the closest.": "player efficiency rating, win shares, ws, ws 48, vorp, bpm, box plus minus, raptor, epm, lebron metric, war",
  "NBA.com's lists here don't have the finer counts, such as deflections, drives or kinds of shots.": "and ones, handles, best handles, ball handling, dribbling, ankle breakers, deflections, deflection, hustle, hustle stats, charges, charges taken, charges drawn, screen assists, screens, potential assists, secondary assists, hockey assists, touches, drives, dribbles, pull up, pull ups, pull up threes, pull up jumpers, catch and shoot, catch and shoot threes, step back, step backs, stepback, corner threes, corner 3s, floaters, hook shots, isolation, iso, post ups, post up, pick and roll, contested shots, contested rebounds, wide open threes, open threes, loose balls, box outs",
  "Not in this app: “Points per 36 minutes” and “Usage” come closest.": "per 100, per 100 possessions, per 48, points per possession, ppp, points per shot, free throw rate, possessions",
  "Steals and blocks aren't added up or shared out here. Try “steals and blocks”.": "stocks, steal percentage, steal rate, steal %, block percentage, block rate, block %",
  "Fantasy points aren't in this app. “Game Score” is the closest.": "fantasy, fantasy points, fantasy scoring, dfs",
  "Which team drafted someone isn't searched here. It is on their page.": "drafted by, who drafted, picked by, selected by",
  "Finding players who are alike isn't in this app. “vs” compares two of them.": "players like, similar to, similar players to, players similar to, plays like, play like, comparable to, reminds me of",
  "Free agents and trades aren't searched here. A player's contract is on their page.": "free agent, free agents, traded, trade, trades, expiring, expiring contracts, expiring contract, extension, extensions, max contract, max contracts, minimum contract, minimum contracts, rookie contract, rookie contracts, player option, team option, 2 way contract, 2 way contracts",
  "Assists for each turnover aren't counted here. Try a number for each, such as “over 6 assists under 2 turnovers”.": "assist to turnover ratio, assists to turnovers, assist to turnover, assist turnover ratio, assists to turnover ratio, assist to turnovers, turnover ratio, ast/to, ast to tov",
  "Only points, assists and rebounds are known per 36 minutes.": "per 36, per 36 minutes, per minute",
  "What opponents score is only here as “defense”: what the team allows in 100 possessions while someone plays.": "points allowed, points per game allowed, points against, opponent field goal percentage, opponent shooting, opponent fg%, opponent 3 point percentage, opponents shooting, opponent points, opponents points, points given up, points conceded",
  "Misses aren't counted here, only what was tried and made.": "missed threes, missed 3s, missed shots, missed free throws, misses, threes missed, shots missed, free throws missed, most missed shots",
  "Players count for the team they had at the time. Who used to play for a team isn't searched here.": "former, formerly, ex, used to play for, once played for",
  "Coaches aren't in this app.": "coach, coaches, coaching, head coach, head coaches",
  "Only single players are listed, not pairs or line-ups.": "duo, duos, trio, trios, lineup, lineups, tandem, tandems, pair, pairs, big 3, starting 5 lineup",
  "How popular someone is isn't in this app.": "popular, most popular, famous, most famous, favorite, favourite, most followers, jersey sales",
  "How smart someone plays isn't measured here.": "smart defenders, smart players, smart, smartest, high iq, basketball iq, iq, bbiq",
  "Single games are only counted for points: try “most points in a game”.": "in a game, in 1 game, single game, career high, career highs, season high, season highs, in a single game, game high",
}).map(([reason, words]) => [list(words), reason]);

// --- Words that only join the others

export const JOINERS = list("plus, vs, versus, v, or, and, against, compared to, compared with, &");
export const VERSUS = list("vs, versus, v, compared to, compared with, compare, comparison, better than");
export const NOT = list("not, non, except, except for, excluding, excludes, besides, other than, without, not including, minus, aside from, apart from, but not, no, isnt, arent, who isnt, who arent, not from, not on, ignoring");
export const FILLERS = [...new Set((
  "a an and the of in on at with who whom whos that thats which what whats is are am be been being was were have has had having average averages averaging averaged avg avgs "
  + "per game games season seasons year by from for to his her their its it he she they them him all me my i im we us you your show find list lists give get gets getting got see want wanted like need look looking tell search searching "
  + "player players playing played plays play guy guys people person dude dudes man men someone somebody anyone anybody baller ballers hooper hoopers athlete athletes nba league leagues basketball hoops stat stats statistics numbers number data info "
  + "leader leaders lead leads leading ranked rank ranks ranking rankings rated rate order ordered sort sorted sorting table chart but also then so than "
  + "make makes making made shoot shoots shot can could does do did done doing will would should how much there these those this here where when why ones other others only just even still any some "
  + "night nightly each every both either right really very pretty most best ever well currently about total please hey ok thanks born "
  + "during regular through team's come comes came coming signed roster's go goes went going put puts putting up pulling pull pulls drop dropping drops grab grabs grabbing dish dishes dishing hit hits hitting knock knocks knocking down sink sinks sinking "
  + "their theyre were if as same between type types kind kinds level levels skilled talented skill skills ability able team perimeter more ratio club everyone everybody machine machines monster monsters beast beasts with the most in the known named called name names").split(" ")),
  "the ball", "with the ball", "a ball", "1 of", "1 of the", "over the", "a lot", "a bunch", "not many", "not much", "how many", "how much", "in the league", "in the nba", "a game", "a night", "per night", "at the", "good at", "great at"];
