# AI usage

Responsibility for the code and the results stays with the team. This page summarises which AI tools were
used, for what, how the output was checked, what had to be corrected, and one significant engineering case
per student.

## 1. Tools

| Tool | Used for |
|---|---|
| Claude (Anthropic), in a chat with a Linux sandbox | Designing and writing the Milestone 3 code and documents, running tests in the sandbox, analysing measurements |

The AI worked in a read-only clone of the repository. It could not push to GitHub. The student received each
stage as a zip of the new and changed files, unpacked it over the local clone, ran the checks on his own machine
and made every commit and push.

## 2. Tasks and who did what

| Part | Done by |
|---|---|
| Milestones 1 and 2 (requirements, design, backend foundation) | colleague (initial repository commit) |
| Milestone 3: React interface, aggregations and charts, saved analyses, CSV export | Marius with AI assistance |
| WRK: Web Worker computation and benchmark | Marius with AI assistance; measurements taken on Marius's computer |
| DBP: indexes, keyset pagination, benchmark | Marius with AI assistance; measurements taken on Marius's computer |
| Backend, security and end-to-end tests, coverage | Marius with AI assistance |
| k6 load tests and capacity estimate | Marius with AI assistance; the campaign was run on Marius's computer |
| Dataset lifecycle (administrator workflow) | Marius with AI assistance |
| Final documentation | Marius with AI assistance |

The work was done in stages (interface, aggregations, WRK, saved analyses, DBP, tests, load, documentation).
After each stage the student ran the checks and reported the result before the next stage started.

## 3. How the output was reviewed

- Every stage was validated on the student's machine, not only in the AI's sandbox: `npm test`, `npm run lint`,
  `npm run test:e2e`, manual use of the interface in a browser, and the benchmark and load-test scripts.
- Numbers in the documents come from runs on the student's machine and were pasted back to the AI, which turned
  them into tables. The AI did not invent measurements. When it could not run a tool itself (the k6 binary), it said
  so and the student ran it.
- Tests were written together with the code and include negative cases (permissions, invalid input, concurrency),
  so a wrong claim would fail instead of being believed.
- The documents were re-read against the code before delivery (see the corrections below).

## 4. Corrections made after the AI's first version

| What went wrong | How it was found | Fix |
|---|---|---|
| First WRK benchmark reported a payload size of 0 | The student's pasted result table | Size measurement corrected, table regenerated |
| Long-task count was 0 for every WRK run | The student compared Firefox and Chrome; Firefox does not report long tasks | Environment documented, results explained |
| The displayed screen refresh rate in the WRK results was wrong | The student knew the screen is 144 Hz | The student corrected the file; the AI is told never to overwrite it |
| First saturation load test showed about 100 % errors and 0 ms latency | The student's pasted report | k6 clears its cookie jar after every iteration, so the shared session is now set on every iteration; the report flags an invalid experiment |
| Event-loop delay included the 10 ms timer resolution | Reviewing the monitor code against idle values | Resolution subtracted |
| `/records` returned 200 with an empty list for an unknown dataset | A security test written for it | 404 for unknown datasets on every dataset route |
| Two concurrent state changes of one dataset gave 500 (`SQLITE_BUSY`) | A concurrency test | One atomic conditional `UPDATE` plus a per-dataset lock |
| First `capacity.md` estimated 100-200 simultaneous users for 40 req/s | Re-reading the document against the measured 1.3 req/s per user | Corrected to about 30 users |
| The requirement documents promised dataset create/delete and a multi-state workflow that did not exist | Comparing the documents with the routes | The lifecycle was implemented and the documents were rewritten from the code |
| The logout fix was incomplete | See the case below | Completed, with a regression test |

## 5. Significant engineering case: the login that returned to the previous page (Marius)

**Requirement.** After a user logs out, the next login must start on the datasets page. It must not send
the next person (who may be a different user on the same browser) to the page the previous user was looking at.
This is a privacy and usability rule of the interface; the server does not depend on it.

**What the AI did.** While writing the end-to-end tests the AI noticed that `ProtectedRoute` sends an
unauthenticated visitor to `/login` with `state={{ from: location }}`, and `LoginPage` uses that state to go
back after login. After an explicit logout the user also becomes unauthenticated, so the "come back to the page you
were on" feature fired as well. The AI added a `loggedOut` flag to `AuthContext` (true after logout, false after
login) and reported the bug as fixed.

**Inspection.** While writing this document the code was re-read before the case was described. The file
`ProtectedRoute.jsx` read `loggedOut` from the context and carried the comment "after an explicit logout nobody
should be sent back", but the `Navigate` element still passed `state={{ from: location }}` unconditionally. The flag was
never used, so the original report of the fix did not match the code. Neither the linter (unused values are not
reported by the project's rules) nor the existing end-to-end tests caught it: they log out and log in again,
but never from a page other than the start page.

**Verification.** A regression test was written first and run against the current code:

1. log in as an analyst and open "Saved analyses";
2. log out;
3. log in as another user and expect the datasets page.

It failed (the datasets heading was not visible: the application had returned to "Saved analyses"). This confirmed
that the bug was real and that the earlier statement was wrong.

**Fix.** `ProtectedRoute` passes the `from` state only when the user did not log out explicitly:
`state={loggedOut ? undefined : { from: location }}`. A visitor who opens a protected link while logged out
is still sent back to it after logging in.

**Result.** The regression test passes and all 15 end-to-end tests pass. The test is in
`tests/e2e/auth.spec.js`.

**What was learned.** A report from the AI that something is fixed is a claim to check, not a result. The
reliable evidence was a test that fails before the change and passes after it. The same check was applied to the
other claims in this document (section 4).

## 6. Case of the colleague

_To be written by the colleague (requirement, AI intervention, inspection, defect or limitation, fix, result)._
