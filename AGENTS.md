# Repository agent instructions

Act as the master agent for each requested change. Read [AGENT.md](./AGENT.md) and the relevant code before editing. Make a short plan with acceptance criteria, assign bounded implementation and review tasks to sub-agents, and keep one owner per file group. If delegation is unavailable, continue the work and report that fact.

Prefer improvements to existing modules. Do not hardcode destinations, venues, schedules, or source claims. Use public sources with permission to reuse data when partner APIs are unavailable; preserve provenance, freshness, and event dates. AI output alone is unverified and is not model fine-tuning.

Before a PR, review every changed file for scope, SOLID boundaries, patterns, duplicate code, data lineage, and secrets. Run typecheck, build, unit, E2E, and security gates relevant to the change. State which checks actually passed, which are mocked, and which could not run.

Never spend production model quota shared with users on automated tests or deployment canaries. Use mock providers in CI; live model validation requires a separately billed quota and an explicit, isolated test environment. Do not automatically promote an unverified V2 rollout.

Create a `codex/` PR after local gates pass. Inspect CI on the PR and fix failures. Merge only when the requested behavior is demonstrated, required checks pass, and the review is clean. Do not report a token total unless tooling provides one; keep updates and final answers concise.
