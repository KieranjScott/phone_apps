# Brew Planner

Turns a Brewfather recipe or batch into dated brewing activities, so brew days can be planned around work and life. Runs in Chrome or Edge on a laptop and in Chrome on an Android phone.

Phone address once pushed: `https://kieranjscott.github.io/phone_apps/brewing/`. On a laptop, use the same address or open `index.html` from this folder.

## Using it

1. In Brewfather, export the recipe (or batch) as JSON.
2. **Review**: tap **Open Brewfather file…**, or **From a folder…** to choose from a folder's JSON files. Set the brew day.
3. Compare the two sides. Brewfather's own profile is on one, the activities read from it on the other. Tap anything to highlight what it matches. ⚠ marks a guess or a disagreement to check.
4. Fix what's wrong: **Reinterpret…** changes how the recipe is read; ◀ ▶ move an activity a day; ✎ edits, copies or removes it.
5. **Calendar**: drag activities to other days on a laptop, or use ◀ ▶ under the calendar on a phone. **Undo** steps back.

## Default and adjusted

| Plan | What it is |
|---|---|
| Default | What the app read from Brewfather. Never edited; only Reinterpret changes it |
| Adjusted | Your version. Starts the same, then holds every move and edit |
| Personal and work | One combined layer of your own events, added by hand |

Each has a show/hide button on the calendar.

## Moving brew day

Moving brew day moves everything from that recipe by the same number of days: both plans, your edits and any activities you added. Personal and work events and other brews stay put. Any of these does it:

- tap **Brew day** on the calendar or on either side of Review, which also warns of clashes on the new date
- **Settings > Brew day dates > Move brew day…**
- drag Brew day on the calendar, use its ◀ ▶ buttons, or change the date at the top of Review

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
| `brew_planner_plan.json` | Brews, activities, and personal and work events |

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
