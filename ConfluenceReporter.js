const fs = require('fs');
const path = require('path');

class ConfluenceReporter {
  constructor({ baseUrl, email, apiToken, spaceId }) {
    this.baseUrl = (baseUrl || '').trim().replace(/\/+$/, '').replace(/\/wiki$/, '');
    this.email = (email || '').trim();
    this.apiToken = (apiToken || '').trim();
    this.spaceId = (spaceId || '').trim();
    this.authHeader = 'Basic ' + Buffer.from(`${this.email}:${this.apiToken}`).toString('base64');
  }

  isConfigured() {
    return Boolean(this.baseUrl && this.email && this.apiToken);
  }

  async safeJson(res, label) {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${label} returned non-JSON (HTTP ${res.status}): ${text.slice(0, 200)}`);
    }
  }

  async resolveSpaceId() {
    if (this.spaceId && /^\d+$/.test(this.spaceId)) return this.spaceId;
    const res = await fetch(`${this.baseUrl}/wiki/api/v2/spaces?limit=5`, {
      headers: { Authorization: this.authHeader, Accept: 'application/json' },
    });
    const data = await this.safeJson(res, 'Resolve Space ID');
    if (!res.ok || !data.results?.length) {
      throw new Error(`Unable to resolve Confluence space: ${JSON.stringify(data)}`);
    }
    this.spaceId = data.results[0].id;
    return this.spaceId;
  }

  async ensurePage({ existingPageId, title, initialHtml }) {
    if (existingPageId && existingPageId.trim()) {
      const getRes = await fetch(
        `${this.baseUrl}/wiki/api/v2/pages/${existingPageId.trim()}?body-format=storage`,
        { headers: { Authorization: this.authHeader, Accept: 'application/json' } }
      );
      const page = await this.safeJson(getRes, 'Get Existing Page');
      if (!getRes.ok) throw new Error(`Failed to fetch page ${existingPageId}: ${JSON.stringify(page)}`);
      return {
        id: page.id,
        title: page.title,
        version: page.version.number,
        existingBody: page.body?.storage?.value || '',
        webui: page._links.webui,
        isAppend: true,
      };
    }

    const spaceId = await this.resolveSpaceId();
    const createRes = await fetch(`${this.baseUrl}/wiki/api/v2/pages`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        spaceId,
        status: 'current',
        title,
        body: { representation: 'storage', value: initialHtml },
      }),
    });
    const created = await this.safeJson(createRes, 'Create Page');
    if (!createRes.ok) throw new Error(`Failed to create page: ${JSON.stringify(created)}`);
    return {
      id: created.id,
      title: created.title,
      version: created.version.number,
      existingBody: '',
      webui: created._links.webui,
      isAppend: false,
    };
  }

  async attachFile(pageId, filePath) {
    const fileName = path.basename(filePath);
    const fileBuffer = fs.readFileSync(filePath);
    const blob = new Blob([fileBuffer]);

    const formData = new FormData();
    formData.append('file', blob, fileName);
    formData.append('comment', 'Uploaded by confluence-reporter-lib');

    const uploadRes = await fetch(`${this.baseUrl}/wiki/rest/api/content/${pageId}/child/attachment`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader,
        'X-Atlassian-Token': 'nocheck',
        Accept: 'application/json',
      },
      body: formData,
    });

    const data = await this.safeJson(uploadRes, `Attach ${fileName}`);
    if (!uploadRes.ok) {
      throw new Error(`Attachment upload failed for ${fileName} (${uploadRes.status}): ${JSON.stringify(data)}`);
    }
    console.log(`Attached file to Confluence page ${pageId}: ${fileName}`);
    return fileName;
  }

  async updatePageBody({ pageId, title, currentVersion, newStorageHtml }) {
    const updateRes = await fetch(`${this.baseUrl}/wiki/api/v2/pages/${pageId}`, {
      method: 'PUT',
      headers: {
        Authorization: this.authHeader,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: pageId,
        status: 'current',
        title,
        body: { representation: 'storage', value: newStorageHtml },
        version: {
          number: currentVersion + 1,
          message: 'Appended Playwright run results and step screenshots',
        },
      }),
    });

    const updated = await this.safeJson(updateRes, 'Update Page Body');
    if (!updateRes.ok) {
      throw new Error(`Failed to update page body (${updateRes.status}): ${JSON.stringify(updated)}`);
    }
    return `${this.baseUrl}/wiki${updated._links.webui}`;
  }
}

module.exports = { ConfluenceReporter };
