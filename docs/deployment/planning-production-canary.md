# Planning V2 release gate

The deployed V2 admission and shared AI composer remain at `PLANNING_V2_PERCENT=0`.
CI uses mocked providers. A passing CI run demonstrates contracts, persistence and
security, but does not establish real model quality or event availability.

Before sending V2 traffic, use a separate provider account or billing quota in an
isolated test environment. Run the existing canary cases, including a sparse
destination, a 10-day single destination and a 31-day multi-destination journey.
Check the saved and reopened itinerary, actual model usage, valid date and city
for each sourced event, absence of unverified event claims, repeat count no
greater than `floor(0.3 * sightseeing visits)`, and the 60-minute long-job
deadline. Compare with V1 on the same criteria and record failures. Wikidata is
community data; a matching date is evidence of a source observation, not an
organizer confirmation or a ticket guarantee. Klook, Trip.com and Agoda links
remain searches, not event inventory.

Keep real credentials and reports outside Git. Do not run automated model tests
or deployment canaries against quota shared with users. If quota, source access,
quality or job completion fails, leave V2 at 0% and repair the candidate before
another comparison. A rollout change requires a separate, reviewed release after
the isolated live checks pass; this branch must not promote V2 automatically.
