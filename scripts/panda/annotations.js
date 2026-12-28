'use strict'

const { createHash } = require('node:crypto')
const { setTimeout: delay } = require('node:timers/promises')
const { parseSeriesIndex, isSeriesEnabled } = require('./lib/blog-series')
const protocol = require('../../source/js/annotations/protocol')

const QUERY = `query($owner:String!,$repo:String!,$category:ID!,$after:String){
  repository(owner:$owner,name:$repo){
    discussionCategories(first:25){nodes{id name}}
    discussions(first:100,after:$after,categoryId:$category,orderBy:{field:UPDATED_AT,direction:DESC}){
      pageInfo{hasNextPage endCursor}
      nodes{number title body url locked category{id} comments{totalCount}}
    }
  }
  rateLimit{remaining}
}`

const disabled = value => value === false || value === 'false'
const enabled = value => value === true || value === 'true'
const countWithin = (value, min, max, fallback) => Number.isInteger(value) && value >= min && value <= max ? value : fallback

function configFor (theme, site) {
  const raw = theme.annotations
  if (!enabled(raw?.enable)) return null
  const invalid = message => { throw new Error(`Panda annotations: ${message}`) }
  if (raw.provider !== 'giscus' || ![].concat(theme.comments?.use || []).includes('Giscus')) invalid('enable Giscus in comments.use first')
  const giscus = theme.giscus || {}
  if (!/^[\w.-]+\/[\w.-]+$/.test(giscus.repo || '') || !/^[\w=+-]+$/.test(giscus.repo_id || '') ||
      !/^[\w=+-]+$/.test(raw.category_id || '') || raw.category_id === giscus.category_id ||
      !/^[^\u0000-\u001f\u007f]{1,64}$/u.test(raw.category_name || '') || raw.category_name !== raw.category_name?.trim()) {
    invalid('configure giscus.repo, giscus.repo_id and separate annotations.category_id/category_name')
  }
  const indexPath = String(raw.index_path || '').replace(/^\/+|\/+$/g, '')
  if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(indexPath)) invalid('index_path must contain URL-safe path segments')
  let endpoint, siteUrl
  try {
    endpoint = new URL(giscus.js || 'https://giscus.app/client.js')
    siteUrl = new URL(site.url)
  } catch { invalid('site URL or Giscus client URL is invalid') }
  if (endpoint.protocol !== 'https:' || endpoint.pathname !== '/client.js' || endpoint.username || endpoint.password) {
    invalid('Giscus must use an HTTPS origin with /client.js')
  }
  if (!/^https?:$/.test(siteUrl.protocol)) invalid('site URL must use HTTP or HTTPS')
  const root = `/${String(site.root || '/').split('/').filter(Boolean).join('/')}`.replace(/\/$/, '') + '/'
  const namespace = raw.namespace == null ? `${siteUrl.host.toLowerCase()}${root}` : raw.namespace
  if (typeof namespace !== 'string' || !namespace.trim() || namespace.length > 256) invalid('namespace must be a nonempty string (up to 256 characters)')
  return {
    root, namespace, indexPath, siteOrigin: siteUrl.origin,
    maxQuoteLength: countWithin(raw.max_quote_length, 1, protocol.MAX_QUOTE_LENGTH, protocol.MAX_QUOTE_LENGTH),
    contextLength: countWithin(raw.context_length, 0, protocol.MAX_CONTEXT_LENGTH, protocol.MAX_CONTEXT_LENGTH),
    highlight: !disabled(raw.highlight), summary: !disabled(raw.summary), allowCreate: !disabled(raw.allow_create),
    strictFailure: raw.index_failure === 'fail',
    giscus: {
      repo: giscus.repo, repoId: giscus.repo_id, categoryId: raw.category_id, categoryName: raw.category_name,
      origin: endpoint.origin, lang: giscus.option?.['data-lang'] || [].concat(site.language || 'en')[0],
      lightTheme: giscus.light_theme, darkTheme: giscus.dark_theme
    }
  }
}

function normalizePath (pathname) {
  return pathname.split('/').filter(Boolean).map(segment => {
    // Hexo accepts literal percent signs as well as already-escaped permalinks.
    try { return encodeURIComponent(decodeURIComponent(segment).normalize('NFC')) } catch { return encodeURIComponent(segment.normalize('NFC')) }
  }).join('/').replace(/(^|\/)index\.html$/i, '').replace(/\/$/, '')
}

function postConfig (post, cfg, isSeries) {
  if (!post || !post.path || !/^_posts\//.test(post.source || '') || disabled(post.published) ||
      disabled(post.comments) || disabled(post.annotations) || (post.layout && post.layout !== 'post') ||
      (isSeries && parseSeriesIndex(post.source))) return null
  const explicit = post.annotation_id
  if (explicit != null && (typeof explicit !== 'string' || !explicit.trim() || explicit.length > 256)) {
    throw new Error(`Panda annotations: invalid annotation_id in ${post.source}`)
  }
  const canonical = new URL(post.permalink || cfg.root + String(post.path).replace(/^\/+/, ''), cfg.siteOrigin)
  canonical.search = ''
  canonical.hash = ''
  const route = canonical.pathname.startsWith(cfg.root) ? canonical.pathname.slice(cfg.root.length) : canonical.pathname
  const identity = explicit == null ? ['path', normalizePath(route)] : ['id', explicit.trim().normalize('NFC')]
  const articleKey = createHash('sha256').update(JSON.stringify([protocol.SCHEMA, cfg.namespace, ...identity])).digest('hex')
  const indexPath = `${cfg.indexPath}/${articleKey}.json`
  const { maxQuoteLength, contextLength, highlight, summary, allowCreate, giscus } = cfg
  return { articleKey, indexPath, canonicalUrl: canonical.href, maxQuoteLength, contextLength, highlight, summary, allowCreate, giscus }
}

async function fetchPage (fetcher, token, variables) {
  for (let attempt = 0; ; attempt++) {
    let res
    try {
      res = await fetcher('https://api.github.com/graphql', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'hexo-theme-panda' },
        body: JSON.stringify({ query: QUERY, variables }), signal: AbortSignal.timeout(8000), redirect: 'error'
      })
    } catch {
      if (attempt >= 1) throw new Error('GitHub request timed out or could not connect')
      await delay(250)
      continue
    }
    if (!res.ok) {
      if (attempt < 1 && (res.status === 429 || res.status >= 500 || (res.status === 403 && res.headers.get('retry-after')))) {
        await res.body?.cancel()
        const seconds = Number(res.headers.get('retry-after'))
        await delay(seconds > 0 ? Math.min(seconds * 1000, 1500) : 250)
        continue
      }
      await res.body?.cancel()
      throw new Error(`GitHub HTTP ${res.status}`)
    }
    let result
    try { result = await res.json() } catch { throw new Error('GitHub returned invalid JSON') }
    if (result.errors?.length) throw new Error('GitHub GraphQL returned errors')
    return result.data
  }
}

async function loadIndex (fetcher, token, provider, articleKeys, warn) {
  const [owner, repo] = provider.repo.split('/')
  const byArticle = new Map()
  const seen = new Set()
  let after = null
  let invalid = 0
  for (let page = 0; page < 100; page++) {
    const data = await fetchPage(fetcher, token, { owner, repo, category: provider.categoryId, after })
    const repository = data?.repository
    if (!repository?.discussionCategories?.nodes?.some(category => category.id === provider.categoryId && category.name === provider.categoryName)) {
      throw new Error('annotations category ID and name do not match an accessible category')
    }
    const connection = repository.discussions
    if (!Array.isArray(connection?.nodes) || typeof connection?.pageInfo?.hasNextPage !== 'boolean') throw new Error('GitHub returned an invalid discussion page')
    for (const node of connection.nodes) {
      if (!node?.title?.startsWith('panda-annotation-v1:') || node.comments?.totalCount === 0) continue
      const anchor = protocol.readAnchorMarker(node.body)
      if (anchor && !articleKeys.has(anchor.articleKey)) continue
      if (!anchor || node.title !== protocol.annotationTerm(anchor) || !(await protocol.verifyAnchor(anchor)) ||
          node.category?.id !== provider.categoryId || protocol.discussionNumber(node.url, provider.repo) !== node.number ||
          !Number.isSafeInteger(node.comments?.totalCount) || node.comments.totalCount < 1 || typeof node.locked !== 'boolean') {
        invalid++
        warn(`ignored invalid marker/metadata on discussion ${Number.isSafeInteger(node.number) ? '#' + node.number : '(unknown number)'}`)
        continue
      }
      let grouped = byArticle.get(anchor.articleKey)
      if (!grouped) byArticle.set(anchor.articleKey, grouped = new Map())
      let threads = grouped.get(anchor.annotationId)
      if (!threads) grouped.set(anchor.annotationId, threads = new Map())
      threads.set(node.number, {
        id: anchor.annotationId, anchor, discussionNumber: node.number, discussionUrl: node.url,
        commentCount: node.comments.totalCount, locked: node.locked
      })
    }
    if (!connection.pageInfo.hasNextPage) {
      if (invalid) warn(`${invalid} invalid annotation discussion(s) ignored`)
      return new Map(Array.from(byArticle, ([key, groups]) => [key, Array.from(groups.values(), threads => {
        const [primary, ...others] = Array.from(threads.values()).sort((a, b) => a.discussionNumber - b.discussionNumber)
        if (others.length) primary.duplicates = others.map(({ discussionNumber, discussionUrl }) => ({ discussionNumber, discussionUrl }))
        return primary
      }).sort((a, b) => a.anchor.position.start - b.anchor.position.start || a.discussionNumber - b.discussionNumber)]))
    }
    after = connection.pageInfo.endCursor
    if (typeof after !== 'string' || !after || seen.has(after)) throw new Error('GitHub discussion cursor did not advance')
    if (data.rateLimit?.remaining === 0) throw new Error('GitHub GraphQL rate limit exhausted')
    seen.add(after)
  }
  throw new Error('GitHub discussion pagination exceeded 100 pages')
}

async function indexRoutes (posts, cfg, { token, fetcher = globalThis.fetch, isSeries = false, warn = () => {} }) {
  const articleKeys = new Map()
  for (const post of posts) {
    const page = postConfig(post, cfg, isSeries)
    if (!page) continue
    const existing = articleKeys.get(page.articleKey)
    if (existing) throw new Error(`Panda annotations: duplicate article identity in ${existing.source} and ${post.source}`)
    articleKeys.set(page.articleKey, { page, source: post.source })
  }
  if (!articleKeys.size) return []
  let index
  try {
    if (!token) throw new Error('GH_DISCUSSION_TOKEN not set')
    index = await loadIndex(fetcher, token, cfg.giscus, articleKeys, warn)
  } catch (err) {
    if (cfg.strictFailure) throw new Error(`Panda annotations: ${err.message}`)
    warn(`index unavailable: ${err.message}`)
  }
  const generatedAt = new Date().toISOString()
  return Array.from(articleKeys, ([articleKey, { page }]) => ({
    path: page.indexPath,
    data: JSON.stringify({ schema: protocol.SCHEMA, articleKey, generatedAt, status: index ? 'ok' : 'unavailable', annotations: index?.get(articleKey) || [] })
  }))
}

if (typeof hexo !== 'undefined') {
  const config = () => {
    try { return configFor(hexo.theme.config, hexo.config) } catch { return null }
  }
  hexo.extend.helper.register('panda_annotations_enabled', () => config() !== null)
  hexo.extend.helper.register('panda_annotation_config', function (page) {
    const cfg = config()
    const selected = cfg && postConfig(page, cfg, isSeriesEnabled(hexo.theme.config))
    if (!selected) return null
    const { indexPath, ...publicConfig } = selected
    return { ...publicConfig, indexUrl: this.url_for('/' + indexPath) }
  })
  hexo.extend.generator.register('panda-annotations', function (locals) {
    let cfg
    try { cfg = configFor(this.theme.config, this.config) } catch (err) { this.log.warn(err.message) }
    if (!cfg) return []
    return indexRoutes(locals.posts.toArray(), cfg, {
      token: process.env.GH_DISCUSSION_TOKEN,
      isSeries: isSeriesEnabled(this.theme.config),
      warn: message => this.log.warn(`[panda-annotations] ${message}`)
    })
  })
}

module.exports = { configFor, postConfig, indexRoutes }
