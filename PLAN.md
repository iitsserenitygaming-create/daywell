# Daywell: redesign plan

Daywell is a web app (HTML, CSS, JavaScript, no build step) installed on the iPad Home Screen.
All data stays in the iPad's own storage (IndexedDB). There is no server and no account.

## Rules that protect saved data
- Never rename or delete a stored field or store. New features only add stores (see `db.js`).
- Handwriting (`ink`) is separate from text and tasks, so editing one can't damage the other.
- Handwriting is saved at exact positions, so the Ink page must never get narrower.
- One owner per record. Home, Calendar and Quick Add read or call the owning section; they never keep copies.
- Before the redesign first runs, everything is copied once to a separate database (`daywell-safety`).
- When any app file changes, bump `VERSION` in `sw.js` and `APP_VERSION` in `app.js`.

## Files
| File | Job |
|---|---|
| `theme.js`, `theme.css`, `art.js` | Colors, fonts, light/dark, icons, banner art |
| `app.js` | Startup, saving, journal days, tasks, backup, lock |
| `settings.js` | Sidebar sections and the Settings page |
| `home.js`, `quickadd.js`, `braindump.js` | Home page, Quick Add, Brain Dump |
| `intake.js` | Water and vitamins on Meals |
| `vision.js`, `visionedit.js`, `visionreal.js`, `vision.css` | Vision Book, its page editor, Vision vs. Reality and share pictures |
| `books.js`, `books.css` | Book library, reading journal, reading year |
| `trips.js`, `trips.css` | Trip planner and bucket list, inside the Vision Book |
| `stickers.js`, `stickers.css` | Cutting sticker sheets, the collection, stickers on any screen |
| `form.js` | The shared add/edit pop-up |
| `meals.js`, `recipes.js`, `groceries.js`, `fitness.js`, `mood.js` | Those sections |
| `ink.js`, `write.js`, `journals.js` | Handwriting, typed pages, reading back |
| `calendar.js`, `goals.js`, `routines.js`, `wins.js` | Those sections |

## Phases
1. **Foundation (v11, built):** design, sidebar, home, calendar views, Quick Add, Brain Dump, safety copy.
2. **Everyday wellness (v12, built):** meals and week plan, recipes, groceries, fitness, mood. Water stays a habit; weight stays a progress tracker.
3. **Personal growth:** Vision Book and Vision vs. Reality (v14), book library (v16), trips, bucket list and stickers (v17), recipe videos (v18), built. Next: goal milestones, bucket list.
4. **Life management:** finances, subscriptions, Income Lab, Creator Studio, travel.
5. **Polish:** exportable recaps, search everywhere, stickers and covers, performance.

## Known limits
- No reminders that pop up when Daywell is closed: that needs a server or a native app.
- Time zones are not handled yet.
