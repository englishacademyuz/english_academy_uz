# Practice games run on a word bank and are worth no points

SMART games and tests are made by a teacher and are worth points. Students also needed something that is always there: practice that nobody has to make. The Mashq tab now has three practice games:

- **Kunlik 5:** five questions a day, for a 🔥 streak.
- **Takrorlash:** revision of what the student got wrong.
- **Juftini top:** a card-matching memory game.

**A word bank, not teacher content.** Each student practises from a bank built from two sources:

- **The group's own words.** A teacher may keep a word list for the group in its "Soʻzlar" tab (`GroupWord`). It can be pasted from an AI's answer, typed in one by one, or taken over from the group's SMART word games. Further words come from SMART word games. A game's words join the bank once the game is over, or once this student has played it. Before that, nobody can rehearse a game the group is still playing.
- **A built-in pack for the group's level.** There are four packs, in `packages/domain/src/practice/wordPacks.ts`. A level is matched to a pack by its name.

So a brand-new group has words on day one, and the bank grows with every word game the teacher sends. A game round takes the group's own words first and tops up from the pack only when the group has too few.

**One lobby for every game.** In the Mini App, SMART and the practice games share one "Oʻyinlar" lobby, and the lobby tune plays there. The tune carries on into a game without starting over. When a tune ends the next one plays, 1 → 2 → 3 → 1, and a student who picks a tune carries on through the others from there.

**Mistakes become review cards (Leitner).** Two kinds of mistake become a `ReviewCard`, once each:

- **From finished tests and SMART games.** A wrong answer becomes a card. Finished means the game or test is over, so no card can leak the answers of one still being played.
- **From Kunlik 5.** A word missed there becomes a card too.

Each card moves through four boxes:

- A right answer moves it up a box, and it comes back after 1, 3, 7, then 14 days.
- A wrong answer sends it back to box 1.
- A right answer in the last box marks it learned.

Cards are made lazily, when the student opens practice. So the scoring code of tests and SMART games is not touched.

**No points, checked on the phone.** Practice never writes to the points ledger. It rewards the student with things that are only theirs: a streak (`PracticeDay`, one row per Tashkent day), cards learned, and a best score in the matching game. Nothing is at stake, so the phone receives the answers and reports only the results. That keeps the games instant on slow connections. The server still checks that every card it updates belongs to the student.

Trade-off accepted: a student could send false results and fake a streak or skip revision. They would only be fooling themselves, and no ranking is affected.

Status: accepted
