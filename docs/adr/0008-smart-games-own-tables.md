# SMART games get their own tables and a server-kept clock

A teacher wanted Kahoot-style games for a group: a word game or a test, sent to the group and worth points in the ranking. Kahoot itself needs everyone playing at once. Most of our students play on a parent's phone, so they get to it whenever the phone is in their hands. A SMART game is therefore **sent, not hosted**. The teacher sends it with a deadline. Each student plays it once, alone, any time before then. The board shows everyone who has played so far.

**Own tables, not the quiz ones.** ADR-0003 ties a quiz to a lesson session, and a quiz attempt records only right or wrong. A SMART game belongs to a Group and no lesson. Its answers carry a time and a speed score, and a word game keeps its word list (`SmartGame.words`) and builds its questions from it. Adding nullable columns to Quiz for all of that would have blurred both features. So SMART has its own tables (`SmartGame`, `SmartQuestion`, `SmartOption`, `SmartPlay`, `SmartAnswer`). The teacher UI shares the question editor and the AI-prompt and paste-import flow with tests.

**The server keeps the clock.** Speed is part of the score, so the phone can't be trusted to time itself:

- When the server serves a question, it stores `currentShownAt`.
- An answer is timed against that stored moment, with a 400 ms allowance for network lag.
- A question still unanswered after its limit plus 2 s counts as missed.
- If the student leaves and comes back, the clock has kept running: they resume on the remaining time, or on the next question.
- The right option is sent only after the student answers. The full review of answers is shown only after the game closes, so it can't be passed around while others are still playing.

**Points go through the ledger.** A finished play writes one `PointTransaction` (activity `SMART`, unique per play). The game's points are scaled by the student's score out of the best possible score. Reyting and the monthly champion therefore count SMART points with no change of their own. Plays left unfinished at the deadline are finished by the existing minute sweep and scored on what was answered.

Trade-off accepted: students who play later can't copy answers from the review, but they can ask a friend who has already played. A deadline and question orders shuffled for each play make this harder, but nothing stops it. It's a practice game, not an exam.

Status: accepted
