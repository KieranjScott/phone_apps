# Brew Planner

Turns a Brewfather recipe into brewing activities, then into batches on real dates, so brew days can be planned around work and life. Runs in Chrome or Edge on a laptop and in Chrome on an Android phone.

Phone address: `https://kieranjscott.github.io/phone_apps/brewing/`. On a laptop, use the same address or open `index.html` from this folder.

## Recipes and batches

| | Recipe | Batch |
|---|---|---|
| What it is | How you brew a beer | One brew of it |
| Dates | None, just day numbers counted from brew day (day 0) | Real dates |
| Made from | A Brewfather file, or another recipe with **Save as new…** | A saved recipe, with **Create batch…** |
| Changing it | Kept as unsaved changes until **Save recipe**. Existing batches don't change | Saved straight away. The recipe doesn't change |

## Using it

1. In Brewfather, export the recipe (or batch) as JSON.
2. **Recipes**: tap **Open Brewfather file…**, or **From a folder…** to choose from a folder's JSON files.
3. Check it. In **List**, Brewfather's own profile is on one side and the activities read from it on the other. Tap anything to highlight what it matches. ⚠ marks a guess or a disagreement to check.
4. Fix what's wrong: **Reinterpret…** changes how the recipe is read; ◀ ▶ move an activity a day; ✎ edits, copies or removes it.
5. Or adjust it in **Calendar**, with your batches and personal and work events behind it. The dates are only a guide: **Show brew day on**, or dragging Brew day, changes where it's shown, not the recipe. A Brewfather batch file starts on its original dates.
6. **Save recipe** updates it. **Save as new…** makes another recipe and leaves the first as it was last saved.
7. **Create batch…**: choose the brew day. It warns of clashes with personal and work.
8. **Batches** lists one batch's activities by date, with a tick box for each. The **Calendar** screen shows all batches; drag activities on a laptop, or use ◀ ▶ under the calendar on a phone. **Undo** steps back.

On the Calendar screen, a dashed entry shows where the recipe had an activity that you've since moved. Each layer has a show/hide button.

## Moving a batch's brew day

Moving brew day moves everything in that batch by the same number of days. Its recipe, other batches, and personal and work events stay put. Any of these does it:

- change the date at the top of **Batches**, or tap **Brew day** there or on the calendar, which also warns of clashes on the new date
- **Settings > Brew day dates > Move brew day…**
- drag Brew day on the calendar, or use its ◀ ▶ buttons

## Plans from before version 2

Each brew becomes a recipe plus a batch on the same dates, once, the first time version 2 opens. If brew day had been moved without the rest (it showed things like "26 days before brew day"), everything now follows brew day. The old plan is kept in the browser under `brewPlanner.plan.before_v2`. Once converted, older versions of the app can't open the plan file.

## How a recipe is read

- **Day numbers** are counted from brew day (day 0) by adding up the profile's step lengths. If a step's name says a different day ("eg day 12"), it's flagged.
- **Step names** are split into separate jobs, such as "Trub dump, take FG & PH, drop temp 21C". Words that only say when ("3 days after dry hop") aren't treated as jobs.
- **Temperature and pressure changes** that are in the profile's numbers but not in the names are added and flagged.
- **Dry hop** amounts come from the hop list. The day comes from the profile, or from the hop list if you choose that. A disagreement is flagged.
- **Assumed, because the file doesn't say:** preparation the day before, heating, sparging, chilling and clean-up times, packaging when the profile ends, and 14 days' conditioning. All can be changed in Settings.

## Where things are saved

Choose a save folder in Settings. The app keeps two files there, plus a copy in the browser:

| File | Holds |
|---|---|
| `brew_planner_config.json` | Settings |
| `brew_planner_plan.json` | Recipes, batches, and personal and work events |

- Chrome may ask for permission to the folder again on a later visit. If so, tap the "reconnect" button at the bottom right.
- If the folder's file and this device have both changed, the app asks which to keep.
- To move a plan between laptop and phone without a shared folder, use Export and Import in Settings.
- **This repo is public.** `.gitignore` here blocks these two files and `Brewfather_*.json` exports from being committed. Nothing is ever uploaded by the app.

## Not yet coded

Importing a personal or work calendar (.ics), and suggesting moves around it. Both show greyed out in Settings.

## Files

| File | Purpose |
|---|---|
| `brew_settings.js` | The settings table: every setting's default, limits and label |
| `brew_core.js` | Reads the file and works out activities; no screen code |
| `brew_store.js` | Saving to the browser and the folder |
| `brew_app.js`, `brew.css`, `index.html` | The screens |
| `tests/` | `node brewing/tests/test_core.js` and `python3 brewing/tests/test_browser.py` |
