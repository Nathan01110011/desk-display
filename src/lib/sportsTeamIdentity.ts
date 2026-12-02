// ESPN's team.location is shared by rival clubs (e.g. both Manchester
// teams), so it must never be treated as a unique team identity.
import type { SportTeamConfig, SportLeagueConfig } from '@/types';

export interface ScoreboardTeamIdentity {
  id?: string;
  uid?: string;
  displayName?: string;
  name?: string;
  shortDisplayName?: string;
  abbreviation?: string;
  location?: string;
}

function normalizeName(name: string): string {
  return name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function matchesTrackedTeam(
  team: ScoreboardTeamIdentity,
  league: Pick<SportLeagueConfig, 'sport' | 'id'>,
  targets: SportTeamConfig[],
): boolean {
  const scoreboardId = team.id?.toString();
  // Display names and short names are team-specific. A location or a simple
  // substring is not: "Manchester" must not make City a United fixture.
  const names = [team.displayName, team.name, team.shortDisplayName]
    .filter((value): value is string => Boolean(value))
    .map(normalizeName)
    .filter(Boolean);

  return targets.some((target) => {
    if (target.sport && target.sport !== league.sport) return false;
    if (target.leagueId && target.leagueId !== league.id) return false;

    // ESPN IDs are authoritative within a sport/competition. Never override
    // a confirmed mismatch with ambiguous location, nickname or aliases.
    if (target.id && scoreboardId) return target.id.toString() === scoreboardId;

    // Older name-only subscriptions have no ID. Match an entire normalized
    // team name (including known aliases), never a fragment.
    const expectedNames = [target.name, target.shortName, ...(target.aliases || [])]
      .filter((value): value is string => Boolean(value))
      .map(normalizeName)
      .filter(Boolean);
    return expectedNames.some((name) => names.includes(name));
  });
}
