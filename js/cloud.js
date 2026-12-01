// What every cloud storage provider (drive.js, onedrive.js, dropbox.js) shares: its two errors and reading a downloaded text.
// The provider interface itself is described in storage.js.

/** The pass ran out and cannot be renewed without the person: "Tap to sign in again". */
export class NeedSignIn extends Error {}
/** Anything else that went wrong. status: the HTTP status (0 = could not reach the service, 409 = the name is taken). */
export class CloudError extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

/** Bytes of a downloaded text file -> text: a BOM is dropped and CRLF becomes LF (as the desktop's decode()). */
export function decodeText(buf) {
  const start = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? 3 : 0;
  let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(start)); } catch (e) { t = new TextDecoder('windows-1252').decode(buf.subarray(start)); }
  return t.replace(/\r\n/g, '\n');
}

/** The type to upload a file with. content: text or Blob. */
export const mimeOf = (name, content) => (content instanceof Blob && content.type) || (/\.txt$/i.test(name) ? 'text/plain' : 'text/markdown');
