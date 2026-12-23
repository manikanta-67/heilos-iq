import { expect, test, type Page } from '@playwright/test'

function navButton(page: Page, label: string) {
  return page.locator('#primary-navigation > button.nav-item').filter({ hasText: label }).first()
}

async function waitForWorkspaceReady(page: Page) {
  // The server-rendered shell is visible before React has attached every click
  // handler. Wait until the demo provider has finished its client hydration.
  await expect(page.locator('.storage-note-copy small'))
    .toContainText(/Changes saved in this browser|Storage limit reached|Session only/)
}

async function openModule(page: Page, label: string) {
  await waitForWorkspaceReady(page)
  const control = navButton(page, label)
  await expect(control).toBeVisible()
  await control.click()

  if (label === 'Command centre') {
    await expect(page.getByRole('heading', { name: /^Welcome back,/ })).toBeVisible()
  } else {
    await expect(page.locator('#module-title')).toHaveText(label)
  }
  await expect(control).toHaveAttribute('aria-current', 'page')
}

async function openSettingsSection(page: Page, section: string) {
  await openModule(page, 'Settings')
  const control = page.locator('.settings-nav').getByRole('button', { name: section, exact: true })
  await control.click()
  await expect(page.locator('.settings-content h2')).toHaveText(section)
}

test.describe('HEILOS IQ workspace', () => {
  test('opens Memory Explorer and does not fabricate Hindsight results when no provider call has run', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Memory explorer')
    await expect(page.locator('#module-title')).toHaveText('Memory explorer')
    await expect(page.getByRole('heading', { name: 'Hindsight connection', exact: true })).toBeVisible()
    await expect(page.getByText('No provider calls in this session')).toBeVisible()
    await expect(page.getByText(/not a production tenant-authentication system/i)).toBeVisible()
  })


  test('continuity graph renders only real linked entities and filters their relationships', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Continuity graph')
    await expect(page.getByRole('heading', { name: 'Customer continuity graph', exact: true })).toBeVisible()
    await expect(page.locator('.graph-node-customer')).toHaveCount(4)
    await expect(page.locator('.graph-node-case')).toHaveCount(7)
    await expect(page.locator('.graph-node-commitment')).toHaveCount(6)
    await expect(page.locator('.graph-node-attempt')).toHaveCount(2)
    await expect(page.locator('.continuity-edge')).toHaveCount(29)

    await page.getByLabel('Filter graph by customer').selectOption('Marlow & Finch')
    await expect(page.locator('.graph-node-customer')).toHaveCount(1)
    await expect(page.locator('.graph-node-case')).toHaveCount(3)
    await expect(page.locator('.graph-node-commitment')).toHaveCount(2)
    await page.getByLabel('Search graph nodes').fill('RI-2048')
    await expect(page.getByRole('button', { name: /Case: RI-2048/ })).toBeVisible()
    await expect(page.locator('.graph-related-list button').filter({ hasText: 'RI-2048' })).toBeVisible()
    await page.getByLabel('Search graph nodes').fill('')
    await page.getByRole('button', { name: 'Attempts', exact: true }).click()
    await expect(page.locator('.graph-node-attempt')).toHaveCount(2)
    await expect(page.locator('.graph-node-commitment')).toHaveCount(0)
    await page.getByLabel('Search graph nodes').fill('Requested carrier status scan')
    const attemptNode = page.getByRole('button', { name: /Attempt: Requested carrier status scan/ })
    await expect(attemptNode).toBeVisible()
    await attemptNode.click()
    await expect(page.getByText('Structured troubleshooting attempt')).toBeVisible()
  })

  test('proof pie chart percentages reconcile to 100 and legend selection inspects real cases', async ({ page }) => {
    await page.goto('/')
    const chart = page.locator('.proof-distribution-chart').first()
    await expect(chart).toBeVisible()
    const percentages = await chart.locator('.proof-chart-legend-item small').allTextContents()
    expect(percentages.reduce((sum, value) => sum + Number.parseInt(value, 10), 0)).toBe(100)
    await chart.getByRole('button', { name: /Verified/ }).click()
    await expect(chart.getByText(/1 of 7 records/)).toBeVisible()
    await expect(chart.getByText(/RI-1987/)).toBeVisible()
    await chart.getByRole('button', { name: /Suggested/ }).click()
    await expect(chart.getByText(/1 of 7 records/)).toBeVisible()
    await expect(chart.getByText(/RI-2048/)).toBeVisible()
  })


  test('records a failed troubleshooting attempt and surfaces its history and risk', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Support inbox')
    await page.locator('.inbox-item').filter({ hasText: 'RI-2048' }).click()
    await expect(page.getByText('PREVIOUS TROUBLESHOOTING ATTEMPTS')).toBeVisible()
    await page.getByLabel('Recorded by (demo attribution)').fill('QA Operator')
    await page.getByLabel('Action performed').fill('Requested a second carrier acceptance scan')
    await page.getByLabel('Observed outcome').selectOption('failed')
    await page.getByLabel('What happened?').fill('The carrier endpoint returned no new acceptance event. This remains an unverified delivery state.')
    await page.getByRole('button', { name: 'Save case attempt' }).click()
    await expect(page.getByText('Repeated troubleshooting attempts failed')).toBeVisible()
    await expect(page.getByText('Requested a second carrier acceptance scan')).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}') as { records?: Array<{ id: string; attempts?: Array<{ action: string; outcome: string }> }> }
      return snapshot.records?.find((item) => item.id === 'RI-2048')?.attempts?.some((item) => item.action === 'Requested a second carrier acceptance scan' && item.outcome === 'failed') ?? false
    })).toBe(true)
  })

  test('requires evidence and human attribution before verifying an outcome', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Resolution intelligence')
    await expect(page.getByRole('heading', { name: 'Resolution proof ladder' })).toBeVisible()
    const targetRow = page.locator('.evidence-row-extended').filter({ hasText: 'RI-2017' })
    await expect(targetRow).toContainText('RI-2017')
    await targetRow.getByRole('button', { name: 'Review evidence and verify' }).click()
    const verificationForm = targetRow.locator('form.verification-form')
    await expect(verificationForm).toBeVisible()
    await expect.poll(() => verificationForm.evaluate((form) => (form as HTMLFormElement).checkValidity())).toBe(false)
    await targetRow.getByLabel('Human confirmer').fill('QA Reviewer')
    await targetRow.getByRole('button', { name: 'Confirm outcome' }).click()
    await expect(targetRow.getByText(/Confirmed by QA Reviewer/)).toBeVisible()
    await expect(targetRow.getByText(/proof level 4/)).toBeVisible()
  })

  test('commitment distribution uses live ledger statuses and its legend inspects matching items', async ({ page }) => {
    await page.goto('/')
    const chart = page.locator('.commitment-distribution-chart').first()
    await expect(chart).toBeVisible()
    const percentages = await chart.locator('.commitment-distribution-legend button small').allTextContents()
    expect(percentages.reduce((sum, value) => sum + Number.parseInt(value, 10), 0)).toBe(100)
    await chart.getByRole('button', { name: /Completed/ }).click()
    await expect(chart.getByText(/1 of 6 commitments/)).toBeVisible()
    await expect(chart.getByText(/Alder & Ash/)).toBeVisible()
  })

  test('new promises remain suggestions until a named human reviewer approves them', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Promise ledger')
    await expect(page.getByRole('heading', { name: 'Commitment ledger', exact: true })).toBeVisible()
    await page.locator('.ledger-actions').getByRole('button', { name: 'Add commitment', exact: true }).click()
    const createDialog = page.locator('.workspace-modal')
    await expect(createDialog).toBeVisible()
    await createDialog.getByLabel('Commitment description').fill('QA candidate promise approval journey')
    await createDialog.locator('select').first().selectOption('Marlow & Finch')
    await page.getByLabel('Responsible employee').fill('QA Owner')
    const localDue = await page.evaluate(() => {
      const date = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
      return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
    })
    await page.getByLabel('Due date and time').fill(localDue)
    await page.getByRole('button', { name: 'Save to demo workspace' }).click()
    await page.getByRole('button', { name: 'Awaiting approval', exact: true }).click()
    const row = page.getByRole('row').filter({ hasText: 'QA candidate promise approval journey' })
    await expect(row.getByText('Awaiting approval')).toBeVisible()
    await row.getByRole('button', { name: 'Review', exact: true }).click()
    await page.getByLabel('Reviewer name').fill('QA Reviewer')
    await page.getByLabel('Review note').fill('Owner and due date checked against the customer request.')
    await page.getByRole('button', { name: 'Approve promise' }).click()
    await page.getByRole('button', { name: 'All commitments', exact: true }).click()
    await page.getByLabel('Search commitments').fill('QA candidate promise approval journey')
    const approvedRow = page.getByRole('row').filter({ hasText: 'QA candidate promise approval journey' })
    await expect(approvedRow.getByText('Open', { exact: true })).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}') as { commitments?: Array<{ promise: string; status: string; approvalStatus?: string; approvalActor?: string; approvalAt?: string }> }
      const item = snapshot.commitments?.find((entry) => entry.promise === 'QA candidate promise approval journey')
      return item ? [item.status, item.approvalStatus, item.approvalActor, Boolean(item.approvalAt)].join('|') : ''
    })).toBe('Open|approved|QA Reviewer|true')
  })

  test('rejecting a candidate promise requires a reason and records the human decision', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Promise ledger')
    await page.getByRole('button', { name: 'Awaiting approval', exact: true }).click()
    const row = page.getByRole('row').filter({ hasText: 'Confirm warranty terms' })
    await row.getByRole('button', { name: 'Review', exact: true }).click()
    await page.getByLabel('Reviewer name').fill('QA Reviewer')
    await page.getByLabel('Review note').fill('The source conversation does not authorise this commitment.')
    await page.getByRole('button', { name: 'Reject suggestion' }).click()
    await page.getByRole('button', { name: 'All commitments', exact: true }).click()
    await page.getByLabel('Search commitments').fill('Confirm warranty terms')
    const rejectedRow = page.getByRole('row').filter({ hasText: 'Confirm warranty terms' })
    await expect(rejectedRow.getByText('Decision recorded', { exact: true })).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}') as { commitments?: Array<{ promise: string; approvalStatus?: string; approvalActor?: string; approvalNote?: string }> }
      const item = snapshot.commitments?.find((entry) => entry.promise === 'Confirm warranty terms')
      return item ? [item.approvalStatus, item.approvalActor, item.approvalNote].join('|') : ''
    })).toBe('rejected|QA Reviewer|The source conversation does not authorise this commitment.')
  })

  test('loads the branded command centre and supplied logo', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/HEILOS IQ/)
    await expect(page.getByRole('img', { name: /HEILOS IQ.*Remember/i }).first()).toBeVisible()
    await expect(page.getByRole('heading', { name: /Welcome back/i })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  })

  test('switches appearance and persists the choice after refresh', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: /Theme: light mode/i }).click()
    await page.getByRole('menuitemradio', { name: 'Dark mode' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('button', { name: /Theme: dark mode/i })).toBeVisible()
  })

  test('searches and opens an existing customer through the command palette', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
    await page.getByRole('button', { name: 'Open command palette to search modules and records' }).click()
    const palette = page.getByRole('dialog', { name: 'HEILOS IQ command palette' })
    await expect(palette).toBeVisible()
    await palette.getByRole('textbox', { name: 'Search HEILOS IQ' }).fill('Marlow & Finch')
    await palette.getByRole('option', { name: /Marlow & Finch.*Strategic/i }).click()
    await expect(page.getByRole('heading', { name: 'Marlow & Finch' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'All customers' })).toBeVisible()
  })

  test('renaming a customer updates linked cases and commitments atomically', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Customers')
    await page.getByRole('button', { name: /Marlow & Finch/ }).click()
    await expect(page.getByRole('heading', { name: 'Marlow & Finch', exact: true })).toBeVisible()
    await expect(page.getByText('3 linked records')).toBeVisible()
    await expect(page.getByText('2 tracked promises')).toBeVisible()
    await page.getByRole('button', { name: 'Edit customer', exact: true }).click()
    await page.getByLabel('Customer or organization name').fill('Marlow Finch Group QA')
    await page.getByRole('button', { name: 'Save customer', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Marlow Finch Group QA', exact: true })).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}') as {
        records?: Array<{ customer: string }>
        commitments?: Array<{ customer: string }>
      }
      return {
        cases: snapshot.records?.filter((item) => item.customer === 'Marlow Finch Group QA').length ?? 0,
        commitments: snapshot.commitments?.filter((item) => item.customer === 'Marlow Finch Group QA').length ?? 0,
      }
    })).toEqual({ cases: 3, commitments: 2 })
  })

  test('closing and reopening a case does not invent or retain outcome proof', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Support inbox')
    await expect(page.getByText('RI-2048 · LOCAL DEMO THREAD')).toBeVisible()
    await page.getByRole('button', { name: 'Close case' }).click()
    await expect(page.getByRole('button', { name: 'Reopen case' })).toBeVisible()
    await page.getByRole('button', { name: 'Reopen case' }).click()
    await expect(page.getByRole('button', { name: 'Close case' })).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}') as {
        records?: Array<{ id: string; status: string; proofLevel?: number }>
      }
      const record = snapshot.records?.find((item) => item.id === 'RI-2048')
      return { status: record?.status, proofLevel: record?.proofLevel }
    })).toEqual({ status: 'Open', proofLevel: 0 })
  })

  test('new customer activity appears in the local audit workspace', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Customers')
    await page.getByRole('button', { name: 'Add customer', exact: true }).last().click()
    await expect(page.getByRole('heading', { name: 'Create customer profile' })).toBeVisible()
    await page.getByLabel('Customer or organization name').fill('Cedar & Stone QA')
    await page.getByLabel('Relationship owner').fill('QA Reviewer')
    await page.getByLabel('Contact email').fill('qa@cedarstone.example')
    await page.getByRole('button', { name: 'Create customer', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Cedar & Stone QA' })).toBeVisible()
    await openModule(page, 'Support inbox')
    await page.getByLabel(/Add a local reply for/).fill('QA confirms the next update will be shared after evidence review.')
    await page.getByRole('button', { name: 'Add demo reply', exact: true }).click()
    await expect(page.getByText(/QA confirms the next update/)).toBeVisible()
    await openModule(page, 'Security & audit')
    await expect(page.getByText('Customer created', { exact: true })).toBeVisible()
    await expect(page.getByText('Local reply added', { exact: true })).toBeVisible()
    await expect(page.getByText('Cedar & Stone QA', { exact: true }).first()).toBeVisible()
  })



  test('persists local inbox replies across a reload without implying delivery', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Support inbox')
    await page.getByLabel(/Add a local reply for/).fill('A local follow-up survives a page refresh.')
    await page.getByRole('button', { name: 'Add demo reply', exact: true }).click()
    await expect(page.getByText('A local follow-up survives a page refresh.')).toBeVisible()
    await expect(page.getByText(/stored in this browser only/i)).toBeVisible()
    await page.reload()
    await openModule(page, 'Support inbox')
    await expect(page.getByText('A local follow-up survives a page refresh.')).toBeVisible()
  })

  test('sends a nonce CSP and baseline security headers on application HTML', async ({ page }) => {
    const response = await page.goto('/')
    const responseHeaders = response?.headers() ?? {}
    const policy = responseHeaders['content-security-policy'] ?? ''
    const scriptDirective = policy.split(';').find((directive) => directive.trim().startsWith('script-src ')) ?? ''
    const nonce = policy.match(/'nonce-([^']+)'/)?.[1]

    expect(policy).toContain("'strict-dynamic'")
    expect(policy).toContain("script-src-attr 'none'")
    expect(scriptDirective).not.toContain('unsafe-inline')
    expect(scriptDirective).not.toContain('unsafe-eval')
    expect(responseHeaders['x-frame-options']).toBe('DENY')
    expect(responseHeaders['x-content-type-options']).toBe('nosniff')
    expect(responseHeaders['x-request-id']).toBeTruthy()
    expect(responseHeaders['cache-control']).toContain('no-store')
    expect(nonce).toBeTruthy()
    expect(await page.evaluate((expectedNonce) => Array.from(document.scripts).some((script) => script.nonce === expectedNonce), nonce)).toBe(true)
  })


  test('recalculates the SLA watch from live deadlines and opens the promise ledger', async ({ page }) => {
    await page.goto('/')
    const slaPanel = page.locator('section.depth-panel').filter({ has: page.getByRole('heading', { name: 'SLA watch & escalation' }) })
    await expect(slaPanel).toBeVisible()
    await expect(slaPanel.getByText('Live local evaluation')).toBeVisible()
    await slaPanel.getByRole('button', { name: 'Overdue', exact: true }).click()
    await expect(slaPanel.locator('.sla-work-row').first()).toBeVisible()
    await expect(slaPanel.locator('.sla-work-row')).not.toHaveCount(0)
    await slaPanel.locator('.sla-work-row').first().click()
    await expect(page.getByRole('heading', { name: 'Promise ledger', exact: true })).toBeVisible()
  })

  test('reports workspace data hygiene separately from security certification', async ({ page }) => {
    await page.goto('/')
    const healthPanel = page.locator('section.depth-panel').filter({ has: page.getByRole('heading', { name: 'Workspace integrity & data quality' }) })
    await expect(healthPanel).toBeVisible()
    await expect(healthPanel.getByText('Excellent', { exact: true })).toBeVisible()
    await expect(healthPanel.getByText(/not a security certification/i)).toBeVisible()
    await expect(healthPanel.getByText(/No data hygiene issues/i)).toBeVisible()
  })


  test('imports a validated HEILOS IQ JSON snapshot and rejects orphan references', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Settings')
    await page.getByRole('button', { name: 'Data management', exact: true }).click()
    await expect.poll(async () => page.evaluate(() => {
      const current = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}')
      return current.customers?.length ?? 0
    })).toBe(4)
    const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}'))
    snapshot.customers.push({ name: 'Imported QA Customer', initials: 'IQ', tier: 'Growth', cases: '0 open · 0 resolved', health: 'Stable', tone: 'sage', last: 'Imported now', owner: 'QA Reviewer', email: 'qa@imported.example' })
    // Approval provenance must survive export/import. Legacy rows remain untouched.
    snapshot.commitments[0] = { ...snapshot.commitments[0], status: 'In Progress', approvalStatus: 'approved', approvalActor: 'QA Reviewer', approvalAt: '2026-12-19T09:00:00+05:30' }
    snapshot.commitments[1] = { ...snapshot.commitments[1], status: 'Cancelled', approvalStatus: 'rejected', approvalActor: 'QA Reviewer', approvalAt: '2026-12-19T09:05:00+05:30', approvalNote: 'The customer withdrew the request.' }
    const input = page.getByLabel('Import HEILOS IQ JSON snapshot')
    await input.setInputFiles({ name: 'heilos-iq-snapshot.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ product: 'HEILOS IQ', mode: 'frontend-demo', ...snapshot })) })
    await expect(page.getByText(/Imported 5 customers, 7 cases and 6 commitments/i)).toBeVisible()
    await expect(page.getByText('5', { exact: true }).first()).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const current = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}')
      return [current.commitments?.[0]?.approvalStatus, current.commitments?.[0]?.approvalActor, current.commitments?.[1]?.approvalStatus, current.commitments?.[1]?.approvalNote]
    })).toEqual(['approved', 'QA Reviewer', 'rejected', 'The customer withdrew the request.'])

    const invalid = { ...snapshot, records: [...snapshot.records, { ...snapshot.records[0], id: 'ORPHAN-QA-1', customer: 'Missing imported customer' }] }
    await input.setInputFiles({ name: 'heilos-iq-invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) })
    await expect(page.getByText(/Import rejected: At least one case references a customer that does not exist/i)).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const current = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}')
      return current.customers?.length ?? 0
    })).toBe(5)
  })


  test('Contradiction Watch requires a reason and source before closing a conflict', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Contradiction watch')
    await expect(page.getByText('Conflict review queue')).toBeVisible()
    await page.getByLabel('Review outcome').selectOption('superseded')
    await page.getByLabel('Supporting source').selectOption('Policy record · revision 4.2')
    await page.getByLabel('Human reviewer').fill('QA Reviewer')
    await page.getByLabel('Review rationale').fill('Policy revision 4.2 is effective for this warranty and explicitly supersedes the earlier case note.')
    await page.getByRole('button', { name: 'Record review decision' }).click()
    await expect(page.getByText(/RI-1998 · superseded/i)).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}')
      const record = snapshot.records?.find((item: { id: string }) => item.id === 'RI-1998')
      const decision = record?.conflictReviews?.at(-1)
      return [record?.status, decision?.reviewer, decision?.selectedSourceRef]
    })).toEqual(['Resolved after review', 'QA Reviewer', 'Policy record · revision 4.2'])
  })

  test('a confirmed contradiction remains open for escalation', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Contradiction watch')
    await page.getByLabel('Review outcome').selectOption('confirmed-conflict')
    await page.getByLabel('Human reviewer').fill('QA Reviewer')
    await page.getByLabel('Review rationale').fill('Both records apply to the same warranty scope and their terms cannot both be true.')
    await page.getByRole('button', { name: 'Record review decision' }).click()
    await expect(page.getByText('Conflict confirmed — escalation required').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /RI-1998/ })).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}')
      return snapshot.records?.find((item: { id: string }) => item.id === 'RI-1998')?.conflictReviews?.at(-1)?.selectedSourceRef ?? null
    })).toBeNull()
  })

  test('clearly labels browser-local demo persistence instead of implying production storage', async ({ page }) => {
    await page.goto('/')
    const storageNote = page.locator('.storage-note')
    await expect(storageNote).toContainText('Demo workspace')
    await expect(storageNote).toContainText('Changes saved in this browser')
    await expect(storageNote).not.toContainText(/production database|server persistence/i)
  })

  test('mobile navigation traps focus, closes on Escape and returns focus to its trigger', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    const trigger = page.getByRole('button', { name: 'Open navigation' })
    await trigger.click()

    const drawer = page.getByRole('dialog', { name: 'Workspace sidebar' })
    const close = drawer.getByRole('button', { name: 'Close navigation' })
    await expect(drawer).toBeVisible()
    await expect(close).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(drawer.locator('.profile-row')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(drawer).toHaveCount(0)
    await expect(trigger).toBeFocused()

    await trigger.click()
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
    await openModule(page, 'Analytics')
    await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
  })

  test('Continuity Signal Desk explains priorities, filters by record family and snoozes locally', async ({ page }) => {
    await page.goto('/')
    const desk = page.locator('.signal-center-panel')
    await expect(desk.getByRole('heading', { name: 'Continuity Signal Desk' })).toBeVisible()
    await expect(desk.getByText(/Rules engine/)).toBeVisible()
    await expect(desk.locator('.signal-item')).not.toHaveCount(0)

    await desk.getByRole('button', { name: /Commitments/ }).click()
    await expect.poll(async () => desk.locator('.signal-item').evaluateAll((items) => items.every((item) => item.getAttribute('data-category') === 'commitment'))).toBe(true)
    await expect(desk.locator('.signal-item')).not.toHaveCount(0)

    await desk.getByRole('button', { name: /Cases & evidence/ }).click()
    await expect.poll(async () => desk.locator('.signal-item').evaluateAll((items) => items.every((item) => item.getAttribute('data-category') === 'case'))).toBe(true)
    const firstSignal = desk.locator('.signal-item').first()
    await firstSignal.locator('.signal-item-main').click()
    await expect(firstSignal.getByText('Suggested review playbook')).toBeVisible()
    await firstSignal.getByRole('button', { name: 'Snooze 1 hour' }).click()
    await expect(desk.getByRole('button', { name: /Show snoozed/ })).toBeVisible()
    await desk.getByRole('button', { name: /Show snoozed/ }).click()
    await expect(desk.locator('.signal-item')).not.toHaveCount(0)
  })

  test('Continuity Signal Desk recalculates when a new overdue promise is imported into the shared snapshot', async ({ page }) => {
    await page.goto('/')
    const desk = page.locator('.signal-center-panel')
    const initialTotal = await desk.locator('.signal-summary').evaluateAll((items) => items.reduce((sum, item) => sum + Number(item.querySelector('strong')?.textContent ?? 0), 0))
    await expect.poll(async () => page.evaluate(() => {
      const snapshot = JSON.parse(localStorage.getItem('heilos-iq-demo-data-v3') ?? '{}')
      return Array.isArray(snapshot.commitments)
    })).toBe(true)
    const dueAt = await page.evaluate(() => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
    await page.evaluate((deadline) => {
      const key = 'heilos-iq-demo-data-v3'
      const snapshot = JSON.parse(localStorage.getItem(key) ?? '{}') as { commitments: Array<Record<string, unknown>> }
      snapshot.commitments.push({
        promise: 'QA operational escalation signal', customer: 'Marlow & Finch', owner: 'QA Reviewer',
        due: 'Yesterday', dueAt: deadline, status: 'Open', tone: 'copper',
      })
      localStorage.setItem(key, JSON.stringify(snapshot))
    }, dueAt)
    await page.reload()
    await expect.poll(async () => desk.locator('.signal-summary').evaluateAll((items) => items.reduce((sum, item) => sum + Number(item.querySelector('strong')?.textContent ?? 0), 0))).toBeGreaterThan(initialTotal)
    await desk.getByRole('button', { name: /Commitments/ }).click()
    await expect(desk.getByText('QA operational escalation signal')).toBeVisible()
  })

})

test.describe('HEILOS IQ Workflow Studio', () => {
  test('opens the policy workspace, pauses a rule and refreshes dry-run matches', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Workflow studio')
    await expect(page.getByRole('heading', { name: 'Workflow studio', exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Policy library' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Simulation results' })).toBeVisible()
    await expect(page.getByText(/Preview only\. No message/)).toBeVisible()

    await page.getByRole('button', { name: /Overdue commitment review/ }).click()
    await expect(page.getByText(/Identify commitments whose due date has passed/)).toBeVisible()
    await page.getByRole('button', { name: 'Pause policy' }).click()
    await expect(page.getByRole('button', { name: 'Enable policy' })).toBeVisible()
    await page.getByRole('button', { name: 'Run simulation' }).click()
    await expect(page.getByText(/Simulation refreshed against the latest shared demonstration records/)).toBeVisible()
  })

  test('creates a typed policy and stores it in browser-local policy state', async ({ page }) => {
    await page.goto('/')
    await openModule(page, 'Workflow studio')
    await expect(page.locator('#module-title')).toHaveText('Workflow studio')
    await expect(page.locator('.workflow-studio')).toBeVisible()
    await page.locator('.workflow-intro-actions').getByRole('button', { name: 'Create policy', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Create workflow policy' })).toBeVisible()
    await page.getByLabel('Policy name').fill('QA stale case review')
    await page.getByLabel('Description').fill('Prepare a human review for old unresolved cases.')
    await page.getByLabel('When this happens').selectOption('case-evidence-gap')
    await page.getByLabel('Prepare this response').selectOption('request-evidence-review')
    await page.getByLabel('Priority').selectOption('high')
    await page.locator('.workflow-create-modal').getByRole('button', { name: 'Create policy', exact: true }).click()
    await expect(page.getByRole('button', { name: /QA stale case review/ })).toBeVisible()
    await expect(page.getByText(/Policy created locally/)).toBeVisible()
    await expect.poll(async () => page.evaluate(() => {
      const rules = JSON.parse(localStorage.getItem('heilos-iq-workflow-rules-v1') ?? '[]') as Array<{ name: string }>
      return rules.some((rule) => rule.name === 'QA stale case review')
    })).toBe(true)
    await page.reload()
    await openModule(page, 'Workflow studio')
    await expect(page.getByRole('button', { name: /QA stale case review/ })).toBeVisible()
  })
})

test('Workflow Studio imports only validated local policy definitions', async ({ page }) => {
  await page.goto('/')
  await openModule(page, 'Workflow studio')
  const importedRule = {
    id: 'qa-imported-policy', name: 'QA imported policy', description: 'Imported through the local policy file workflow.',
    trigger: 'case-evidence-gap', action: 'request-evidence-review', priority: 'medium', enabled: true,
    windowHours: 24, createdAt: '2026-12-19T00:00:00.000Z', updatedAt: '2026-12-19T00:00:00.000Z',
  }
  await expect(page.locator('.workflow-studio')).toBeVisible()
  const input = page.locator('input[aria-label="Import HEILOS IQ workflow policies"]')
  await input.setInputFiles({ name: 'workflow-policies.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([importedRule])) })
  await expect(page.getByText(/Imported 1 validated policies into this browser/)).toBeVisible()
  await expect(page.getByRole('button', { name: /QA imported policy/ })).toBeVisible()

  const invalid = [{ ...importedRule, id: '__proto__' }]
  await input.setInputFiles({ name: 'invalid-workflow-policies.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) })
  await expect(page.getByText(/Policy import rejected/)).toBeVisible()
  await expect(page.getByRole('button', { name: /QA imported policy/ })).toBeVisible()
})

test('Support Inbox continuity brief opens its source records and discloses missing context', async ({ page }) => {
  await page.goto('/')
  await openModule(page, 'Support inbox')
  await expect(page.getByRole('heading', { name: 'Evidence-backed continuity brief' })).toBeVisible()
  await expect(page.getByText('CURRENT ISSUE', { exact: true })).toBeVisible()
  await expect(page.getByText('OUTSTANDING COMMITMENTS', { exact: true })).toBeVisible()
  await expect(page.getByText('Requested carrier status scan')).toBeVisible()
  await expect(page.getByText('Checked replacement dispatch reference')).toBeVisible()
  await page.getByText(/Information not available/).click()
  await expect(page.getByText(/Carrier or fulfilment events are not available/i)).toBeVisible()
  await page.getByRole('button', { name: 'Open Promise Ledger' }).first().click()
  await expect(page.getByRole('heading', { name: 'Promise ledger', exact: true })).toBeVisible()
})

test('Memory Impact Lab runs the three-arm UI flow against a clearly mocked Hindsight API', async ({ page }) => {
  // This is a UI contract test only. It mocks the server endpoint and is not live-provider evidence.
  await page.route('**/api/hindsight-demo', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { action?: string }
    if (body.action === 'status') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: 'status', status: 'connected', bankName: 'Mocked synthetic bank' }) })
      return
    }
    if (body.action === 'retain') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: 'retain', status: 'completed' }) })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        action: 'recall',
        memories: [{
          id: 'mock-memory-1',
          type: 'experience',
          scopeVerified: true,
          text: 'Customer Marlow & Finch has case RI-2048 for replacement shipment 8831. Nina Patel owns the follow-up. Confirm replacement shipment is due 18 December 2026 at 10:00 Asia/Kolkata. A current carrier scan is still required; do not claim delivery.',
        }],
      }),
    })
  })
  await page.goto('/')
  await openModule(page, 'Memory impact lab')
  await page.getByLabel('Hindsight demo access token for Memory Impact Lab').fill('mock-demo-operator-token')
  await page.getByRole('button', { name: 'Test connection' }).click()
  await expect(page.getByText(/Connected · Mocked synthetic bank/)).toBeVisible()
  await page.getByRole('button', { name: 'Retain fixed scenario' }).click()
  await expect(page.getByText(/synchronous Hindsight retain call completed/i)).toBeVisible()
  await page.getByRole('button', { name: 'Start follow-up session' }).click()
  await page.getByRole('button', { name: 'Recall & evaluate' }).click()
  await expect(page.getByText('A · Current message only', { exact: true })).toBeVisible()
  await expect(page.getByText('B · Hindsight memory', { exact: true })).toBeVisible()
  await expect(page.getByText('C · Hindsight + structured sample data', { exact: true })).toBeVisible()
  await expect(page.getByText('mock-memory-1')).toBeVisible()
  await expect(page.getByText('Scope verified · historical fact added')).toBeVisible()
  await expect(page.getByText(/not proof of a separate authenticated customer session/i)).toBeVisible()
})

test('Memory Impact Lab suppresses provider memory text without validated synthetic scope', async ({ page }) => {
  const leakedText = 'PRIVATE OTHER-CUSTOMER MEMORY — do not render this text.'
  await page.route('**/api/hindsight-demo', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { action?: string }
    if (body.action === 'status') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: 'status', status: 'connected', bankName: 'Mocked synthetic bank' }) })
      return
    }
    if (body.action === 'retain') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: 'retain', status: 'completed' }) })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        action: 'recall',
        suppressedOutOfScopeCount: 0,
        memories: [
          { id: 'verified-demo-memory', type: 'experience', scopeVerified: true, text: 'Marlow & Finch case RI-2048: replacement shipment 8831 remains unverified.' },
          { id: 'untrusted-provider-memory', type: 'experience', scopeVerified: false, text: leakedText },
        ],
      }),
    })
  })
  await page.goto('/')
  await openModule(page, 'Memory impact lab')
  await page.getByLabel('Hindsight demo access token for Memory Impact Lab').fill('mock-demo-operator-token')
  await page.getByRole('button', { name: 'Test connection' }).click()
  await page.getByRole('button', { name: 'Retain fixed scenario' }).click()
  await page.getByRole('button', { name: 'Start follow-up session' }).click()
  await page.getByRole('button', { name: 'Recall & evaluate' }).click()
  await expect(page.getByText('Scope verified · historical fact added')).toBeVisible()
  await expect(page.getByText('Suppressed · provider scope not verified')).toBeVisible()
  await expect(page.getByText(leakedText, { exact: true })).toHaveCount(0)
  await expect(page.getByText(/Content withheld because the exact synthetic dataset, customer, case and strict tags were not verified/)).toBeVisible()
})


test('Memory Impact Lab reports out-of-scope, malformed and truncated provider results separately', async ({ page }) => {
  await page.route('**/api/hindsight-demo', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { action?: string }
    if (body.action === 'status') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: 'status', status: 'connected', bankName: 'Mocked synthetic bank' }) })
      return
    }
    if (body.action === 'retain') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, action: 'retain', status: 'completed' }) })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        action: 'recall',
        suppressedOutOfScopeCount: 2,
        suppressedInvalidResultCount: 1,
        omittedByResultLimitCount: 3,
        memories: [{
          id: 'valid-synthetic-memory',
          type: 'experience',
          scopeVerified: true,
          text: 'Marlow & Finch case RI-2048. Nina Patel owns the follow-up. A current carrier scan is still required.',
        }],
      }),
    })
  })
  await page.goto('/')
  await openModule(page, 'Memory impact lab')
  await page.getByLabel('Hindsight demo access token for Memory Impact Lab').fill('mock-demo-operator-token')
  await page.getByRole('button', { name: 'Test connection' }).click()
  await page.getByRole('button', { name: 'Retain fixed scenario' }).click()
  await page.getByRole('button', { name: 'Start follow-up session' }).click()
  await page.getByRole('button', { name: 'Recall & evaluate' }).click()
  await expect(page.getByText('Out-of-scope results withheld', { exact: true })).toBeVisible()
  await expect(page.getByText('Malformed provider results withheld', { exact: true })).toBeVisible()
  await expect(page.getByText('Additional valid results beyond display limit', { exact: true })).toBeVisible()
  const providerMeta = page.locator('.memory-impact-meta')
  await expect(providerMeta.locator('strong').nth(4)).toHaveText('2')
  await expect(providerMeta.locator('strong').nth(5)).toHaveText('1')
  await expect(providerMeta.locator('strong').nth(6)).toHaveText('3')
})


test.describe('Authenticated cloud workspace', () => {
  test('shows a secure Supabase sign-in separately from browser-local demo data', async ({ page }) => {
    await page.goto('/')
    await openSettingsSection(page, 'Integrations')
    await expect(page.getByRole('heading', { name: 'Connect your organisation', exact: true })).toBeVisible()
    await expect(page.getByLabel('Work email')).toBeVisible()
    await expect(page.getByLabel('Password')).toBeVisible()
    await expect(page.getByText('Two separate data modes')).toBeVisible()
    await expect(page.getByText(/local demo/i).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign in securely' })).toBeVisible()
  })

  test('account creation explains email confirmation without exposing session tokens', async ({ page }) => {
    await page.goto('/')
    await openSettingsSection(page, 'Integrations')
    await page.getByRole('button', { name: 'Create account', exact: true }).click()
    await expect(page.getByLabel('Your name')).toBeVisible()
    await expect(page.getByLabel('Password')).toHaveAttribute('minlength', '10')
    await expect(page.getByText(/HttpOnly session cookie/i)).toBeVisible()
  })


  test('cloud workspace never claims PostgreSQL/RLS readiness before migrations are verified', async ({ page }) => {
    await page.route('**/api/auth/session', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, user: { id: '11111111-1111-4111-8111-111111111111', email: 'qa@example.test' } }) }))
    await page.route('**/api/cloud/status', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ok: true, schemaProbeAvailable: false, schemaReady: false, rlsReady: false, schemaVersion: null,
      tables: {}, functions: {}, rowLevelSecurity: {},
      integrations: { supabaseServiceRole: false, hindsightCredentials: false, memoryWorkerToken: false, geminiApiKey: false },
      workerScheduling: 'not_verifiable_from_application_environment',
    }) }))
    await page.goto('/')
    await openSettingsSection(page, 'Integrations')
    await expect(page.getByText('Deploy the RecallIQ database foundation')).toBeVisible()
    await expect(page.getByText('Schema setup required')).toBeVisible()
    await expect(page.getByText('RLS not verified')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Create organisation' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add customer' })).toHaveCount(0)
  })

  test('cloud workspace controls require an explicit organisation and customer selection', async ({ page }) => {
    await page.goto('/')
    await openSettingsSection(page, 'Integrations')
    const cloudBoundary = page.locator('.cloud-demo-boundary')
    await expect(cloudBoundary).toBeVisible()
    await expect(cloudBoundary).toContainText('Signing in does not silently relabel local sample records as production data.')
    await expect(page.locator('.cloud-customer-list')).toHaveCount(0)
  })

  test('organisation onboarding reuses its idempotency key after an ambiguous retry', async ({ page }) => {
    const organizationId = '22222222-2222-4222-8222-222222222222'
    const requestKeys: string[] = []
    let createAttempts = 0
    let created = false
    await page.route('**/api/auth/session', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, user: { id: '11111111-1111-4111-8111-111111111111', email: 'qa@example.test' } }) }))
    await page.route('**/api/cloud/status', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ok: true, schemaProbeAvailable: true, schemaReady: true, rlsReady: true, schemaVersion: '202612190004',
      tables: {}, functions: {}, rowLevelSecurity: {},
      integrations: { supabaseServiceRole: false, hindsightCredentials: false, memoryWorkerToken: false, geminiApiKey: false },
      workerScheduling: 'not_verifiable_from_application_environment',
    }) }))
    await page.route('**/api/organizations', async (route) => {
      if (route.request().method() === 'POST') {
        createAttempts += 1
        const payload = JSON.parse(route.request().postData() ?? '{}') as { idempotencyKey?: string }
        requestKeys.push(payload.idempotencyKey ?? '')
        if (createAttempts === 1) {
          await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'TEMPORARY_UNAVAILABLE', message: 'Temporary provisioning interruption. Retry safely.' }) })
          return
        }
        created = true
        await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ ok: true, organizationId, memoryBankMapped: true, retrySafe: true }) })
        return
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, organizations: created ? [{ id: organizationId, name: 'HEILOS Support', slug: 'heilos-support-demo', timezone: 'Asia/Kolkata', role: 'owner' }] : [] }) })
    })
    await page.route('**/api/customers?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, customers: [] }) }))
    await page.route('**/api/memory/operations?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, operations: [] }) }))

    await page.goto('/')
    await openSettingsSection(page, 'Integrations')
    const createButton = page.getByRole('button', { name: 'Create organisation' })
    await page.getByLabel('Organisation name').fill('HEILOS Support')
    await expect(createButton).toBeEnabled()
    await createButton.click()
    await expect(page.getByText(/Temporary provisioning interruption/)).toBeVisible()
    await createButton.click()
    await expect(page.getByText('Organisation created. You are its initial owner.')).toBeVisible()
    expect(createAttempts).toBe(2)
    expect(requestKeys[0]).toMatch(/^[0-9a-f]{32}$/)
    expect(requestKeys[1]).toBe(requestKeys[0])
  })

  test('late Hindsight recall from a previous organisation is discarded after tenant switch', async ({ page }) => {
    const orgA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    const orgB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    let releaseRecall: (() => void) | undefined
    let signalRecallStarted: (() => void) | undefined
    const recallGate = new Promise<void>((resolve) => { releaseRecall = resolve })
    const recallStarted = new Promise<void>((resolve) => { signalRecallStarted = resolve })

    await page.route('**/api/auth/session', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, user: { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', email: 'qa@example.test' } }) }))
    await page.route('**/api/cloud/status', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ok: true, schemaProbeAvailable: true, schemaReady: true, rlsReady: true, schemaVersion: '202612190004',
      tables: {}, functions: {}, rowLevelSecurity: {},
      integrations: { supabaseServiceRole: false, hindsightCredentials: true, memoryWorkerToken: false, geminiApiKey: false },
      workerScheduling: 'not_verifiable_from_application_environment',
    }) }))
    await page.route('**/api/organizations', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, organizations: [
      { id: orgA, name: 'Organisation A', slug: 'organisation-a', timezone: 'Asia/Kolkata', role: 'owner' },
      { id: orgB, name: 'Organisation B', slug: 'organisation-b', timezone: 'Asia/Kolkata', role: 'owner' },
    ] }) }))
    await page.route('**/api/customers?*', (route) => {
      const url = new URL(route.request().url())
      const isOrgA = url.searchParams.get('organizationId') === orgA
      const customer = isOrgA
        ? { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', display_name: 'Customer A', email: 'a@example.test', phone: null, created_at: '2026-12-19T08:00:00.000Z' }
        : { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', display_name: 'Customer B', email: 'b@example.test', phone: null, created_at: '2026-12-19T08:00:00.000Z' }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, customers: [customer] }) })
    })
    await page.route('**/api/memory/operations?*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, operations: [] }) }))
    await page.route('**/api/continuity/recall', async (route) => {
      signalRecallStarted?.()
      await recallGate
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
        ok: true, status: 'recalled', memories: [{ id: 'memory-org-a', text: 'ORG-A PRIVATE MEMORY — must not appear after switching tenants', type: 'fact', sourceMessageId: 'source-a' }],
      }) })
    })

    await page.goto('/')
    await openSettingsSection(page, 'Integrations')
    await expect(page.locator('.cloud-customer-list').getByText('Customer A', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Recall memories' }).click()
    await recallStarted
    await page.getByLabel('Active organisation').selectOption(orgB)
    await expect(page.locator('.cloud-customer-list').getByText('Customer B', { exact: true })).toBeVisible()
    releaseRecall?.()
    await expect(page.getByText('ORG-A PRIVATE MEMORY — must not appear after switching tenants')).toHaveCount(0)
    await expect(page.locator('.cloud-customer-list').getByText('Customer B', { exact: true })).toBeVisible()
  })


  test('command palette supports keyboard selection, announces its instructions and restores trigger focus', async ({ page }) => {
    await page.goto('/')
    await waitForWorkspaceReady(page)
    const trigger = page.getByRole('button', { name: 'Open command palette to search modules and records' })
    await trigger.click()

    const dialog = page.getByRole('dialog', { name: 'HEILOS IQ command palette' })
    const search = page.getByRole('textbox', { name: 'Search HEILOS IQ' })
    await expect(dialog).toBeVisible()
    await expect(page.getByText(/Use the arrow keys to move through results/)).toBeAttached()
    await expect(search).toBeFocused()

    await search.fill('Promise ledger')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Promise ledger', exact: true })).toBeVisible()
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })


  test('dashboard deadline metrics advance when a commitment crosses its due time', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-19T05:00:00.000Z') }) // 10:30 AM IST
    await page.goto('/')
    const priority = page.locator('.signal-strip')
    await expect(priority).toContainText('2 overdue commitments')
    await page.clock.fastForward(2 * 60 * 60 * 1000) // 12:30 PM IST
    await expect(priority).toContainText('3 overdue commitments')
  })

  test('all 15 navigation destinations mount their intended workspace and expose current-page state', async ({ page }) => {
    const destinations = [
      'Command centre', 'Customers', 'Support inbox', 'Continuity graph', 'Promise ledger',
      'Resolution intelligence', 'Contradiction watch', 'AI copilot', 'Memory explorer',
      'Memory impact lab', 'Voice intelligence', 'Analytics', 'Security & audit',
      'Workflow studio', 'Settings',
    ]
    await page.goto('/')
    const navigation = page.getByRole('navigation', { name: 'Main navigation' })

    for (const destination of destinations) {
      const control = navButton(page, destination)
      await control.click()
      await expect(control).toHaveAttribute('aria-current', 'page')
      if (destination === 'Command centre') {
        await expect(page.getByRole('heading', { name: /^Welcome back,/ })).toBeVisible()
      } else {
        await expect(page.locator('#module-title')).toHaveText(destination)
      }
    }
  })

  test('mobile navigation remains operable at 320 CSS pixels without horizontal page overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 820 })
    await page.goto('/')
    await expect(page.getByRole('main')).toHaveCount(1)

    const overflowDiagnostics = async () => page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .map((element) => {
        const rect = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: typeof element.className === 'string' ? element.className : '',
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          position: style.position,
          overflowX: style.overflowX,
        }
      })
      .filter((item) => item.right > window.innerWidth + 1 && item.width > 0)
      .slice(0, 12))
    const hasHorizontalOverflow = async () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(await hasHorizontalOverflow(), JSON.stringify(await overflowDiagnostics())).toBe(false)

    const menu = page.getByRole('button', { name: 'Open navigation' })
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden()
    await menu.click()
    await expect(menu).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('dialog', { name: 'Workspace sidebar' })).toBeVisible()
    const analytics = navButton(page, 'Analytics')
    await analytics.click()
    await expect(page.locator('#module-title')).toHaveText('Analytics')
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await expect(menu).toBeFocused()
    expect(await hasHorizontalOverflow(), JSON.stringify(await overflowDiagnostics())).toBe(false)
  })

  test('skip link moves keyboard focus to the main content landmark', async ({ page }) => {
    await page.goto('/')
    const skipLink = page.getByRole('link', { name: 'Skip to main content' })
    await expect(skipLink).toHaveAttribute('href', '#main-content')
    await skipLink.focus()
    await expect(skipLink).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
  })

})
