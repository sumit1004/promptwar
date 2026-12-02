-- EvoQ × OpsPulse — Phase 2: Persistent Agent Execution Memory & Checkpoints

ALTER TABLE `agent_runs`
  ADD COLUMN `plan_json` JSON NULL AFTER `goal`,
  ADD COLUMN `execution_memory_json` JSON NULL AFTER `plan_json`,
  ADD COLUMN `current_step_index` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `execution_memory_json`,
  ADD COLUMN `replan_count` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `current_step_index`;

ALTER TABLE `agent_steps`
  ADD COLUMN `planned_step_index` INT UNSIGNED NULL AFTER `step_index`,
  ADD COLUMN `tool_name` VARCHAR(120) NULL AFTER `phase`,
  ADD COLUMN `input_json` JSON NULL AFTER `tool_name`;

ALTER TABLE `approvals`
  ADD COLUMN `step_id` BIGINT UNSIGNED NULL AFTER `run_id`,
  ADD KEY `idx_approvals_step` (`step_id`),
  ADD CONSTRAINT `fk_approvals_step` FOREIGN KEY (`step_id`) REFERENCES `agent_steps` (`id`) ON DELETE SET NULL;
