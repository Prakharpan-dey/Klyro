export interface StatusCode {
  code: number
  name: string
  text: string
  /** not in the standard, but seen in practice */
  own?: string
}

export const STATUS_GROUPS: Record<number, string> = {
  1: 'Information',
  2: 'It worked',
  3: 'Look elsewhere',
  4: 'The request is wrong',
  5: 'The server failed',
}

const s = (code: number, name: string, text: string, own?: string): StatusCode => ({
  code,
  name,
  text,
  own,
})

export const STATUS_CODES: StatusCode[] = [
  s(100, 'Continue', 'The start of the request is fine; send the rest.'),
  s(101, 'Switching Protocols', 'The server agrees to change protocol, as when a WebSocket opens.'),
  s(102, 'Processing', 'Still working on it. Hardly used any more.'),
  s(
    103,
    'Early Hints',
    'Sent ahead of the answer, so a browser can start loading styles and fonts.',
  ),
  s(200, 'OK', 'The usual answer: it worked, and here is the result.'),
  s(201, 'Created', 'Something new was made. The Location header says where it is.'),
  s(202, 'Accepted', 'Taken in, to be done later. It may still fail.'),
  s(
    203,
    'Non-Authoritative Information',
    'It worked, but something in between changed the answer.',
  ),
  s(204, 'No Content', 'It worked and there is nothing to send back. Common after a delete.'),
  s(205, 'Reset Content', 'It worked; clear the form it came from.'),
  s(206, 'Partial Content', 'Only the part that was asked for with Range, as video players do.'),
  s(207, 'Multi-Status', 'Several results in one answer (WebDAV).'),
  s(208, 'Already Reported', 'Listed earlier in the same answer (WebDAV).'),
  s(226, 'IM Used', 'The changes since a version the browser already has.'),
  s(300, 'Multiple Choices', 'There are several versions to choose from. Rare.'),
  s(
    301,
    'Moved Permanently',
    'It has a new address for good. Browsers and search engines remember it.',
  ),
  s(302, 'Found', 'For now it is somewhere else. The next request usually becomes a GET.'),
  s(303, 'See Other', 'Get the result at another address, as after sending a form.'),
  s(304, 'Not Modified', 'The copy the browser already has is still good, so nothing is sent.'),
  s(305, 'Use Proxy', 'Withdrawn, as it was not safe.'),
  s(307, 'Temporary Redirect', 'Somewhere else for now, and the method and body stay the same.'),
  s(308, 'Permanent Redirect', 'Moved for good, and the method and body stay the same.'),
  s(400, 'Bad Request', 'The server cannot read the request: broken JSON or a missing field.'),
  s(401, 'Unauthorized', 'Sign in first. The credentials are missing, wrong or out of date.'),
  s(402, 'Payment Required', 'Kept for payments. Some services use it for an unpaid plan.'),
  s(403, 'Forbidden', 'The server knows who is asking, and the answer is no.'),
  s(404, 'Not Found', 'There is nothing at this address, or the server will not say.'),
  s(
    405,
    'Method Not Allowed',
    'The address is right but not for this method. Allow lists those that work.',
  ),
  s(406, 'Not Acceptable', 'There is no version in a form the Accept header takes.'),
  s(407, 'Proxy Authentication Required', 'Sign in to the proxy first.'),
  s(408, 'Request Timeout', 'The request took too long to arrive.'),
  s(409, 'Conflict', 'It clashes with how things are now, such as a name already taken.'),
  s(410, 'Gone', 'It was here and is gone for good. Search engines drop it sooner than a 404.'),
  s(411, 'Length Required', 'The Content-Length header is missing.'),
  s(412, 'Precondition Failed', 'It changed since you last read it, so the If-Match check failed.'),
  s(413, 'Content Too Large', 'The body is larger than the server takes. Often an upload limit.'),
  s(414, 'URI Too Long', 'The address is too long; send the data in the body instead.'),
  s(
    415,
    'Unsupported Media Type',
    'The body is in a form the server does not take. Check Content-Type.',
  ),
  s(416, 'Range Not Satisfiable', 'The part asked for lies outside the file.'),
  s(417, 'Expectation Failed', 'The server cannot do what the Expect header asks.'),
  s(418, "I'm a teapot", 'A joke from 1998 that stayed. Some sites use it to turn bots away.'),
  s(421, 'Misdirected Request', 'It reached a server that does not answer for this site.'),
  s(
    422,
    'Unprocessable Content',
    'The form is right but the values are not, such as an end before its start.',
  ),
  s(423, 'Locked', 'Someone has it locked (WebDAV).'),
  s(424, 'Failed Dependency', 'It failed because an earlier step did (WebDAV).'),
  s(425, 'Too Early', 'Sent so early that it could be a repeat; try again.'),
  s(426, 'Upgrade Required', 'The server wants a newer protocol, named in the Upgrade header.'),
  s(428, 'Precondition Required', 'Say which version you are changing, with If-Match.'),
  s(429, 'Too Many Requests', 'Slow down. Retry-After may say for how long.'),
  s(
    431,
    'Request Header Fields Too Large',
    'The headers are too large, often from too many cookies.',
  ),
  s(451, 'Unavailable For Legal Reasons', 'Held back because of the law, such as a court order.'),
  s(500, 'Internal Server Error', 'Something broke in the server’s own code. Its log says what.'),
  s(501, 'Not Implemented', 'The server does not know this method at all.'),
  s(502, 'Bad Gateway', 'The server in front got a bad answer from the one behind it.'),
  s(
    503,
    'Service Unavailable',
    'Too busy or being worked on. Retry-After may say when it is back.',
  ),
  s(504, 'Gateway Timeout', 'The server in front waited too long for the one behind it.'),
  s(505, 'HTTP Version Not Supported', 'The server does not take this version of HTTP.'),
  s(506, 'Variant Also Negotiates', 'The server is set up wrongly and goes round in circles.'),
  s(507, 'Insufficient Storage', 'The server is out of room (WebDAV).'),
  s(508, 'Loop Detected', 'The request went round in a circle (WebDAV).'),
  s(510, 'Not Extended', 'Withdrawn. The request needed an extension.'),
  s(
    511,
    'Network Authentication Required',
    'Sign in to the network first, as in a hotel or airport.',
  ),
  s(444, 'No Response', 'nginx closed the connection without a word.', 'nginx'),
  s(499, 'Client Closed Request', 'The visitor gave up before nginx had an answer.', 'nginx'),
  s(
    520,
    'Web Server Returned an Unknown Error',
    'The site sent Cloudflare something odd.',
    'Cloudflare',
  ),
  s(521, 'Web Server Is Down', 'The site refused Cloudflare’s connection.', 'Cloudflare'),
  s(522, 'Connection Timed Out', 'The site did not answer Cloudflare in time.', 'Cloudflare'),
  s(523, 'Origin Is Unreachable', 'Cloudflare cannot find the site’s server.', 'Cloudflare'),
  s(524, 'A Timeout Occurred', 'The site took the request and then took too long.', 'Cloudflare'),
  s(
    525,
    'SSL Handshake Failed',
    'Cloudflare and the site could not agree on encryption.',
    'Cloudflare',
  ),
  s(
    526,
    'Invalid SSL Certificate',
    'The site’s certificate did not pass Cloudflare’s check.',
    'Cloudflare',
  ),
].sort((a, b) => a.code - b.code)

/** What people call them, when neither the name nor the sentence does. */
const WORDS: Record<number, string> = {
  301: 'redirect moved',
  302: 'redirect moved temporarily',
  303: 'redirect',
  401: 'login password token sign in',
  403: 'permission access denied',
  408: 'timed out',
  413: 'payload entity too large file size',
  422: 'unprocessable entity validation',
  429: 'rate limit',
  504: 'timed out',
  522: 'timeout',
  524: 'timed out',
}

export function findStatus(query: string): StatusCode[] {
  // "HTTP 404 error" is about 404
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word && !/^(https?(\/[\d.]+)?|status|code|codes|error)$/.test(word))
  return STATUS_CODES.filter(({ code, name, text, own }) => {
    const all = `${name} ${text} ${own ?? ''} ${WORDS[code] ?? ''}`.toLowerCase()
    return words.every((word) =>
      /^\d(xx|\d{0,2})$/.test(word)
        ? String(code).startsWith(word.replace('xx', ''))
        : all.includes(word),
    )
  })
}
