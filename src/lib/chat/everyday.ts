/**
 * Reads everyday messages without AI: fluent, broken or misspelled English.
 * readEveryday("wlked 3 km n spend 50 for tea") gives a move and a spend. Pure, and never guesses
 * silently: what it cannot place comes back in `unsure`, for Levi to ask about with buttons.
 */
export interface Found {
  type: "move" | "spend" | "income" | "sleep" | "feel" | "plan" | "done" | "missed" | "question" | "hello" | "nothing" | "unsure";
  raw: string;
  how?: string;
  km?: number | null;
  steps?: number | null;
  minutes?: number | null;
  /** 0 for today, -1 for yesterday. */
  day?: number;
  amount?: number;
  note?: string;
  category?: string;
  /** Minutes after midnight. */
  bed?: number | null;
  wake?: number | null;
  hours?: number | null;
  part?: "body" | "mind";
  score?: number;
  why?: string[];
  text?: string;
  tomorrow?: boolean;
  kind?: "unit" | "how" | "number" | "what";
  n?: number;
}

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100 }
const MOVES: Record<string, string> = { walk: 'walk walked walking stroll strolled', jog: 'jog jogged jogging', run: 'run ran runned running', cycle: 'cycle cycled cycling bicycle', swim: 'swim swam swimming', gym: 'gym workout exercise exercised exercising', yoga: 'yoga', sport: 'cricket football badminton tennis volleyball basketball', dance: 'dance danced dancing' }
const MOVE = new Map(Object.entries(MOVES).flatMap(([kind, words]) => words.split(' ').map((word): [string, string] => [word, kind])))
const GOOD: Record<string, number> = { good: 1, fine: 1, okay: 0, ok: 0, nice: 1, happy: 2, great: 2, awesome: 3, amazing: 3, excellent: 3, fantastic: 3, fresh: 2, energetic: 2, strong: 2, relaxed: 2, calm: 1, peaceful: 2, better: 1, proud: 2, excited: 2, super: 2, grateful: 2 }
const BAD: Record<string, number> = { bad: -2, sad: -2, tired: -1, sleepy: -1, exhausted: -2, weak: -1, sick: -2, ill: -2, fever: -2, pain: -2, paining: -2, hurts: -2, ache: -1, aching: -1, headache: -2, stressed: -2, stress: -2, anxious: -2, worried: -2, angry: -2, upset: -2, lonely: -2, bored: -1, low: -1, terrible: -3, horrible: -3, awful: -3, depressed: -3, dull: -1, sore: -1, lazy: -1, worse: -2 }
const BODY = new Set('tired sleepy exhausted weak sick ill fever pain paining hurts ache aching headache sore fresh energetic strong lazy'.split(' '))
const FOR: Record<string, string> = { food: 'food lunch dinner breakfast snacks snack biryani pizza burger meal restaurant swiggy zomato dosa idli parotta', 'tea and coffee': 'tea coffee chai juice', travel: 'petrol fuel diesel bus auto cab uber ola train metro ticket taxi', groceries: 'groceries grocery vegetables milk fruits rice eggs', home: 'rent electricity water gas internet wifi recharge', health: 'medicine medicines doctor hospital tablet tablets', shopping: 'shirt shoes clothes dress amazon flipkart shopping book books', fun: 'movie movies game games netflix' }
const CATEGORY = new Map(Object.entries(FOR).flatMap(([name, words]) => words.split(' ').map((word): [string, string] => [word, name])))
const REASON: Record<string, string> = { sleep: 'sleep slept', work: 'work office boss job meeting', study: 'study studies exam exams college school class', family: 'family mom dad mother father brother sister parents wife husband', friends: 'friend friends', money: 'money salary loan debt', health: 'health fever headache pain sick medicine', food: 'food lunch dinner', weather: 'rain weather hot heat cold' }
const WHY = new Map(Object.entries(REASON).flatMap(([name, words]) => words.split(' ').map((word): [string, string] => [word, name])))
const SPENT = new Set('spent spend spending paid pay bought buy purchased purchase cost costs'.split(' '))
const DONE = new Set('finished finish completed complete done did cleaned cooked washed studied study read called fixed submitted practiced practised wrote learned learnt made visited worked talked met helped watched played prayed drank ate'.split(' '))
const OTHER = 'slept sleep sleeping woke wake waking feel feeling felt yesterday today tomorrow morning evening night kilometre kilometer kilometres kilometers metres meters minutes minute hours hour steps rupees rupee received earned salary income after before from because'.split(' ')
const VOCAB = [...new Set([...MOVE.keys(), ...Object.keys(GOOD), ...Object.keys(BAD), ...CATEGORY.keys(), ...WHY.keys(), ...SPENT, ...DONE, ...OTHER])].filter(word => word.length > 3)
/* Real words that look like a spelling mistake of another one. */
const REAL = new Set('head lead bread talked talk talking worked working wait waited said laid sent send kept swept left fell later water wall wake woke wore more some same home come came time tame like liked look looked took cook book back pack park dark mark hope rope loan lean clean meal deal mean meat meet seat heat neat near hear year need feed seen been then than that them they this with what when where want went week weak have gave give live love move mood wood food foot boot road read real rest best test text next year your four hour pour tour took line lane mind kind find fine mine nine side wide ride hide here hard card cart part port sort short sport spot stop step stay play plan plant paint point print first worst burst cost lost most post host last list mist must just dust rust bust busy easy early nearly learn earn yearn cooking looking booking washing watching playing making taking having giving coming going doing being seeing eating meeting reading heading feeding leading healing hearing wearing walls calls called balls bells wells sells tells sound found round ground mound hound bound party pretty petty city duty dirty thirty forty party shop ship chip chips clip slip trip grip drip drop crop song long strong wrong thing think thank bank tank rank sick stick quick thick brick trick price rice nice dice mice slice advice house mouse horse nurse purse course course'.split(' '))
function distance(a: string, b: string) { // also counts two swapped letters as one mistake
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
  }
  return d[a.length][b.length]
}
const KNOWN = new Set(VOCAB)
function fix(word: string) {
  if (word.length < 4 || KNOWN.has(word) || REAL.has(word) || !/^[a-z]+$/.test(word)) return word
  let best = word, least = word.length >= 8 ? 3 : 2
  for (const known of VOCAB) { if (known[0] !== word[0] || Math.abs(known.length - word.length) > 2) continue; const n = distance(word, known); if (n < least) { least = n; best = known } }
  return best
}
const SHORT: Record<string, string> = { slp: 'slept', slpt: 'slept', wlk: 'walk', wk: 'woke', bfast: 'breakfast', yday: 'yesterday', tmrw: 'tomorrow', gud: 'good', vry: 'very', v: 'very', bcoz: 'because', bcz: 'because', coz: 'because', cuz: 'because', gd: 'good', rs: 'rs', hrs: 'hours', hr: 'hour', mins: 'min', kms: 'km', kilometre: 'km', kilometres: 'km', kilometer: 'km', kilometers: 'km', minutes: 'min', minute: 'min', dint: "didn't", didnt: "didn't", dont: "don't", wasnt: "wasn't", cant: "can't", couldnt: "couldn't", im: "i'm" }
const DANGER = /\b(?:kill(?:ing)? my ?self|suicid\w*|end (?:my|this) life|want(?:ed)? to die|wanna die|don'?t want to (?:live|be alive)|hurt(?:ing)? my ?self|cut(?:ting)? my ?self|better off dead|no reason to live)\b/
function clean(text: string) {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/(\d),(\d{2,3})\b/g, '$1$2').replace(/₹\s*/g, ' rs ').replace(/(\d)\s*(km|kms|k|am|pm|min|mins|hrs?|hours?|rs|m)\b/g, '$1 $2')
    .split(/(\s+|[,;!?&+\n]|\.(?!\d))/).map(word => { const known = Object.hasOwn(SHORT, word) ? SHORT[word] : fix(word); return Object.hasOwn(NUM, known) ? String(NUM[known]) : Object.hasOwn(SHORT, known) ? SHORT[known] : known }).join('').replace(/ +/g, ' ').trim()
}
const has = (words: string[], set: Set<string>) => words.find(word => set.has(word))
const CLOCK = String.raw`(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?!\s*(?:km|min|hours?|rs|days?|times|steps))`
function clock(match: RegExpMatchArray, sleep: boolean) { // 1 at night is 1 am, 11 is 11 pm; waking at 8 is 8 am
  let hour = Number(match[1]); const minute = Number(match[2] ?? 0); if (hour > 23 || minute > 59) return null
  if (match[3] === 'pm' && hour < 12) hour += 12; else if (match[3] === 'am' && hour === 12) hour = 0
  else if (!match[3] && sleep) hour = hour === 12 ? 0 : hour >= 7 && hour < 12 ? hour + 12 : hour
  return hour * 60 + minute
}
function one(line: string, raw: string): Found | null {
  const words = line.replace(/[^a-z0-9.':\s]/g, ' ').split(/\s+/).filter(Boolean), item = (data: Omit<Found, 'raw'>): Found => ({ ...data, raw })
  if (!words.length) return null
  if (/^(?:how|what|why|when|where|who|which|can you|could you|should i|help|tell me|suggest|explain|write|give me)\b/.test(line)) return item({ type: 'question' })
  const not = /\b(?:not|didn't|don't|never|no|couldn't|can't|wasn't|without|skipped)\b/.test(line)
  const later = /\b(?:will|going to|gonna|want to|wanna|need to|have to|must|tomorrow|remind me|should)\b/.test(line)
  const day = /\byesterday\b/.test(line) ? -1 : 0
  if (/\b(?:did|done|doing)? ?nothing\b/.test(line) && words.length <= 4) return item({ type: 'nothing' })
  // Sleep
  const slept = /\b(?:slept|sleep|sleeping|went to bed|bed at)\b/.test(line), woke = /\b(?:woke|wake|waking|got up|up at)\b/.test(line)
  if ((slept || woke) && !later) {
    const bed = line.match(new RegExp(String.raw`(?:slept|sleep|sleeping|bed)\b[a-z\s]*?` + CLOCK)), up = line.match(new RegExp(String.raw`(?:woke|wake|waking|got up|up at|to|till|until)\b[a-z\s]*?` + CLOCK)), long = line.match(/(\d+(?:\.\d+)?)\s*(?:hours?|h)\b/)
    const data: Omit<Found, 'raw'> = { type: 'sleep', bed: bed && slept && !long ? clock(bed, true) : null, wake: up && !long ? clock(up, false) : null, hours: long ? Number(long[1]) : null }
    if (data.bed !== null || data.wake !== null || data.hours) return item(data)
    if (slept && (not || has(words, new Set(Object.keys(BAD))) || /\b(?:badly|poor|less)\b/.test(line))) return item({ type: 'feel', part: 'body', score: -1, why: ['sleep'] })
    if (slept && /\b(?:good|well|great|nice|better|deep)\b/.test(line)) return item({ type: 'feel', part: 'body', score: 1, why: ['sleep'] })
  }
  const amount = line.match(/(?:\brs\.?\s*(\d+(?:\.\d+)?)\s*(k)?)|(\d+(?:\.\d+)?)\s*(k)?\s*(?:rs|rupees?|bucks)\b/), far = line.match(/(\d+(?:\.\d+)?)\s*(km|miles?|steps)\b/), short = line.match(/(\d+)\s*(?:m|metres|meters)\b/), time = line.match(/(\d+(?:\.\d+)?)\s*(min|hours?|h)\b/), bare = line.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*(k)?(?=\s|$)(?!\s*(?:km|min|hours?|h|steps|miles?|m|am|pm|metres|meters|days?|pages?|times)\b)/)
  const money = amount ? Number(amount[1] ?? amount[3]) * (amount[2] || amount[4] ? 1000 : 1) : bare ? Number(bare[1]) * (bare[2] ? 1000 : 1) : 0
  const minutes = time ? Math.round(Number(time[1]) * (time[2].startsWith('h') ? 60 : 1)) : null
  const note = () => words.filter(word => !SPENT.has(word) && !/^(?:[\d.]+|k|i|i'm|rs|rupees?|bucks|for|on|to|in|at|from|the|a|an|my|me|some|of|today|yesterday|morning|evening|night|was|is|it|this|have|had|got|just|now|money|with|gave|drink|drank|drinking|eat|ate|eating|took|take|went|go)$/.test(word)).join(' ')
  const cat = words.map(word => CATEGORY.get(word)).find(Boolean)
  // Money
  if (money > 0 && !later && !not) {
    if (/\b(?:got|received|earned|salary|income)\b/.test(line) && !has(words, SPENT) && (amount || /\b(?:salary|income|earned|received)\b/.test(line))) return item({ type: 'income', amount: money, note: note().replace(/\b(?:received|earned)\b/g, '').trim() || 'income', day })
    if (has(words, SPENT) || /\bgave\b/.test(line) || amount || cat && words.length <= 5 && !far) return item({ type: 'spend', amount: money, note: note() || 'something', category: cat ?? 'other', day })
  }
  // Moving
  const how = words.map(word => MOVE.get(word)).find(Boolean)
  if (how && !not && !later) {
    const km = far && far[2] === 'km' ? Number(far[1]) : far && far[2].startsWith('mile') ? Math.round(Number(far[1]) * 16.09) / 10 : short ? Number(short[1]) / 1000 : null
    const steps = far && far[2] === 'steps' ? Number(far[1]) : null
    if (km === null && steps === null && minutes === null && bare) return item({ type: 'unsure', kind: 'unit', how, n: Number(bare[1]) })
    return item({ type: 'move', how, km, steps, minutes, day })
  }
  if (far && !how && !not && !later) return item(far[2] === 'steps' ? { type: 'move', how: 'walk', km: null, steps: Number(far[1]), minutes: null, day } : { type: 'unsure', kind: 'how', km: far[2] === 'km' ? Number(far[1]) : Math.round(Number(far[1]) * 16.09) / 10 })
  // Feelings
  const mood = words.filter(word => Object.hasOwn(GOOD, word) || Object.hasOwn(BAD, word))
  const feels = /\b(?:feel|feeling|felt|i'm|am|was|mood|so|very|not|little|bit|too|having|have|because|today|is|with)\b/.test(line) || words.length <= 3
  if (mood.length && feels && !later) {
    let score = mood.map(word => GOOD[word] ?? BAD[word]).sort((a, b) => Math.abs(b) - Math.abs(a))[0]
    if (not && score) score = score > 0 ? -Math.min(2, score) : mood.some(word => ['pain', 'fever', 'stress'].includes(word)) && /\bno\b/.test(line) ? 1 : mood.some(word => GOOD[word] > 0) ? score : 1
    if (/\b(?:very|so|too|really)\b/.test(line)) score = Math.max(-3, Math.min(3, score + Math.sign(score))); if (/\b(?:little|bit)\b/.test(line) && Math.abs(score) > 1) score -= Math.sign(score)
    return item({ type: 'feel', part: mood.some(word => BODY.has(word)) ? 'body' : 'mind', score, why: [...new Set(words.map(word => WHY.get(word)).filter(word => word !== undefined))] })
  }
  if (later && words.length > 1) return item({ type: 'plan', text: raw.trim().replace(/^(?:i\s+)?(?:will|want to|wanna|need to|have to|must|should|am going to|going to|gonna|remind me to)\s+/i, '').replace(/\s*\btomorrow\b\s*/i, ' ').trim(), tomorrow: /\btomorrow\b/.test(line) })
  if (has(words, DONE) && !not && words.length > 1) return item({ type: 'done', text: raw.trim().replace(/^(?:today\s+)?(?:i\s+)?(?:have\s+|just\s+)*/i, ''), minutes })
  if (not && (how || has(words, DONE))) return item({ type: 'missed', text: raw.trim() })
  if (/^(?:hi|hii+|hello|hey|yo|good (?:morning|evening|night|afternoon)|thanks?|thank you|ok|okay|bye)\b/.test(line)) return item({ type: 'hello' })
  if (bare && words.length <= 5) return item({ type: 'unsure', kind: 'number', n: money, note: note() })
  return null
}
/** `taught` holds answers from earlier "did you mean" questions: the words without numbers -> the kind. */
export function readEveryday(text: string, taught: Readonly<Record<string, string>> = {}): { danger: boolean; items: Found[]; unsure: Found[] } {
  const raw = text.trim().slice(0, 600); if (!raw) return { danger: false, items: [], unsure: [] }
  if (DANGER.test(raw.toLowerCase().replace(/[’‘]/g, "'"))) return { danger: true, items: [], unsure: [] }
  if (/\?\s*$/.test(raw)) return { danger: false, items: [{ type: 'question', raw }], unsure: [] }
  const items: Found[] = []
  for (const part of raw.split(/\s*(?:[;\n&+]|,(?!\d)|\.(?!\d)|\b(?:and then|after that|and also|then|also|and|n|plus|but)\b)\s*/i).filter(Boolean)) {
    const line = clean(part); let found = one(line, part)
    if (found?.type === 'unsure' && Object.hasOwn(taught, phraseKey(part))) found = { ...found, ...teach(found, taught[phraseKey(part)]) }
    const last = items.at(-1)
    if (found?.type === 'sleep' && last?.type === 'sleep') { last.bed ??= found.bed; last.wake ??= found.wake; last.hours ??= found.hours; last.raw += ' and ' + part; continue }
    // "woke 8" may have no verb after "slept 1 to"; "tea and biscuits" belongs to what came before.
    if (!found && last && last.type === 'spend') { last.note += ' and ' + line; last.raw += ' and ' + part; continue }
    if (!found && last && ['done', 'plan', 'question'].includes(last.type)) { last.text = (last.text ?? last.raw) + ' and ' + part; last.raw += ' and ' + part; continue }
    if (found?.type === 'feel' && last?.type === 'feel' && last.part === found.part) { last.why = [...new Set([...(last.why ?? []), ...(found.why ?? [])])]; if (Math.abs(found.score ?? 0) > Math.abs(last.score ?? 0)) last.score = found.score; continue }
    // "I fought with my brother, feel very sad": the first half is the reason for the feeling.
    const why = () => line.split(' ').map(word => WHY.get(word)).filter(word => word !== undefined)
    if (found?.type === 'feel' && last?.type === 'unsure' && last.kind === 'what') { items.pop(); found.note = last.raw; found.why = [...new Set([...(last.why ?? []), ...(found.why ?? [])])]; found.raw = last.raw + ', ' + part }
    if (!found && last?.type === 'feel') { last.note = part; last.why = [...new Set([...(last.why ?? []), ...why()])]; last.raw += ', ' + part; continue }
    items.push(found ?? { type: 'unsure', kind: 'what', raw: part, why: why() })
  }
  return { danger: false, items: items.filter(item => item.type !== 'unsure'), unsure: items.filter(item => item.type === 'unsure') }
}
export const phraseKey = (text: string) => clean(text).replace(/[\d.]+/g, '#')
export function teach(found: Found, kind: string): Partial<Found> {
  if (kind === 'spend') return { type: 'spend', amount: found.n, note: found.note || 'something', category: 'other', day: 0 }
  if (kind === 'km') return { type: 'move', how: found.how ?? 'walk', km: found.n, steps: null, minutes: null, day: 0 }
  if (kind === 'min') return { type: 'move', how: found.how ?? 'walk', km: null, steps: null, minutes: found.n, day: 0 }
  if (kind === 'done') return { type: 'done', text: found.raw, minutes: null }
  if (Object.hasOwn(MOVES, kind)) return { type: 'move', how: kind, km: found.km ?? null, steps: null, minutes: null, day: 0 }
  return {}
}
