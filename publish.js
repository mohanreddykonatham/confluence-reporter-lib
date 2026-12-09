const fs = require('fs');
const path = require('path');
const { ConfluenceReporter } = require('./ConfluenceReporter');

function formatBadge(status) {
  const s = (status || 'unknown').toLowerCase();
  if (s === 'success') return '<strong style="color: #006644;">PASSED</strong>';
  if (s === 'failure') return '<strong style="color: #bf2600;">FAILED</strong>';
  return `<strong style="color: #5e6c84;">${s.toUpperCase()}</strong>`;
}

async function run() {
  const reporter = new ConfluenceReporter({
    baseUrl: process.env.CONFLUENCE_BASE_URL,
    email: process.env.CONFLUENCE_EMAIL,
    apiToken: process.env.CONFLUENCE_API_TOKEN,
    spaceId: process.env.CONFLUENCE_SPACE_ID,
  });

  if (!reporter.isConfigured()) {
    console.log('Confluence credentials not configured. Skipping publish.');
    return;
  }

  const projectName = process.env.PROJECT_NAME || 'Playwright E2E Suite';
  const runNumber = process.env.GITHUB_RUN_NUMBER || 'Local';
  const runUrl = process.env.GITHUB_RUN_URL || '#';
  const existingPageId = process.env.CONFLUENCE_TARGET_PAGE_ID || '';
  const forceFailure = process.env.FORCE_FAILURE || 'false';
  const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19) + ' UTC';

  let jobs = [];
  try {
    jobs = JSON.parse(process.env.JOBS_JSON || '[]');
  } catch (e) {
    throw new Error(`Invalid JOBS_JSON input: ${e.message}`);
  }

  const overallFailed = jobs.some((j) => (j.status || '').toLowerCase() === 'failure');
  const overallLabel = overallFailed ? 'FAILED' : 'PASSED';

  const pageState = await reporter.ensurePage({
    existingPageId,
    title: `${projectName} — Run #${runNumber} [${overallLabel}] (${timestamp})`,
    initialHtml: `<p>Initializing report for ${projectName} Run #${runNumber}...</p>`,
  });

  const attachmentsDir = path.resolve(process.env.ATTACHMENTS_DIR || './confluence-attachments');
  const attachedImages = [];
  const attachedFiles = [];

  if (fs.existsSync(attachmentsDir)) {
    const files = fs.readdirSync(attachmentsDir).sort();
    for (const file of files) {
      const fullPath = path.join(attachmentsDir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      const prefixedName = `run-${runNumber}-${file}`;
      const tempPrefixedPath = path.join(attachmentsDir, prefixedName);
      fs.copyFileSync(fullPath, tempPrefixedPath);

      await reporter.attachFile(pageState.id, tempPrefixedPath);
      if (/\.(png|jpg|jpeg)$/i.test(prefixedName)) {
        attachedImages.push(prefixedName);
      } else {
        attachedFiles.push(prefixedName);
      }
    }
  }

  const rowsHtml = jobs
    .map((j) => `<tr><td>${j.name}</td><td>${formatBadge(j.status)}</td></tr>`)
    .join('');

  const screenshotsHtml = attachedImages.length
    ? `<h3>Step-by-Step Execution Screenshots</h3>` +
      attachedImages
        .map(
          (img) =>
            `<p><strong>${img}</strong><br/><ac:image ac:width="800"><ri:attachment ri:filename="${img}" /></ac:image></p>`
        )
        .join('')
    : '';

  const filesHtml = attachedFiles.length
    ? `<p><strong>Attached Artifacts:</strong> ${attachedFiles.join(', ')} (see Page Attachments menu)</p>`
    : '';

  const runSectionHtml = `
    <hr />
    <h2>${projectName} — Run #${runNumber} (${overallFailed ? '<span style="color:#bf2600;">FAILED</span>' : '<span style="color:#006644;">PASSED</span>'})</h2>
    <p><strong>Execution Time:</strong> ${timestamp}<br/>
    <strong>Force Failure Dropdown:</strong> ${forceFailure}<br/>
    <strong>GitHub Actions Run:</strong> <a href="${runUrl}">View Full Run, Video &amp; Trace</a></p>
    <table>
      <thead><tr><th>Pipeline Stage</th><th>Result</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${filesHtml}
    ${screenshotsHtml}
  `;

  const finalHtml = pageState.isAppend
    ? `${pageState.existingBody}\n${runSectionHtml}`
    : runSectionHtml;

  const finalUrl = await reporter.updatePageBody({
    pageId: pageState.id,
    title: pageState.title,
    currentVersion: pageState.version,
    newStorageHtml: finalHtml,
  });

  console.log(`Confluence Page Updated (${pageState.isAppend ? 'APPENDED' : 'CREATED'}): ${finalUrl}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
