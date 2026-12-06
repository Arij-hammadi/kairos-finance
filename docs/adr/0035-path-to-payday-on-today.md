# ADR 0035: Path to payday on the Today card

- **Status:** Accepted (refines ADR 0029)
- **Date:** 2026-12-06

## Context

The Today card showed the days until payday as a row of identical blocks. It said how many
days were left but not what the daily amount means for the balance, and it felt static.

## Decision

- **A path instead of blocks:** `PaydayPath` draws the money left each day if the user spends
  exactly the daily amount: it starts from the spendable balance, steps down on each bill due
  before payday and lands on the goal savings (a dashed jasmine line) at payday. It only draws
  figures the API already computed (ADR 0024); it decides nothing.
- **Alive, not noisy:** the line is revealed once when the card appears, the daily amount counts
  up, and today pulses slowly. Pointing at a day (mouse, finger, or the arrow keys) shows what
  will be left that day. With "reduce motion", nothing moves.
- **Accessible:** the chart is a keyboard slider (`role="slider"`) whose value is read aloud
  ("Fri 18 Dec: 3,495.179 TND left, Spotify paid").
- **Privacy screen kept:** in a session that is not trusted, the bubble and the goal line show
  no amount (ADR 0029).
- **Raised card:** the blue card gets the same raised look as the other cards, with a deeper
  blue shadow. Bills become small pills.

## Consequences

- Bills due after payday are listed but not drawn: they are paid from the next pay.
