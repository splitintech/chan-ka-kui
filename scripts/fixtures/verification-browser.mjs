/* global window */
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { OperationsConsole } from '@splitin/verification-react/operations';
import { createVerificationWebController } from '@splitin/verification-web';

const host = window.document.getElementById('host');
const query = new window.URLSearchParams(window.location.search);
const root = createRoot(host);

async function api(actor, path, body, headers = {}) {
  const response = await window.fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${actor}`, 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return response.json();
}

const openConsole = (actor) => flushSync(() => root.render(React.createElement(OperationsConsole, {
  key: actor,
  client: {
    get: (path) => api(actor, path),
    mutate: (path, body, headers) => api(actor, path, body, headers),
    currentActorId: actor,
  },
})));

async function waitFor(predicate, description) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const result = predicate();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Browser did not render ${description}.`);
}

async function showReview() {
  const tab = await waitFor(() => [...host.querySelectorAll('[role=tab]')].find((button) => button.textContent === 'review'), 'review tab');
  tab.click();
}

async function main() {
  const alice = query.get('alice');
  const bob = query.get('bob');
  const controller = (actor) => createVerificationWebController({ refreshStatus: (id) => api(actor, `/v1/sessions/${id}`) });
  const aliceController = controller('alice');
  const bobController = controller('bob');
  await bobController.refresh(alice).then(
    () => { throw new Error('A different browser identity received the subject case.'); },
    (error) => { if (!error.message.endsWith('403')) throw error; },
  );
  if ((await bobController.refresh(bob)).status !== 'verified') throw new Error('Bob could not read his own recorded decision.');

  if (!window.sessionStorage.getItem('manual-approved')) {
    openConsole('alice');
    await waitFor(() => host.textContent.includes('returned 403'), 'operator denial');
    if ((await aliceController.refresh(alice)).status !== 'manual_review_required') throw new Error('Subject did not see the pending review.');
    openConsole('approver');
    await showReview();
    const approve = await waitFor(() => [...host.querySelectorAll('button')].find((button) => button.textContent === 'Approve and apply'), 'pending review proposal');
    approve.click();
    await waitFor(() => host.textContent.includes('verified · approved'), 'approved decision');
    window.sessionStorage.setItem('manual-approved', 'true');
    window.location.reload();
    return;
  }

  openConsole('approver');
  await showReview();
  await waitFor(() => host.textContent.includes('verified · approved') && host.textContent.includes(alice), 'stored approval after reload');
  if ((await aliceController.refresh(alice)).status !== 'verified') throw new Error('Browser subject and operator disagreed after reload.');
  await window.fetch('/browser-result', { method: 'POST', body: JSON.stringify({ ok: true }) });
}

main().catch(async (error) => {
  await window.fetch('/browser-result', { method: 'POST', body: JSON.stringify({ error: error.message }) });
});
