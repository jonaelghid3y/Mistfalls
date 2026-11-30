/**
 * Test-link builds only: the host page forbids fetch() of blob: URLs, but glTF loaders turn
 * every embedded texture into a blob: URL and fetch it. We remember each Blob as its URL is
 * made and answer those fetches from memory, so nothing touches the network.
 */
export function installBlobFetchShim(): void {
  const blobs = new Map<string, Blob>()
  const create = URL.createObjectURL.bind(URL)
  const revoke = URL.revokeObjectURL.bind(URL)
  URL.createObjectURL = (obj: Blob | MediaSource) => {
    const url = create(obj)
    if (obj instanceof Blob) blobs.set(url, obj)
    return url
  }
  URL.revokeObjectURL = (url: string) => {
    blobs.delete(url)
    revoke(url)
  }
  const realFetch = window.fetch.bind(window)
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const blob = url.startsWith('blob:') ? blobs.get(url) : undefined
    if (blob) return Promise.resolve(new Response(blob, { headers: { 'Content-Type': blob.type } }))
    return realFetch(input, init)
  }
}
