# Tofino Boardriders Club: Firebase live scoring, setup (about 15 minutes, free)

Everything now runs on Firebase: scores, Live, Results, sign-ups, cancel, newsletter and the home page details. The Google Sheet is only used once, to copy your old meets across.

## 1. Create the Firebase project
1. Go to console.firebase.google.com, sign in with the club's Google account, "Add project", name it (for example tofino-boardriders). Turn Google Analytics off.
2. Build > **Firestore Database** > Create database > Production mode > pick a Canadian region (northamerica-northeast1 Montreal or northamerica-northeast2 Toronto).
3. Build > **Authentication** > Get started > Sign-in method > enable **Anonymous**.
4. Authentication > Settings > Authorized domains > add `rolivieroy.github.io`.

## 2. Set the two codes (the passwords)
Firestore Database > Data > Start collection:
- Collection ID: `config`
- Document ID: `codes`
- Fields (strings): `judge` = the judges' code, `organizer` = the organizer code

Nobody can read this document from the website; the rules only compare what a judge types against it.

## 3. Paste the rules
Firestore Database > Rules > replace everything with the contents of `firestore.rules` > Publish.

## 4. Connect the site
Project settings (gear) > Your apps > Web (`</>`) > register app > copy the config. In `site.js`, fill in the `firebase: { ... }` line in CONFIG with apiKey, authDomain, projectId, appId. (These values are not secret; the rules are the protection.)

## 5. Upload
Replace the files in the GitHub repo with the ones in this folder (new: `fb.js`, `scores.js`, `firestore.rules` is only for reference).

## Dry-run checklist (do this once before a real meet)
1. Open judge.html, tap Organizer, wrong code gives an error, right code logs in.
2. New meet > heat QF1 > add 3 surfers.
3. On 4 phones open judge.html?seat=1 .. ?seat=4 and log in with the judges' code.
4. Judge 1 sets the heat Live. Judges 2-4 see it say Live and no status buttons.
5. Each judge scores Wave 1 for one surfer. Open live.html: nothing official until the 4th judge has scored, then the average appears within a second or two.
6. Judge 1: tap a wave > "Set for all judges" overrides it.
7. Finish the heat; results.html shows it. Close the meet (organizer); reload results.html, still there. Reopen, then delete the test meet.
8. Menu: the Live tab appears only while a heat is live.

## Honest caveats
- I tested everything against a simulated Firebase here, not the real one or the real rules engine. The checklist above is how we find any difference. If something is denied, the page says "You do not have permission"; send me what you did and I will fix the rules.
- Scores no longer live in a Google Sheet. Old Sheets meets still show on Results. An export-to-Sheet button can be added later.
- Free (Spark) limits: 50k reads and 20k writes per day. A meet uses a small fraction.
- The old Sheets-only version stays untouched in its own folder as a fallback.


## Moving to the all-Firebase version (if you already did the steps above)
1. Firestore Database > Rules: paste the new `firestore.rules` again and Publish (it adds sign-ups and newsletter).
2. Upload the new files to the GitHub repo (new file: `admin.js`).
3. Open judge.html, log in as Organizer, scroll down to **Sign-ups, newsletter and sign-up page** and open it.
4. Fill in the meet name, date, time, beach and note, then **Save sign-up page**. The home page now shows these.
5. (Done once, no longer in the site.) October and November were imported earlier and stay in Past results.
6. Sign-up list, newsletter list and CSV downloads are in the same panel.

Notes: cancelling asks for name and email and says "if that rider was signed up, it is cancelled" (the public cannot read the list, so it cannot say more). Old sign-ups and newsletter rows in the Sheet were not copied; there was only one test sign-up (already cancelled) and one newsletter address.

## Latest changes (no new rules needed)
- `index.html` is now the Home page with the sign-up form on it (there is no separate sign-up page any more). `admin.html` is the organizer Admin page, linked from the site footer and the Judges page.
- Upload every file in this folder to the repo (new file: `admin.html`; `index.html` is replaced). If an old `signup.html` is in the repo, delete it.
- The Old results import has been removed from Admin. October and November stay in Past results.

## Heat building (rules must be republished)
Paste the new `firestore.rules` again and Publish (one line changed: the organizer can add riders themselves). Then upload all files.
Admin > Sign-ups: drag names between divisions, Add rider (walk-ins), Create heats. Admin > Meets > Manage heats: move riders between heats, Add walk-in.


## Latest changes (rules must be republished: adds `presence`)
- Scores typed with no signal wait on the phone and are sent when the signal returns. The dot at the top says "Not saved yet (N). Keep this page open" until they are sent.
- A wave counts only when all 4 judges have scored it. If a judge is missing, Judge 1 taps **Count the N scores in** (twice, with a warning) to use the average of the scores that are in.
- Judge 1 sees which judges are connected ("All 4 judges connected" / "Not connected: judge 3").
- Admin: **Safe mode** (top right) switches off delete buttons during a meet. Closing a meet warns about heats never run or riders without scores. **Results PDF** on a closed meet opens the print dialog (choose Save as PDF). Reopen asks for a second tap.
- Solo testing is only on the Judges page when the address ends in `?solo=1`.
- Rule for the day: do not move riders in a heat while it is live.
- The Old results import and Apps Script leftovers were removed.

## Changing a score after the heat is over
Judge 1 can still fix a score in a finished heat. If that changes who is in the top 2, a yellow notice appears ("This changes who moves up") with one button, **Update next round**, which swaps the riders in the next round. It does not swap anyone if the next heat has already started (the notice says so; fix it in Admin). Riders moved up before this update carry no marker, so only newly moved riders can be swapped out.

## Scores changed after a wave was counted
"Count the N scores in" now keeps following the judges: if a judge changes a score later, or the missing judge scores, the wave updates. A number Judge 1 typed with "Use my score as the final score" stays fixed on purpose; the wave says "final set by Judge 1", and tapping it shows **Use the judges' average again**.
