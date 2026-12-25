# What confuses a beginner (2026-12-24, play-bots 1.8.0, es-v105)

Two AI beginners read 66 screens; two played a whole game. Worst first. **All 31 were fixed in es-v106** (owner's choice: all). Two fresh beginners then read all 70 screens and two more the changed ones; what they still found is at the end.


## Stops you, or gives you the wrong result

| # | What | What confused them | What is true | Suggested fix |
|---|---|---|---|---|
| 1 | You win the talk at the crisis, and the app tells you to talk again | The careful player rolled a success. The lit button was still “Talk it down”. Only 62% sure the win had counted. | A win settles the trouble. The next button should be “We solved it”. This is a mistake in the app's code. | Say “It worked: the other side gives way”, and light “We solved it”. |
| 2 | In character creation, the Next button is pushed off the screen | On step 4 the message “Choose a Flaw…” is so long that Next disappears and Back is cut in half. | Next is there, but you can't see or reach it until a Flaw is chosen. | Put the message on its own line above the buttons. |
| 3 | After time passes, the lit “Back to Play” button is cut off | It shows only “BACK”. One player's tap on it did nothing; a reader feared it would turn time back. | It goes back to the story. It runs about 70 dots past the edge on all three phone widths I measured. | Give it a full-width row of its own. |
| 4 | The dice open on the wrong ability | “Talk it down” opens on Strength. “Attack” opened on Empathy, left over from the last talk, so one player stabbed a man using charm. | You are meant to pick what fits. Nothing warns you that an old choice is still set. | Pick a sensible ability to start with: Empathy for talking, Strength or Agility for attacking. You can still change it. |
| 5 | A dead character looks like someone you can still save | Both readers thought the character was alive and needed death rolls. | The character is dead. The page even offers “Someone rallies him”. | Say “Cade has died”, with “Back to Play” right there. Take the rescue button away. |
| 6 | A dying character: the button that saves the character is out of sight | Neither reader found it. One player pressed + beside Health instead: the character stood up again, with no death rolls and no injury. | You press “Roll for death”, which is below the bottom of the screen. | Move the warning and its button to the top of the page. |
| 7 | Fight back and death rolls never tell you the result | Fight back jumps to “Apply damage 3”: no dice, no “you lost”, no name. After a death roll it says only that the roll was made. | The result is worked out, but is written only in the story list further down. | Show the dice and one sentence: “Francis lost the fight back: 3 damage”, “No 6: one failure out of three”. |
| 8 | The ending doesn't feel like an ending | “Tell it” sounded like the app would tell the ending. Both players landed on the clock screen with “Shift” lit; one was 40% sure, the other 45%. | The Journey is finished at that moment. You are meant to imagine the ending yourself. | Name the button “Finish the Journey”, show “The End”, then offer “Read your story” and a box to write in. |
| 9 | The car runs out of petrol and Play doesn't say so | Both players found out much later. They kept driving with 0 fuel. | The fuel is counted correctly, but the message goes only into “Read back”. The app itself calls an empty tank a problem that blocks you. | Say it on the story card, with a button to fill up. Whether the car should stop is a rule question for you. |
| 10 | In light colours, parts of Play are nearly invisible | The clock, dice and gear at the top, “Read back”, and the labels on the road picture almost vanish. | They are there, drawn pale on pale or dark on dark. I missed this when I approved the light pictures earlier. | Correct those colours in the light theme. |
| 11 | A pop-up note can cover the Roll button | The impatient test bot tapped Roll and hit the note “Cade Draper joins the Journey”. | Notes sit on top of the bottom buttons for a few seconds. | Show notes above the bottom buttons. |

## People get lost here

| # | What | What confused them | What is true | Suggested fix |
|---|---|---|---|---|
| 12 | The small 0/3 ring has no words | Both readers were over 90% sure what to do, but guessed that a rising number is good progress. | It counts trouble. At 3 it comes to a crisis. | Write “Trouble” under it, and explain it once on arrival. |
| 13 | After a fight, the buttons are four screens down | Play opens at the top of a long list of every roll. The player scrolled down, twice. | The buttons are under the list. | Show one summary line of the fight, with the full list folded under Read back. |
| 14 | How to sleep | Both players guessed, 50% and 52% sure. Play never mentions sleep. | Open Time, tick Slept, press Shift. A Stretch is 5–10 minutes, a Shift 5–10 hours. | Add “Rest for the night” to Play, and write the lengths on the Time buttons. |
| 15 | When is a place “solved”? | Neither player knew. The card stops showing the problem and what you need after the first scene. | You decide, once the thing in the way is dealt with. | Keep one line on every card: “In the way: … · You need: …”. |
| 16 | The next scene forgets what just happened | “Play it out: one more scene about this” brought a scene about something else, for both players. | The next scene is drawn at random. The button promises more than it does. | Change the button's words, or keep the last event on the card and ask how it joins in. |
| 17 | A character with no Hope left | “Rallied” meant nothing to the readers, and the button is half hidden. | Someone calms the character down, or time passes. | Put the warning at the top: “Someone can calm him down now, or let time pass”. |
| 18 | “Set one under Before you set out” | A player was told to use a place they had never seen. | It is on the Solo tools screen. | Replace the words with a button that goes there. |
| 19 | The damage window | It doesn't say who is hurt or where the number comes from. One reader would press Cancel. | Type the points the attack gives, then Apply. | “Cade takes damage”, and a button that says “Health 3 → 2”. |
| 20 | The Network screen | Neither reader knew what it is, and both would press Roll anyway. | It is only for when a character puts on the helmet. | Start with “Only if someone plugs in. Otherwise go back to Play.” Do the same for Hazards and Driving. |
| 21 | Bliss, Hope and Tension are never explained where you meet them | “Bliss sounds nice.” “Is high Tension good or bad?” | Hope is the will to go on. Bliss is how far the network has hooked you. Tension is strong feeling between two people. | A few small words beside each, the first time and on the character page. |
| 22 | Solo tools lights the wrong button | The hurried reader would draw a card without knowing why. | Play already does all this. You need this page only to do a step by hand. | Light “Continue in Play”. |
| 23 | “Roll the rest” can give a vehicle that is too small | It can hand two people a dirt bike, which carries only the driver. It happened in 3 of my 24 tries. | The book says a vehicle carries the driver plus its number of passengers. | Only roll vehicles that everyone fits in. |

## Not clear, but people carry on

| # | What | What confused them | What is true | Suggested fix |
|---|---|---|---|---|
| 24 | “Nothing is spent unless you push” stays after you push | It stands right above “2 Hope lost”. | The push did cost Hope. | After a push, say “The push cost 2 Hope”. |
| 25 | What pushing is | Both guessed it means rolling again. The red line about 1 Hope looked as if it was already lost. | Roll the other dice once more. Done costs nothing. | “Push: roll 2 dice again”, and “If you push, …” at the start of the red line. |
| 26 | A typed name isn't noticed | The name is in the box, yet it says “Your Traveler needs a name” until you tap somewhere else. | The name counts once you leave the box. | Notice it while typing. |
| 27 | “Nancy rolls next” | It reads as an order to roll, while the lit button is something else. | It only means: if you roll, it's Nancy's turn. | “If you roll: Nancy”. |
| 28 | Three set-up steps after your first character | Both players expected the story each time. | Second character, trip, Tension, then the story. | Show “Step 2 of 4”. |
| 29 | Next session looks like the very first screen | One player thought the story was lost. | Everything is kept. | “Session 2: carry on”, with one line about last time. |
| 30 | A fight starts with nobody to fight | The player had to choose an enemy, with no hint which are easy. | You choose who it is. | Suggest one that fits the place, and mark easy or hard. |
| 31 | Odd word pairs and leftovers from the paper book | “What she wants: narcissism.” “The place: a scrapyard dog.” “If the table agrees”, “round the table”, “the printed sheet”. | These are idea words from tables, and lines written for a group. | Call them “Ideas for her:”, use lines for one person when playing alone, and keep things that aren't places out of “The place”. |

Pictures: `npm run bots:understand` redraws the screens. Readers: 10 screens stuck, 8 guessed, 33 rough, 15 clear.


## After the fixes (es-v106)

| Read by | Screens | Stuck | Guessed |
|---|---|---|---|
| First pair, before | 66 | 10 | 8 |
| Second pair, all screens | 70 | 1 (creation step 4 named only the first thing missing: fixed) | 9 |
| Third pair, the changed screens | 29 | 0 | 5 answers of 58, none wrong |

A last pair rechecked twelve screens after more rewording: nobody was stuck and none chose a wrong button. Both were unsure (60–64%) what the character page is for when nothing is wrong.

**Still open, not on the list of 31, for the owner to choose:** Time has no single "Sleep" button of its own (Play does);
the character page lights Roll dice when there is nothing to roll; crisis lines give both options
("for or against the Travelers"); the four lamps on Play have no words; "4 base, 0 gear" on the dice.

**Rule question:** should an empty tank stop the vehicle? Today the story goes on and the card says so.
The book has "Out of fuel" as a Blocker (transcript :9225) and asks for approximate track of fuel (:7282).
