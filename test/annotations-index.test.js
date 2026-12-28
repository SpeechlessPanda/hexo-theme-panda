'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const protocol = require('../source/js/annotations/protocol')
const { configFor, postConfig, indexRoutes } = require('../scripts/panda/annotations')

const site = { url: 'https://example.com/blog', root: '/blog/', language: 'zh-CN' }
const theme = {
  comments: { use: ['Giscus'] },
  giscus: { repo: 'octocat/blog', repo_id: 'R_repo', category_id: 'DIC_general' },
  annotations: { enable: true, provider: 'giscus', category_id: 'DIC_annot', category_name: 'Annotations', index_path: 'annotations/v1' }
}
const cfg = configFor(theme, site)
const post = { source: '_posts/测试.md', layout: 'post', path: '笔记/测试/index.html', permalink: 'https://example.com/blog/笔记/测试/index.html' }
const peer = { ...post, path: 'other/', permalink: 'https://example.com/blog/other/', source: '_posts/other.md' }
const category = { id: 'DIC_annot', name: 'Annotations' }

function page (nodes, cursor) {
  return Response.json({ data: { repository: {
    discussionCategories: { nodes: [category] }, discussions: { nodes, pageInfo: { hasNextPage: !!cursor, endCursor: cursor || null } }
  }, rateLimit: { remaining: 100 } } })
}

async function thread (number, overrides = {}) {
  const anchor = await protocol.makeAnchor({
    articleKey: postConfig(post, cfg).articleKey,
    revision: '1'.repeat(64), heading: null,
    quote: { exact: '中🙂 e\u0301', prefix: '', suffix: ' is text' }, position: { start: 10, end: 15 }
  })
  return { number, title: protocol.annotationTerm(anchor), body: `# Title\n\n${protocol.encodeAnchorMarker(anchor)}\n`,
    url: `https://github.com/octocat/blog/discussions/${number}`, locked: false, category, comments: { totalCount: 2 }, ...overrides }
}

test('published articles keep identity across URL spelling, and explicit IDs preserve it across moves', () => {
  const page = postConfig(post, cfg)
  const encoded = postConfig({ ...post, permalink: 'https://example.com/blog/%E7%AC%94%E8%AE%B0/%E6%B5%8B%E8%AF%95/?giscus=ignored#title' }, cfg)
  assert.equal(encoded.articleKey, page.articleKey)
  assert.equal(encoded.canonicalUrl, 'https://example.com/blog/%E7%AC%94%E8%AE%B0/%E6%B5%8B%E8%AF%95/')
  const explicit = { annotation_id: 'stable' }
  assert.equal(postConfig({ ...post, ...explicit }, cfg).articleKey, postConfig({ ...peer, ...explicit }, cfg).articleKey)
  assert.notEqual(postConfig(peer, cfg).articleKey, page.articleKey)
  assert.equal(postConfig({ ...post, comments: false }, cfg), null)
  assert.equal(postConfig({ ...post, annotations: 'false' }, cfg), null)
  assert.equal(postConfig({ ...post, source: '_posts/series/index.md' }, cfg, true), null)
  assert.ok(postConfig({ ...post, source: '_posts/series/one.md' }, cfg, true))
  assert.equal(postConfig({ ...post, source: '_drafts/one.md' }, cfg), null)
  assert.equal(configFor({ ...theme, annotations: { enable: false } }, site), null)
  assert.throws(() => configFor({ ...theme, annotations: { ...theme.annotations, category_id: 'DIC_general' } }, site), /separate/)
})

test('indexes valid anchors past 100 results, preserves duplicate links and never exports comments', async () => {
  const primary = await thread(4)
  const duplicate = await thread(7)
  const zero = await thread(3, { comments: { totalCount: 0 } })
  const foreign = await thread(2, { url: 'https://github.com/octocat/elsewhere/discussions/2' })
  const marked = await thread(8, { body: '<script>doNotRender()</script>' })
  const warnings = []
  const afters = []
  const fixtures = [page([...Array.from({ length: 98 }, () => ({ title: 'unrelated' })), foreign, duplicate], 'next'), page([primary, zero, marked])]
  const routes = await indexRoutes([post, peer], cfg, { token: 'fixture-only', warn: warning => warnings.push(warning), fetcher: async (_, req) => {
    const { variables } = JSON.parse(req.body)
    afters.push(variables.after)
    assert.equal(variables.category, category.id)
    return fixtures.shift()
  } })
  const [first, second] = routes.map(route => JSON.parse(route.data))
  assert.deepEqual(afters, [null, 'next'])
  assert.equal(first.status, 'ok')
  assert.deepEqual(first.annotations.map(entry => [entry.discussionNumber, entry.commentCount, entry.anchor.quote.exact]), [[4, 2, '中🙂 e\u0301']])
  assert.deepEqual(first.annotations[0].duplicates, [{ discussionNumber: 7, discussionUrl: duplicate.url }])
  assert.deepEqual(second.annotations, [])
  assert.doesNotMatch(routes[0].data, /fixture-only|doNotRender/)
  assert.match(warnings.join(' '), /#2.*#8/)
})

test('a rebuilt index preserves legacy threads and restores compact selections without embedding the full passage', async () => {
  const old = await thread(4)
  const passage = '开头' + '甲'.repeat(2048) + '结尾'
  const anchor = await protocol.makeAnchor({
    articleKey: postConfig(post, cfg).articleKey,
    revision: '2'.repeat(64), heading: null,
    quote: { exact: '开头', prefix: '', suffix: '', tail: '结尾', digest: await protocol.sha256(passage) },
    position: { start: 100, end: 2152 }
  })
  const compact = await thread(7, { title: protocol.annotationTerm(anchor), body: protocol.encodeAnchorMarker(anchor) })
  const [route] = await indexRoutes([post], cfg, { token: 'fixture', fetcher: async () => page([old, compact]) })
  const rows = JSON.parse(route.data).annotations
  assert.deepEqual(rows.map(row => row.discussionNumber), [4, 7])
  assert.deepEqual(rows[1].anchor, anchor)
  assert.equal(protocol.quotePreview(rows[1].anchor), '开头…')
  assert.ok(!route.data.includes(passage))
  assert.equal(await protocol.verifyAnchor({ ...anchor, quote: { ...anchor.quote, digest: '3'.repeat(64) } }), false)
})

test('fails closed on repeated cursors, bad credentials, malformed replies and duplicate post identities', async () => {
  const strict = { ...cfg, strictFailure: true }
  await assert.rejects(indexRoutes([post], strict, {}), /TOKEN not set/)
  await assert.rejects(indexRoutes([post, { ...post, source: '_posts/duplicate.md' }], cfg, {}), /duplicate article identity/)
  await assert.rejects(indexRoutes([post], strict, { token: 'fixture', fetcher: async () => page([], 'repeat') }), /cursor/)
  await assert.rejects(indexRoutes([post], strict, { token: 'fixture', fetcher: async () => Response.json({ errors: [{ message: 'do not log' }] }) }), /GraphQL returned errors/)
  await assert.rejects(indexRoutes([post], strict, { token: 'fixture', fetcher: async () => new Response('', { status: 403 }) }), /HTTP 403/)
  const unavailable = await indexRoutes([post], cfg, { token: '', fetcher: () => assert.fail('No network without token') })
  const index = JSON.parse(unavailable[0].data)
  assert.equal(index.status, 'unavailable')
  assert.deepEqual(index.annotations, [])
})

test('a transient rate limit can recover but an exhausted request timeout never produces an empty successful index', async () => {
  const reply = await thread(9)
  const results = [new Response('', { status: 429 }), page([reply])]
  const routes = await indexRoutes([post], cfg, { token: 'fixture', fetcher: async () => results.shift() })
  assert.equal(JSON.parse(routes[0].data).annotations[0].discussionNumber, 9)
  const unavailable = await indexRoutes([post], cfg, {
    token: 'fixture',
    fetcher: async () => { throw new DOMException('request expired', 'TimeoutError') }
  })
  assert.equal(JSON.parse(unavailable[0].data).status, 'unavailable')
})

test('rejects ambiguous, malformed and forged markers as well as lookalike discussion URLs', async () => {
  const node = await thread(2)
  const valid = protocol.readAnchorMarker(node.body)
  assert.ok(await protocol.verifyAnchor(valid))
  assert.equal(protocol.readAnchorMarker(node.body + node.body), null)
  assert.equal(protocol.readAnchorMarker('panda-annotation-v1:_w'), null)
  assert.equal(protocol.readAnchorMarker('panda-annotation-v1:@@@@'), null)
  assert.equal(await protocol.verifyAnchor({ ...valid, annotationId: 'a'.repeat(32) }), false)
  assert.equal(protocol.discussionNumber('https://github.com/octocat/blog/discussions/2?x=y', 'octocat/blog'), null)
  assert.equal(protocol.discussionNumber('https://github.com.evil.test/octocat/blog/discussions/2', 'octocat/blog'), null)
})
