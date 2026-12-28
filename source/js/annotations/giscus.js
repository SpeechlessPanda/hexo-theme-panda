;(() => {
  'use strict'

  const protocol = window.PandaAnnotationProtocol
  const sessionKey = 'giscus-session'
  const sessionStorageAvailable = fn => {
    try { return fn(window.localStorage) } catch { return null }
  }
  // Giscus owns the representation of its opaque session (including Base64 padding).
  const validSession = value => typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\s\u0000-\u001f\u007f]/u.test(value)

  function readOAuthReturn () {
    const url = new URL(location.href)
    if (!url.searchParams.has('giscus')) return false
    const value = url.searchParams.get('giscus')
    url.searchParams.delete('giscus')
    history.replaceState(history.state, '', url)
    return validSession(value) && sessionStorageAvailable(storage => {
      storage.setItem(sessionKey, JSON.stringify(value))
      return true
    }) === true
  }

  function mount (container, config, target, { onConfirmed, onError }) {
    const { anchor } = target
    const provider = config.giscus
    let number = target.discussionNumber
    let currentTheme = document.documentElement.dataset.theme
    let session = config.allowCreate && sessionStorageAvailable(storage => JSON.parse(storage.getItem(sessionKey)))
    let timer
    let frame
    let lastStatus

    function theme () {
      return (currentTheme === 'dark' ? provider.darkTheme : provider.lightTheme) || 'preferred_color_scheme'
    }

    function mountFrame () {
      const origin = new URL(location.href)
      origin.searchParams.delete('giscus')
      origin.searchParams.set(protocol.ANNOTATION_PARAM, anchor.annotationId)
      const backLink = new URL(config.canonicalUrl)
      backLink.searchParams.delete('giscus')
      backLink.searchParams.set(protocol.ANNOTATION_PARAM, anchor.annotationId)
      backLink.hash = ''
      const locale = provider.lang && /^[a-z]{2,3}(?:-[A-Za-z0-9]+)*$/.test(provider.lang) ? `/${provider.lang}` : ''
      const url = new URL(`${locale}/widget`, provider.origin)
      const params = {
        origin: origin.href,
        backLink: backLink.href,
        repo: provider.repo,
        repoId: provider.repoId,
        category: provider.categoryName,
        categoryId: provider.categoryId,
        strict: '1',
        reactionsEnabled: '0',
        emitMetadata: '1',
        inputPosition: 'top',
        theme: theme()
      }
      if (number) params.number = String(number)
      else {
        params.term = protocol.annotationTerm(anchor)
        params.description = `${protocol.encodeAnchorMarker(anchor)}\n\n> ${protocol.quotePreview(anchor).replace(/[\\`*_\[\]<>]/g, '\\$&')}`
      }
      if (validSession(session)) params.session = session
      url.search = new URLSearchParams(params)
      const iframe = document.createElement('iframe')
      iframe.title = config.labels.title || 'Annotations'
      iframe.className = 'panda-annotation-frame'
      iframe.allow = 'clipboard-write'
      iframe.src = url.href
      frame = iframe
      container.replaceChildren(iframe)
      clearTimeout(timer)
      timer = setTimeout(onError, 12000)
    }

    function receive (event) {
      if (event.origin !== provider.origin || event.source !== frame?.contentWindow) return
      const data = event.data?.giscus
      if (typeof data !== 'object' || !data) return
      // The ordinary giscus client listens to the entire provider origin.
      event.stopImmediatePropagation()
      if (Number.isFinite(data.resizeHeight) && data.resizeHeight > 0) {
        clearTimeout(timer)
        frame.style.height = `${Math.min(20000, Math.ceil(data.resizeHeight))}px`
      }
      const error = typeof data.error === 'string' ? data.error : ''
      if (data.signOut === true || /Bad credentials|Invalid state value|State has expired/.test(error)) {
        if (session) {
          sessionStorageAvailable(storage => storage.removeItem(sessionKey))
          session = null
          lastStatus = undefined
          mountFrame()
        } else if (error) onError()
        return
      }
      if (error && !(!number && error === 'Discussion not found')) onError()
      const discussion = data.discussion
      const repo = discussion?.repository?.nameWithOwner
      if (typeof repo !== 'string' || repo.toLowerCase() !== provider.repo.toLowerCase()) return
      const matched = protocol.discussionNumber(discussion.url, provider.repo)
      const count = discussion.totalCommentCount
      if (!matched || (number && matched !== number) || !Number.isSafeInteger(count) || count < 1 || typeof discussion.locked !== 'boolean') return
      const status = `${matched}:${count}:${discussion.locked}`
      if (lastStatus === status) return
      lastStatus = status
      number = matched
      onConfirmed({ id: anchor.annotationId, anchor, discussionNumber: matched, discussionUrl: discussion.url, commentCount: count, locked: discussion.locked })
    }

    window.addEventListener('message', receive, true)
    mountFrame()
    return {
      setTheme (value) {
        currentTheme = value
        frame?.contentWindow?.postMessage({ giscus: { setConfig: { theme: theme() } } }, provider.origin)
      },
      destroy () {
        window.removeEventListener('message', receive, true)
        clearTimeout(timer)
        frame?.remove()
        frame = null
      }
    }
  }

  window.PandaAnnotationGiscus = { mount, readOAuthReturn }
})()
