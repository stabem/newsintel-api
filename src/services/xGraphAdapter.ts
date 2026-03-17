import { config } from '../config';
import { getXOAuthTokensWithRefresh as getXOAuthTokens } from '../lib/xOAuthTokens';

export type XFollowUser = {
  id: string;
  username?: string;
  name?: string;
  description?: string;
  location?: string;
  lang?: string;
};

export type XFollowingPage = {
  users: XFollowUser[];
  nextCursor: string | null;
};

export interface XGraphAdapter {
  listFollowing(userKey: string, input?: { cursor?: string; limit?: number }): Promise<XFollowingPage>;
}

export class XApiGraphAdapter implements XGraphAdapter {
  async listFollowing(userKey: string, input?: { cursor?: string; limit?: number }): Promise<XFollowingPage> {
    if (config.disableRemoteFetch) {
      throw new Error('x_api_disabled_remote_fetch');
    }

    const token = await getXOAuthTokens(userKey);
    if (!token?.accessToken) {
      throw new Error('x_oauth_token_not_found');
    }

    const qs = new URLSearchParams();
    qs.set('max_results', String(Math.max(10, Math.min(100, input?.limit || config.xFollowingPageSize))));
    qs.set('user.fields', 'description,location');
    if (input?.cursor) qs.set('pagination_token', input.cursor);

    const res = await fetch(`https://api.x.com/2/users/me/following?${qs.toString()}`, {
      headers: {
        Authorization: `Bearer ${token.accessToken}`,
        'User-Agent': 'newsintel-api/1.0',
      },
    });

    if (!res.ok) {
      throw new Error(`x_following_http_${res.status}`);
    }

    type XFollowingApiResponse = {
      data?: Array<{
        id?: string;
        username?: string;
        name?: string;
        description?: string;
        location?: string;
        lang?: string;
      }>;
      meta?: { next_token?: string };
    };
    const json = (await res.json()) as XFollowingApiResponse;
    const users = Array.isArray(json?.data)
      ? json.data.map((u) => ({
          id: String(u.id || ''),
          username: u.username ? String(u.username) : undefined,
          name: u.name ? String(u.name) : undefined,
          description: u.description ? String(u.description) : undefined,
          location: u.location ? String(u.location) : undefined,
          lang: u.lang ? String(u.lang) : undefined,
        }))
      : [];

    return {
      users: users.filter((u: XFollowUser) => u.id),
      nextCursor: json?.meta?.next_token ? String(json.meta.next_token) : null,
    };
  }
}

export class XScraperGraphAdapter implements XGraphAdapter {
  private scraper: import('agent-twitter-client').Scraper | null = null;
  private xUsername: string | undefined;

  constructor(opts?: { xUsername?: string }) {
    this.xUsername = opts?.xUsername;
  }

  private async getScraper(): Promise<import('agent-twitter-client').Scraper> {
    if (this.scraper) return this.scraper;

    const { Scraper } = await import('agent-twitter-client');

    // Build base fetch — all requests go through proxy when configured.
    // Datacenter IPs are blocked by Cloudflare on twitter.com/x.com.
    const baseFetch = config.xScraperProxyUrl ? await this.buildProxyFetch() : fetch;

    // X deprecated guest/activate.json — scrape guest token from x.com HTML instead.
    const guestToken = await this.fetchGuestTokenFromHtml(baseFetch);

    const patchedFetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('guest/activate.json')) {
        return Promise.resolve(
          new Response(JSON.stringify({ guest_token: guestToken }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return baseFetch(input, init);
    }) as typeof fetch;

    const s = new Scraper({ fetch: patchedFetch });
    await s.login(config.xScraperUsername, config.xScraperPassword);
    this.scraper = s;
    return s;
  }

  private async fetchGuestTokenFromHtml(fetchFn: typeof fetch): Promise<string> {
    const res = await fetchFn('https://x.com/', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });
    const html = await res.text();
    const match = html.match(/gt=(\d+)/);
    if (!match?.[1]) throw new Error('x_scraper_guest_token_not_found');
    return match[1];
  }

  private async buildProxyFetch(): Promise<typeof fetch> {
    const { ProxyAgent } = await import('undici');
    const agent = new ProxyAgent(config.xScraperProxyUrl);
    return ((input: RequestInfo | URL, init?: RequestInit) => {
      return fetch(input, { ...init, dispatcher: agent } as RequestInit);
    }) as typeof fetch;
  }

  async listFollowing(userKey: string, input?: { cursor?: string; limit?: number }): Promise<XFollowingPage> {
    if (config.disableRemoteFetch) {
      throw new Error('x_scraper_disabled_remote_fetch');
    }
    if (!config.xScraperUsername || !config.xScraperPassword) {
      throw new Error('x_scraper_credentials_not_configured');
    }

    const scraper = await this.getScraper();
    const limit = Math.max(10, Math.min(200, input?.limit || config.xFollowingPageSize));

    // Resolve the X user ID for this userKey from stored profile data
    const xUserId = await this.resolveXUserId(userKey, scraper);
    if (!xUserId) {
      throw new Error('x_scraper_user_id_not_found');
    }

    const page = await scraper.fetchProfileFollowing(xUserId, limit, input?.cursor || undefined);

    const users: XFollowUser[] = (page.profiles || [])
      .filter((p) => p.userId)
      .map((p) => ({
        id: String(p.userId),
        username: p.username || undefined,
        name: p.name || undefined,
        description: p.biography || undefined,
        location: p.location || undefined,
      }));

    return {
      users,
      nextCursor: page.next || null,
    };
  }

  private async resolveXUserId(
    userKey: string,
    scraper: import('agent-twitter-client').Scraper,
  ): Promise<string | null> {
    // Try to get X user ID from the database profile first
    try {
      const { getDbPool } = await import('../lib/db');
      const db = getDbPool();
      const res = await db.query(`SELECT x_user_id, x_username FROM user_profiles WHERE user_key=$1 LIMIT 1`, [
        userKey,
      ]);
      const row = res.rows?.[0] as { x_user_id?: string; x_username?: string } | undefined;
      if (row?.x_user_id) return row.x_user_id;

      // If we have a username (from DB or constructor), resolve via scraper
      const username = row?.x_username || this.xUsername;
      if (username) {
        const id = await scraper.getUserIdByScreenName(username);
        return id || null;
      }
    } catch {
      // DB unavailable — try constructor username as last resort
      if (this.xUsername) {
        try {
          const id = await scraper.getUserIdByScreenName(this.xUsername);
          return id || null;
        } catch {
          return null;
        }
      }
    }

    return null;
  }
}

export class MockXGraphAdapter implements XGraphAdapter {
  constructor(private readonly pages: XFollowingPage[]) {}

  async listFollowing(_userKey: string, input?: { cursor?: string; limit?: number }): Promise<XFollowingPage> {
    const idx = input?.cursor ? Number(input.cursor) : 0;
    const page = this.pages[idx] || { users: [], nextCursor: null };
    const limited = page.users.slice(0, Math.max(1, input?.limit || page.users.length || 1));
    return {
      users: limited,
      nextCursor: page.nextCursor,
    };
  }
}
