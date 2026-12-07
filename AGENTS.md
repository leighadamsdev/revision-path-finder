<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Use the "night mode neon" theme tokens in src/styles.css across the app (near-black #0c0c14 background, #161622 cards, lime #c8ff3d actions and selected states, neon red/amber/green ratings, Space Grotesk headings, DM Sans body). Never hardcode colours; use the tokens so every page shares one accessible visual system.
- The planner is a 3-stage journey (Subjects & exams with five short screens, Check what I know, Choose & build) inside the existing setup route; internal step numbers stay persisted so old drafts and edit/copy journeys remain compatible.
- Left-out plan topics are stored as plan_topics rows with excluded=true (fetchPlanTopics skips them) so they can be re-included later; sub-topics are stored as "Parent › Sub" topic text so they schedule like topics.
- Keep subjects and topics in the same reusable library data, but present them on separate My Subjects and My Topics routes so students add subjects first without duplicating records.
- Any npm package an Edge Function imports must also be installed in the project (devDependency is enough) with the same version, because the sandbox type-checks Edge Function sources against the project's node_modules and a missing package fails the build even though the hosted function would resolve it itself.
- Subscription refresh must return saved complimentary entitlements when payments are unconfigured; never overwrite Premium with a generic free response.
- New-account complimentary Premium is controlled by premium_signup_promotion; auth signup creates a profile and its insert trigger grants Premium only to accounts created after the promotion starts. Disable new grants with enabled=false, leaving existing grants untouched.
- Knowledge Checker print styles must clear backgrounds on page ancestors as well as worksheet cells, and remove ancestor screen-height constraints; otherwise the screen canvas prints as a large dark block below short sheets.
- SavedCheckers owns subject boxes, compact checker selection and the navigation save dialog; keep one instance above the worksheet so saving uses the same library path. New visits never restore device drafts; use hasCheckerWork for exit protection, with native before-unload protection for tab closes/reloads.
- Subject-box clicks notify the Knowledge Checker page through onSelectSubject and reuse chooseSubject, so worksheet subject selection and topic choices update together without opening a saved checker.
- Exams belong to the student (exams.user_id), not the plan: deleting a plan sets exams.plan_id to NULL so official papers, mocks and other exams are kept, and linkSavedExams attaches them to the next plan. Never delete exams when deleting a plan.
