-- OpsPulse Studio — Phase 2 Schema Alignment Migration
-- Aligns status ENUMs and adds bonus_points / published_at / round format columns

ALTER TABLE `tournaments`
  MODIFY COLUMN `status` ENUM(
    'DRAFT',
    'PUBLISHED',
    'REGISTRATION_OPEN',
    'REGISTRATION_CLOSED',
    'READY',
    'LIVE',
    'COMPLETED',
    'ARCHIVED'
  ) NOT NULL DEFAULT 'DRAFT';

ALTER TABLE `registrations`
  MODIFY COLUMN `status` ENUM(
    'PENDING',
    'ACCEPTED',
    'APPROVED',
    'WAITLISTED',
    'REJECTED',
    'WITHDRAWN'
  ) NOT NULL DEFAULT 'PENDING';

ALTER TABLE `matches`
  MODIFY COLUMN `status` ENUM(
    'SCHEDULED',
    'LIVE',
    'RESULTS_UPLOADED',
    'VERIFIED',
    'CONFIRMED',
    'DISPUTED',
    'CANCELLED'
  ) NOT NULL DEFAULT 'SCHEDULED';

ALTER TABLE `result_submissions`
  MODIFY COLUMN `status` ENUM(
    'DRAFT',
    'PARSING',
    'NEEDS_REVIEW',
    'APPROVED',
    'CONFIRMED',
    'REJECTED'
  ) NOT NULL DEFAULT 'DRAFT';

ALTER TABLE `rounds`
  ADD COLUMN `format` ENUM('BATTLE_ROYALE', 'BRACKET', 'LEAGUE') NOT NULL DEFAULT 'BATTLE_ROYALE' AFTER `name`;

ALTER TABLE `score_entries`
  ADD COLUMN `bonus_points` DECIMAL(8, 2) NOT NULL DEFAULT 0.00 AFTER `penalty_points`;

ALTER TABLE `leaderboard_snapshots`
  ADD COLUMN `published_at` DATETIME NULL AFTER `is_published`;
