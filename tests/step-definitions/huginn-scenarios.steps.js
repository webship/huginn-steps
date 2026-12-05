'use strict';

// Scenarios: made with their agents through the New Scenario form, the agents a scenario holds, and its export (the
// JSON a person downloads to share it). Also the users the admin lists, and the check that the pages ask no other site.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./huginn-support');
const { users } = require('./huginn-session.steps');

/** The page user's scenarios, by name: { name: id }. */
async function scenarioIds(world) {
  const res = await world.page.context().request.get(`${h.base(world)}/scenarios.json`, { failOnStatusCode: false, timeout: h.WAIT.request });
  if (res.status() !== 200) throw h.failure(world.page, `The automation service's scenario list answered ${res.status()}.`, { hint: 'Sign in first.' });
  const out = {};
  for (const s of await res.json()) out[s.name] = s.id;
  return out;
}

/**
 * Make a scenario with the New Scenario form: its name and its agents (by name), saved, and waited for until the
 * service says it was created. Removed at the scenario's end (its agents stay).
 *
 * Example #1: When I create a scenario "Night Watch" with the agents "Field Gauge" and "Field Formatter" in the automation service
 * Example #2: And I create a scenario "Tide Tables" with the agent "Webship Tide Gauge" in the automation service
 * Example #3: When we create a scenario "Shore Survey" with the agents "Field Gauge", "Field Formatter" and "Field Alert" in the automation service
 * Example #4: And we create a scenario "Dawn Count" with the agent "Night Gauge" in the automation service
 * Example #5: * I create a scenario "Night Watch" with the agents "Night Gauge" and "Night Formatter" in the automation service
 *
 */
When(/^(?:I|we) create a scenario "([^"]+)" with the agents? ((?:"[^"]*"(?:, | and )?)+) in the automation service$/, async function (name, list) {
  const page = this.page;
  const wanted = h.names(list);
  await page.goto(`${h.base(this)}/scenarios/new`, { waitUntil: 'domcontentloaded' });
  if (!(await page.locator('#scenario_name').count())) throw h.failure(page, 'The automation service shows no New Scenario form.', { hint: 'Sign in first.' });
  await page.fill('#scenario_name', name);
  const offered = (await page.locator('#scenario_agent_ids option').allInnerTexts()).map((t) => t.trim());
  const missing = wanted.filter((a) => !offered.includes(a));
  if (missing.length) throw h.failure(page, `The automation service offers no agent ${missing.map((a) => `"${a}"`).join(', ')} for a scenario.`, { hint: 'A scenario holds agents of the user signed in: make them first.' });
  await page.selectOption('#scenario_agent_ids', wanted.map((label) => ({ label })));
  this.asScenarios.push(name);
  // As on the New Agent form: the field is left first, and Save Scenario pressed as its own button.
  await page.locator('#scenario_name').press('Tab');
  await Promise.all([
    page.waitForURL((u) => !u.pathname.endsWith('/scenarios/new'), { timeout: h.WAIT.form }).catch(() => {}),
    page.locator('form input[type=submit][value="Save Scenario"]').evaluate((b) => b.click()),
  ]);
  await page.waitForLoadState('domcontentloaded');
  const said = await h.alerts(page);
  if (!said.some((t) => t.includes('This Scenario was successfully created.'))) {
    const errors = await page.locator('#error_explanation li, .has-error .help-block').allInnerTexts();
    throw h.failure(page, `The automation service did not create the scenario "${name}": ${[...errors, ...said.filter((t) => !/^Warning!/.test(t))].join(' ') || 'no notice'}.`, { hint: 'A scenario\'s name is one per user.' });
  }
});

/**
 * A scenario holds exactly these agents (in any order), as its page lists them.
 *
 * Example #1: Then the scenario "Night Watch" should hold the agents "Field Gauge" and "Field Formatter"
 * Example #2: And the scenario "Webship Field Station" should hold the agents "Webship Tide Gauge", "Webship Tide Formatter" and "Webship High Tide Alert"
 * Example #3: Then the scenario "Tide Tables" should hold the agent "Webship Tide Gauge"
 * Example #4: And the scenario "Shore Survey" should hold the agents "Field Gauge", "Field Formatter" and "Field Alert"
 * Example #5: * the scenario "Dawn Count" should hold the agent "Night Gauge"
 *
 */
Then(/^the scenario "([^"]+)" should hold the agents? ((?:"[^"]*"(?:, | and )?)+)$/, async function (name, list) {
  const page = this.page;
  const wanted = h.names(list).sort();
  const id = (await scenarioIds(this))[name];
  if (!id) throw h.failure(page, `The automation service has no scenario "${name}" for the user signed in.`, { hint: 'Check its name, or make it first.' });
  await page.goto(`${h.base(this)}/scenarios/${id}`, { waitUntil: 'domcontentloaded' });
  // Each row's agent: its first link to an agent's page (the row also carries the scenarios' own tags).
  const held = (await page.evaluate(() => [...document.querySelectorAll('table tr')].map((r) => {
    const a = r.querySelector('a[href^="/agents/"]');
    return a ? a.textContent.trim() : null;
  }).filter(Boolean))).sort();
  if (JSON.stringify(held) !== JSON.stringify(wanted)) {
    throw h.failure(page, `The scenario "${name}" holds ${held.length ? held.map((a) => `"${a}"`).join(', ') : 'no agent'}, not ${wanted.map((a) => `"${a}"`).join(', ')}.`, { hint: 'Edit the scenario to add or take away agents; deleting an agent takes it out of its scenarios.' });
  }
});

/**
 * The scenario's export (the JSON its Share and Export give, as a person downloads it) names exactly these agents, and
 * carries no secret of the user (no credential's value).
 *
 * Example #1: Then the export of the scenario "Night Watch" should name the agents "Field Gauge" and "Field Formatter"
 * Example #2: And the export of the scenario "Webship Field Station" should name the agents "Webship Tide Gauge", "Webship Tide Formatter" and "Webship High Tide Alert"
 * Example #3: Then the export of the scenario "Tide Tables" should name the agent "Webship Tide Gauge"
 * Example #4: And the export of the scenario "Shore Survey" should name the agents "Field Gauge", "Field Formatter" and "Field Alert"
 * Example #5: * the export of the scenario "Dawn Count" should name the agent "Night Gauge"
 *
 */
Then(/^the export of the scenario "([^"]+)" should name the agents? ((?:"[^"]*"(?:, | and )?)+)$/, async function (name, list) {
  const page = this.page;
  const wanted = h.names(list).sort();
  const id = (await scenarioIds(this))[name];
  if (!id) throw h.failure(page, `The automation service has no scenario "${name}" for the user signed in.`, { hint: 'Check its name, or make it first.' });
  const res = await page.context().request.get(`${h.base(this)}/scenarios/${id}/export`, { failOnStatusCode: false, timeout: h.WAIT.request });
  if (res.status() !== 200) throw h.failure(page, `The export of the scenario "${name}" answered ${res.status()}.`, { hint: 'Only the scenario\'s owner, or anyone for a public one, may export it.' });
  let data;
  try { data = await res.json(); } catch (e) { throw h.failure(page, `The export of the scenario "${name}" is not JSON.`, { hint: 'Its export is /scenarios/<id>/export.' }); }
  const named = (data.agents || []).map((a) => a.name).sort();
  if (JSON.stringify(named) !== JSON.stringify(wanted)) {
    throw h.failure(page, `The export of the scenario "${name}" names ${named.length ? named.map((a) => `"${a}"`).join(', ') : 'no agent'}, not ${wanted.map((a) => `"${a}"`).join(', ')}.`, { hint: 'The export holds the scenario\'s agents and the links between them.' });
  }
  const text = JSON.stringify(data);
  for (const s of this.asSecrets) if (s && text.includes(s)) throw h.failure(page, `The export of the scenario "${name}" holds a secret of the user.`, { hint: 'An export must carry no password or credential\'s value.' });
});

/**
 * The admin's user list shows a user of this name. The page must be signed in as the admin.
 *
 * Example #1: Then the automation service should list the user "field-observer"
 * Example #2: And the automation service should list the user "admin"
 * Example #3: Then the automation service should list the user "tide-reader"
 * Example #4: And the automation service should list the user "night-watch"
 * Example #5: * the automation service should list the user "bird-counter"
 *
 */
Then(/^the automation service should list the user "([^"]+)"$/, async function (name) {
  const page = this.page;
  await page.goto(`${h.base(this)}/admin/users`, { waitUntil: 'domcontentloaded' });
  if (!new URL(page.url()).pathname.startsWith('/admin/users')) throw h.failure(page, 'The automation service did not show its user list.', { hint: 'Only its admin sees /admin/users: sign in as the admin.' });
  const names = (await page.locator('table tr td:first-child').allInnerTexts()).map((t) => t.trim());
  if (!names.includes(name)) throw h.failure(page, `The automation service lists no user "${name}" (it lists ${names.length}: ${names.slice(0, 8).map((n) => `"${n}"`).join(', ')}).`, { hint: 'Check the user\'s name.' });
});

/**
 * The pages the browser opened in this scenario sent no request outside the service's own address (data:, blob: and
 * about: aside).
 *
 * Example #1: Then the automation service should make no outside requests
 * Example #2: And the automation service should make no outside requests
 * Example #3: Then the automation service should make no outside requests
 * Example #4: And the automation service should make no outside requests
 * Example #5: * the automation service should make no outside requests
 *
 */
Then(/^the automation service should make no outside requests$/, async function () {
  const own = new URL(h.base(this)).origin;
  const outside = [...new Set((this.asRequests || []).filter((u) => /^https?:/.test(u) && new URL(u).origin !== own).map((u) => { const x = new URL(u); return `${x.origin}${x.pathname}`; }))];
  if (outside.length) {
    throw h.failure(this.page, `The automation service's pages asked ${outside.length} address(es) outside ${own}: ${outside.slice(0, 8).join(', ')}.`, {
      hint: 'The pages of the service itself load nothing from other sites; an agent\'s own content shown in a page (a Website Agent\'s images) may.',
    });
  }
});

module.exports = { scenarioIds, users };
