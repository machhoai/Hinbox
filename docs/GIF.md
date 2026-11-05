# Emoji and GIF picker

Open **GIF → Kết nối GIPHY** in a connected conversation. Enter
your own GIPHY API key and choose **Lưu kết nối**. Keys can be created at
https://developers.giphy.com/dashboard/. The key stays in this app's local
WebView storage and can be removed from the same panel; it is not committed to
the repository. GIPHY client API keys are included in requests to GIPHY.

The picker uses GIPHY's trending and search endpoints, debounces search, loads
additional results on request, and keeps the provider's result order. Search
uses the Vietnamese language parameter and a PG-13 rating limit. Provider
view/click analytics are reported to GIPHY's returned analytics URLs.
The panel includes the Powered by GIPHY attribution.

Selecting a GIF previews it. **Thêm GIF** downloads the GIF rendition, verifies
its header and 20 MB limit, and stages its original bytes in the local media
store and adds a removable preview to the composer. The composer's single Send
button queues the staged file through the conversation's normal media
operation with its file ID as the idempotency key. Retrying an uncertain UI
request reuses the same staged file. The payload stays a `.gif`, not a rendered
still image. Zalo's SDK handles GIF attachments through its existing sendMessage
path; incoming `chat.gif` messages are recognized as image attachments.

Closing the picker, switching tabs, or switching conversations aborts downloads
that have not been queued. Once queued, the normal durable outbox owns sending.
GIFs are available in the composer, not in the message-reaction picker.

Emoji categories and recent choices use a virtual scrolling list. The app
stores the last 36 emoji locally; searching covers the entire Apple catalog.

GIPHY API reference: https://developers.giphy.com/docs/api/endpoint/

Validation includes mocked API/search/error responses, original GIF byte
preservation, cancellation before queueing, a backend GIF staging test, and a
Zalo connector payload test. Browser QA verified the emoji panel in light/dark
themes and a real GIPHY media download. Live authenticated search and delivery
to recipients require the user's API key and connected platform account.
