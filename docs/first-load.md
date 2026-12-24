# Keep the home page usable during a cold start

A player reported a first visit taking about ten minutes. In fresh Chrome sessions we saw several distinct waits. The entry document sometimes timed out or returned HTTP 500. On one successful navigation the home heading appeared at 8.56 s and the sign-in button became available at 22.01 s. Chrome rejected a request for the second database range for lack of a CORS header. The retry succeeded. A repeat visit enabled the button at 3.54 s. These observations do not establish the duration or exact cause of the player's session.

## Entry and navigation

The previous MyCard build requested its entry module and stylesheet from a second origin on port 444. A failure could leave an empty root before React can show recovery controls. Publish the same Vite output with root-relative URLs, using the site's existing /assets/ and /neos-assets/ routes. MyCard already uploads these objects before index.html and retains hashed chunks. Keep the commands used by both CI systems. Verify the actual site returns the expected module, CSS and WASM MIME types. An unavailable HTML gateway still requires operator intervention.

The home button only redirects to SSO or navigates to the lobby. Give it the same availability as those actions in the header. Keep initialization in the shared layout, including direct visits and SSO returns. The lobby already renders while resources load. Keep both MC matchmaking buttons disabled until initialization succeeds. A match request can allocate a room immediately. Recovery enables the buttons without starting a match. Room setup and replay sessions still await initializeApp, and the editor keeps its existing resource checks. Leave the failure banner and retry path available.

## Initialization

Start the local decks, release database, SQLite, banlists and strings concurrently with the prerelease version read. Only the prerelease database and its classification list depend on that version. Use the same promise for both, including retries. Keep one in-flight initialization and set ready only after all required inputs succeed.

For public card data on the MyCard CDN, use its HTTPS mirror on the standard port when the first endpoint fails. After eight seconds without headers, a range can use its next attempt. For full files, start the alternate without cutting off a slow but healthy first request. Keep the first complete response, cancel the other transfer and share the original timeout and caller cancellation. Streaming bodies retain the original deadline. The version check remains limited to five seconds. Keep successful downloads single-source. Preserve paths, version query parameters, cancellation, cache keys and the existing three attempts per range. Never combine ranges from different origins without a matching strong ETag and the existing range checks. If a partial response is compressed or hides Content-Range, discard all ranges. Start a full download from the current source and allow one fallback within the same deadline. Keep version mismatch recovery separate. Do not redirect account traffic, custom endpoints, card images or replay scripts.

## Verification

Compare cold and repeat visits in fresh Chrome contexts with a production build. Delay the version file and release database independently, and simulate loss of the port 444 origin. Measure the heading, actionable home button and complete initialization separately. Exercise guest sign-in through a controlled callback, return home, enter the lobby with a local test identity, and search the deck editor. Check cancellation, failed mirrors, conflicting versions, retries and cache reuse. Use the deployment build for static path checks and never send the test identity to a live provider.
