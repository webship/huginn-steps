'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions (only hooks: one that notes every request a page sends, one that
// keeps secrets out of webship-js's list of the browser's errors, and one that removes what a scenario made). It holds
// what the steps share, and what a project can require for steps of its own: the settings
// (worldParameters.automationService), signing in, the admin's own request context (to find and remove agents,
// scenarios and users by their pages, as a person's browser would), and the masking of every secret.
//
// A secret is never shown: not the admin's password (read from a file only its owner can read), not a password a
// scenario makes for a user (random, in memory for that scenario), not the session cookie's value, not a page's CSRF
// token. Every agent, scenario and user a scenario makes is removed at its end.

const crypto = require('crypto');
const fs = require('fs');
const { Before, After, AfterStep } = require('@cucumber/cucumber');
// Playwright as webship-js has it (the pack adds no copy of its own).
const { request: playwrightRequest } = require(require.resolve('playwright', { paths: [require.resolve('webship-js/package.json')] }));
const webship = require('webship-js/tests/step-definitions/webship');

// The scenario that runs now: a failure's whole text (with the page's address webship-js adds, "Page: …") is masked.
let current = null;

/** webship-js's failure, its whole message masked. */
function failure(page, message, options) {
  const e = webship.failure(page, message, options);
  if (current && e && e.message) e.message = hide(current, e.message);
  return e;
}

/** webship-js's friendly error, its whole message masked. */
function friendly(options) {
  const e = webship.friendly(options);
  if (current && e && e.message) e.message = hide(current, e.message);
  return e;
}

// The budgets of the waits (milliseconds): each is a ceiling, not a pause.
const WAIT = { element: 15000, request: 20000, form: 20000 };

/**
 * The settings of the pack, `worldParameters.automationService` in cucumber.js: `username` (the admin's, "admin" by
 * default) and `passwordFile` (a file holding the admin's password; HUGINN_PASSWORD_FILE in the environment wins).
 */
function settings(world) {
  const own = (world.parameters && world.parameters.automationService) || {};
  return {
    username: own.username || 'admin',
    passwordFile: process.env.HUGINN_PASSWORD_FILE || own.passwordFile || '',
  };
}

/** The service's address, the launch URL of cucumber.js, without a trailing slash. */
function base(world) {
  const url = (world.parameters && world.parameters.launchUrl) || world.launchUrl || '';
  if (!url) throw friendly({ message: 'No launch URL is set, so the automation service has no address.', hint: 'Set worldParameters.launchUrl in cucumber.js, or LAUNCH_URL in the environment.' });
  return String(url).replace(/\/+$/, '');
}

/** The admin's password, read from its file (never from a feature or a command line). */
function adminPassword(world) {
  const file = settings(world).passwordFile;
  if (!file) throw friendly({ message: 'No password file is set for the automation service\'s admin.', hint: 'Set HUGINN_PASSWORD_FILE in the environment, or worldParameters.automationService.passwordFile in cucumber.js: a file only you can read, holding the admin\'s password.' });
  let text;
  try { text = fs.readFileSync(file, 'utf8').trim(); } catch (e) {
    throw friendly({ message: `The automation service's admin password could not be read from its file: ${e.code || e.message}.`, hint: 'Check HUGINN_PASSWORD_FILE (or worldParameters.automationService.passwordFile).' });
  }
  if (!text) throw friendly({ message: 'The automation service\'s admin password file is empty.', hint: 'Write the admin\'s password into it.' });
  if (!world.asSecrets.includes(text)) world.asSecrets.push(text);
  return text;
}

/** Every secret taken out of a text: passwords, cookie values, CSRF tokens. */
function hide(world, text) {
  let out = String(text === undefined || text === null ? '' : text);
  const secrets = [...(world.asSecrets || []), ...(world.asCookieValues || [])].filter((s) => s && s.length >= 6);
  for (const s of secrets) out = out.split(s).join('…');
  return out
    .replace(/(authenticity_token["']?\s*(?:value=)?["']?\s*[=:]?\s*["']?)[A-Za-z0-9+/=_-]{16,}/gi, '$1…')
    .replace(/(_rails_session|_huginn_session|remember_user_token)=[^;\s"']+/gi, '$1=…');
}

/** A password made for a user of a scenario: random, in memory only. */
function newPassword(world) {
  const p = `Ws-${crypto.randomBytes(15).toString('base64url')}`;
  world.asSecrets.push(p);
  return p;
}

/** Escape a text for a regular expression. */
function escape(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A list of names of a step: "A", "B" and "C" -> ['A', 'B', 'C']. */
function names(text) {
  return [...String(text).matchAll(/"([^"]*)"/g)].map((m) => m[1]);
}

/**
 * Sign in on the page as a user: the sign-in form (login and password), sent, and waited for until the page has left
 * the sign-in page. Returns the page's notice, or throws the form's own refusal.
 */
async function signIn(world, username, password) {
  const page = world.page;
  await page.goto(`${base(world)}/users/sign_in`, { waitUntil: 'domcontentloaded' });
  if (!(await page.locator('#user_login').count())) {
    // Signed in already (as someone): sign out first.
    await signOut(world);
    await page.goto(`${base(world)}/users/sign_in`, { waitUntil: 'domcontentloaded' });
  }
  await page.fill('#user_login', username);
  // The password set on the field itself, not typed by an action: an action's arguments are what a trace (when a
  // project turns tracing on) keeps.
  await page.locator('#user_password').evaluate((input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, password);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.startsWith('/users/sign_in'), { timeout: WAIT.form }).catch(() => {}),
    page.locator('form#new_user input[type=submit], form input[name=commit]').first().click(),
  ]);
  await page.waitForLoadState('domcontentloaded');
  await noteCookies(world);
  if (new URL(page.url()).pathname.startsWith('/users/sign_in')) {
    const said = await alerts(page);
    throw failure(page, `The automation service did not sign "${username}" in: ${said.join(' ') || 'the sign-in page came back'}.`, {
      hint: 'Check the user\'s name and password (the admin\'s in its password file), and that the user is active.',
    });
  }
}

/** Sign out on the page: the account menu's "Logout" link (Rails' DELETE), waited for until the sign-in page or the home page answers. */
async function signOut(world) {
  const page = world.page;
  const link = page.locator('a[href="/users/sign_out"]').first();
  if (!(await link.count())) return false;
  await Promise.all([
    page.waitForURL((u) => true, { timeout: WAIT.form }).catch(() => {}),
    link.evaluate((a) => a.click()),
  ]);
  await page.waitForLoadState('domcontentloaded');
  await page.locator('a[href="/users/sign_in"], #user_login').first().waitFor({ state: 'attached', timeout: WAIT.form }).catch(() => {});
  return true;
}

/** The notices and alerts on a page, without the dismiss mark. */
async function alerts(page) {
  return (await page.locator('.alert').allInnerTexts()).map((t) => t.replace(/^\s*×\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/**
 * The admin's own request context (signed in by the sign-in form, as a browser would): the pack's way to find and
 * remove what a scenario made, never the page's own session. Made once a scenario, closed at its end.
 */
async function adminRequests(world) {
  if (world.asAdmin) return world.asAdmin;
  const ctx = await playwrightRequest.newContext({ baseURL: base(world), ignoreHTTPSErrors: true });
  let res;
  try {
    res = await ctx.get('/users/sign_in', { timeout: WAIT.request });
  } catch (e) {
    await ctx.dispose();
    throw failure(world.page, `The automation service did not answer at ${base(world)}: ${hide(world, e.message).split('\n')[0]}`, { hint: 'Check that it is up at the launch URL.' });
  }
  const token = csrf(await res.text());
  const form = { authenticity_token: token, 'user[login]': settings(world).username, 'user[password]': adminPassword(world), 'user[remember_me]': '0', commit: 'Log in' };
  res = await ctx.post('/users/sign_in', { form, maxRedirects: 0, failOnStatusCode: false, timeout: WAIT.request });
  if (res.status() !== 302 || /sign_in/.test(res.headers().location || '')) {
    await ctx.dispose();
    throw failure(world.page, `The automation service did not sign its admin "${settings(world).username}" in (it answered ${res.status()}).`, { hint: 'Check worldParameters.automationService.username and the admin\'s password file.' });
  }
  world.asAdmin = ctx;
  return ctx;
}

/** The CSRF token of a page's HTML (Rails' csrf-token meta, or a form's authenticity_token). */
function csrf(html) {
  const m = String(html).match(/<meta name="csrf-token" content="([^"]+)"/) || String(html).match(/name="authenticity_token" value="([^"]+)"/);
  return m ? m[1].replace(/&#x2F;/g, '/').replace(/&amp;/g, '&').replace(/&#x3D;/g, '=').replace(/&#43;/g, '+') : '';
}

/** The admin's agents, by name: { name: id } (the agent list as JSON). */
async function agentIds(world) {
  const ctx = await adminRequests(world);
  const res = await ctx.get('/agents.json', { timeout: WAIT.request, failOnStatusCode: false });
  if (res.status() !== 200) throw failure(world.page, `The automation service's agent list answered ${res.status()}.`, { hint: 'Check that its admin can sign in.' });
  const out = {};
  for (const a of await res.json()) out[a.name] = a.id;
  return out;
}

/** A request with the admin's session and its CSRF token: a form sent as the admin's browser would (DELETE, PUT, POST). */
async function adminSend(world, method, path, form = {}) {
  const ctx = await adminRequests(world);
  const page = await ctx.get('/', { timeout: WAIT.request });
  const token = csrf(await page.text());
  return ctx.post(path, { form: { _method: method.toLowerCase(), authenticity_token: token, ...form }, maxRedirects: 0, failOnStatusCode: false, timeout: WAIT.request });
}

/** The values of the service's cookies now (to keep them out of any text the scenario prints). */
async function noteCookies(world) {
  if (!world.page) return;
  try {
    for (const c of await world.page.context().cookies(base(world))) if (c.value && !world.asCookieValues.includes(c.value)) world.asCookieValues.push(c.value);
  } catch (e) { /* the page is gone */ }
}

/** Every secret out of webship-js's list of the browser's errors, in place (webship/webship-js#707). */
function redactErrors(world) {
  for (const e of world._jsErrors || []) {
    if (e.message) e.message = hide(world, e.message);
    if (e.url) e.url = hide(world, e.url);
  }
}

Before(function () {
  current = this;
  this.asSecrets = [];
  this.asCookieValues = [];
  this.asRequests = [];
  this.asAgents = [];
  this.asScenarios = [];
  this.asUsers = {};
  this.asAdmin = null;
  this.asDryRun = null;
  const page = this.page;
  if (page) page.on('request', (r) => { this.asRequests.push(r.url()); });
});

AfterStep(async function () {
  await noteCookies(this);
  redactErrors(this);
});

// What a scenario made, removed through the admin's own pages: its scenarios, its agents (with their events), its
// users (with theirs). Then the browser's errors once more without secrets.
After(async function () {
  await noteCookies(this);
  const made = this.asAgents.length || this.asScenarios.length || Object.keys(this.asUsers).length;
  if (made && settings(this).passwordFile) {
    try {
      const ctx = await adminRequests(this);
      if (this.asScenarios.length) {
        const res = await ctx.get('/scenarios.json', { failOnStatusCode: false });
        const list = res.status() === 200 ? await res.json() : [];
        for (const s of list) if (this.asScenarios.includes(s.name)) await adminSend(this, 'DELETE', `/scenarios/${s.id}`, { mode: 'scenario_only' });
      }
      if (this.asAgents.length) {
        const ids = await agentIds(this);
        for (const n of this.asAgents) if (ids[n]) await adminSend(this, 'DELETE', `/agents/${ids[n]}`);
      }
      for (const id of Object.values(this.asUsers).map((u) => u.id).filter(Boolean)) await adminSend(this, 'DELETE', `/admin/users/${id}`);
    } catch (e) { /* the service is gone: nothing to remove */ }
  }
  if (this.asAdmin) await this.asAdmin.dispose().catch(() => {});
  this.asAdmin = null;
  redactErrors(this);
});

module.exports = {
  WAIT, settings, base, adminPassword, hide, newPassword, escape, names, signIn, signOut, alerts, adminRequests, csrf,
  agentIds, adminSend, noteCookies, redactErrors, failure, friendly,
};
