# RSS, Atom and WebSub blocks

## Announce new posts in a Discord channel

1. In **Gateway events → Your own events**, add **when a new item appears in RSS or Atom**. Use a public HTTPS feed such as `https://disblock.org/fr/blog/changelog/rss.xml`. Keep WebSub enabled for faster delivery.
2. Inside the trigger, set a local variable called `headline` to **new RSS item field → title**. Set `url` to the same block with **link** selected. Find these blocks under **Network → RSS, Atom and WebSub**.
3. Add **send message** with an explicit channel ID and the text `{var:headline} — {var:url}`. The event has no current channel or member. Treat all item content as untrusted text.
4. Open the simulator, paste RSS or Atom in the XML field and run the handler. It uses the first entry. The simulator makes no network requests.
5. Save and run the bot. The first successful read establishes a baseline. Each new ID triggers one run. Editing a post that keeps its ID does not trigger a new run.

**Set RSS subscription** takes the same URL as the trigger. Add it to an admin-only command to pause or resume the feed. A paused subscription survives restarts. Resuming starts from the current contents and skips posts made during the pause. Test and production keep separate cursors.

The trigger uses the existing scheduled trigger allowance and requires Starter, Pro, Ultra or Max. While the bot runs, it checks each feed every minute. A WebSub notification wakes the reader earlier. The runtime verifies the signature and fetches the original feed again before dispatch. It discovers hubs in HTTP Link headers or XML links and renews the lease automatically. Set the public HTTPS webhook origin in `WEBHOOK_URL` to receive callbacks. Polling still works if no hub is advertised or the callback is unreachable.

## Read or publish on demand

- **Read RSS or Atom feed** sends the result to a named custom event such as `feed_loaded`. Define this event first. It runs separately with its own local variables. Use **data received with the custom event** with path `items[0].title`, or iterate over `items`.
- **Parse RSS or Atom** takes XML text directly and returns the same object with fields `title`, `hub`, `topic` and `items`. Items contain `id`, `title`, `link`, `description`, `published` and `author`. The new item event also supplies `feed`, the subscription URL.
- **Publish feed to WebSub hub** asks a hub to refetch an already published public feed. Supply the feed URL and the hub URL. Each read or publication uses one of three HTTP requests per execution.

The reader accepts UTF-8 RSS 2.0 and Atom over public HTTPS without redirects. It considers the first 100 entries of a feed up to 512 KiB. It remembers the last 512 entry IDs per subscription. The ID comes from GUID or Atom ID, then the link, then a combination of title, date and description. The cursor is committed before running the handler, so failed Discord actions are not automatically replayed.

## XML objects

Under **Objects → XML**, convert XML into a native object or convert a native object into XML. The element `<note lang="fr">Bonjour <b>Sam</b> !</note>` becomes

```json
{
  "name": "note",
  "attributes": { "lang": "fr" },
  "children": ["Bonjour ", { "name": "b", "attributes": {}, "children": ["Sam"] }, " !"]
}
```

Text and element order are preserved. Attribute and text values are escaped when serialized. CDATA becomes text. Comments, processing instructions and original whitespace inside tags are not reproduced. DTD entity expansion is disabled. XML is limited to 512 KiB, 32 levels and 12,000 nodes.
