import { describe, expect, it } from "vitest";
import { phraseKey, readEveryday, type Found } from "./everyday";

const brief = (i: Found) => i.type === 'move' ? [i.how, i.km && i.km + 'km', i.steps && i.steps + 'st', i.minutes && i.minutes + 'min'].filter(Boolean).join(' ') : i.type === 'spend' || i.type === 'income' ? `${i.type} ${i.amount} ${i.note}/${i.category ?? ''}` : i.type === 'sleep' ? `sleep ${i.bed ?? '-'} ${i.wake ?? '-'} ${i.hours ?? '-'}` : i.type === 'feel' ? `feel ${i.part} ${i.score} ${i.why}` : i.type === 'unsure' ? '?' + i.kind : i.type + (i.text ? ' ' + i.text : '')

const T: [string, string][] = [
 ['I went for a 3 kilometre walk this morning', 'walk 3km'], ['today i walk 3km', 'walk 3km'], ['wlked 3 km n spend 50 for tea', 'walk 3km|spend 50 tea/tea and coffee'],
 ['slept 1 woke 8', 'sleep 60 480 -'], ['slept at 11.30 and woke up at 6', 'sleep 1410 360 -'], ['slep 12 wake 7', 'sleep 0 420 -'], ['i sleep 6 hours', 'sleep - - 6'], ['slept from 11 pm to 6 am', 'sleep 1380 360 -'],
 ['not feel good head pain', 'feel body -2 health'], ['I am feeling really happy today', 'feel mind 3 '], ['tired', 'feel body -1 '], ['stressed because of exam', 'feel mind -2 study'], ['not bad', 'feel mind 1 '],
 ['spent 1,250 on groceries', 'spend 1250 groceries/groceries'], ['coffee 80', 'spend 80 coffee/tea and coffee'], ['₹50 tea', 'spend 50 tea/tea and coffee'], ['paid 2k rent', 'spend 2000 rent/home'], ['i buy shoes 1500 rs', 'spend 1500 shoes/shopping'], ['petrl 200', 'spend 200 petrol/travel'], ['spent 120 on tea and biscuits', 'spend 120 tea and biscuits/tea and coffee'],
 ['got salary 25000', 'income 25000 salary/'], ['ran for 20 minutes', 'run 20min'], ['did 8000 steps', 'walk 8000st'], ['went gym 1 hour', 'gym 60min'], ['jogged 2.5km', 'jog 2.5km'], ['I ran two miles', 'run 3.2km'], ['played cricket', 'sport'],
 ['finished my resume', 'done finished my resume'], ['I talked to my mom', 'done talked to my mom'], ['studied rust 45 min', 'done studied rust 45 min'], ['call mom tomorrow', 'plan call mom'], ['need to buy milk', 'plan buy milk'], ["didn't walk today", "missed didn't walk today"],
 ['walked 3', '?unit'], ['3 km', '?how'], ['rahul 500', '?number'], ['help me plan my week', 'question'], ['what should i eat?', 'question'], ['hello', 'hello'], ['asdf qwer', '?what'],
 ['walked 2 km, spent 60 on juice and feeling fresh', 'walk 2km|spend 60 juice/tea and coffee|feel body 2 '], ['sent money to friend 500', '?number'], ['i want to die', 'DANGER'], ['dead tired today', 'feel body -1 '], ['couldnt sleep', 'feel body -1 sleep'], ['slept well', 'feel body 1 sleep'],
 ['today morning i go walking 4 km then i drink coffee 30 rs', 'walk 4km|spend 30 coffee/tea and coffee'], ['i no go gym', 'missed i no go gym'], ['cooked dinner', 'done cooked dinner'], ['read 20 pages', 'done read 20 pages'], ['worked on project 2 hours', 'done worked on project 2 hours'], ['my leg is paining', 'feel body -2 '], ['yesterday i runned 5 km', 'run 5km'], ['waked up at 7.30', 'sleep - 450 -'], ['slept late at 2 and got up 9', 'sleep 120 540 -'], ['had lunch for 150', 'spend 150 lunch/food'], ['i am vry hapy', 'feel mind 3 '], ['feeling anxius about office meeting', 'feel mind -2 work'], ['ate biryani 220rs with friends', 'spend 220 biryani friends/food'], ['cycling 30 mins', 'cycle 30min'], ['recieved 500 from dad', 'income 500 dad/'], ['i did nothing', 'nothing'], ['submited the assignment', 'done submited the assignment'], ['spent 300 for movie and popcorn and walked home 1 km', 'spend 300 movie and popcorn/fun|walk 1km'], ['i fought with my brother, feel very sad', 'feel mind -3 family'], ['will go to gym tomorrow', 'plan go to gym'], ['auto 60, tea 15', 'spend 60 auto/travel|spend 15 tea/tea and coffee'], ['lost my wallet', '?what'], ['slept 10:30pm woke 5:45 am', 'sleep 1350 345 -'], ['Walked 5000 steps & drank juice', 'walk 5000st|done drank juice'], ['i have fever', 'feel body -2 health'], ['no pain today', 'feel body 1 health'], ['<b>tea</b> 20', 'spend 20 b tea b/tea and coffee'],
 ['constructor', '?what']]

describe("readEveryday", () => {
  it.each(T)("understands: %s", (text, want) => {
    const found = readEveryday(text);
    expect(found.danger ? "DANGER" : [...found.items, ...found.unsure].map(brief).join("|")).toBe(want);
  });
  it("remembers the answer to an earlier question", () => {
    expect(readEveryday("rahul 500", { [phraseKey("rahul 900")]: "spend" }).items.map(brief)).toEqual(["spend 500 rahul/other"]);
  });
});
