# Product

## Register

product

## Users

Primary: PMs, designers and QA who review agent-run acceptance tests for tickets. They open the panel after a run, scan tickets for failures, jump straight to the failing moment in the clip, and decide whether a ticket is good to ship. Secondary: engineers who open a failed run to see what the agent saw (expected vs observed, console and network evidence). They work at a desk on a laptop or monitor, usually in normal office light, switching between the panel, Jira and the app under test.

## Product Purpose

A local viewer for test runs kept on this machine, with a link to the remote copy when there is one. It turns each run (one clip per team, a verdict per acceptance criterion, markers for every check) into something a reviewer can trust at a glance and verify in seconds. Success: a reviewer finds every failure and unverified claim in a ticket in under a minute, and can see the exact evidence for each without opening Drive or reading JSON.

## Brand Personality

Clear, warm, approachable. Calm and precise rather than flashy: the evidence and verdicts carry the visual weight, the chrome stays quiet. Friendly enough for non-engineers, professional enough to be trusted as a source of record.

## Anti-references

- Generic SaaS dashboard: hero metric cards, gradient accents, identical card grids.
- Dark neon "AI tool": glowing purple or blue on black, glass panels.
- Dense enterprise admin (ticket-tool-like): gray table soup, tiny type, no hierarchy.

Closest reference: YouTube Studio (content table with tabs and filter chips that opens a details page: back link, tabs, player beside its details). Flat white surfaces, thin dividers, sentence-case labels, plain text actions, no cards for the sake of cards.

## Design Principles

1. Verdicts first. Status (what failed, what was not verified) is the first thing seen at every level: list, run, criterion.
2. Evidence one click away. Every claim links to the exact moment in the clip, the screenshot, or the expected/observed pair. Never make the reviewer hunt.
3. Honest about gaps. NOT_RUN, UNVERIFIABLE and missing clips or markers are shown as plainly as PASS. Absence is information, not an empty state to hide.
4. Quiet chrome, loud signal. Neutral surfaces and one restrained accent; color is spent on status only.
5. Keyboard and glance friendly. Fast to scan, fast to move between tickets and markers without a mouse.

## Accessibility & Inclusion

WCAG 2.2 AA. Pass, fail and other statuses never rely on red versus green alone: each carries an icon or text label as well as color, and the palette is checked for color-blind safety. Everything operable by keyboard with visible focus, including the timeline markers. Honors reduced motion and light/dark system preference. Video has native controls; marker information is also available as text in the table.
