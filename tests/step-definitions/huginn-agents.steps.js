'use strict';

// Agents: made through the New Agent form (its type picked, its options waited for), listed or not, disabled and
// enabled, deleted; events sent by hand from a manual agent and found in the event list; a dry run with the agent's
// latest received event, and the event it would create.

const { When, Then } = require('@cucumber/cucumber');
const h = require('./huginn-support');

/** The agent's id, by its name in the admin's or the page user's list (the page's own session first). */
async function agentId(world, name) {
  const res = await world.page.context().request.get(`${h.base(world)}/agents.json`, { failOnStatusCode: false, timeout: h.WAIT.request });
  if (res.status() === 200) {
    const a = (await res.json()).find((x) => x.name === name);
    if (a) return a.id;
  }
  throw h.failure(world.page, `The automation service has no agent "${name}" for the user signed in.`, { hint: 'Check its name (an agent belongs to the user who made it), or make it first.' });
}

/** The agents the page's user sees, by name: [{ name, type, working }] read from the agent list. */
async function listed(world) {
  const page = world.page;
  await page.goto(`${h.base(world)}/agents`, { waitUntil: 'domcontentloaded' });
  return page.evaluate(() => [...document.querySelectorAll('table tr')].map((r) => {
    const cells = [...r.querySelectorAll('td')];
    if (cells.length < 9) return null;
    const link = cells[1].querySelector('a');
    return { name: link ? link.textContent.trim() : '', working: cells[8].textContent.replace(/\s+/g, ' ').trim() };
  }).filter(Boolean));
}

/**
 * Make an agent with the New Agent form: its type picked from the type list (by the name the list shows), the form's
 * options waited for (the type loads them), its name, and its sources if given; saved, and waited for until the service
 * says it was created. Removed at the scenario's end.
 *
 * Example #1: When I create a "Manual Event Agent" agent named "Field Gauge" in the automation service
 * Example #2: And I create a "Event Formatting Agent" agent named "Field Formatter" in the automation service from the source "Field Gauge"
 * Example #3: When we create a "Trigger Agent" agent named "Field Alert" in the automation service from the sources "Field Formatter" and "Field Gauge"
 * Example #4: And I create a "Manual Event Agent" agent named "Night Gauge" in the automation service
 * Example #5: * I create a "Event Formatting Agent" agent named "Night Formatter" in the automation service from the source "Night Gauge"
 *
 */
When(/^(?:I|we) create an? "([^"]+)" agent named "([^"]+)" in the automation service(?: from the sources? ((?:"[^"]*"(?:, | and )?)+))?$/, async function (type, name, sources) {
  const page = this.page;
  await page.goto(`${h.base(this)}/agents/new`, { waitUntil: 'domcontentloaded' });
  if (!(await page.locator('#agent_type').count())) throw h.failure(page, 'The automation service shows no New Agent form.', { hint: 'Sign in first.' });
  const types = await page.locator('#agent_type option').allInnerTexts();
  if (!types.map((t) => t.trim()).includes(type)) {
    throw h.failure(page, `The automation service has no agent type "${type}".`, { hint: `Its types read like "Manual Event Agent", "Event Formatting Agent", "Trigger Agent" (${types.length - 1} in all).` });
  }
  // Picking a type loads its options and its form over the network: wait for that answer before anything else.
  const loaded = page.waitForResponse((r) => r.url().includes('/agents/type_details'), { timeout: h.WAIT.form }).catch(() => null);
  await page.selectOption('#agent_type', { label: type });
  await loaded;
  await page.waitForFunction(() => { const s = document.querySelector('.json-editor-status'); return !s || /Valid/.test(s.textContent); }, null, { timeout: h.WAIT.form }).catch(() => {});
  await page.fill('#agent_name', name);
  const wanted = sources ? h.names(sources) : [];
  if (wanted.length) {
    const offered = (await page.locator('#agent_source_ids option').allInnerTexts()).map((t) => t.trim());
    const missing = wanted.filter((s) => !offered.includes(s));
    if (missing.length) throw h.failure(page, `The automation service offers no source ${missing.map((s) => `"${s}"`).join(', ')} for this agent.`, { hint: 'A source must be an agent of the user that creates events.' });
    await page.selectOption('#agent_source_ids', wanted.map((label) => ({ label })));
  }
  this.asAgents.push(name);
  // Leaving the name field changes the form's layout (its help appears), and a mouse click aimed at Save then lands
  // beside it: the field is left first, and Save pressed as its own button.
  await page.locator('#agent_name').press('Tab');
  await Promise.all([
    page.waitForURL((u) => !u.pathname.endsWith('/agents/new'), { timeout: h.WAIT.form }).catch(() => {}),
    page.locator('form#new_agent input[type=submit][value="Save"]').evaluate((b) => b.click()),
  ]);
  await page.waitForLoadState('domcontentloaded');
  const said = await h.alerts(page);
  if (!said.some((t) => t.includes(`'${name}' was successfully created.`))) {
    const errors = await page.locator('#error_explanation li, .has-error .help-block').allInnerTexts();
    throw h.failure(page, `The automation service did not create the agent "${name}": ${[...errors, ...said.filter((t) => !/^Warning!/.test(t))].join(' ') || 'no notice'}.`, {
      hint: 'Check the agent\'s name (one per user) and its options; a type that needs options of its own (an API key, a URL) refuses its defaults.',
    });
  }
});

/**
 * The agent list of the user signed in shows (or does not show) an agent of this name.
 *
 * Example #1: Then the automation service should list the agent "Field Gauge"
 * Example #2: And the automation service should list the agent "Webship Tide Gauge"
 * Example #3: Then the automation service should not list the agent "Field Gauge"
 * Example #4: And the automation service should not list the agent "Night Gauge"
 * Example #5: * the automation service should list the agent "Webship Tide Formatter"
 *
 */
Then(/^the automation service should( not)? list the agent "([^"]+)"$/, async function (not, name) {
  const rows = await listed(this);
  const found = rows.some((r) => r.name === name);
  if (found === Boolean(not)) {
    throw h.failure(this.page, `The automation service ${found ? 'lists' : 'does not list'} the agent "${name}" (it lists ${rows.length} agent(s)${rows.length ? `: ${rows.slice(0, 8).map((r) => `"${r.name}"`).join(', ')}` : ''}).`, {
      hint: 'The agent list shows the agents of the user signed in; a disabled agent is listed too unless the list hides disabled agents.',
    });
  }
});

/**
 * Disable or enable an agent from its page (its Actions menu, the confirm answered), and wait for its page again.
 *
 * Example #1: When I disable the agent "Field Gauge" in the automation service
 * Example #2: And I enable the agent "Field Gauge" in the automation service
 * Example #3: When we disable the agent "Night Gauge" in the automation service
 * Example #4: And we enable the agent "Night Gauge" in the automation service
 * Example #5: * I disable the agent "Field Formatter" in the automation service
 *
 */
When(/^(?:I|we) (disable|enable) the agent "([^"]+)" in the automation service$/, async function (what, name) {
  const page = this.page;
  const id = await agentId(this, name);
  await page.goto(`${h.base(this)}/agents/${id}`, { waitUntil: 'domcontentloaded' });
  const label = what === 'disable' ? 'Disable agent' : 'Enable agent';
  await page.locator('.dropdown-toggle', { hasText: 'Actions' }).first().click();
  const item = page.locator('.dropdown-menu a', { hasText: label }).first();
  if (!(await item.count()) || !(await item.isVisible())) {
    throw h.failure(page, `The agent "${name}" offers no "${label}": it is ${what}d already.`, { hint: `Its Actions menu offers ${what === 'disable' ? 'Enable' : 'Disable'} agent instead.` });
  }
  await item.click();
  const modal = page.locator('.modal.in, .modal.show').filter({ has: page.locator('input[type=submit][value="Yes"]') }).first();
  await modal.waitFor({ timeout: h.WAIT.element });
  await Promise.all([page.waitForLoadState('domcontentloaded'), modal.locator('input[type=submit][value="Yes"]').click()]);
  await page.waitForURL((u) => u.pathname === `/agents/${id}`, { timeout: h.WAIT.form }).catch(() => {});
});

/**
 * The agent list shows the agent as disabled (or not: working, or not yet known).
 *
 * Example #1: Then the agent "Field Gauge" should be disabled in the automation service
 * Example #2: And the agent "Field Gauge" should not be disabled in the automation service
 * Example #3: Then the agent "Night Gauge" should be disabled in the automation service
 * Example #4: And the agent "Night Gauge" should not be disabled in the automation service
 * Example #5: * the agent "Field Formatter" should be disabled in the automation service
 *
 */
Then(/^the agent "([^"]+)" should( not)? be disabled in the automation service$/, async function (name, not) {
  const row = (await listed(this)).find((r) => r.name === name);
  if (!row) throw h.failure(this.page, `The automation service does not list the agent "${name}".`, { hint: 'Make it first, or check its name.' });
  const disabled = /Disabled/.test(row.working);
  if (disabled === Boolean(not)) {
    throw h.failure(this.page, `The agent "${name}" is ${disabled ? '' : 'not '}disabled: its Working? column says "${row.working}".`, { hint: 'Disable or enable it from its Actions menu.' });
  }
});

/**
 * Delete an agent from its page (its Actions menu's Delete agent, the browser's confirm answered), and wait for the
 * agent list.
 *
 * Example #1: When I delete the agent "Field Gauge" from the automation service
 * Example #2: And I delete the agent "Field Formatter" from the automation service
 * Example #3: When we delete the agent "Night Gauge" from the automation service
 * Example #4: And we delete the agent "Night Formatter" from the automation service
 * Example #5: * I delete the agent "Field Alert" from the automation service
 *
 */
When(/^(?:I|we) delete the agent "([^"]+)" from the automation service$/, async function (name) {
  const page = this.page;
  const id = await agentId(this, name);
  await page.goto(`${h.base(this)}/agents/${id}`, { waitUntil: 'domcontentloaded' });
  await page.locator('.dropdown-toggle', { hasText: 'Actions' }).first().click();
  // Its Delete agent is a link that sends a DELETE once the browser's own confirm is answered.
  page.once('dialog', (d) => d.accept().catch(() => {}));
  await Promise.all([
    page.waitForURL((u) => u.pathname === '/agents', { timeout: h.WAIT.form }).catch(() => {}),
    page.locator('.dropdown-menu a', { hasText: 'Delete agent' }).first().click(),
  ]);
  await page.waitForLoadState('domcontentloaded');
});

/**
 * Send an event by hand from a manual agent's page: its payload (the JSON of the doc string) in the event form, sent,
 * and waited for until the service answers it.
 *
 * Example #1: When I send this event from the agent "Field Gauge" in the automation service:
 * Example #2: And I send this event from the agent "Night Gauge" in the automation service:
 * Example #3: When we send this event from the agent "Field Gauge" in the automation service:
 * Example #4: And we send this event from the agent "Night Gauge" in the automation service:
 * Example #5: * I send this event from the agent "Field Gauge" in the automation service:
 *
 */
When(/^(?:I|we) send this event from the agent "([^"]+)" in the automation service:$/, async function (name, doc) {
  const page = this.page;
  let payload;
  try { payload = JSON.stringify(JSON.parse(doc)); } catch (e) {
    throw h.friendly({ message: `The event to send is not JSON: ${e.message}`, hint: 'Give it as a JSON object in the step\'s doc string.' });
  }
  const id = await agentId(this, name);
  await page.goto(`${h.base(this)}/agents/${id}`, { waitUntil: 'domcontentloaded' });
  const form = page.locator('#create-event-form');
  if (!(await form.count())) throw h.failure(page, `The agent "${name}" has no form to send an event by hand.`, { hint: 'Only a Manual Event Agent has one.' });
  await form.getByRole('button', { name: 'Text' }).click();
  await form.locator('.json-editor-shell [contenteditable]').first().fill(payload);
  // The editor copies its text into the form's own field a moment later: wait for it to hold this payload.
  await page.waitForFunction((want) => {
    try { return JSON.stringify(JSON.parse(document.querySelector('#payload').value)) === want; } catch (e) { return false; }
  }, payload, { timeout: h.WAIT.element }).catch(() => {});
  const answered = page.waitForResponse((r) => r.url().includes(`/agents/${id}/handle_details_post`), { timeout: h.WAIT.form });
  await form.getByRole('button', { name: 'Submit' }).click();
  const res = await answered.catch(() => null);
  if (!res || res.status() !== 200) {
    throw h.failure(page, `The automation service did not take the event from "${name}" (${res ? `it answered ${res.status()}` : 'no answer'}).`, { hint: 'Check that the payload is a JSON object.' });
  }
});

/**
 * The event list shows an event from this agent whose payload has this value at this key ("a.b" for a nested one).
 *
 * Example #1: Then the automation service should show an event from "Field Gauge" with "tide" "spring"
 * Example #2: And the automation service should show an event from "Field Formatter" with "message" "Tide spring at 2.4 m"
 * Example #3: Then the automation service should show an event from "Night Gauge" with "height" "1.1 m"
 * Example #4: And the automation service should show an event from "Field Alert" with "message" "A spring tide: Tide spring at 2.4 m"
 * Example #5: * the automation service should show an event from "Field Gauge" with "station.name" "North"
 *
 */
Then(/^the automation service should show an event from "([^"]+)" with "([^"]+)" "([^"]*)"$/, async function (name, key, value) {
  const page = this.page;
  const id = await agentId(this, name);
  let payloads = [];
  for (let i = 0; i < 10; i += 1) {
    await page.goto(`${h.base(this)}/agents/${id}/events`, { waitUntil: 'domcontentloaded' });
    payloads = (await page.locator('table td').allInnerTexts()).map((t) => t.trim()).filter((t) => t.startsWith('{'));
    const parsed = payloads.map((t) => { try { return JSON.parse(t); } catch (e) { return null; } }).filter(Boolean);
    if (parsed.some((p) => String(key.split('.').reduce((o, k) => (o == null ? o : o[k]), p)) === value)) return;
    await page.waitForTimeout(1000);
  }
  throw h.failure(page, `The automation service shows no event from "${name}" with "${key}" "${value}" (${payloads.length} event(s)${payloads.length ? `: ${payloads.slice(0, 3).map((t) => t.replace(/\s+/g, ' ').slice(0, 80)).join(' | ')}` : ''}).`, {
    hint: 'An agent that receives events makes its own only when one reaches it: check its sources, and that "Propagate immediately" is on or event propagation has run.',
  });
});

/**
 * Dry run an agent from its edit page with the latest event it received (the dry run's sample), and keep what the
 * dry run made: its events, read from the dry run's Events tab.
 *
 * Example #1: When I dry run the agent "Field Formatter" with its latest received event
 * Example #2: And I dry run the agent "Webship Tide Formatter" with its latest received event
 * Example #3: When we dry run the agent "Field Alert" with its latest received event
 * Example #4: And we dry run the agent "Night Formatter" with its latest received event
 * Example #5: * I dry run the agent "Field Formatter" with its latest received event
 *
 */
When(/^(?:I|we) dry run the agent "([^"]+)" with its latest received event$/, async function (name) {
  const page = this.page;
  const id = await agentId(this, name);
  await page.goto(`${h.base(this)}/agents/${id}/edit`, { waitUntil: 'domcontentloaded' });
  await page.locator('.agent-dry-run-button').first().click();
  const modal = page.locator('.modal.in, .modal.show').first();
  await modal.waitFor({ timeout: h.WAIT.element });
  const sample = modal.locator('.dry-run-event-sample').first();
  if (!(await sample.count())) throw h.failure(page, `The agent "${name}" has received no event to dry run with.`, { hint: 'Send an event to one of its sources first.' });
  await sample.click();
  const answered = page.waitForResponse((r) => /\/dry_runs/.test(r.url()) && r.request().method() === 'POST', { timeout: h.WAIT.form });
  await modal.getByRole('button', { name: 'Dry Run' }).click();
  const res = await answered.catch(() => null);
  if (!res || res.status() !== 200) throw h.failure(page, `The automation service did not dry run "${name}" (${res ? `it answered ${res.status()}` : 'no answer'}).`, { hint: 'Check the agent\'s options.' });
  // The dry run answers its tabs (Events, Log, Memory) as HTML in the modal: its events are the JSON of the Events tab.
  const tab = modal.locator('#tabEvents');
  await tab.waitFor({ state: 'attached', timeout: h.WAIT.element });
  const text = (await tab.innerText().catch(() => '')).trim();
  let events = [];
  try { events = JSON.parse(text); } catch (e) { events = []; }
  this.asDryRun = { agent: name, events: Array.isArray(events) ? events : [events], log: (await modal.locator('#tabLog').innerText().catch(() => '')).trim() };
});

/**
 * The last dry run would have created an event with this value at this key ("a.b" for a nested one).
 *
 * Example #1: Then the dry run should create an event with "message" "Tide spring at 2.4 m"
 * Example #2: And the dry run should create an event with "tide" "spring"
 * Example #3: Then the dry run should create an event with "message" "A spring tide: Tide spring at 2.4 m"
 * Example #4: And the dry run should create an event with "agent" "ManualEventAgent"
 * Example #5: * the dry run should create an event with "height" "2.4 m"
 *
 */
Then(/^the dry run should create an event with "([^"]+)" "([^"]*)"$/, async function (key, value) {
  const run = this.asDryRun;
  if (!run) throw h.friendly({ message: 'No dry run has run in this scenario.', hint: 'Dry run an agent first: When I dry run the agent "<name>" with its latest received event.' });
  const at = (p) => key.split('.').reduce((o, k) => (o == null ? o : o[k]), p);
  if (!run.events.some((e) => String(at(e)) === value)) {
    throw h.failure(this.page, `The dry run of "${run.agent}" created ${run.events.length} event(s), none with "${key}" "${value}"${run.events.length ? `: ${JSON.stringify(run.events).slice(0, 200)}` : ''}.`, {
      hint: 'Check the agent\'s options (its instructions, rules) against the event it was given.',
    });
  }
});

module.exports = { agentId, listed };
