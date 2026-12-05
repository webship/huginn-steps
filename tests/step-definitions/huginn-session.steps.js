'use strict';

// Signing in and out of the service, its users (made and removed through the admin's own pages, a random password in
// memory for each), deactivating a user, and the session cookie's flags.

const { Given, When, Then } = require('@cucumber/cucumber');
const h = require('./huginn-support');

/** The service's users as its admin lists them: { username: { id, email, ... } }. */
async function users(world) {
  const ctx = await h.adminRequests(world);
  const res = await ctx.get('/admin/users.json', { failOnStatusCode: false, timeout: h.WAIT.request });
  if (res.status() !== 200) throw h.failure(world.page, `The automation service's user list answered ${res.status()}.`, { hint: 'The admin of worldParameters.automationService must be an admin of the service.' });
  const out = {};
  for (const u of await res.json()) out[u.username] = u;
  return out;
}

/**
 * Sign in as the service's admin (worldParameters.automationService.username, "admin" by default), the password read
 * from its file (HUGINN_PASSWORD_FILE, or worldParameters.automationService.passwordFile).
 *
 * Example #1: Given I am signed in to the automation service as its admin
 * Example #2: And I am signed in to the automation service as its admin
 * Example #3: Given we are signed in to the automation service as its admin
 * Example #4: And we are signed in to the automation service as its admin
 * Example #5: * I am signed in to the automation service as its admin
 *
 */
Given(/^(?:I am|we are) signed in to the automation service as its admin$/, async function () {
  await h.signIn(this, h.settings(this).username, h.adminPassword(this));
});

/**
 * The service has a user of this name (its email <name>@example.com), made by its admin with a random password kept in
 * memory for the scenario; removed, with what it made, at the scenario's end. A user of this name already there is
 * refused: a scenario never takes over someone's account.
 *
 * Example #1: Given the automation service has a user "field-observer"
 * Example #2: And the automation service has a user "tide-reader"
 * Example #3: Given the automation service has a user "night-watch"
 * Example #4: And the automation service has a user "bird-counter"
 * Example #5: * the automation service has a user "weather-keeper"
 *
 */
Given(/^the automation service has a user "([a-z0-9][a-z0-9_-]{2,40})"$/, async function (name) {
  if ((await users(this))[name]) {
    throw h.failure(this.page, `The automation service already has a user "${name}": a scenario makes its own users, never takes one over.`, { hint: 'Name another user, or remove that one.' });
  }
  const password = h.newPassword(this);
  const res = await h.adminSend(this, 'POST', '/admin/users', {
    'user[username]': name, 'user[email]': `${name}@example.com`, 'user[password]': password, 'user[password_confirmation]': password,
  });
  const made = (await users(this))[name];
  if (!made) {
    throw h.failure(this.page, `The automation service did not make the user "${name}" (it answered ${res.status()}).`, { hint: 'Its admin makes users at /admin/users/new: check that the admin of the settings is an admin of the service.' });
  }
  this.asUsers[name] = { id: made.id, password };
});

/**
 * Sign in as a user the scenario made (Given the automation service has a user "<name>").
 *
 * Example #1: Given I am signed in to the automation service as "field-observer"
 * Example #2: And I am signed in to the automation service as "tide-reader"
 * Example #3: Given we are signed in to the automation service as "night-watch"
 * Example #4: And we are signed in to the automation service as "bird-counter"
 * Example #5: * I am signed in to the automation service as "weather-keeper"
 *
 */
Given(/^(?:I am|we are) signed in to the automation service as "([^"]+)"$/, async function (name) {
  const user = this.asUsers[name];
  if (!user) throw h.failure(this.page, `The scenario has made no user "${name}", so its password is not known.`, { hint: `Make it first: Given the automation service has a user "${name}".` });
  await h.signIn(this, name, user.password);
});

/**
 * Sign out with the account menu's Logout, and wait for the page that follows.
 *
 * Example #1: When I sign out of the automation service
 * Example #2: And I sign out of the automation service
 * Example #3: When we sign out of the automation service
 * Example #4: And we sign out of the automation service
 * Example #5: * I sign out of the automation service
 *
 */
When(/^(?:I|we) sign out of the automation service$/, async function () {
  if (!(await h.signOut(this))) throw h.failure(this.page, 'There is no Logout on this page of the automation service: nobody is signed in.', { hint: 'Sign in first.' });
});

/**
 * Nobody is signed in: the agent list sends the browser to the sign-in page.
 *
 * Example #1: Then I should be signed out of the automation service
 * Example #2: And I should be signed out of the automation service
 * Example #3: Then we should be signed out of the automation service
 * Example #4: And we should be signed out of the automation service
 * Example #5: * I should be signed out of the automation service
 *
 */
Then(/^(?:I|we) should be signed out of the automation service$/, async function () {
  const page = this.page;
  await page.goto(`${h.base(this)}/agents`, { waitUntil: 'domcontentloaded' });
  if (!new URL(page.url()).pathname.startsWith('/users/sign_in')) {
    throw h.failure(page, `The automation service still lets the browser in: /agents answered with ${new URL(page.url()).pathname}, not the sign-in page.`, { hint: 'Sign out with the account menu\'s Logout (a DELETE of /users/sign_out).' });
  }
});

/**
 * Deactivate a user the scenario made, from the admin's user list (its Deactivate, confirmed), and wait for the notice.
 * The page must be signed in as the admin.
 *
 * Example #1: When I deactivate the user "field-observer" in the automation service
 * Example #2: And I deactivate the user "tide-reader" in the automation service
 * Example #3: When we deactivate the user "night-watch" in the automation service
 * Example #4: And we deactivate the user "bird-counter" in the automation service
 * Example #5: * I deactivate the user "weather-keeper" in the automation service
 *
 */
When(/^(?:I|we) deactivate the user "([^"]+)" in the automation service$/, async function (name) {
  const page = this.page;
  await page.goto(`${h.base(this)}/admin/users`, { waitUntil: 'domcontentloaded' });
  const row = page.locator('table tr').filter({ has: page.locator('td', { hasText: new RegExp(`^\\s*${h.escape(name)}\\s*$`) }) }).first();
  if (!(await row.count())) throw h.failure(page, `The automation service's admin lists no user "${name}".`, { hint: 'Only its admin sees /admin/users: sign in as the admin.' });
  const button = row.locator('a, button, input[type=submit]').filter({ hasText: /Deactivate/ }).first();
  if (!(await button.count())) throw h.failure(page, `The user "${name}" has no Deactivate: it is deactivated already, or it is the admin signed in.`, { hint: 'An admin cannot deactivate itself.' });
  page.once('dialog', (d) => d.accept().catch(() => {}));
  await Promise.all([page.waitForLoadState('domcontentloaded'), button.click()]);
  await page.locator('.alert', { hasText: `User '${name}' was deactivated.` }).first().waitFor({ timeout: h.WAIT.form }).catch(async () => {
    throw h.failure(page, `The automation service did not say that "${name}" was deactivated (it says: ${(await h.alerts(page)).join(' ') || 'nothing'}).`, { hint: 'The admin\'s Deactivate sends a PUT to /admin/users/<id>/deactivate.' });
  });
});

/**
 * The service refuses a user the scenario made at its sign-in page, with its right password (a deactivated user).
 *
 * Example #1: Then the automation service should refuse to sign in "field-observer"
 * Example #2: And the automation service should refuse to sign in "tide-reader"
 * Example #3: Then the automation service should refuse to sign in "night-watch"
 * Example #4: And the automation service should refuse to sign in "bird-counter"
 * Example #5: * the automation service should refuse to sign in "weather-keeper"
 *
 */
Then(/^the automation service should refuse to sign in "([^"]+)"$/, async function (name) {
  const user = this.asUsers[name];
  if (!user) throw h.failure(this.page, `The scenario has made no user "${name}", so its password is not known.`, { hint: `Make it first: Given the automation service has a user "${name}".` });
  let refused = false;
  try { await h.signIn(this, name, user.password); } catch (e) { refused = true; }
  if (!refused) {
    throw h.failure(this.page, `The automation service signed "${name}" in.`, { hint: 'A deactivated user is refused at sign-in; deactivate it first (its admin\'s user list).' });
  }
});

/**
 * The service's cookies are HttpOnly and SameSite=Lax or Strict, and Secure exactly when the page is https (a Secure
 * cookie never comes back over plain http).
 *
 * Example #1: Then the automation service's session cookie should be safe for its scheme
 * Example #2: And the automation service's session cookie should be safe for its scheme
 * Example #3: Then the automation service's session cookie should be safe for its scheme
 * Example #4: And the automation service's session cookie should be safe for its scheme
 * Example #5: * the automation service's session cookie should be safe for its scheme
 *
 */
Then(/^the automation service's session cookie should be safe for its scheme$/, async function () {
  const page = this.page;
  const https = new URL(h.base(this)).protocol === 'https:';
  const cookies = await page.context().cookies(h.base(this));
  if (!cookies.length) throw h.failure(page, 'The automation service has set no cookie.', { hint: 'Sign in first: the session cookie comes with a session.' });
  const wrong = [];
  for (const c of cookies) {
    if (!c.httpOnly) wrong.push(`${c.name} is not HttpOnly`);
    if (c.sameSite !== 'Lax' && c.sameSite !== 'Strict') wrong.push(`${c.name} is SameSite=${c.sameSite}`);
    if (https && !c.secure) wrong.push(`${c.name} is not Secure on https`);
    if (!https && c.secure) wrong.push(`${c.name} is Secure on plain http (it never comes back)`);
  }
  if (wrong.length) {
    throw h.failure(page, `The automation service's cookies are not safe for ${https ? 'https' : 'http'}: ${wrong.join('; ')}.`, {
      hint: 'Behind a TLS proxy the app must see https (X-Forwarded-Proto) to flag its cookie Secure; FORCE_SSL makes it Secure on every request.',
    });
  }
});

module.exports = { users };
