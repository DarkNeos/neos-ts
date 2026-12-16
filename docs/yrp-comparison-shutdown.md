# Publishing a YRP comparison before shutdown

## Failure and scope

On 12546.yrp the comparison CLI appended 481 matching checkpoints. After
record 666 Chrome disconnected, but Playwright's `browser.close()` had yet to
settle. Vite was still listening. The CLI waited for both closes before writing
the JSON trailer, renaming the staging file or printing the summary. Vite's
SIGTERM handler can exit the process with status 0 in this window. A successful
exit alone therefore cannot establish that a report exists.

Only the diagnostic runner owns these resources. Keep the lobby import,
engine observer, render acknowledgements, comparison rules, report format,
offline recheck and live duel paths unchanged.

## Completion order

1. Stop accepting checkpoint callbacks when inspection ends. An inspection
   error or timeout can race an in-flight spool or board write. Drain accepted
   file operations and check for late errors before appending unpaired core
   snapshots. Do not wait for a browser round trip to seal the report.
2. Write the trailer, close the file and atomically rename it within the output
   directory. Print the summary only after publication succeeds. Preserve the
   comparison exit codes (0 equal, 1 different, 2 execution error). A failed
   publication must still run cleanup and return an error.
3. Start Chrome and Vite shutdown independently. Give each a bounded grace
   period and report cleanup failures on stderr. Remove the private spool and
   staging directory. Log removal failures without overriding a published
   result or masking a publication error. Flush stdout and stderr before the
   one-second grace period. If a handle still keeps the CLI alive, flush the
   warning and exit with the established status. The shutdown deadline
   applies only after replay reconstruction and report writing.

## Verification

Exercise a stalled close after real Chrome disconnects. Check that a complete
report is readable before teardown and the CLI exits without an external
signal. Cover rejected closes, outstanding handles, and the ordinary equal,
different and error cases. Run the synthetic comparison suite. Replay
12546.yrp with the same resource snapshot and compare both rendered and core
boards through batch 488, response 181, record 666. Check the summary, exit
code, and parsed JSON in fresh output directories.
