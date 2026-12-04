// CloudFront Function, viewer-request event, frontend behavior only.
// Internal rewrite: the browser URL and query string remain unchanged.
function handler(event) {
  var request = event.request;
  if (request.method !== 'GET' && request.method !== 'HEAD') return request;
  var path = request.uri;
  var page = /^\/(?:auth|oauth-callback|terms|privacy|directory|shared|recent|starred|trash|settings|admin|root-directory)?\/?$/.test(path);
  var detail = /^\/(?:directory|share|user)\/[^/]+\/?$/.test(path) || /^\/admin\/users\/[^/]+\/?$/.test(path);
  // Let the client router render its branded not-found screen for unknown pages.
  // Never turn missing assets or API requests into a successful HTML response.
  var reserved = /^\/(?:api|assets|icons|styles|\.well-known)(?:\/|$)/.test(path);
  var file = /\/[^/]*\.[^/]+\/?$/.test(path);
  if (page || detail || (!reserved && !file)) request.uri = '/index.html';
  return request;
}
