# CFO note: VICE VERSA

**How to read the tables below:** the tool counts units "a day". For a subscription the unit is one paying couple for one month, and `days_per_month` is set to 1, so every "a day" below means **paying couples in that month**. Price is **$3.99 a month per couple** (from founder/pricing.md).

- **The margin:** each paying couple leaves **$3.49** after Stripe and storage (87%). Running costs are tiny: **$46 a month**. Break-even is **14 paying couples**. Profit margin at the 200-couple plan: **82%**.
- **The line to watch: the ramp, not the costs.** The ramp (0 paying couples in months 1 and 2, rising to 150 in month 12) is an estimate, and the buyer panel bought **0 of 20** on first sight. Halve the volume and year 1 profit falls from **$1,626 to $536** and the startup money is not earned back within year 1 (`--volume 0.5`).
- **Cash:** about **$1,133** before it pays for itself (mostly the $1,000 startup estimate); earned back in month 11.
- **Scale reality:** $5,000 a month of profit needs about **1,446 paying couples** ((5,000 + 46) / 3.49). At a 3 to 5% free-to-paid conversion (a common freemium range; an estimate, not measured here) that is roughly **29,000 to 48,000 active free couples**. The plan above is a side income, not a salary.
- **Three ways to improve the result:**
  1. Price: $4.99 instead of $3.99 lifts year 1 profit from **$1,626 to $2,251** (tool run), but sits where the panel's median buyer starts to call it expensive.
  2. Volume: every extra 10 paying couples adds about **$35 a month** (10 x $3.49).
  3. Venue partnerships (sponsored missions) add revenue that does not depend on couples paying; not modelled because there is no quote yet.
- The founder's own time is not costed. Not financial, tax or legal advice: an accountant should check company setup (New York LLC rules have extra costs), sales tax on digital subscriptions and payment setup before money moves.

---

# Unit economics: VICE VERSA (couples game web app, Premium subscription)

Every number below comes from the input file. Nothing is looked up or guessed.

## One paying couple for one month (Premium subscription)

| line | per paying couple for one month (Premium subscription) |
| --- | ---: |
| Price | $3.99 |
| Stripe fee 2.9% + $0.30 | -$0.45 |
| Extra storage and bandwidth per paying couple (estimate) | -$0.05 |
| **Contribution** (what each paying couple for one month (Premium subscription) leaves to pay the fixed costs) | **$3.49** (87%) |

## The margin that matters

Fixed costs: $46 a month (Vercel Pro (one seat) $20, Supabase Pro $25, Domain name ($15 a year, estimate) $1).

- **Break-even: 14 paying couple for one month (Premium subscription)s a day.** Below that you lose money every month.
- **Profit margin at your plan** (200 a day): **82%** of every sale, after every cost.

## Year 1, month by month

| month | paying couple for one month (Premium subscription)s a day | revenue | profit | cumulative (after $1,000 startup) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | $0 | -$46 | -$1,046 |
| 2 | 0 | $0 | -$46 | -$1,092 |
| 3 | 5 | $20 | -$29 | -$1,121 |
| 4 | 10 | $40 | -$11 | -$1,133 |
| 5 | 20 | $80 | $24 | -$1,109 |
| 6 | 30 | $120 | $58 | -$1,051 |
| 7 | 45 | $180 | $111 | -$940 |
| 8 | 60 | $239 | $163 | -$777 |
| 9 | 80 | $319 | $233 | -$544 |
| 10 | 100 | $399 | $303 | -$241 |
| 11 | 125 | $499 | $390 | $149 |
| 12 | 150 | $598 | $477 | $626 |

- **Year 1 operating profit: $1,626** on $2,494 of revenue.
- After the $1,000 startup spend: $626.
- Startup money earned back: month 11.
- Cash you need before it pays for itself: **$1,133**.

## What if

| scenario | margin at plan | break-even a day | year 1 profit |
| --- | ---: | ---: | ---: |
| Base plan | 82% | 14 | $1,626 |
| Price -10% | 80% | 15 | $1,377 |
| Volume -20% | 80% | 14 | $1,190 |
| Unit costs +15% | 80% | 14 | $1,579 |

No red flags in these numbers. They are only as good as the inputs: check every cost against a real quote.
