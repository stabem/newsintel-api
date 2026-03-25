import { config } from '../config';
import { getXOAuthTokensWithRefresh as getXOAuthTokens } from '../lib/xOAuthTokens';

export function hasXScope(scopeRaw: string | null | undefined, required: string): boolean {
  const scopes = String(scopeRaw || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return scopes.includes(required);
}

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
    if (!hasXScope(token.scope, 'follows.read')) {
      throw new Error('x_scope_missing_follows_read');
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
