# MDPro cloud deck endpoint

Opening the deck editor with a signed-in account and refreshing My Cloud Decks
both require a reachable MDPro service. Set the development and production
origins to `https://rarnu.xyz:38443`. Use TLS even on local HTTP pages so
account tokens always travel over HTTPS. The HTTP listener is for connectivity
checks only.

The environment selector supplies the origin to mdproRequest. All MDPro
operations share it, including public browsing and writes. Keep the existing
paths, headers, payloads and timeout. The personal deck store continues to own
account isolation, cache refresh and stale response handling.

Check both listeners with a public list request and a CORS preflight. Verify
certificate trust on HTTPS. In Chrome, check the initial personal list and a
manual refresh against the same account and confirm a known deck appears.
Use intercepted responses for repeatable tests and verify real account access
separately with a signed-in session.
