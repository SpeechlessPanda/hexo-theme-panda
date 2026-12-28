;((global, factory) => {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./protocol'))
  else global.PandaAnnotationAnchor = factory(global.PandaAnnotationProtocol)
})(globalThis, protocol => {
  'use strict'

  const excluded = [
    'script', 'style', 'template', 'noscript', 'button', 'input', 'textarea', 'select', 'svg', 'img',
    'video', 'audio', 'iframe', 'object', 'canvas', 'pre', 'code', 'math', 'mjx-container', '.katex',
    '.MathJax', '.math', 'table', 'figure', 'figcaption', 'details', '.hide-inline', '.hide-block',
    '.highlight', '.code-toolbar', '.footnotes', '.footnote-ref', '.footnote-backref', '.headerlink',
    '.panda-heading-anchor', '.toc', '#post-outdate-notice', '[hidden]', '[aria-hidden="true"]',
    '[contenteditable="true"]', '[data-annotation-ignore]', '[data-panda-annotation-ui]'
  ].join(',')
  const blocks = 'address,article,aside,blockquote,div,dl,dt,dd,h1,h2,h3,h4,h5,h6,hr,li,ol,p,section,ul,br'
  const spaces = /[\s\u0000-\u001f\u007f]/u

  function lowerBound (size, matches) {
    let start = 0
    let end = size
    while (start < end) {
      const mid = (start + end) >>> 1
      if (matches(mid)) end = mid
      else start = mid + 1
    }
    return start
  }

  function createTextIndex (root) {
    const chars = []
    const barriers = []
    const excludedNodes = []
    let text = ''
    let heading = null
    let pendingSpace = false
    let pendingBarrier = false

    function visit (node) {
      if (node.nodeType === 3) {
        let offset = 0
        for (const char of node.data) {
          const start = offset
          offset += char.length
          if (spaces.test(char)) {
            pendingSpace = true
            continue
          }
          if (chars.length && pendingSpace) {
            chars.push({ node, start, end: start, utf16: text.length, heading, gap: true })
            text += ' '
          }
          if (pendingBarrier) barriers.push(chars.length)
          pendingBarrier = pendingSpace = false
          chars.push({ node, start, end: offset, utf16: text.length, heading, gap: false })
          text += char
        }
        return
      }
      if (node.nodeType !== 1) return
      if (node.matches(excluded)) {
        excludedNodes.push(node)
        pendingSpace = pendingBarrier = true
        return
      }
      if (/^H[1-6]$/.test(node.tagName) && node.id && node.id.length <= 256 && !spaces.test(node.id)) heading = node.id
      const block = node.matches(blocks)
      if (block) pendingSpace = true
      for (let child = node.firstChild; child; child = child.nextSibling) visit(child)
      if (block) pendingSpace = true
    }
    for (let node = root.firstChild; node; node = node.nextSibling) visit(node)

    let digest
    const revision = () => digest ||= protocol.sha256(text)
    const textOffset = index => chars[index]?.utf16 ?? text.length
    const slice = (start, end) => text.slice(textOffset(start), textOffset(end))
    const crosses = (start, end) => (barriers[lowerBound(barriers.length, i => barriers[i] > start)] ?? Infinity) < end
    function bounds (start, end) {
      const a = chars[start]
      const b = chars[end - 1]
      if (!(a && b) || a.gap || b.gap || end <= start || crosses(start, end)) return null
      const range = root.ownerDocument.createRange()
      range.setStart(a.node, a.start)
      range.setEnd(b.node, b.end)
      return range
    }

    async function capture (range, articleKey, { maxQuoteLength, contextLength }) {
      if (!range || range.collapsed || !root.contains(range.startContainer) || !root.contains(range.endContainer) ||
          excludedNodes.some(node => range.intersectsNode(node))) return null
      let start = lowerBound(chars.length, i => range.comparePoint(chars[i].node, chars[i].start) >= 0)
      let end = lowerBound(chars.length, i => range.comparePoint(chars[i].node, chars[i].end) > 0)
      while (start < end && chars[start].gap) start++
      while (end > start && chars[end - 1].gap) end--
      if (end <= start || crosses(start, end)) return null
      const excerptEnd = Math.min(start + maxQuoteLength, end)
      const quote = {
        exact: slice(start, excerptEnd).trimEnd(),
        prefix: slice(Math.max(0, start - contextLength), start),
        suffix: slice(end, Math.min(chars.length, end + contextLength))
      }
      if (excerptEnd < end) {
        // Carry bounded edge samples and prove the entire selection, not just its excerpt.
        quote.tail = slice(Math.max(excerptEnd, end - protocol.MAX_CONTEXT_LENGTH), end)
        quote.digest = await protocol.sha256(slice(start, end))
      }
      return protocol.makeAnchor({ articleKey, revision: await revision(), quote, position: { start, end }, heading: chars[start].heading })
    }

    function contextualScore (anchor, start, end) {
      const { prefix, suffix } = anchor.quote
      const before = [...prefix]
      const after = [...suffix]
      let left = 0
      let right = 0
      while (left < before.length && start - left > 0 && slice(start - left - 1, start - left) === before[before.length - left - 1]) left++
      while (right < after.length && end + right < chars.length && slice(end + right, end + right + 1) === after[right]) right++
      const sameHeading = !!anchor.heading && chars[start].heading === anchor.heading
      return { score: left + right + (sameHeading ? 12 : 0), strong: left + right >= 8 || sameHeading }
    }

    async function locate (anchor) {
      if (!protocol.validAnchor(anchor)) return { status: 'orphaned' }
      const { exact, tail, digest } = anchor.quote
      const { start: oldStart, end: oldEnd } = anchor.position
      const length = oldEnd - oldStart
      if (length > chars.length) return { status: 'orphaned' }
      const matchesEdges = (start, end, at) => end <= chars.length && !chars[start]?.gap && !chars[end - 1]?.gap &&
        (digest
          ? text.startsWith(exact, at) && text.endsWith(tail, textOffset(end))
          : textOffset(end) === at + exact.length && text.startsWith(exact, at)) && !crosses(start, end)
      const matchesContent = (start, end) => protocol.sha256(slice(start, end)).then(hash => hash === digest)
      if (await revision() === anchor.revision && matchesEdges(oldStart, oldEnd, textOffset(oldStart)) &&
        (!digest || await matchesContent(oldStart, oldEnd))) {
        return { status: 'resolved', range: bounds(oldStart, oldEnd), start: oldStart, end: oldEnd }
      }
      let winner
      let candidateCount = 0
      let tied = false
      let checkedUnits = 0
      for (let at = text.indexOf(exact); at !== -1; at = text.indexOf(exact, at + 1)) {
        const start = lowerBound(chars.length, i => chars[i].utf16 >= at)
        const end = start + length
        if (textOffset(start) !== at || !matchesEdges(start, end, at)) continue
        if (digest) {
          // Highly repetitive input can overrun a search by matching both edge samples.
          // Do not pick a partial winner if we could not check all plausible matches.
          checkedUnits += textOffset(end) - at
          if (checkedUnits > Math.max(4 * 1024 * 1024, text.length * 4)) return { status: 'ambiguous' }
          if (!await matchesContent(start, end)) continue
        }
        candidateCount++
        const rank = contextualScore(anchor, start, end)
        if (!winner || rank.score > winner.score) {
          winner = { ...rank, start, end }
          tied = false
        } else if (rank.score === winner.score) tied = true
      }
      if (!winner) return { status: 'orphaned' }
      if (candidateCount > 1 && (!winner.strong || tied)) return { status: 'ambiguous' }
      const { start, end } = winner
      const range = bounds(start, end)
      return range ? { status: 'resolved', range, start, end } : { status: 'orphaned' }
    }

    return { capture, locate }
  }

  return { createTextIndex }
})
