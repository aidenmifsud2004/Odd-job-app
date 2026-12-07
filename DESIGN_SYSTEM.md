# Odd Job — Design system

Calm, friendly and trustworthy. Lavender is the dominant background, muted purple marks actions, dark plum carries text. No gradients, no saturated colours, no clutter. Tokens live in [`src/theme/tokens.ts`](src/theme/tokens.ts); components in [`src/components/ui/`](src/components/ui/).

## Brand

- **Wordmark:** lowercase **odd job.** — heavy weight, tight letter spacing, the full stop in primary purple (`Wordmark` component).
- **Tagline:** A little help. A little extra.
- **Beta indicator:** a small **BETA** pill next to the wordmark (tap for beta information). Simulated money is always labelled "(simulated)".

## Colour

| Token | Hex | Use |
|---|---|---|
| `background` | `#EAE4F6` | Main lavender background |
| `backgroundDeep` | `#E1D9F0` | Pressed rows, inset areas |
| `surface` | `#F7F4FC` | Cards, sheets, inputs |
| `white` | `#FFFFFF` | Text on primary, highlights |
| `primary` | `#7863A6` | Buttons, active icons, links |
| `primaryPressed` | `#665393` | Pressed primary |
| `primaryDark` | `#5A4888` | Prices and emphasis on light surfaces |
| `primarySoft` | `#DDD3EF` | Selected chips, soft fills, icon tiles |
| `secondary` | `#A99AC8` | Secondary accents |
| `text` | `#30263E` | Main text (dark plum) |
| `textSecondary` | `#645575` | Supporting text |
| `textMuted` | `#6E6182` | Captions, placeholders |
| `border` | `#D8CFE8` | Card and input borders |
| `borderStrong` | `#C3B6DA` | Dividers needing more contrast, sheet handle |
| `success` / `successSoft` | `#3D6A51` / `#DCEBE2` | Released, completed |
| `warning` / `warningSoft` | `#755720` / `#F1E7D3` | ASAP, awaiting, countdowns |
| `danger` / `dangerSoft` | `#923F4E` / `#F3DDE1` | Errors, disputes, destructive actions |

State colours are deliberately muted. Never use yellow/charcoal combinations or bright saturated hues.

**Contrast (WCAG 2.1, measured):** text on background 11.5:1 · textSecondary on surface 6.2:1 · white on primary 5.1:1 · primaryDark on background 6.2:1 · textMuted on background 4.6:1 · each state colour on its soft fill ≥ 5:1. All meet AA for normal text. Primary purple (`#7863A6`) on lavender is 4.1:1, so it is used for icons and button fills, while text links and outline/ghost buttons use `primaryDark`.

## Typography

System font (San Francisco on iOS, Roboto on Android). Sizes: 11 · 13 · 15 · 17 · 20 · 24 · 30. `Text` variants:

| Variant | Size / weight | Use |
|---|---|---|
| `display` | 30 / 700 | Rare hero moments |
| `title` | 24 / 700 | Screen titles inside content |
| `heading` | 20 / 600 | Section headings |
| `subheading` | 17 / 600 | Card titles |
| `body` / `bodyStrong` | 15 / 400–600 | Default text |
| `label` | 13 / 600 | Form labels, section labels |
| `caption` | 13 / 400, secondary colour | Supporting text |
| `price` / `priceLarge` | 17 or 24 / 700, primaryDark | Money |

Text respects the device's font-size setting.

## Spacing, radius, elevation

- Spacing scale: 2 · 4 · 8 · 12 · 16 · 20 · 24 · 32. Screen padding 16.
- Radius: 8 (small) · 12 (inputs) · 16 (cards) · 22 (sheets) · pill.
- Shadows are soft and plum-tinted; only the centre **Post a job** button is "raised".
- Minimum touch target **44 × 44**.

## Icons

Ionicons **outline** style everywhere (filled only for the active tab and stars). Category icons are defined with each category.

## Layout patterns

- **Bottom navigation:** Explore · My jobs · (raised circular **+ Post a job**) · Inbox · Profile. Active tab: filled icon in primary, bold label. Inbox shows a dot for unread messages.
- **Header:** centred title with optional subtitle, back chevron on the left, optional action on the right.
- **Cards:** `surface` background, 1px `border`, radius 16, padding 16.
- **Sheets:** bottom sheets for sort, filters, location and offers — drag handle, title, close button, sticky footer actions.
- **Footers:** primary actions sit in a sticky footer above the safe area.
- **Lists:** compact job cards (icon tile · title · category · duration · markers · price + pricing type).
- **Conditional money (ASAP bonus):** always a separate line from the guaranteed payment, labelled "(guaranteed)" and "(conditional)" or "only if completed within …". Cards show it discreetly as small "+€10 bonus" text under the price; job details, apply, checkout and the booking show the full conditions (`BonusInfo`, `BonusStatusLine`). Use the `flash-outline` icon and the normal badge tones; no bright colours or urgency styling.
- **Progressive disclosure:** optional extras (bonus, multi-day, scheduling notes) stay collapsed behind a "No / Add" choice until the person asks for them.
- **Update banner:** a small primary-coloured card at the top of the screen ("A new version is ready · Tap to update"), web only.

## Components

`Text`, `Icon`, `Button` (primary, secondary, outline, ghost, danger; sizes sm/md/lg; loading state), `IconButton` (with badge), `Card` / `PressableCard`, `Badge` (tones: primary, neutral, muted, success, warning, danger), `Chip` (selectable, with icon), `Avatar` (photo or initials on soft purple), `Input` (label, prefix, helper, error, counter), `Screen` (safe area, scroll, pull-to-refresh, keyboard handling, footer), `Header`, `Loading`, `ErrorState`, `EmptyState`, `Stars`, `RatingPill`, `StarInput`, `Divider`, `Section`, `InfoRow`, `ListRow`, `Notice`, `Wordmark`, `BetaPill`, `SegmentedControl`, `ProgressSteps`, `KeyValue`, `Sheet`, `SmartImage`, `DateTimeSelector`, `LocalityField`. Feedback: `confirm()`, `prompt()` dialogs and `toast()` via `useFeedback()`.

## States

Every data screen has a **loading** state (spinner), an **error** state (friendly message + "Try again") and an **empty** state (outline icon, short title, one helpful sentence, optional action). Database errors are never shown raw.

Confirmation dialogs are required for: payment, starting a job, marking a job complete, requesting completion, cancelling a booking, raising a dispute, disputing a review or a withheld bonus, calling 112, withdrawing a listing, resetting demo data, deleting the account. Buttons show a spinner and ignore repeated taps while working.

## Voice and copy

- British English: *organise, colour, favourite, cancelled*. Euro with two decimals (`€43.20`), 24-hour times (`14:30`), dates like `Sun 6 Dec 2026`.
- Short, warm, plain sentences. Say what happens next ("You'll get a notification for each application").
- Always be explicit that payments are simulated; never call simulated funds "escrow" or "regulated".
- Demo content is always labelled **Demo**.
