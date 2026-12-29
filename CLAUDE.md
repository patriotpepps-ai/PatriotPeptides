# Patriot Peptides USA

The owner is not a developer and works mostly from an iPhone.

This repository is public. Never put customer names, emails, supplier names, costs, partner pricing, keys or
passwords in any file, commit message or pull request. Private business rules live in Claude's memory notes, not here.

## Working with the owner
- Answer in short, plain language. Do every step you have access to instead of handing over instructions.
- Keep new screens simple, and usable at phone width (390px) with no sideways scrolling.

## Site rules
- Never use the word "water" in anything people see. The product is written PP-BAC-W.
- No yellow in the design.
- The Business Partners pages are separate from the regular store, and partners who sign in stay there.
- The Business Partners testing section shows only the tests and the way to join: no prices and no names.

## Publishing
- `main` is the live site. Work on a branch and test it. Open and merge a pull request only after the owner says yes.
- When a css or js file changes, bump its `?v=` everywhere it is linked and bump `V` in `sw.js`, or phones keep the old copy.
- `js/pst-core.js` is linked from over 100 pages, so change its version in all of them.
- After a merge, wait for the "Publish site" workflow, then check that the live files match.

## Database
- There is one live Supabase project, and migrations change it right away. Test first inside `begin; ... rollback;`.
- Keep a copy of every migration in `server/sql/`. Owner-only functions check `ppu_is_owner()`.
- Edge functions deploy with JWT verification off because they check callers themselves.
- Don't change prices, delete data or email customers unless the owner asks. Show a preview before emailing anyone.
