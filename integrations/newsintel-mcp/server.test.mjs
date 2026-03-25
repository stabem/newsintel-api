import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { server, apiRequest } from './server.mjs';

// ---- apiRequest unit tests ----

describe('apiRequest', () => {
  test('throws when apiToken is missing', async () => {
    await assert.rejects(
      () => apiRequest({ path: '/v1/test' }),
      /apiToken is required/,
    );
  });

  test('throws when apiToken is empty string', async () => {
    await assert.rejects(
      () => apiRequest({ apiToken: '', path: '/v1/test' }),
      /apiToken is required/,
    );
  });

  test('happy path: returns parsed JSON on ok response', async () => {
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => JSON.stringify({ news: ['item1'] }),
    });

    const result = await apiRequest({ apiToken: 'ni_live_test', path: '/v1/news' });
    assert.deepEqual(result, { news: ['item1'] });
  });

  test('returns empty object for empty response body', async () => {
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => '',
    });

    const result = await apiRequest({ apiToken: 'ni_live_test', path: '/v1/ping' });
    assert.deepEqual(result, {});
  });

  test('returns { raw } for non-JSON response body', async () => {
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => 'not json',
    });

    const result = await apiRequest({ apiToken: 'ni_live_test', path: '/v1/ping' });
    assert.deepEqual(result, { raw: 'not json' });
  });

  test('throws with status code on non-ok HTTP response', async () => {
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: 'Unauthorized' }),
    });

    await assert.rejects(
      () => apiRequest({ apiToken: 'ni_live_bad', path: '/v1/profile' }),
      /newsintel_api_error 401/,
    );
  });
});

// ---- Tool handler tests via InMemoryTransport ----

describe('MCP tools', () => {
  let client;
  let clientTransport;
  let serverTransport;

  before(async () => {
    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: 'test-client', version: '0.0.1' });
    await client.connect(clientTransport);
  });

  after(async () => {
    await client.close();
  });

  describe('listTools', () => {
    test('returns exactly 3 tools with correct names', async () => {
      const { tools } = await client.listTools();
      assert.equal(tools.length, 3);
      const names = tools.map((t) => t.name);
      assert.ok(names.includes('newsintel_sync_profile'));
      assert.ok(names.includes('newsintel_get_profile'));
      assert.ok(names.includes('newsintel_get_news_briefing'));
    });

    test('each tool requires apiToken', async () => {
      const { tools } = await client.listTools();
      for (const tool of tools) {
        assert.deepEqual(tool.inputSchema.required, ['apiToken']);
      }
    });
  });

  describe('newsintel_get_profile', () => {
    test('happy path: calls GET /v1/profile with Bearer token', async () => {
      let capturedUrl;
      let capturedOpts;
      globalThis.fetch = async (url, opts) => {
        capturedUrl = url;
        capturedOpts = opts;
        return {
          ok: true,
          text: async () => JSON.stringify({ interests: ['tech'] }),
        };
      };

      const result = await client.callTool({
        name: 'newsintel_get_profile',
        arguments: { apiToken: 'ni_live_abc' },
      });

      assert.ok(capturedUrl.endsWith('/v1/profile'), `Expected /v1/profile, got ${capturedUrl}`);
      assert.equal(capturedOpts.headers.Authorization, 'Bearer ni_live_abc');
      assert.equal(result.content[0].type, 'text');
      const data = JSON.parse(result.content[0].text);
      assert.deepEqual(data, { interests: ['tech'] });
    });

    test('error path: 401 response propagates error', async () => {
      globalThis.fetch = async () => ({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ message: 'Unauthorized' }),
      });

      await assert.rejects(
        () =>
          client.callTool({
            name: 'newsintel_get_profile',
            arguments: { apiToken: 'ni_live_bad' },
          }),
        /newsintel_api_error 401/,
      );
    });
  });

  describe('newsintel_sync_profile', () => {
    test('happy path: sends POST /v1/profile/sync with topics and mode', async () => {
      let capturedUrl;
      let capturedBody;
      globalThis.fetch = async (url, opts) => {
        capturedUrl = url;
        capturedBody = JSON.parse(opts.body);
        return {
          ok: true,
          text: async () => JSON.stringify({ synced: true }),
        };
      };

      const result = await client.callTool({
        name: 'newsintel_sync_profile',
        arguments: { apiToken: 'ni_live_abc', topics: ['tech', 'crypto'], mode: 'manual' },
      });

      assert.ok(capturedUrl.endsWith('/v1/profile/sync'));
      assert.deepEqual(capturedBody.topics, ['tech', 'crypto']);
      assert.equal(capturedBody.mode, 'manual');
      const data = JSON.parse(result.content[0].text);
      assert.equal(data.synced, true);
    });

    test('omits undefined optional fields from body', async () => {
      let capturedBody;
      globalThis.fetch = async (_, opts) => {
        capturedBody = JSON.parse(opts.body);
        return { ok: true, text: async () => '{}' };
      };

      await client.callTool({
        name: 'newsintel_sync_profile',
        arguments: { apiToken: 'ni_live_abc' },
      });

      assert.equal(capturedBody.topics, undefined);
      assert.equal(capturedBody.free_text, undefined);
      assert.equal(capturedBody.x_username, undefined);
      assert.equal(capturedBody.mode, 'manual');
    });
  });

  describe('newsintel_get_news_briefing', () => {
    test('happy path: builds correct query params with all filters', async () => {
      let capturedUrl;
      globalThis.fetch = async (url) => {
        capturedUrl = url;
        return { ok: true, text: async () => JSON.stringify({ items: [] }) };
      };

      await client.callTool({
        name: 'newsintel_get_news_briefing',
        arguments: { apiToken: 'ni_live_abc', topics: ['spfc'], country: 'br', lang: ['pt', 'en'], limit: 10 },
      });

      const params = new URL(capturedUrl).searchParams;
      assert.equal(params.get('topics'), 'spfc');
      assert.equal(params.get('country'), 'BR', 'country should be uppercased');
      assert.equal(params.get('lang'), 'pt,en');
      assert.equal(params.get('limit'), '10');
    });

    test('defaults limit to 20 when not provided', async () => {
      let capturedUrl;
      globalThis.fetch = async (url) => {
        capturedUrl = url;
        return { ok: true, text: async () => '{}' };
      };

      await client.callTool({
        name: 'newsintel_get_news_briefing',
        arguments: { apiToken: 'ni_live_abc' },
      });

      assert.equal(new URL(capturedUrl).searchParams.get('limit'), '20');
    });

    test('clamps limit below 5 to 5', async () => {
      let capturedUrl;
      globalThis.fetch = async (url) => {
        capturedUrl = url;
        return { ok: true, text: async () => '{}' };
      };

      await client.callTool({
        name: 'newsintel_get_news_briefing',
        arguments: { apiToken: 'ni_live_abc', limit: 1 },
      });

      assert.equal(new URL(capturedUrl).searchParams.get('limit'), '5');
    });

    test('clamps limit above 50 to 50', async () => {
      let capturedUrl;
      globalThis.fetch = async (url) => {
        capturedUrl = url;
        return { ok: true, text: async () => '{}' };
      };

      await client.callTool({
        name: 'newsintel_get_news_briefing',
        arguments: { apiToken: 'ni_live_abc', limit: 100 },
      });

      assert.equal(new URL(capturedUrl).searchParams.get('limit'), '50');
    });

    test('omits absent optional query params', async () => {
      let capturedUrl;
      globalThis.fetch = async (url) => {
        capturedUrl = url;
        return { ok: true, text: async () => '{}' };
      };

      await client.callTool({
        name: 'newsintel_get_news_briefing',
        arguments: { apiToken: 'ni_live_abc' },
      });

      const params = new URL(capturedUrl).searchParams;
      assert.equal(params.get('topics'), null);
      assert.equal(params.get('country'), null);
      assert.equal(params.get('lang'), null);
    });
  });
});
