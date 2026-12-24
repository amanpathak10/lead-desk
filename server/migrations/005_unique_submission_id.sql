-- The enquiry form sends a submission_id per form load so a double-tap can be
-- recognised, but nothing enforced it. Make it unique (rows without one,
-- e.g. seeded leads, are unaffected).
CREATE UNIQUE INDEX leads_submission_id_unique
  ON leads (submission_id)
  WHERE submission_id IS NOT NULL;
