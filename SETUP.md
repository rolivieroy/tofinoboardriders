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
4. The head judge sets the heat Live. The judges see it say Live and have no status buttons.
5. Each judge scores Wave 1 for one surfer. Open live.html: nothing official until the 4th judge has scored, then the average appears within a second or two.
6. The head judge: tap a wave > "Set for all judges" overrides it.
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
- A wave counts only when all 4 judges have scored it. If a judge is missing, The head judge taps **Count the N scores in** (twice, with a warning) to use the average of the scores that are in.
- Every judge sees which judges are connected ("All 4 judges connected" / "Connected: you (judge 2), judges 1, 4. Not connected: judge 3.").
- Admin: Closing a meet warns about heats never run or riders without scores. **Results PDF** on a closed meet opens the print dialog (choose Save as PDF). Reopen asks for a second tap.
- Solo testing is only on the Judges page when the address ends in `?solo=1`.
- Rule for the day: do not move riders in a heat while it is live.
- The Old results import and Apps Script leftovers were removed.

## Changing a score after the heat is over
If the head judge (or a judge) changes a score in a finished heat and that changes who is in the top 2, the head judge's phone updates the next round by itself: the rider who is no longer in the top 2 is removed and the new one is added, as long as that next heat has not started. If it has started, a yellow notice says so and nothing is changed (fix it in Admin). This happens while the head judge's page is open, so keep the head judge's phone on the Judges page.

## Setting a finished heat back to Live or Waiting
The riders who moved up from it are taken out of the next round, as long as that next heat has not started (if it has, nobody is removed there and the head judge is told). Setting it to Heat is over again moves the current top 2 up. Riders you placed directly in a later round are not touched.

## Scores changed after a wave was counted
"Count the N scores in" now keeps following the judges: if a judge changes a score later, or the missing judge scores, the wave updates. A number the head judge typed with "Use my score as the final score" stays fixed on purpose; the wave says "final set by the head judge", and tapping it shows **Use the judges' average again**.

## Adding a Round of 16 heat on the day
On the Judges page (head judge or Solo), **+ Round of 16 heat** shows a list of Round of 16 Heat 1 to 16 that are not in the division yet. There is no free-text heat name any more. These heats sort before the quarter-finals, and their top 2 move up like any other round. Heats made by Create heats keep the name "Round 1 Heat n".

## Jersey colours and the Live badge
- Each rider in a heat gets a jersey colour: yellow, red, blue, white, green, black, pink, orange (in that order). The head judge taps the colour chip on a rider to change it; if someone else has that colour, the two swap. Once a heat is live the colours are saved, so they stay put if a rider is removed. Colours show on the Judges page, the public Live page and the Admin heat board.
- While a heat is live, the Live tab in the menu is red with a pulsing dot, also when you are on the Live page. Spectators see "Wave N: x of 4 judges in" under a rider while judges are scoring (never the scores or total until the wave counts).
- No rules change is needed for these.

## Live page shows open meets only
The Live page only shows meets that are still open (live heats and the latest finished heats). When a meet is closed it disappears from Live and lives in Past results. With no open meet, Live says so and links to Past results.

## Test meet (for practice, never public)

Open the Admin page with `?test=1` on the end of the address (for example `admin.html?test=1`). A **Test meet** box appears at the top of the Sign-ups tab.

1. Pick a size: 6 per division (48 riders), 12 per division (96 riders) or 24 per division (192 riders, full quarter-finals).
2. Tap **Create test meet**. It makes a meet called "TEST meet", adds made-up riders to all 8 divisions and builds the heats.
3. Open the Judge page with `?solo=1`, log in as Solo and run the meet. **Auto-score this heat (test)** fills in random scores for the whole heat.
4. When you are done, tap **Delete TEST meet** (twice to confirm). It removes the meet, its heats and its made-up riders.

A test meet never shows on the public Live or Results pages, and it does not turn the Live tab red. No firestore.rules change is needed.

## Waivers (online signing)

- Riders sign at `waiver.html` (the sign-up confirmation links to it). Adults sign for themselves. For a rider under 19 (BC age of majority) a parent or legal guardian signs, and can add several riders on one form. The signature is drawn on screen.
- Each waiver is saved in Firestore collection `waivers`, one document per rider. Anyone can add one; only the organizer can read, add or delete them. **You must publish the newest `firestore.rules`** (Firebase console > Firestore Database > Rules > Publish) or the form and the Admin Waivers tab will not work.
- Admin > Waivers shows who has signed for the picked meet. Tap View for the signature and details. Tap Mark signed (twice) for someone who signs the paper copy. Download CSV lists every waiver (no signature images).
- Waivers are matched to sign-ups by meet name + date and the rider's name (spacing and capitals ignored). A waiver that matches nobody is listed under "Waivers with no matching sign-up".
- The wording is in `site.js` (`WAIVER`). If you change it, also change `ver` so old waivers keep the version they were signed under. Have the wording checked by your insurer or a lawyer.

- **Keeping waivers outside Firebase:** Admin > Waivers > **Save all as PDF** (every waiver of the picked meet, one page each with the wording, details, date and signature) or **View > Print / save this waiver as PDF** for one. In the print window choose "Save as PDF" as the destination. Keep the file somewhere safe. In BC the limitation period does not run while someone is under 19, so keep waivers for riders under 19 until at least two years after they turn 19, and adult waivers for at least two years (many clubs keep them longer). Check your insurer's rule.

## Moving riders up (head judge)

On a Round, Quarter-final or Semi-final heat The head judge sees "How many move up from this heat?" (1 to 4, default 2). For a heat judged on paper, open "Pick who moves up by hand", tick the riders and tap "Move ticked riders up". After that, scores no longer move anyone from that heat ("Go back to automatic" undoes this). Needs the newest `firestore.rules`.

## Showing heats on the Live page

The head judge: "Heats shown on the Live page: On" lists every heat that has riders under "Coming up" (names only, no scores). Off by default. Needs the newest `firestore.rules`.

## Changing jersey colours (Admin)

Meets tab > Manage heats: tap the coloured dot beside a rider's name, then tap a new colour. If another rider in that heat already has it, the two swap. The head judge can still do the same on the judge screen. No rules change needed.

## Instagram and other in-app browsers

Pages opened inside Instagram's small browser show a yellow bar asking people to open the page in their normal browser (Android also gets an "Open in Chrome" button). In those browsers the site also keeps its data in memory instead of IndexedDB, which is where they tend to hang. No rules change needed.


## Head judge, judges and scribe (new)

- **Head judge** (seat 0) runs the heat: starts and ends heats, adds surfers, colours, how many move up, final scores, and the switches. They do not score. **Judges 1 to 4** only score. **Scribe** types in the scores of judges who judge on paper.
- Add two more fields in Firebase, Firestore > `config` > `codes`: **`head`** (the head judge's code) and **`scribe`** (the scribe's code), both type string, next to `judge` and `organizer`. Then publish the newest `firestore.rules`. The organizer code also works for the head judge and scribe logins.
- Head panel per heat: **Scores needed for a wave to count** (1 to 4, default 4) and **Judges on paper** (tick J1 to J4). The scribe sees a grid (one box per paper judge, per rider, per wave); the head judge can also use it with **Type in paper scores here**.
- **Judges see surfer names: Names and colours / Colours only** is a meet switch the head judge can flip any time. The scribe follows it. It hides names on the judges' phones only; the public Live page still shows names.
- Judges now have a thick colour edge on each rider and more space between riders; the Send button names the colour.
- The Judges link moved from the top menu to the footer, next to Admin.

- **Heat settings** (head judge): one menu per heat with scores needed, paper judges and how many move up. **Meet settings** holds the switches and Edit meet details.
- **Scribe:** each rider has their own wave number and Save button. Clear a box and Save to remove that judge's last score.

## Jersey colour order

Colours are handed out in the same order as the paper sheets: red, white, green, blue, black, yellow, then pink and orange. A heat of 3 gets red, white, green. Heats that are already live keep the colours they have.
