-- OpsPulse Studio — Phase 3 Schema Alignment Migration

ALTER TABLE `tournaments`
  ADD COLUMN `is_public` TINYINT(1) NOT NULL DEFAULT 1 AFTER `status`;

ALTER TABLE `approvals`
  MODIFY COLUMN `status` ENUM(
    'PENDING',
    'APPROVED',
    'EDITED_APPROVED',
    'REJECTED',
    'EXPIRED'
  ) NOT NULL DEFAULT 'PENDING',
  ADD COLUMN `reason` TEXT NULL AFTER `description`,
  ADD COLUMN `evidence_json` JSON NULL AFTER `payload_json`,
  ADD COLUMN `impact_summary` VARCHAR(500) NULL AFTER `evidence_json`;

ALTER TABLE `agent_runs`
  MODIFY COLUMN `status` ENUM(
    'QUEUED',
    'RUNNING',
    'WAITING_APPROVAL',
    'NEEDS_CLARIFICATION',
    'COMPLETED',
    'FAILED',
    'CANCELLED'
  ) NOT NULL DEFAULT 'QUEUED';

ALTER TABLE `agent_steps`
  MODIFY COLUMN `phase` ENUM(
    'PLAN',
    'TOOL_CALL',
    'OBSERVE',
    'VERIFY',
    'RECOVER',
    'APPROVAL_GATE',
    'RESPOND'
  ) NOT NULL;

ALTER TABLE `result_submissions`
  MODIFY COLUMN `status` ENUM(
    'DRAFT',
    'PARSING',
    'NEEDS_REVIEW',
    'UNDER_REVIEW',
    'APPROVED',
    'CONFIRMED',
    'REJECTED'
  ) NOT NULL DEFAULT 'DRAFT';

ALTER TABLE `disputes`
  ADD COLUMN `ai_evidence_summary` TEXT NULL AFTER `details`;
