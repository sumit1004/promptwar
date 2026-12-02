-- EvoQ × OpsPulse — Phase 1: EvoQ Product Foundation Schema Migration
-- Adds gamer/organizer account separation, gamer profiles/teams/invitations,
-- QR payment tracking, notifications, career achievements, and tournament locking.

ALTER TABLE `users`
  ADD COLUMN `account_type` ENUM('GAMER', 'ORGANIZER') NOT NULL DEFAULT 'ORGANIZER' AFTER `password_hash`,
  ADD COLUMN `gamer_username` VARCHAR(80) NULL AFTER `account_type`,
  ADD COLUMN `bio` TEXT NULL AFTER `avatar_url`,
  ADD COLUMN `country` VARCHAR(80) NULL AFTER `bio`,
  ADD COLUMN `is_public_profile` TINYINT(1) NOT NULL DEFAULT 1 AFTER `country`,
  ADD UNIQUE KEY `uq_users_gamer_username` (`gamer_username`),
  ADD KEY `idx_users_account_type` (`account_type`);

CREATE TABLE IF NOT EXISTS `gamer_game_identities` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `game_title` VARCHAR(100) NOT NULL,
  `in_game_name` VARCHAR(120) NOT NULL,
  `in_game_id` VARCHAR(120) NOT NULL,
  `region` VARCHAR(60) NULL,
  `is_primary` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_gamer_game_id` (`user_id`, `game_title`, `in_game_id`),
  KEY `idx_gamer_identities_user` (`user_id`),
  CONSTRAINT `fk_gamer_identities_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gamer_teams` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(160) NOT NULL,
  `tag` VARCHAR(16) NOT NULL,
  `game_title` VARCHAR(100) NOT NULL DEFAULT 'BGMI',
  `captain_user_id` BIGINT UNSIGNED NOT NULL,
  `description` VARCHAR(500) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_gamer_teams_name` (`name`),
  KEY `idx_gamer_teams_captain` (`captain_user_id`),
  CONSTRAINT `fk_gamer_teams_captain` FOREIGN KEY (`captain_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gamer_team_members` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `gamer_team_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `role` ENUM('CAPTAIN', 'MAIN', 'SUBSTITUTE') NOT NULL DEFAULT 'MAIN',
  `joined_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_gamer_team_member` (`gamer_team_id`, `user_id`),
  KEY `idx_gamer_team_members_user` (`user_id`),
  CONSTRAINT `fk_gtm_team` FOREIGN KEY (`gamer_team_id`) REFERENCES `gamer_teams` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_gtm_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `team_invitations` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `gamer_team_id` BIGINT UNSIGNED NOT NULL,
  `invited_user_id` BIGINT UNSIGNED NULL,
  `invited_email` VARCHAR(191) NULL,
  `invited_by_user_id` BIGINT UNSIGNED NOT NULL,
  `invite_type` ENUM('INVITE', 'JOIN_REQUEST') NOT NULL DEFAULT 'INVITE',
  `status` ENUM('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `responded_at` DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `idx_team_invitations_team` (`gamer_team_id`, `status`),
  KEY `idx_team_invitations_user` (`invited_user_id`, `status`),
  CONSTRAINT `fk_ti_team` FOREIGN KEY (`gamer_team_id`) REFERENCES `gamer_teams` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ti_invited_user` FOREIGN KEY (`invited_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ti_invited_by` FOREIGN KEY (`invited_by_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `tournaments`
  ADD COLUMN `description` TEXT NULL AFTER `game_title`,
  ADD COLUMN `group_size` INT UNSIGNED NOT NULL DEFAULT 12 AFTER `max_substitutes`,
  ADD COLUMN `entry_fee` DECIMAL(10, 2) NOT NULL DEFAULT 0.00 AFTER `prize_pool`,
  ADD COLUMN `registration_deadline` DATETIME NULL AFTER `starts_at`,
  ADD COLUMN `ends_at` DATETIME NULL AFTER `registration_deadline`,
  ADD COLUMN `payment_qr_url` VARCHAR(512) NULL AFTER `overlay_token`,
  ADD COLUMN `payment_instructions` TEXT NULL AFTER `payment_qr_url`,
  ADD COLUMN `is_locked` TINYINT(1) NOT NULL DEFAULT 0 AFTER `is_public`,
  ADD COLUMN `completed_at` DATETIME NULL AFTER `is_locked`;

ALTER TABLE `registrations`
  ADD COLUMN `registered_by_user_id` BIGINT UNSIGNED NULL AFTER `import_id`,
  ADD COLUMN `gamer_team_id` BIGINT UNSIGNED NULL AFTER `registered_by_user_id`,
  ADD COLUMN `payment_status` ENUM(
    'NOT_REQUIRED',
    'PAYMENT_PENDING',
    'PAYMENT_SUBMITTED',
    'PAYMENT_VERIFICATION_PENDING',
    'PAID',
    'PAYMENT_FAILED',
    'REFUNDED'
  ) NOT NULL DEFAULT 'NOT_REQUIRED' AFTER `status`,
  ADD KEY `idx_registrations_user` (`registered_by_user_id`),
  ADD CONSTRAINT `fk_registrations_user` FOREIGN KEY (`registered_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_registrations_gamer_team` FOREIGN KEY (`gamer_team_id`) REFERENCES `gamer_teams` (`id`) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS `payment_records` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `tournament_id` BIGINT UNSIGNED NOT NULL,
  `registration_id` BIGINT UNSIGNED NOT NULL,
  `user_id` BIGINT UNSIGNED NULL,
  `amount` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `currency` VARCHAR(10) NOT NULL DEFAULT 'INR',
  `status` ENUM(
    'PAYMENT_PENDING',
    'PAYMENT_SUBMITTED',
    'PAYMENT_VERIFICATION_PENDING',
    'PAID',
    'PAYMENT_FAILED',
    'REFUNDED'
  ) NOT NULL DEFAULT 'PAYMENT_PENDING',
  `utr_reference` VARCHAR(128) NULL,
  `proof_url` VARCHAR(512) NULL,
  `gateway_event_id` VARCHAR(128) NULL,
  `verified_by_user_id` BIGINT UNSIGNED NULL,
  `verified_at` DATETIME NULL,
  `notes` VARCHAR(500) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payment_reg` (`registration_id`),
  KEY `idx_payment_tournament_status` (`tournament_id`, `status`),
  CONSTRAINT `fk_payment_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_payment_registration` FOREIGN KEY (`registration_id`) REFERENCES `registrations` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_payment_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_payment_verifier` FOREIGN KEY (`verified_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `tournament_id` BIGINT UNSIGNED NULL,
  `type` VARCHAR(80) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `message` TEXT NOT NULL,
  `is_read` TINYINT(1) NOT NULL DEFAULT 0,
  `metadata_json` JSON NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_notifications_user_read` (`user_id`, `is_read`, `created_at`),
  CONSTRAINT `fk_notifications_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notifications_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `gamer_achievements` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `tournament_id` BIGINT UNSIGNED NOT NULL,
  `team_id` BIGINT UNSIGNED NULL,
  `title` VARCHAR(160) NOT NULL,
  `placement` INT UNSIGNED NULL,
  `kills` INT UNSIGNED NOT NULL DEFAULT 0,
  `points` DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  `awarded_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_achievement_user_tournament` (`user_id`, `tournament_id`, `title`),
  KEY `idx_achievements_user` (`user_id`),
  CONSTRAINT `fk_achievements_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_achievements_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_achievements_team` FOREIGN KEY (`team_id`) REFERENCES `teams` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `matches`
  ADD COLUMN `credentials_released` TINYINT(1) NOT NULL DEFAULT 0 AFTER `lobby_password`,
  ADD COLUMN `credentials_released_at` DATETIME NULL AFTER `credentials_released`;
