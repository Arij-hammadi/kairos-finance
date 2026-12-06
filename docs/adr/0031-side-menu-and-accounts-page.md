# ADR 0031: Side menu and accounts page

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

The signed-in area grows (today, accounts, security, then goals and profile). A row of
section links cannot list every action without becoming crowded, and the consent to the
bank was hidden inside the dashboard. Early tests also showed that large type, heavy
weights and pill buttons made the pages tiring to read.

## Decision

- **Side menu, as in a cloud console:** the signed-in layout shows a menu that stays open
  on the left on wide screens: groups with small titles, one entry per page with a line
  icon, the parts of each page listed under it as deep links (`/security#two-step`, with
  router anchor scrolling), and sign-out at the bottom. A button in the top bar hides or
  shows it; on narrow screens it opens over the page and closes on Escape, on a tap
  outside or after a navigation. When hidden, the menu is `inert`.
- **Explicit grid placement:** the menu and the page have fixed grid columns, so the page
  keeps the full width when the menu is taken out of the flow on narrow screens.
- **Accounts page:** the bank consent has its own page: the accounts the bank holds for
  the user (balance, last four characters of the fictitious IBAN, total), the envelope mode
  explained when there is no savings account, and connecting or disconnecting, both
  through `StepUpService` and guarded by `requireCalmContext` in the API.
- **Calmer style:** same palette and typefaces; smaller body text, medium-weight headings,
  1.5 rem page titles, 10 px corners, 1 px borders and a thin top bar. The dashboard's
  day figure keeps its large blue card.

## Alternatives considered

- **A drawer that slides over the page:** hides the structure of the application and
  takes a click before every move; rejected after a first version.
- **Only a top navigation bar:** clear for three pages, crowded beyond; actions such as
  disconnecting the bank do not fit there.

## Consequences

- New features add one entry to the menu's list of groups (goals in Steps 11e and 11f,
  password change in Step 11g).
- Disconnecting the bank keeps the goals; connecting again creates a new simulated
  customer at the mock bank.
