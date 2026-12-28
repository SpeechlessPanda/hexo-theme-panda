/* Shared wire format: loaded by the browser and the Hexo index generator. */
;((global, factory) => {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else global.PandaAnnotationProtocol = factory()
})(globalThis, () => {
  'use strict'

  const SCHEMA = 1
  const EXACT_ANCHOR = 1
  const COMPACT_ANCHOR = 2
  const ANNOTATION_PARAM = 'panda-annotation'
  const ANNOTATION_ID = /^[0-9a-f]{32}$/
  const SHA256 = /^[0-9a-f]{64}$/
  const MAX_QUOTE_LENGTH = 120
  const MAX_CONTEXT_LENGTH = 24
  const MARKER_PREFIX = 'panda-annotation-v1:'
  const MAX_PAYLOAD_BYTES = 4096
  const utf8 = new TextEncoder()
  const decoder = new TextDecoder('utf-8', { fatal: true })

  async function sha256 (value) {
    const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', utf8.encode(value)))
    let hex = ''
    for (const byte of bytes) hex += byte.toString(16).padStart(2, '0')
    return hex
  }

  function shape (value, keys) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
  }

  function textLength (text, max) {
    if (typeof text !== 'string' || text.length > max * 2 || /[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(text)) return -1
    let count = 0
    for (let i = 0; i < text.length;) {
      i += text.codePointAt(i) > 0xffff ? 2 : 1
      if (++count > max) return -1
    }
    return count
  }

  function validAnchor (a, articleKey) {
    if (!shape(a, ['v', 'articleKey', 'annotationId', 'revision', 'quote', 'position', 'heading']) ||
      (a.v !== EXACT_ANCHOR && a.v !== COMPACT_ANCHOR) ||
      typeof a.articleKey !== 'string' || !SHA256.test(a.articleKey) ||
      (articleKey != null && a.articleKey !== articleKey) ||
      typeof a.annotationId !== 'string' || !ANNOTATION_ID.test(a.annotationId) ||
      typeof a.revision !== 'string' || !SHA256.test(a.revision) ||
      !shape(a.quote, a.v === EXACT_ANCHOR ? ['exact', 'prefix', 'suffix'] : ['exact', 'prefix', 'suffix', 'tail', 'digest']) ||
      !shape(a.position, ['start', 'end']) ||
      (a.heading !== null && textLength(a.heading, 256) < 1)) return false
    const { exact, prefix, suffix, tail, digest } = a.quote
    const length = textLength(exact, MAX_QUOTE_LENGTH)
    const { start, end } = a.position
    if (length < 1 || exact !== exact.trim() ||
      textLength(prefix, MAX_CONTEXT_LENGTH) < 0 || textLength(suffix, MAX_CONTEXT_LENGTH) < 0 ||
      !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start) return false
    if (a.v === EXACT_ANCHOR) return end - start === length
    const tailLength = textLength(tail, MAX_CONTEXT_LENGTH)
    return tailLength > 0 && tail === tail.trimEnd() && end - start >= length + tailLength &&
      typeof digest === 'string' && SHA256.test(digest)
  }

  async function anchorId ({ v, articleKey, revision, quote, position, heading }) {
    const fields = [v, articleKey, revision, quote.exact, quote.prefix, quote.suffix, position.start, position.end, heading]
    // Keep existing version-1 IDs and discussion titles valid.
    if (v === COMPACT_ANCHOR) fields.push(quote.tail, quote.digest)
    return (await sha256(JSON.stringify(fields))).slice(0, 32)
  }

  async function makeAnchor ({ articleKey, revision, quote, position, heading }) {
    const v = Object.hasOwn(quote, 'digest') ? COMPACT_ANCHOR : EXACT_ANCHOR
    const anchor = { v, articleKey, annotationId: '0'.repeat(32), revision, quote, position, heading }
    if (!validAnchor(anchor)) throw new TypeError('Invalid annotation anchor')
    anchor.annotationId = await anchorId(anchor)
    return anchor
  }

  async function verifyAnchor (anchor, articleKey) {
    return validAnchor(anchor, articleKey) && await anchorId(anchor) === anchor.annotationId
  }

  function annotationTerm (anchor) {
    return `${MARKER_PREFIX}${anchor.articleKey.slice(0, 32)}:${anchor.annotationId}`
  }

  function quotePreview ({ v, quote }) {
    return v === COMPACT_ANCHOR ? `${quote.exact}…` : quote.exact
  }

  function encodeAnchorMarker (anchor) {
    if (!validAnchor(anchor)) throw new TypeError('Invalid annotation anchor')
    const bytes = utf8.encode(JSON.stringify(anchor))
    if (bytes.length > MAX_PAYLOAD_BYTES) throw new RangeError('Annotation marker too large')
    return MARKER_PREFIX + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  }

  function readAnchorMarker (body) {
    if (typeof body !== 'string') return null
    let marker
    for (const line of body.split(/\r?\n/)) {
      if (!line.startsWith(MARKER_PREFIX)) continue
      if (marker !== undefined) return null
      marker = line.slice(MARKER_PREFIX.length)
    }
    if (!marker || marker.length > Math.ceil(MAX_PAYLOAD_BYTES * 4 / 3) || !/^[\w-]+$/.test(marker)) return null
    try {
      const encoded = atob(marker.replace(/-/g, '+').replace(/_/g, '/'))
      if (encoded.length > MAX_PAYLOAD_BYTES) return null
      const anchor = JSON.parse(decoder.decode(Uint8Array.from(encoded, c => c.charCodeAt(0))))
      return validAnchor(anchor) && encodeAnchorMarker(anchor) === MARKER_PREFIX + marker ? anchor : null
    } catch {
      return null
    }
  }

  function discussionNumber (url, repo) {
    if (typeof url !== 'string' || typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return null
    const prefix = `https://github.com/${repo.toLowerCase()}/discussions/`
    if (!url.toLowerCase().startsWith(prefix)) return null
    const tail = url.slice(prefix.length)
    if (!/^[1-9]\d*$/.test(tail)) return null
    const number = Number(tail)
    return Number.isSafeInteger(number) ? number : null
  }

  return {
    SCHEMA, ANNOTATION_PARAM, ANNOTATION_ID, SHA256, MAX_QUOTE_LENGTH, MAX_CONTEXT_LENGTH,
    sha256, makeAnchor, validAnchor, verifyAnchor, annotationTerm, quotePreview, encodeAnchorMarker, readAnchorMarker, discussionNumber
  }
})
