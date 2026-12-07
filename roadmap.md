# Roadmap

- [x] Colour exam countdown from subject hue through amber to bright red by three days, and clarify confidence at a glance.

- [x] Move signed-in navigation to the top on every signed-in page.
- [x] Rename Sites to Revision links and Exams to Exam timetable.
- [x] Remove the Progress page and all links to it.
- [x] Add a Home/back navigation control.
- [x] Add Revision Links and Revision Help links to the landing page.
- [x] Verify navigation on desktop and mobile.
- [x] Show revision links for every GCSE subject, independent of the active plan.
- [x] Add all primary page links to every on-screen page header.
- [x] Replace the text-heavy Leitner steps with a simple visual flow diagram.
- [x] Replace Revision Help with the interactive RevPlan Knowledge Checker walkthrough.
- [x] Add the three-step switcher, clickable gap-analysis sample, and Myth vs. Science comparison.
- [x] Verify the Knowledge Checker guide on desktop and mobile.
- [x] Add a usable online Knowledge Checker for students.
- [x] Create a matching downloadable Knowledge Checker worksheet.
- [x] Verify the online checker interactions, persistence, download, and responsive layouts.
- [x] Simplify the Knowledge Checker printout so the website header is removed and repeated pages only show subject/topic/date.
- [x] Add an option to turn highlighted gaps and corrections into flashcards.
- [x] Add the "How to Revise Effectively" guide page with nav links everywhere.
- [x] Add the interactive Revision Tools page with timer, focus audio, and Focus Mode.
- [x] Add Revision Tools to public and signed-in navigation, then verify all interactions and layouts.

## Navigation and user journeys
- [ ] Standardise public and signed-in navigation labels and make mobile navigation readable.
- [ ] Preserve intended destinations and context through sign-in and account creation.
- [ ] Make Past Papers and Revision Links public with signed-in subject prioritisation.
- [ ] Fix no-plan and loading states across plan, edit, exams, and print views.
- [ ] Add state-aware page endings and improve homepage paths and wording.
- [ ] Separate destructive plan actions and require typed confirmation.
- [ ] Explain setup blockers and creation behavior; validate holiday dates.
- [ ] Make long session topics fully readable and editable.
- [ ] Verify desktop, 390px mobile, auth, and plan journeys.

## Exams, Leitner, prioritisation, mastery, digest
- [x] Mock/final exams per paper with topic scope; official exam list (admin)
- [x] Likert labels + red/amber/green bands; subtopic layer
- [x] Leitner flashcards (3 boxes + bench, reactivation) in the day view
- [x] Prioritisation engine (urgency ramp, 72h pin + slide, floor/cap, interleave)
- [x] Weekly budget, holiday + pre-exam boosts, "behind pace" prompt
- [x] Mark session complete, mastery ring per subject
- [x] School on sign-up (admin list), parent email + digest opt-in on Account
- [ ] Weekly digest email — blocked: needs an email domain the user owns

## Five-step planner journey
- [x] Five-step progress bar, Low/Medium/High subject confidence, Quick/Topic/Personalised plans, knowledge check, priorities review, autosave on device, plan-type note on timetable.
- [x] Session controls: move, missed, add extra, change duration (rebuilds already keep completed sessions).
- [x] Setup drafts saved to the account; manual priority order kept as topic order.
- [x] Foolproof guide: next-best-action card (home + timetable), review/decision screen before first timetable, "Plan setup: n of 5" wording, focus moves to each new screen.
- [x] Split Step 1 into five separate mini-screens (subjects, exam dates, time, confidence, review).
- [x] Preview what changes before rebuilding a timetable.
- [x] Name the plan on the first screen; all missing items listed together before continuing.
- [x] Edit any plan from Step 1 (keeps completed sessions) and copy an existing plan to edit as a new one.

## Streamlined 3-step planner
- [x] Separate subject creation from topic editing into My Subjects and My Topics screens; order both revision menus around that journey.
- [x] Saved subjects (library + past plans) toggle on in step 1 with tier/dates prefilled
- [x] Inline-editable topic lists with sub-topics and ratings in step 2; write-back to Topic Library
- [x] Step 3 include/exclude subjects and topics; left-out topics saved for later
- [x] Knowledge Checker sub-points
- [x] Align the Knowledge Checker page colours with the site palette (navy structure, orange actions, light grey canvas)

- [x] My Topics: archive folder (Kept for later) + red/amber/green filter
- [x] My Topics: add topic directly under each DfE heading (store category on topic)
- [x] Knowledge Checker: print saved topics/papers on separate pages with low-ink black-on-white output
- [x] Knowledge Checker: name saved entries by subject, date and RevPlan, keeping the topic visible
- [x] My Subjects/My Topics: compact subject and topic dropdowns showing only the selected editor
- [x] Knowledge Checker: saved library above the worksheet, with subject/checker dropdowns and only the selected checker's actions visible; desktop/mobile and print exclusion checked.
- [x] Knowledge Checker: blank on each visit, subject boxes and empty-library creation prompt; save/keep/discard navigation choices and dirty-work tests checked.

## User management deployment
- [x] Preserve complimentary Premium during subscription refresh when payments are unconfigured; deployed and verified on the affected account.
- [x] Deploy the existing admin-users function; verify unsigned-in and non-admin requests are rejected.
- [x] Apply and verify saved practice sets and complimentary Premium database changes (0010 timestamp was skipped; reapplied safely in 0012).
