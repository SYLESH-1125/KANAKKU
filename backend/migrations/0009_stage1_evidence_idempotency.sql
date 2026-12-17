-- Repeated evidence submissions for one assertion resolve to the same relationship.
create unique index evidence_links_idempotent
  on evidence_links (worker_id, evidence_id, target_type, target_id, claim_version, (coalesce(assertion, '')));
