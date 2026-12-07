// A readable message for any error. Cloudflare R2 (the AWS S3 library) answers
// a HEAD request for a missing or refused file with no text at all: its error
// message is then the bare word "UnknownError", which says nothing. Here it
// becomes what happened, from the error's name and HTTP status.
export function describeError(error) {
  const message = String(error?.message ?? error ?? '').trim();
  if (message && !/^(UnknownError|Unknown|Error)$/i.test(message)) return message;
  const status = Number(error?.$metadata?.httpStatusCode || error?.statusCode || error?.status || 0) || null;
  const name = String(error?.name || error?.Code || '').trim();
  const code = name && !/^(Error|UnknownError)$/i.test(name) ? name : '';
  if (status === 404 || /^(NotFound|NoSuchKey)$/i.test(code)) return 'A file was not found in Cloudflare R2 storage (HTTP 404).';
  if (status === 403 || /^(Forbidden|AccessDenied)$/i.test(code)) return 'Cloudflare R2 storage refused access (HTTP 403): check the R2 keys in Render.';
  if (status) return 'Cloudflare R2 storage answered HTTP ' + status + (code ? ' (' + code + ')' : '') + '.';
  return code ? 'Unexpected error: ' + code + '.' : 'Unexpected error with no message.';
}
