# KM-02B · Evidence of an accepted forwarded delivery

This first read-only slice is deliberately disconnected from production. Use it only after verification of 0025 and the trusted server path. Call read-forwarding-event.sql with an authenticated owner ID from the server and one delivery UUID. The query returns only the stable delivery ID and completion time of the accepted attempt. It does not change preferences or processing state.

The webhook verifies Resend and routes by the alias intake mode. Its HTTP response alone cannot prove finalization. The handler awaits finalizeInboundDelivery but does not inspect its returned status on the forwarding success path. A lost lease can therefore leave HTTP success without a matching finalized attempt. The reader requires persisted acceptance on both the delivery and its current attempt. It also requires the same owner, alias, message and imported record, and at least one linked lead. Duplicate lead rows cannot multiply the event. A repeated import with no surviving linked lead supplies no evidence here.

Treat the result as a candidate. Earlier client write permissions mean that historical records cannot automatically be trusted. A production consumer needs a trusted post-0025 boundary and idempotent storage keyed by owner, event kind and delivery. Keep explicit user preference and processing status separate. Absence after retention is not a revocation of preference. A delivery does not establish lead qualification or permission to send messages.

Run `sh scripts/activation/km02b-check.sh` on Worker with PostgreSQL 17. It uses a disposable socket-only cluster and synthetic rows.
