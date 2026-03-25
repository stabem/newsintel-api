import test from 'node:test';
import assert from 'node:assert/strict';
import { MockXGraphAdapter, type XFollowingPage, type XFollowUser, hasXScope } from './xGraphAdapter';

function makeUser(id: string, username?: string): XFollowUser {
  return { id, username, name: username || `User ${id}` };
}

test('MockXGraphAdapter returns first page by default', async () => {
  const pages: XFollowingPage[] = [
    { users: [makeUser('1', 'alice'), makeUser('2', 'bob')], nextCursor: '1' },
    { users: [makeUser('3', 'charlie')], nextCursor: null },
  ];

  const adapter = new MockXGraphAdapter(pages);
  const result = await adapter.listFollowing('any-user');

  assert.equal(result.users.length, 2);
  assert.equal(result.users[0].id, '1');
  assert.equal(result.users[1].id, '2');
  assert.equal(result.nextCursor, '1');
});

test('MockXGraphAdapter navigates to next page via cursor', async () => {
  const pages: XFollowingPage[] = [
    { users: [makeUser('1')], nextCursor: '1' },
    { users: [makeUser('2'), makeUser('3')], nextCursor: null },
  ];

  const adapter = new MockXGraphAdapter(pages);
  const page2 = await adapter.listFollowing('any-user', { cursor: '1' });

  assert.equal(page2.users.length, 2);
  assert.equal(page2.users[0].id, '2');
  assert.equal(page2.nextCursor, null);
});

test('MockXGraphAdapter returns empty page for out-of-range cursor', async () => {
  const pages: XFollowingPage[] = [{ users: [makeUser('1')], nextCursor: null }];

  const adapter = new MockXGraphAdapter(pages);
  const result = await adapter.listFollowing('any-user', { cursor: '99' });

  assert.equal(result.users.length, 0);
  assert.equal(result.nextCursor, null);
});

test('MockXGraphAdapter respects limit parameter', async () => {
  const pages: XFollowingPage[] = [
    { users: [makeUser('1'), makeUser('2'), makeUser('3'), makeUser('4')], nextCursor: null },
  ];

  const adapter = new MockXGraphAdapter(pages);
  const result = await adapter.listFollowing('any-user', { limit: 2 });

  assert.equal(result.users.length, 2);
  assert.equal(result.users[0].id, '1');
  assert.equal(result.users[1].id, '2');
});

test('MockXGraphAdapter limit=1 returns single user', async () => {
  const pages: XFollowingPage[] = [
    { users: [makeUser('1'), makeUser('2')], nextCursor: null },
  ];

  const adapter = new MockXGraphAdapter(pages);
  const result = await adapter.listFollowing('any-user', { limit: 1 });

  assert.equal(result.users.length, 1);
});

test('MockXGraphAdapter handles empty pages array', async () => {
  const adapter = new MockXGraphAdapter([]);
  const result = await adapter.listFollowing('any-user');

  assert.equal(result.users.length, 0);
  assert.equal(result.nextCursor, null);
});

test('hasXScope detects required scopes', () => {
  assert.equal(hasXScope('tweet.read users.read follows.read offline.access', 'follows.read'), true);
  assert.equal(hasXScope('tweet.read users.read', 'follows.read'), false);
  assert.equal(hasXScope('', 'follows.read'), false);
});

test('XFollowUser preserves optional fields', async () => {
  const pages: XFollowingPage[] = [
    {
      users: [
        {
          id: '1',
          username: 'alice',
          name: 'Alice Smith',
          description: 'Developer',
          location: 'NYC',
          lang: 'en',
        },
      ],
      nextCursor: null,
    },
  ];

  const adapter = new MockXGraphAdapter(pages);
  const result = await adapter.listFollowing('any-user');
  const user = result.users[0];

  assert.equal(user.description, 'Developer');
  assert.equal(user.location, 'NYC');
  assert.equal(user.lang, 'en');
});
