# Odd Job — Accessibility review (Beta 2.0)

This review checks the colours and text that are **actually implemented** (`src/theme/palettes.ts`), not a proposed palette. Re-run it after changing any colour:

```bash
npm run test:a11y            # fails if any pair is below WCAG 2.2 AA
npx tsx scripts/check-a11y.ts --write   # also refreshes the table below
```

## What is checked

1. **Contrast (WCAG 2.2 AA).** 53 foreground/background pairs that the interface really draws (body text, captions, placeholders, prices, buttons and their pressed states, badges, notices, error text, toasts, chat bubbles, icons, text-box outlines) in every theme:
   - normal text ≥ **4.5 : 1**,
   - large text, icons and the outlines that identify controls (text boxes, outline buttons, chips) ≥ **3 : 1** (WCAG 1.4.11).
2. **Colour-vision deficiencies.** Every pair is checked again after simulating **protanopia**, **deuteranopia** and **tritanopia** (Machado, Oliveira & Fernandes 2009, full severity) and **achromatopsia** (no colour at all, the strongest form of reduced colour perception). Contrast must still pass.
3. **Status colours.** Success, warning, danger and the accent colour are compared after simulation (ΔE, how different they look). Some pairs become hard to tell apart for deuteranopia and achromatopsia (low ΔE below), which is expected and is why **status is never shown by colour alone**: every status badge has a text label, and success/warning/danger badges and notices always carry an icon (✓ tick, clock, alert). The check fails if a status tone loses its default icon.

## Results

<!-- results:start -->
| Theme | Checked | Tightest pair (normal vision) | Contrast after simulation (prot / deut / trit / achro) | Smallest ΔE between status colours (normal / prot / deut / trit / achro) |
|---|---|---|---|---|
| lavender | 53 pairs × 5 visions | textMuted on backgroundDeep 4.56:1 (needs 4.5) | pass / pass / pass / pass | 37 / 15 / 4 / 22 / 1 |
| dark | 53 pairs × 5 visions | bubbleMeta on primary 5.52:1 (needs 4.5) | pass / pass / pass / pass | 34 / 19 / 3 / 18 / 1 |
| sage | 53 pairs × 5 visions | textMuted on backgroundDeep 4.84:1 (needs 4.5) | pass / pass / pass / pass | 13 / 7 / 5 / 12 / 1 |
| contrast | 53 pairs × 5 visions | danger on dangerSoftPressed 5.88:1 (needs 4.5) | pass / pass / pass / pass | 45 / 13 / 5 / 33 / 1 |
<!-- results:end -->

## Changes made in this review

| Finding (Beta 1 colours) | Fix |
|---|---|
| Chat bubble times on your own messages were 4.3 : 1 | Lighter time colour (≥ 4.5 : 1) |
| Text boxes, chips and outline buttons had pale outlines (≈ 1.3 : 1) so the controls were hard to see | New `borderStrong` outline colour at ≥ 3 : 1 in every theme |
| Muted captions were close to the limit on pressed areas | Slightly darker caption and secondary text |
| Status badges relied on colour plus text only | Success, warning and danger badges now always show an icon too |
| Pinch-to-zoom was blocked in the web app | Zoom is allowed again; text boxes use ≥ 16 px text so iPhone doesn't auto-zoom when typing |
| Several labels were 10–12 px | Minimum is now 12 px; body text 16 px, captions 14 px at the Standard size |

## Text size

Profile → Settings → **Text size**: Standard, Large (×1.15), Extra large (×1.3). Every font size goes through one scale (`fs()` in `src/theme/tokens.ts`). At Large and Extra large, layouts adapt rather than truncate: job cards move the price under the title and allow up to four title lines, and the All jobs / In-person / Remote switch stacks its icons above the labels. Tab bar labels are capped at 15 px so the five tabs stay on one line (each tab also has an icon). Browser zoom and iPhone zoom keep working on top of these settings.

## Touch targets

Buttons are at least 44 × 44 pt (36 pt small buttons get an extra hit area). Checked visually at 390 × 844 (iPhone 12–16 size) in every theme and text size.

## Beta 2.0 additions

- The on-job timer and the ASAP bonus countdown have spoken labels ("Time since start: 50 minutes"), and the big Complete button announces its state (disabled while waiting for confirmation).
- The update banner is a single button with a full spoken label ("A new version of Odd Job is ready. Tap to update. Your saved data is kept.").
- Bonus, safety and review-tag screens were checked visually in Classic lavender at standard text and in Dark at extra-large text at 390 × 844.

## Known limits

- Screen readers (VoiceOver/TalkBack): labels and roles are set, but no full screen-reader session has been carried out yet.
- Demo job illustrations keep their own (light) colours in Dark mode.
- In Expo Go (native), only "Match my phone" applies for now; chosen themes and text sizes apply in the web app.
