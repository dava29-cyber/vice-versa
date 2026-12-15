# Launch plan: VICE VERSA

Today is 2026-12-15. No target date was given, so this uses the earliest realistic one: a **free public launch on Tuesday 9 February 2027**, five days before Valentine's Day, the one week a year couples actively look for something to do together. Premium is **not** sold at launch (founder/pricing.md): it opens only for couples who have completed 10 missions.

Owner on every task is **David** unless marked; "Claude" means the code change is done in a session with the assistant.

## 1. The test before any spend

The panel's problem was not price but **"we'd drop it in two weeks"** (11 of 20) and **trust** (6 of 20). So the first test measures exactly that, for free.

**Test A: private beta, 5 January to 1 February 2027.**
- 15 to 20 real couples (friends, coworkers, a post in a New York couples or gaming group), free.
- **Success line, written now:** at least **8 of 15 couples still complete a mission in week 4** (over 50% four-week retention). Below 5 of 15: do not launch publicly; go back and fix the loop (what makes couples come back) before anything else.
- Also ask each couple at the end: "Would you pay $29.99 a year for this?" and count real yeses with a card (founding price $19.99, refundable). The panel said 0 of 20; any real paid yes beats it.

**Test B: waitlist page, from 12 January.**
- One page: what it is, three screenshots, "Free. Premium later: $3.99 a month or $29.99 a year per couple", and a "Get early access" email field.
- **Success line:** **200 sign-ups in 3 weeks** from organic posts only (no ad budget). Under 50 means the hook does not land; change the video angle before launch.

## 2. The countdown

| week | task | owner | deadline | critical path |
| --- | --- | --- | --- | --- |
| 15 to 31 Dec | David and Aislinn play it daily; note every bug and every moment it feels like a chore | David, Aislinn | 31 Dec | yes |
| 15 to 31 Dec | Own look and wording: replace anything that reads as a copy of a famous game ("MISSION PASSED" and similar) | Claude | 31 Dec | yes |
| 15 to 31 Dec | Privacy policy and terms page; **delete my account and data** button; plain-language "your photos and location are private to your couple" screen | Claude + David | 31 Dec | yes (trust was 6 of 20 no's) |
| 15 to 31 Dec | Simple product analytics: missions sent / completed per couple per week (in the database, no third-party tracker) | Claude | 31 Dec | yes (the test needs it) |
| 2 to 4 Jan | Recruit 15 to 20 beta couples; send link and invite instructions | David | 4 Jan | yes |
| 5 Jan to 1 Feb | Run Test A; weekly check of retention | David | 1 Feb | yes |
| 6 to 11 Jan | Waitlist page and a domain | Claude + David | 11 Jan | no |
| 12 Jan to 8 Feb | 3 short videos a week (TikTok, Reels): real missions, the "incoming call" screen, the monthly savings recap | David, Aislinn | weekly | no |
| 19 to 25 Jan | Company setup and bank account; Stripe account (not switched on yet) | David (accountant check) | 25 Jan | no |
| 26 Jan to 1 Feb | Valentine's mission pack (free): 14 New York date missions | Claude + David | 1 Feb | no |
| 2 Feb | **Go / no-go**: Test A met 8 of 15? Test B over 50 sign-ups? | David | 2 Feb | yes |
| 3 to 8 Feb | Fix the top 3 issues from the beta; switch Vercel and Supabase to Pro (commercial use) | Claude + David | 8 Feb | yes |

**Critical path:** own look → privacy and delete-account → analytics → beta recruited → 4 weeks of beta → go/no-go. A slip in any of these moves the launch past Valentine's Day; if that happens, launch anyway with a spring "city season" instead of forcing it.

## 3. Launch day: Tuesday 9 February 2027

| time | what |
| --- | --- |
| 08:00 | Email the waitlist: "It's live. Send your partner their first mission before Valentine's." |
| 08:30 | Post the launch video on TikTok and Reels; pin it |
| 09:00 to 12:00 | Beta couples share their own clips (asked a week before) |
| 12:00 | Check sign-ups, crews created, first missions sent; check error logs on Vercel and Supabase |
| 18:00 | Second post: a real couple's Valentine's mission |
| If something breaks | Sign-up or sync failing: post an honest "fixing it" story, roll back to the last working version on Vercel (one click), fix in a session, redeploy |

## 4. The first 30 days

Track weekly (from the database):

| number | why | change something if |
| --- | --- | --- |
| New couples (crews with 2 players) | growth | under 25 a week by week 3 |
| Couples who complete a mission in their 2nd week | the habit; the panel's main objection | under 40% |
| Missions completed per active couple per week | depth of play | under 2 |
| Waitlist to crew conversion | does the page promise match the app | under 30% |
| Couples reaching 10 missions | who will see the Premium offer | track only; Premium opens after day 30 |

Reviews:
- **Day 7:** do couples send a second mission without being reminded? Which push notification brings them back?
- **Day 14:** where do couples stop (first mission, first photo proof, first week)? Fix that one step.
- **Day 30:** is 2nd-week retention above 40%? If yes, open Premium to couples with 10+ missions at the founding price. If no, stay free and keep fixing the loop; do not sell into a leaky product.

Paid ads only after day 30 and only if 2nd-week retention is above 40%; otherwise ad money buys couples who leave.
