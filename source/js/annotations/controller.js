;(() => {
  'use strict'

  const protocol = window.PandaAnnotationProtocol
  const { createTextIndex } = window.PandaAnnotationAnchor
  const provider = window.PandaAnnotationGiscus
  const param = protocol.ANNOTATION_PARAM
  const draftKey = 'panda-annotation-draft-v1'
  const freshKey = 'panda-annotation-confirmed-v1'
  const ttl = 10 * 60 * 1000
  const highlightKey = 'panda-annotation'
  const previewKey = 'panda-annotation-active'
  const icons = {
    note: 'M4 5h15M4 10h11M4 15h7m2 3 5-5 2 2-5 5h-2z',
    close: 'm6 6 12 12M18 6 6 18',
    link: 'M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2',
    comment: 'M4 5h16v11H9l-5 4z'
  }
  const fallback = {
    annotate: 'Annotate', title: 'Annotations', close: 'Close', summary: '%s annotations', loading: 'Loading annotations…',
    unavailable: 'Annotations are temporarily unavailable.',
    unresolved: 'Original text not found.',
    ambiguous: 'Multiple matches; no highlight was placed.', not_synced: 'This annotation is not in the current site index.',
    on_github: 'View on GitHub', copy_link: 'Copy link', copied: 'Link copied', comment_error: 'Comments could not be loaded.',
    duplicate: 'Other discussion', locked: 'Discussion locked', retry: 'Retry'
  }

  let unmount
  function setup () {
    unmount?.()
    unmount = undefined
    const root = document.querySelector('article[data-panda-annotation-root]')
    const configElement = document.getElementById('panda-annotation-config')
    const commentHeading = document.querySelector('#post-comment .comment-head')
    if (!root || !configElement || !commentHeading) return
    const cfg = JSON.parse(configElement.textContent)
    cfg.labels = Object.assign({}, fallback, cfg.labels)
    provider.readOAuthReturn()
    unmount = mount(root, commentHeading, cfg)
  }

  function storage (key, value) {
    try {
      if (value === undefined) return JSON.parse(sessionStorage.getItem(key))
      if (value === null) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, JSON.stringify(value))
    } catch { return null }
  }

  function element (tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text != null) node.textContent = text
    return node
  }

  function icon (name) {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('class', 'panda-annotation-icon')
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(ns, 'path')
    path.setAttribute('d', icons[name])
    svg.append(path)
    return svg
  }

  function button (label, className, glyph) {
    const node = element('button', className)
    node.type = 'button'
    if (glyph) node.append(icon(glyph))
    if (label) node.append(document.createTextNode(label))
    return node
  }

  async function sanitizedRecord (row, cfg) {
    if (!row || row.id !== row.anchor?.annotationId || !await protocol.verifyAnchor(row.anchor, cfg.articleKey) ||
        protocol.discussionNumber(row.discussionUrl, cfg.giscus.repo) !== row.discussionNumber ||
        !Number.isSafeInteger(row.commentCount) || row.commentCount < 1 || typeof row.locked !== 'boolean') return null
    const duplicates = Array.isArray(row.duplicates) ? row.duplicates.filter(link => link &&
      protocol.discussionNumber(link.discussionUrl, cfg.giscus.repo) === link.discussionNumber) : []
    return { id: row.id, anchor: row.anchor, discussionNumber: row.discussionNumber, discussionUrl: row.discussionUrl, commentCount: row.commentCount, locked: row.locked, duplicates }
  }

  function mount (root, commentHeading, cfg) {
    const labels = cfg.labels
    const listeners = new AbortController()
    const { signal } = listeners
    const listen = (target, event, fn, options) => target.addEventListener(event, fn, { ...options, signal })
    const canHighlight = cfg.highlight && window.CSS?.highlights && typeof Highlight === 'function'
    const records = new Map()
    let ranges = new Map()
    let index
    let view
    let active
    let adapter
    let selection
    let selectionSerial = 0
    let renderSerial = 0
    let intentSerial = 0
    let indexStatus = 'loading'
    let initialPending
    let loadedAt = 0
    let opener
    let dragging = false
    let repaint = 0
    let needsSelectionRefresh = false

    const ui = element('div', 'panda-annotation-ui')
    ui.dataset.pandaAnnotationUi = ''
    const row = element('div', 'panda-annotation-ui panda-annotation-overview')
    const summary = button(null, 'panda-annotation-summary', 'note')
    const summaryText = element('span')
    const status = element('span', 'panda-annotation-status')
    status.setAttribute('role', 'status')
    const toolbar = button(labels.annotate, 'panda-annotation-selection', 'note')
    const marks = element('div', 'panda-annotation-marks')
    const panel = element('dialog', 'panda-annotation-panel')
    panel.classList.add('panda-annotation-ui')
    panel.dataset.pandaAnnotationUi = ''
    panel.setAttribute('aria-labelledby', 'panda-annotation-title')
    panel.id = 'panda-annotation-panel'
    panel.tabIndex = -1
    for (const btn of [summary, toolbar]) {
      btn.setAttribute('aria-controls', panel.id)
      btn.setAttribute('aria-expanded', 'false')
    }
    const header = element('header', 'panda-annotation-header')
    const title = element('h2', null, labels.title)
    title.id = 'panda-annotation-title'
    const dismiss = button(null, 'panda-annotation-close', 'close')
    dismiss.setAttribute('aria-label', labels.close)
    dismiss.title = labels.close
    const contents = element('div', 'panda-annotation-content')
    header.append(title, dismiss)
    panel.append(header, contents)
    summary.append(summaryText)
    row.append(summary, status)
    ui.append(marks, toolbar)
    root.after(ui, panel)
    commentHeading.append(row)
    toolbar.hidden = panel.hidden = true

    function textIndex () {
      return index ||= createTextIndex(root)
    }

    function clearWidget () {
      adapter?.destroy()
      adapter = undefined
    }

    function urlFor (id, share = false) {
      const url = new URL(share ? cfg.canonicalUrl : location.href)
      url.searchParams.delete('giscus')
      if (id) url.searchParams.set(param, id)
      else url.searchParams.delete(param)
      if (share) url.hash = location.hash
      return url
    }

    function updateUrl (id, push) {
      const url = urlFor(id)
      if (url.href !== location.href) (push ? history.pushState : history.replaceState).call(history, history.state, '', url)
    }

    function focusTarget () {
      if (opener?.isConnected && opener !== document.body && !opener.hidden &&
        !panel.contains(opener)) opener.focus({ preventScroll: true })
      else if (!summary.hidden) summary.focus({ preventScroll: true })
      else {
        root.tabIndex = -1
        root.focus({ preventScroll: true })
      }
    }

    function close (changeUrl = true, focus = true) {
      intentSerial++
      clearWidget()
      if (canHighlight) CSS.highlights.delete(previewKey)
      view = active = undefined
      panel.close()
      panel.hidden = true
      contents.replaceChildren()
      for (const btn of [summary, toolbar]) btn.setAttribute('aria-expanded', 'false')
      if (changeUrl) updateUrl(null, false)
      if (focus) focusTarget()
      opener = undefined
    }

    function reveal (from) {
      if (panel.hidden) opener = from || document.activeElement
      panel.hidden = false
      if (!panel.open) panel.showModal()
      summary.setAttribute('aria-expanded', 'true')
      toolbar.setAttribute('aria-expanded', 'true')
      dismiss.focus({ preventScroll: true })
    }

    function statusText () {
      if (indexStatus === 'loading') return labels.loading
      if (indexStatus === 'unavailable') return labels.unavailable
      return ''
    }

    function updateSummary () {
      summary.hidden = !cfg.summary && records.size === 0
      summaryText.textContent = cfg.summary && indexStatus === 'ok'
        ? labels.summary.replace('%s', String(records.size)) : labels.title
      status.textContent = statusText()
    }

    function recordStatus (id) {
      const resolved = ranges.get(id)
      return resolved?.status === 'ambiguous' ? labels.ambiguous : resolved?.status === 'orphaned' ? labels.unresolved : ''
    }

    function listContents (ids) {
      const selected = ids ? ids.map(id => records.get(id)).filter(Boolean) : [...records.values()]
      selected.sort((a, b) => (ranges.get(a.id)?.start ?? a.anchor.position.start) - (ranges.get(b.id)?.start ?? b.anchor.position.start) || a.discussionNumber - b.discussionNumber)
      const list = element('ol', 'panda-annotation-list')
      for (const record of selected) {
        const row = element('li')
        const open = button(protocol.quotePreview(record.anchor), 'panda-annotation-quote-link')
        const state = recordStatus(record.id)
        const meta = element('span', 'panda-annotation-list-meta')
        const count = element('span', 'panda-annotation-count')
        count.append(icon('comment'), document.createTextNode(String(record.commentCount)))
        meta.append(count)
        if (state) {
          open.setAttribute('aria-description', state)
          meta.append(element('span', null, state))
        }
        listen(open, 'click', () => showThread(record, { from: open, push: true, scroll: true }))
        row.append(open, meta)
        list.append(row)
      }
      contents.replaceChildren(selected.length ? list : element('p', 'panda-annotation-muted', statusText() || labels.summary.replace('%s', '0')))
    }

    function showList (from, ids) {
      intentSerial++
      clearWidget()
      if (canHighlight) CSS.highlights.delete(previewKey)
      active = undefined
      view = { kind: 'list', ids }
      title.textContent = labels.title + ` (${ids?.length ?? records.size})`
      updateUrl(null, false)
      listContents(ids)
      reveal(from)
    }

    function scrollToRange (range) {
      const rect = range.getBoundingClientRect()
      if (rect.width || rect.height) window.scrollBy({ top: rect.top - window.innerHeight * 0.32, behavior: 'instant' })
    }

    function githubLink (label, url) {
      const link = element('a', 'panda-annotation-link', label)
      link.href = url
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      return link
    }

    function remember (row) {
      storage(freshKey, { articleKey: cfg.articleKey, row, at: Date.now() })
    }

    function discardDraft (id) {
      const stored = storage(draftKey)
      if (stored?.articleKey === cfg.articleKey && stored.anchor?.annotationId === id) storage(draftKey, null)
    }

    function showThread (row, { from, push = false, scroll = false, range } = {}) {
      intentSerial++
      clearWidget()
      const id = row.anchor.annotationId
      active = row
      view = { kind: 'thread', id }
      title.textContent = labels.title
      updateUrl(id, push)
      function preview (location) {
        if (canHighlight && location) CSS.highlights.set(previewKey, new Highlight(location))
      }
      if (canHighlight) CSS.highlights.delete(previewKey)
      preview(range || ranges.get(id)?.range)
      const quote = element('blockquote', 'panda-annotation-quote', protocol.quotePreview(row.anchor))
      const state = element('p', 'panda-annotation-muted', recordStatus(id) || (row.locked ? labels.locked : ''))
      const feedback = element('p', 'panda-annotation-feedback')
      feedback.setAttribute('role', 'status')
      const footer = element('div', 'panda-annotation-actions')
      const comments = element('div', 'panda-annotation-widget')
      const links = element('div', 'panda-annotation-actions')
      function updateLinks (record) {
        links.replaceChildren()
        if (!record.discussionNumber) return
        links.append(githubLink(labels.on_github, record.discussionUrl))
        for (const other of record.duplicates || []) links.append(githubLink(`${labels.duplicate} #${other.discussionNumber}`, other.discussionUrl))
      }
      updateLinks(row)
      const copy = button(labels.copy_link, 'panda-annotation-link', 'link')
      copy.hidden = !row.discussionNumber
      listen(copy, 'click', async () => {
        try {
          await navigator.clipboard.writeText(urlFor(id, true).href)
          feedback.textContent = labels.copied
        } catch {
          const field = element('input', 'panda-annotation-share')
          field.value = urlFor(id, true).href
          field.readOnly = true
          field.setAttribute('aria-label', labels.copy_link)
          copy.replaceWith(field)
          field.select()
        }
      })
      footer.append(copy, links)
      const intro = element('div', 'panda-annotation-intro')
      intro.append(quote, state, footer, feedback)
      contents.replaceChildren(intro, comments)
      reveal(from)
      if (scroll) {
        const match = ranges.get(id)
        if (match?.range) scrollToRange(match.range)
        else textIndex().locate(row.anchor).then(result => {
          if (!signal.aborted && view?.id === id && result.range) {
            preview(result.range)
            scrollToRange(result.range)
          }
        })
      }
      function connect () {
        clearWidget()
        feedback.replaceChildren()
        if (active.discussionNumber) discardDraft(id)
        else if (cfg.allowCreate) storage(draftKey, { articleKey: cfg.articleKey, anchor: row.anchor, at: Date.now() })
        adapter = provider.mount(comments, cfg, active, {
          onConfirmed (confirmed) {
            if (view?.id !== confirmed.id) return
            const existing = records.get(id)
            active = { ...existing, ...confirmed }
            records.set(id, active)
            discardDraft(id)
            updateLinks(active)
            copy.hidden = false
            state.textContent = recordStatus(id) || (active.locked ? labels.locked : '')
            if (!existing) remember(active)
            updateSummary()
            renderRanges()
          },
          onError () {
            const retry = button(labels.retry, 'panda-annotation-link')
            listen(retry, 'click', connect, { once: true })
            feedback.replaceChildren(document.createTextNode(`${labels.comment_error} `), retry)
          }
        })
      }
      connect()
    }

    function placeMarks () {
      if (!cfg.highlight || !ranges.size) {
        marks.replaceChildren()
        return
      }
      const blocks = new Map()
      for (const [id, { range }] of ranges) {
        const block = range?.startContainer.parentElement?.closest('p,li,blockquote,h1,h2,h3,h4,h5,h6') || range?.startContainer.parentElement
        if (!block) continue
        let group = blocks.get(block)
        if (!group) {
          const top = range.getClientRects()[0]?.top
          if (top == null) continue
          blocks.set(block, group = { top, ids: [] })
        }
        group.ids.push(id)
      }
      const offset = marks.getBoundingClientRect().top
      const fragment = document.createDocumentFragment()
      for (const { top, ids } of blocks.values()) {
        const marker = button(null, 'panda-annotation-mark', 'comment')
        marker.setAttribute('aria-label', labels.summary.replace('%s', String(ids.length)))
        marker.dataset.ids = ids.join(',')
        marker.style.top = `${top - offset}px`
        fragment.append(marker)
      }
      marks.replaceChildren(fragment)
    }

    async function renderRanges () {
      const serial = ++renderSerial
      if (!records.size) {
        ranges.clear()
        if (canHighlight) CSS.highlights.delete(highlightKey)
        return
      }
      const current = textIndex()
      const calculated = await Promise.all([...records.values()].map(async record => [record.id, await current.locate(record.anchor)]))
      if (signal.aborted || serial !== renderSerial) return
      ranges = new Map(calculated)
      placeMarks()
      if (canHighlight) {
        const highlight = new Highlight()
        for (const result of ranges.values()) if (result.range) highlight.add(result.range)
        if (highlight.size) CSS.highlights.set(highlightKey, highlight)
        else CSS.highlights.delete(highlightKey)
      }
      if (view?.kind === 'list' && !contents.contains(document.activeElement)) listContents(view.ids)
    }

    async function restoreUrl () {
      const request = ++intentSerial
      const id = new URL(location.href).searchParams.get(param)
      if (!id || !protocol.ANNOTATION_ID.test(id)) {
        if (view?.kind === 'thread') close(false, false)
        return
      }
      await initialPending
      if (signal.aborted || intentSerial !== request || view?.id === id) return
      const row = records.get(id)
      if (row) {
        showThread(row, { scroll: !location.hash })
        return
      }
      // The ordinary comment widget may already have consumed the OAuth query.
      // Restore only a matching anchor captured by this tab.
      const pending = storage(draftKey)
      if (cfg.allowCreate && pending?.articleKey === cfg.articleKey && pending.anchor?.annotationId === id &&
        Date.now() - pending.at < ttl && await protocol.verifyAnchor(pending.anchor, cfg.articleKey)) {
        if (!signal.aborted && intentSerial === request) showThread({ anchor: pending.anchor })
        return
      }
      clearWidget()
      title.textContent = labels.title
      view = { kind: 'missing', id }
      contents.replaceChildren(element('p', 'panda-annotation-muted', labels.not_synced))
      reveal()
    }

    async function loadIndex () {
      try {
        const response = await fetch(cfg.indexUrl, { signal, credentials: 'same-origin' })
        if (!response.ok) throw new Error('Unavailable')
        const json = await response.json()
        if (json.schema !== protocol.SCHEMA || json.articleKey !== cfg.articleKey || json.status !== 'ok' || !Array.isArray(json.annotations)) throw new Error('Unavailable')
        const values = await Promise.all(json.annotations.map(row => sanitizedRecord(row, cfg)))
        if (signal.aborted) return
        for (const row of values) if (row) records.set(row.id, row)
        loadedAt = Date.parse(json.generatedAt) || 0
        indexStatus = 'ok'
      } catch {
        if (signal.aborted) return
        indexStatus = 'unavailable'
      }
      const fresh = storage(freshKey)
      if (fresh?.articleKey === cfg.articleKey && fresh.at > loadedAt && Date.now() - fresh.at < ttl) {
        const row = await sanitizedRecord(fresh.row, cfg)
        if (signal.aborted) return
        if (row && !records.has(row.id)) records.set(row.id, row)
      }
      updateSummary()
      await renderRanges()
      if (view?.kind === 'list' && !contents.contains(document.activeElement)) listContents(view.ids)
    }

    function positionToolbar () {
      if (!selection || selection.range.collapsed) { toolbar.hidden = true; return }
      const rects = selection.range.getClientRects()
      let rect
      for (let i = 0; i < rects.length; i++) {
        const line = rects[selection.backward ? i : rects.length - 1 - i]
        if (line.width && line.bottom > 0 && line.top < innerHeight) {
          rect = line
          break
        }
      }
      if (!rect) { toolbar.hidden = true; return }
      toolbar.hidden = false
      const width = toolbar.offsetWidth
      const height = toolbar.offsetHeight
      const y = rect.top >= height + 8 ? rect.top - height - 6 : rect.bottom + 6
      toolbar.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, (rect.left + rect.right - width) / 2))}px`
      toolbar.style.top = `${Math.max(8, Math.min(innerHeight - height - 8, y))}px`
    }

    async function refreshSelection () {
      const serial = ++selectionSerial
      if (!cfg.allowCreate || dragging || !panel.hidden) return
      const s = window.getSelection()
      if (!s || s.isCollapsed || s.rangeCount !== 1 || !root.contains(s.anchorNode) || !root.contains(s.focusNode)) {
        selection = undefined
        toolbar.hidden = true
        return
      }
      const range = s.getRangeAt(0).cloneRange()
      const backward = s.focusNode === range.startContainer && s.focusOffset === range.startOffset
      if (!globalThis.crypto?.subtle) return
      const anchor = await textIndex().capture(range, cfg.articleKey, cfg)
      if (signal.aborted || serial !== selectionSerial || !panel.hidden) return
      selection = anchor ? { anchor, range, backward } : undefined
      positionToolbar()
    }

    function schedule (refresh = true) {
      needsSelectionRefresh ||= refresh
      if (repaint || signal.aborted) return
      repaint = requestAnimationFrame(() => {
        repaint = 0
        if (needsSelectionRefresh) {
          needsSelectionRefresh = false
          refreshSelection()
        } else positionToolbar()
      })
    }

    listen(summary, 'click', () => showList(summary))
    listen(dismiss, 'click', () => close())
    listen(panel, 'cancel', event => { event.preventDefault(); close() })
    listen(panel, 'click', event => {
      if (event.target !== panel) return
      const rect = panel.getBoundingClientRect()
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close()
    })
    listen(marks, 'click', event => {
      const mark = event.target.closest('.panda-annotation-mark')
      if (!mark) return
      const ids = mark.dataset.ids.split(',')
      if (ids.length === 1) showThread(records.get(ids[0]), { from: mark, push: true, scroll: true })
      else showList(mark, ids)
    })
    listen(toolbar, 'pointerdown', event => { if (event.pointerType === 'mouse') event.preventDefault() })
    listen(toolbar, 'click', async () => {
      const chosen = selection
      if (!chosen) return
      const request = ++intentSerial
      await initialPending
      if (signal.aborted || intentSerial !== request) return
      let existing = records.get(chosen.anchor.annotationId)
      if (!existing) {
        for (const [id, range] of ranges) {
          if (range.start === chosen.anchor.position.start && range.end === chosen.anchor.position.end) { existing = records.get(id); break }
        }
      }
      showThread(existing || { anchor: chosen.anchor }, { from: toolbar, push: true, range: chosen.range })
      toolbar.hidden = true
      selection = undefined
      window.getSelection()?.removeAllRanges()
    })
    listen(root, 'pointerdown', event => { if (event.pointerType === 'mouse' && event.button === 0) dragging = true })
    listen(document, 'pointerup', () => { dragging = false; schedule() })
    listen(document, 'pointercancel', () => { dragging = false; schedule() })
    listen(document, 'selectionchange', () => schedule())
    listen(document, 'keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(); return }
      if (event.key === 'Tab' && !event.shiftKey && !toolbar.hidden && !panel.contains(event.target) && event.target !== toolbar) {
        event.preventDefault()
        toolbar.focus({ preventScroll: true })
      }
    })
    listen(root, 'click', event => {
      if (!cfg.highlight || !ranges.size || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target.closest('a,button,input,select,textarea,summary') || !window.getSelection()?.isCollapsed) return
      const hits = []
      for (const [id, { range }] of ranges) {
        if (range && [...range.getClientRects()].some(r => event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom)) hits.push(id)
      }
      if (hits.length === 1) showThread(records.get(hits[0]), { push: true, scroll: true })
      else if (hits.length > 1) showList(document.activeElement, hits)
    })
    listen(window, 'scroll', () => schedule(false), { passive: true })
    listen(window, 'resize', () => { schedule(false); placeMarks() })
    listen(window, 'popstate', restoreUrl)
    const mutation = new MutationObserver(() => { index = undefined; schedule(); renderRanges() })
    mutation.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['id', 'hidden', 'aria-hidden'] })
    const resize = new ResizeObserver(placeMarks)
    resize.observe(root)
    const themeObserver = new MutationObserver(() => adapter?.setTheme(document.documentElement.dataset.theme))
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    updateSummary()
    initialPending = loadIndex()
    restoreUrl()
    return () => {
      listeners.abort()
      renderSerial++
      selectionSerial++
      intentSerial++
      clearWidget()
      mutation.disconnect()
      resize.disconnect()
      themeObserver.disconnect()
      cancelAnimationFrame(repaint)
      if (canHighlight) {
        CSS.highlights.delete(highlightKey)
        CSS.highlights.delete(previewKey)
      }
      panel.remove()
      ui.remove()
      row.remove()
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true })
  else setup()
  document.addEventListener('pjax:send', () => { unmount?.(); unmount = undefined })
  document.addEventListener('pjax:complete', setup)
})()
