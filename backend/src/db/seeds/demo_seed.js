import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { withTransaction } from '../pool.js';

const __filename = fileURLToPath(import.meta.url);

const TABLES_IN_TRUNCATE_ORDER = [
  'gamer_achievements',
  'notifications',
  'payment_records',
  'team_invitations',
  'gamer_team_members',
  'gamer_teams',
  'gamer_game_identities',
  'activity_logs',
  'disputes',
  'approvals',
  'tool_executions',
  'agent_steps',
  'agent_runs',
  'leaderboard_snapshots',
  'score_entries',
  'result_entries',
  'result_submissions',
  'uploaded_files',
  'matches',
  'group_teams',
  'groups',
  'rounds',
  'team_players',
  'teams',
  'registrations',
  'registration_imports',
  'rule_versions',
  'tournaments',
  'organization_members',
  'organizations',
  'sessions',
  'users',
];

const TEAM_NAMES = [
  'Soul Reapers', 'GodLike Campus', 'Entity Alpha', 'Orangutan Prime', 'Blind Vanguard',
  'Hydra Strikers', 'XSpark Nova', 'Global Phantoms', 'Revenant Apex', 'Medal Legion',
  'Carnival Titans', 'Numen Warriors', 'FS Esports', 'WSB Dominance', 'TWM Fury',
  'GenX Spartans', 'autobotz Crew', 'Marcos Gaming', 'Chemin Blitz', 'Skylightz Core',
  '7Sea Mariners', 'RVNC Outlaws', 'Phoenix Tactix', 'Cobalt Raiders', 'Vortex Syndicate',
  'Ironclad Squad', 'Nebula Drifters', 'Crimson Valkyries', 'Zenith Hunters', 'Apex Predators',
  'Shadow Protocol', 'Solaris Knights', 'Obsidian Wolves', 'Mirage Mavericks', 'Vector Squad',
  'Pulse Breakers', 'Hyperion Five', 'Krypton Hawks', 'Titanfall Crew', 'Rogue Falcons',
  'Frostbite Unit', 'Thunderbolt X', 'Spectre Division', 'Vanguard Zero', 'Omega Sentinels',
  'Astra Blitz', 'Inferno Clutch', 'Nova Imperium',
];

const TEAM_TAGS = [
  'SOUL', 'GODL', 'ENT', 'OG', 'BLD',
  'HYD', 'XSP', 'GE', 'REV', 'MED',
  'CNV', 'NUM', 'FS', 'WSB', 'TWM',
  'GENX', 'ABZ', 'MRC', 'CHM', 'SKY',
  '7SEA', 'RVNC', 'PHX', 'CBLT', 'VTX',
  'IRON', 'NBLA', 'CRMS', 'ZNTH', 'APEX',
  'SHDW', 'SLRS', 'OBSD', 'MRG', 'VCTR',
  'PLSE', 'HYPR', 'KRPT', 'TTN', 'RGE',
  'FRST', 'TND', 'SPCT', 'VNG', 'OMG',
  'ASTR', 'INFR', 'NOVA',
];

const WAITLIST_TEAMS = [
  { name: 'Velox Rising', tag: 'VLX', captain: 'Rohan Verma', email: 'rohan@velox.gg' },
  { name: 'Cyber Ninjas', tag: 'CYN', captain: 'Kabir Mehta', email: 'kabir@cyberninjas.gg' },
  { name: 'Aegis United', tag: 'AEG', captain: 'Ishaan Nair', email: 'ishaan@aegisunited.gg' },
];

function buildSquadPlayers(teamIndex, prefix = 'BGMI') {
  const roles = ['IGL', 'Assaulter', 'Support', 'Sniper'];
  return roles.map((roleTag, idx) => {
    const playerNum = teamIndex * 4 + idx + 1;
    const paddedNum = String(playerNum).padStart(4, '0');
    return {
      in_game_name: `${TEAM_TAGS[teamIndex] || 'WL'}_${roleTag}${idx + 1}`,
      in_game_id: `${prefix}5100${paddedNum}`,
      role: 'MAIN',
      is_captain: idx === 0,
    };
  });
}

/**
 * Truncates all 25 tables and seeds the OpsPulse Studio demo workspace:
 * - Organizer: Aarav Sharma (organizer@opspulse.ai / OpsPulse@2026)
 * - Org: Infinity Esports Operations (PRO)
 * - Tournament: BGMI Campus Masters 2026 — Qualifiers (48 teams, v1 rules)
 * - 48 ACTIVE teams x 4 MAIN players (192 unique players)
 * - 3 WAITLISTED registrations
 * - 2 REJECTED invalid registrations
 */
export async function resetAndSeedDemo() {
  return withTransaction(async (conn) => {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
      for (const table of TABLES_IN_TRUNCATE_ORDER) {
        await conn.query(`TRUNCATE TABLE \`${table}\``);
      }
    } finally {
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    }

    const passwordHash = await bcrypt.hash('OpsPulse@2026', 10);

    // 1. Demo Organizer
    const [userRes] = await conn.execute(
      `INSERT INTO users (name, email, password_hash, is_active)
       VALUES (?, ?, ?, 1)`,
      ['Aarav Sharma', 'organizer@opspulse.ai', passwordHash]
    );
    const organizerId = userRes.insertId;

    // 2. Organization
    const [orgRes] = await conn.execute(
      `INSERT INTO organizations (name, slug, plan, created_by_user_id)
       VALUES (?, ?, ?, ?)`,
      ['Infinity Esports Operations', 'infinity-esports-ops', 'PRO', organizerId]
    );
    const orgId = orgRes.insertId;

    await conn.execute(
      `INSERT INTO organization_members (organization_id, user_id, role)
       VALUES (?, ?, 'OWNER')`,
      [orgId, organizerId]
    );

    // 3. Active Tournament + Rule Version v1
    const overlayToken = crypto.randomBytes(24).toString('hex');
    const [tournamentRes] = await conn.execute(
      `INSERT INTO tournaments (
        organization_id, name, slug, game_title, format,
        max_teams, team_size, max_substitutes, prize_pool, currency,
        status, overlay_token, starts_at, created_by_user_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 2 DAY), ?)`,
      [
        orgId,
        'BGMI Campus Masters 2026 — Qualifiers',
        'bgmi-campus-masters-2026',
        'BGMI',
        'BATTLE_ROYALE',
        48,
        4,
        1,
        50000.0,
        'INR',
        'REGISTRATION_CLOSED',
        overlayToken,
        organizerId,
      ]
    );
    const tournamentId = tournamentRes.insertId;

    const placementPoints = {
      1: 10,
      2: 6,
      3: 5,
      4: 4,
      5: 3,
      6: 2,
      7: 1,
      8: 1,
    };
    const tiebreakerOrder = ['wins', 'placement_points', 'kills', 'last_match_placement'];

    await conn.execute(
      `INSERT INTO rule_versions (
        tournament_id, version_number, is_active, points_per_kill,
        placement_points_json, tiebreaker_order_json, notes, created_by_user_id
      ) VALUES (?, 1, 1, 1.00, ?, ?, ?, ?)`,
      [
        tournamentId,
        JSON.stringify(placementPoints),
        JSON.stringify(tiebreakerOrder),
        'Standard BGMI Qualifier Scoring: 1st=10 to 8th=1, 1 pt per elimination.',
        organizerId,
      ]
    );

    // Registration Import Audit Record
    const [importRes] = await conn.execute(
      `INSERT INTO registration_imports (
        tournament_id, source_type, original_filename,
        total_rows, accepted_rows, waitlisted_rows, rejected_rows, imported_by_user_id
      ) VALUES (?, 'SEED', 'bgmi_campus_masters_2026_seed.csv', 53, 48, 3, 2, ?)`,
      [tournamentId, organizerId]
    );
    const importId = importRes.insertId;

    // 4. 48 ACTIVE Teams + 4 MAIN Players Each
    for (let i = 0; i < 48; i++) {
      const teamName = TEAM_NAMES[i];
      const teamTag = TEAM_TAGS[i];
      const players = buildSquadPlayers(i, 'BGMI');
      const captain = players[0];

      const [regRes] = await conn.execute(
        `INSERT INTO registrations (
          tournament_id, import_id, idempotency_key, team_name, team_tag,
          captain_name, captain_email, captain_discord, players_json,
          status, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACCEPTED', NOW())`,
        [
          tournamentId,
          importId,
          `seed-accepted-${i + 1}`,
          teamName,
          teamTag,
          captain.in_game_name,
          `captain.${teamTag.toLowerCase()}@campusmasters.gg`,
          `${teamTag.toLowerCase()}_igl#2026`,
          JSON.stringify(players),
        ]
      );
      const registrationId = regRes.insertId;

      const [teamRes] = await conn.execute(
        `INSERT INTO teams (tournament_id, registration_id, name, tag, seed_number, status)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE')`,
        [tournamentId, registrationId, teamName, teamTag, i + 1]
      );
      const teamId = teamRes.insertId;

      for (const player of players) {
        await conn.execute(
          `INSERT INTO team_players (tournament_id, team_id, in_game_name, in_game_id, role, is_captain)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            tournamentId,
            teamId,
            player.in_game_name,
            player.in_game_id,
            player.role,
            player.is_captain ? 1 : 0,
          ]
        );
      }
    }

    // 5. 3 WAITLISTED Registrations
    for (let w = 0; w < WAITLIST_TEAMS.length; w++) {
      const wl = WAITLIST_TEAMS[w];
      const wlPlayers = [
        { in_game_name: `${wl.tag}_IGL1`, in_game_id: `BGMIW900${w * 4 + 1}`, role: 'MAIN', is_captain: true },
        { in_game_name: `${wl.tag}_ASS2`, in_game_id: `BGMIW900${w * 4 + 2}`, role: 'MAIN', is_captain: false },
        { in_game_name: `${wl.tag}_SUP3`, in_game_id: `BGMIW900${w * 4 + 3}`, role: 'MAIN', is_captain: false },
        { in_game_name: `${wl.tag}_SNP4`, in_game_id: `BGMIW900${w * 4 + 4}`, role: 'MAIN', is_captain: false },
      ];

      await conn.execute(
        `INSERT INTO registrations (
          tournament_id, import_id, idempotency_key, team_name, team_tag,
          captain_name, captain_email, captain_discord, players_json,
          status, waitlist_position, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'WAITLISTED', ?, NOW())`,
        [
          tournamentId,
          importId,
          `seed-waitlist-${w + 1}`,
          wl.name,
          wl.tag,
          wl.captain,
          wl.email,
          `${wl.tag.toLowerCase()}_cap#9910`,
          JSON.stringify(wlPlayers),
          w + 1,
        ]
      );
    }

    // 6. 2 REJECTED Invalid Registrations (duplicate in_game_id + incomplete squad size)
    const duplicateIdPlayers = [
      { in_game_name: 'ShadowClone_1', in_game_id: 'BGMI51000001', role: 'MAIN', is_captain: true },
      { in_game_name: 'ShadowClone_2', in_game_id: 'BGMI59990002', role: 'MAIN', is_captain: false },
      { in_game_name: 'ShadowClone_3', in_game_id: 'BGMI59990003', role: 'MAIN', is_captain: false },
      { in_game_name: 'ShadowClone_4', in_game_id: 'BGMI59990004', role: 'MAIN', is_captain: false },
    ];

    await conn.execute(
      `INSERT INTO registrations (
        tournament_id, import_id, idempotency_key, team_name, team_tag,
        captain_name, captain_email, players_json,
        status, validation_errors_json, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED', ?, NOW())`,
      [
        tournamentId,
        importId,
        'seed-rejected-duplicate-igid',
        'Phantom Clones',
        'PHCL',
        'Vikram Singh',
        'vikram@phantomclones.gg',
        JSON.stringify(duplicateIdPlayers),
        JSON.stringify([
          {
            code: 'DUPLICATE_IN_GAME_ID',
            field: 'players[0].in_game_id',
            value: 'BGMI51000001',
            message: 'In-game ID BGMI51000001 is already registered to team Soul Reapers.',
          },
        ]),
      ]
    );

    const incompleteSquadPlayers = [
      { in_game_name: 'DuoOnly_1', in_game_id: 'BGMI58880001', role: 'MAIN', is_captain: true },
      { in_game_name: 'DuoOnly_2', in_game_id: 'BGMI58880002', role: 'MAIN', is_captain: false },
    ];

    await conn.execute(
      `INSERT INTO registrations (
        tournament_id, import_id, idempotency_key, team_name, team_tag,
        captain_name, captain_email, players_json,
        status, validation_errors_json, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED', ?, NOW())`,
      [
        tournamentId,
        importId,
        'seed-rejected-incomplete-squad',
        'Duo Runners',
        'DUOR',
        'Aditya Rao',
        'aditya@duorunners.gg',
        JSON.stringify(incompleteSquadPlayers),
        JSON.stringify([
          {
            code: 'INCOMPLETE_SQUAD_SIZE',
            field: 'players',
            expected: 4,
            actual: 2,
            message: 'Tournament requires exactly 4 MAIN players per squad; received 2.',
          },
        ]),
      ]
    );

    // Initial Activity Log
    await conn.execute(
      `INSERT INTO activity_logs (
        organization_id, tournament_id, actor_type, actor_user_id, event_type, message, metadata_json
      ) VALUES (?, ?, 'SYSTEM', ?, 'DEMO_SEEDED', ?, ?)`,
      [
        orgId,
        tournamentId,
        organizerId,
        'Seeded BGMI Campus Masters 2026 — Qualifiers with 48 active teams, 3 waitlisted, and 2 rejected registrations.',
        JSON.stringify({ activeTeams: 48, waitlisted: 3, rejected: 2 }),
      ]
    );

    // 7. Demo Gamer Account (Rohan Verma / gamer@evoq.gg / EvoQ@2026)
    const gamerHash = await bcrypt.hash('EvoQ@2026', 10);
    const [gamerRes] = await conn.execute(
      `INSERT INTO users (name, email, password_hash, account_type, gamer_username, country, bio, is_active)
       VALUES (?, ?, ?, 'GAMER', ?, 'India', 'IGL for Velox Rising in EvoQ BGMI qualifiers.', 1)`,
      ['Rohan Verma', 'gamer@evoq.gg', gamerHash, 'RohanClutch']
    );
    const gamerId = gamerRes.insertId;

    await conn.execute(
      `INSERT INTO gamer_game_identities (user_id, game_title, in_game_name, in_game_id, region)
       VALUES (?, 'BGMI', 'VLX_IGL1', 'BGMIW9001', 'India')`,
      [gamerId]
    );

    const [gtRes] = await conn.execute(
      `INSERT INTO gamer_teams (name, tag, game_title, captain_user_id, description)
       VALUES ('Velox Rising', 'VLX', 'BGMI', ?, 'Competitive campus BGMI roster.')`,
      [gamerId]
    );
    await conn.execute(
      `INSERT INTO gamer_team_members (gamer_team_id, user_id, role) VALUES (?, ?, 'CAPTAIN')`,
      [gtRes.insertId, gamerId]
    );

    await conn.execute(
      `INSERT INTO notifications (user_id, tournament_id, type, title, message)
       VALUES (?, ?, 'SYSTEM', 'Welcome to EvoQ Player Hub', 'Your squad Velox Rising is currently #1 on the BGMI Campus Masters 2026 waitlist.')`,
      [gamerId, tournamentId]
    );

    return {
      organizationId: orgId,
      tournamentId,
      organizerEmail: 'organizer@opspulse.ai',
      gamerEmail: 'gamer@evoq.gg',
      activeTeams: 48,
      waitlistedRegistrations: 3,
      rejectedRegistrations: 2,
    };
  });
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  resetAndSeedDemo()
    .then((summary) => {
      console.log('🌱 Demo database seeded successfully:', summary);
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Demo seed failed:', err);
      process.exit(1);
    });
}
