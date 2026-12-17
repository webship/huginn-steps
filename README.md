# huginn-steps

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/huginn-steps) · [GitHub](https://github.com/webship/huginn-steps) · [Issues](https://github.com/webship/huginn-steps/issues) · [Releases](https://github.com/webship/huginn-steps/releases) · [Docs](https://webship.co/docs/webship-js/2.0.x/huginn-step-definitions) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

<p align="center"><img src="https://raw.githubusercontent.com/webship/huginn-steps/2.0.x/assets/logo.svg" alt="Huginn logo: this pack supports Huginn" width="96"></p>

Cucumber step definitions for Huginn, for [webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser
automation harness built on Playwright and Cucumber-js.

Huginn runs agents that watch, gather and act on a person's behalf: agents pass events to one another, a scenario
groups them, and a dry run shows what an agent would make before it runs on its own. The steps drive Huginn's own
pages the way a person does, and keep the admin's password, every password a scenario makes, the session cookie and
the CSRF tokens out of their words, their messages, their failures and the reports:

- **signing in and out:** as the admin (its password read from a file only you can read) or as a user the scenario
  made; the check that the browser is signed out;
- **users:** made by the admin with a random password kept in memory, deactivated and refused at sign-in, listed in
  the admin's user list; removed at the scenario's end;
- **agents:** made through the New Agent form (the type picked, its options waited for, its sources chosen), listed
  or not, disabled and enabled, deleted;
- **events:** sent by hand from a manual agent, found in an agent's events with a value at a key;
- **dry runs:** with the agent's latest received event, and the event it would create;
- **scenarios:** made with their agents, the agents a scenario holds, and its export (the JSON a person shares);
- **the service as a whole:** its session cookie's flags for the page's scheme, and no request outside its address.

Every agent, scenario and user a scenario makes is removed at its end, through the admin's own pages: the pack needs
no back door and no console.

No step phrase names the platform: a scenario reads `When I create a "Manual Event Agent" agent named "Field Gauge" in
the automation service` and `Then the dry run should create an event with "message" "Tide spring at 2.4 m"`.

## Requirements

- Node.js 24 or newer.
- webship-js 2.0.20 or newer.
- A Huginn service and its admin's password in a file only you can read. The pack is proven on Huginn's dated release
  **v2026.11.30**, from its official image on GHCR by digest, with PostgreSQL 17.

### Huginn's releases, and a newer one

Huginn has published dated releases since August 2026 (v2026.08.27 … v2026.11.30), often weeks apart; the one before
them was v2022.08.18. Its images now come from GHCR (`ghcr.io/huginn/huginn`): Docker Hub's `huginn/huginn` shows a
warning on every page that the images have moved there.

The demo pins one release by its digest, in one place (`.github/scripts/build-demo.sh`). To take a newer dated
release: read its digest (`docker buildx imagetools inspect ghcr.io/huginn/huginn:v<date>`, or the release's package
page), put it and the release's name in that line of the script and in the CI matrix, and run the suite on it: the
pull request is green when the steps hold on the new release.

## Install

```bash
npm install --save-dev webship-js @webship-js/huginn-steps
```

List its step definitions in `cucumber.js`, after webship-js's own, and tell it the admin and where its password is:

```js
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/huginn-steps/tests/step-definitions/**/*.js',
  'tests/step-definitions/**/*.js',
],
worldParameters: {
  launchUrl: 'https://agents.ddev.site',
  automationService: {
    username: 'admin',
    passwordFile: '.webship-huginn/admin-password',   // or HUGINN_PASSWORD_FILE in the environment
  },
},
```

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-huginn`](https://webship.co/docs/webship-workspace/1.0.x/plugins/huginn) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-huginn#install).

## Quick start

```gherkin
Feature: Agents that pass a reading along

  Scenario: An event sent by hand reaches the agent that formats it
    Given I am signed in to the automation service as its admin
    When I create a "Manual Event Agent" agent named "Field Gauge" in the automation service
    And I create a "Event Formatting Agent" agent named "Field Formatter" in the automation service from the source "Field Gauge"
    And I send this event from the agent "Field Gauge" in the automation service:
      """
      {"tide": "neap", "height": "1.1 m"}
      """
    Then the automation service should show an event from "Field Gauge" with "tide" "neap"
    When I dry run the agent "Field Formatter" with its latest received event
    Then the dry run should create an event with "agent" "ManualEventAgent"
```

## From nothing to a green run

```bash
git clone https://github.com/webship/huginn-steps.git && cd huginn-steps
npm ci && npx playwright install chromium
( umask 077 ; openssl rand -hex 24 > ~/.huginn-demo-password ; openssl rand -hex 64 > ~/.huginn-demo-secret )
HUGINN_DEMO_PASSWORD_FILE=~/.huginn-demo-password HUGINN_DEMO_SECRET_FILE=~/.huginn-demo-secret \
  bash .github/scripts/build-demo.sh 2026.11.30          # the demo at http://127.0.0.1:8783
HUGINN_PASSWORD_FILE=~/.huginn-demo-password npx cucumber-js
HUGINN_PASSWORD_FILE=~/.huginn-demo-password npm run test:must-fail
bash .github/scripts/remove-demo.sh 2026.11.30
```

### The demo

`.github/scripts/build-demo.sh` runs Huginn v2026.11.30 from GHCR by digest (its web server and its job worker in one
container, capped at 1 GB) and PostgreSQL 17 by digest (384 MB) on a network of their own. It does not run Huginn's
default seed, whose agents fetch other sites on a schedule. `demo/huginn-demo.rb` makes, through the app's own
`rails runner`:

- the admin, its password given on the script's input (never on a command line, never in a file the app keeps);
- a scenario of made-up agents that use no network, "Webship Field Station": a manual "Webship Tide Gauge", a
  "Webship Tide Formatter" that formats its readings, and a "Webship High Tide Alert" on spring tides;
- one reading of the gauge (a spring tide, 2.4 m), passed along them once, so a dry run has an event to take.

### What the suite tests

6 scenarios in `tests/features/`: the admin's session and cookie, a user made, signed in, deactivated and refused, an
event sent by hand and found, a dry run, an agent disabled, enabled and deleted, the demo's scenario and its export,
and a scenario made of new agents. Run twice, it passes twice: what a scenario makes is removed at its end.

## Users and roles

The accounts this suite signs in as, each with a real role of Huginn (the build makes them with its own tools).

| User | Role in Huginn | What they can do |
| --- | --- | --- |
| `admin` | admin flag | Users, jobs, all agents |
| `user` | (not admin) | Own agents and scenarios |

Roles as Huginn documents them: https://github.com/huginn/huginn/blob/master/db/migrate/20120728215449_add_admin_to_users.rb

## Settings

All in `worldParameters.automationService` of `cucumber.js`:

| Setting | Default | What it is |
| --- | --- | --- |
| `username` | `admin` | The admin's username. |
| `passwordFile` | (none) | A file holding the admin's password; `HUGINN_PASSWORD_FILE` in the environment wins. |

## Steps

### `huginn-session.steps.js` (8)

- `Given I am signed in to the automation service as its admin`
- `Given the automation service has a user "<name>"`
- `Given I am signed in to the automation service as "<name>"`
- `When I sign out of the automation service`
- `Then I should be signed out of the automation service`
- `When I deactivate the user "<name>" in the automation service`
- `Then the automation service should refuse to sign in "<name>"`
- `Then the automation service's session cookie should be safe for its scheme`

### `huginn-agents.steps.js` (9)

- `When I create a "<type>" agent named "<name>" in the automation service` (optionally `from the source "<A>"` / `from the sources "<A>" and "<B>"`)
- `Then the automation service should list the agent "<name>"` / `should not list`
- `When I disable the agent "<name>" in the automation service` / `enable`
- `Then the agent "<name>" should be disabled in the automation service` / `should not be disabled`
- `When I delete the agent "<name>" from the automation service`
- `When I send this event from the agent "<name>" in the automation service:` (a JSON doc string)
- `Then the automation service should show an event from "<name>" with "<key>" "<value>"`
- `When I dry run the agent "<name>" with its latest received event`
- `Then the dry run should create an event with "<key>" "<value>"`

### `huginn-scenarios.steps.js` (5)

- `When I create a scenario "<name>" with the agents "<A>" and "<B>" in the automation service`
- `Then the scenario "<name>" should hold the agents "<A>" and "<B>"`
- `Then the export of the scenario "<name>" should name the agents "<A>" and "<B>"`
- `Then the automation service should list the user "<name>"`
- `Then the automation service should make no outside requests`

Each step's JSDoc in `tests/step-definitions/` gives five examples of its phrasing.

## Secrets

- The admin's password is read from its file at the run, and never written anywhere by the pack.
- A user a scenario makes gets a random password, kept in memory for that scenario; the user is removed at its end.
- The session cookie's value and every page's CSRF token are masked in every failure (with webship-js's own
  `Page:` line), in webship-js's list of the browser's errors, and in the reports.
- The sign-in sets the password on its field from inside the page, never through an action that types it (an
  action's arguments are what a trace keeps): `npm run test:secrets` checks every step file for it.
- No Playwright trace and no HAR file: they would keep the session cookie and the sign-in's form.
- `npm run test:must-fail` scans the runs' output and reports for the admin's password, a session cookie's value and
  a CSRF token.

## What a run leaves behind

The reports in `tests/reports/`, and a screenshot of a failed step in `screenshots/`. On the service: nothing — the
agents, scenarios and users a scenario made are removed at its end.

## Licence of the platform

Huginn is MIT. This pack carries no code of it.

## Phrases shared with other packs

None: every step names "the automation service", an agent, a dry run or a scenario's export, and none of the 79 packs
checked shares a phrase with this one.

## Testing this package

```bash
npm run test:examples     # each step's five examples match its own definition only
npm run test:paths        # a feature named on the command line runs alone
npm run test:secrets      # no step types a password through an action (a trace would keep it)
npx cucumber-js --dry-run # no undefined or ambiguous step
npx cucumber-js           # the suite (the demo up, HUGINN_PASSWORD_FILE set)
npm run test:must-fail    # the assertions that must fail, each with its message and a hint, and the leak scan
```

CI runs all of them on Huginn v2026.11.30.

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT. See [LICENSE](LICENSE).

## Logo

The logo is Huginn's own icon (`media/huginn-icon.svg` of github.com/huginn/huginn, at the release v2026.11.30),
unmodified. It is part of Huginn's repository, under its MIT licence ("Copyright (c) 2013, Andrew Cantino (Iteration
Labs, LLC)"); that licence's notice applies to it, and it is not covered by this package's licence.

---

Huginn and its logo belong to the Huginn project. This project is not endorsed by or affiliated with Huginn or its
maintainers.
