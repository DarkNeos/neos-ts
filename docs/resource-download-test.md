# Verifying database readiness after navigation

Opening the home route starts the release and prerelease database downloads. The browser test polls the card lookup for the fixture's card name. SQLite exposes the new card sources only after both downloads finish, so a successful lookup also marks the point at which the test can inspect the complete list of range requests.

The release fixture crosses the 5 MB boundary and the prerelease fixture fits in one request. The test checks the exact byte ranges for each file.
