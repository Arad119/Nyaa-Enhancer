// Answers runtime messages through sendResponse: Chrome only recently began
// accepting a Promise returned from an onMessage listener.
// `handle` returns a Promise with the answer, or undefined for messages it
// doesn't handle.
export function addReplyListener(handle) {
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const reply = handle(message, sender);
    if (reply === undefined) return undefined;
    Promise.resolve(reply)
      .catch((err) => ({ ok: false, error: err?.message || String(err) }))
      .then(sendResponse);
    return true;
  });
}
