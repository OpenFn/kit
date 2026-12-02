---
'@openfn/deploy': patch
---

Send workflows removed from the spec as `{ id, delete: true }` instead of dropping them from the payload, which made Lightning fail with a 500
