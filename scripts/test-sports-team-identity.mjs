import assert from 'node:assert/strict';
import { matchesTrackedTeam } from '../src/lib/sportsTeamIdentity.ts';

const premierLeague = { sport: 'soccer', id: 'eng.1' };
const city = {
  id: '382', displayName: 'Manchester City', name: 'Manchester City',
  shortDisplayName: 'Man City', location: 'Manchester', abbreviation: 'MCI',
};
const united = {
  id: '360', displayName: 'Manchester United', name: 'Manchester United',
  shortDisplayName: 'Man United', location: 'Manchester', abbreviation: 'MAN',
};
const subscribedUnited = {
  id: '360', sport: 'soccer', leagueId: 'eng.1',
  name: 'Manchester United', shortName: 'Man United',
  // ESPN's team search has historically saved the city as an alias.
  aliases: ['MAN', 'United', 'Manchester'],
};
assert.equal(matchesTrackedTeam(united, premierLeague, [subscribedUnited]), true);
assert.equal(matchesTrackedTeam(city, premierLeague, [subscribedUnited]), false,
  'a followed Manchester United must never include a Manchester City vs Leeds match');
assert.equal(matchesTrackedTeam(city, premierLeague, [{ ...subscribedUnited, id: '382', name: 'Manchester City' }]), true);
assert.equal(matchesTrackedTeam(united, { sport: 'soccer', id: 'uefa.champions' }, [subscribedUnited]), false);
assert.equal(matchesTrackedTeam(united, { sport: 'rugby', id: 'eng.1' }, [subscribedUnited]), false);

// Existing installations may have name-only SPORT_TEAMS subscriptions.
const legacy = [{ name: 'Manchester United' }];
assert.equal(matchesTrackedTeam(united, premierLeague, legacy), true);
assert.equal(matchesTrackedTeam(city, premierLeague, legacy), false);
assert.equal(matchesTrackedTeam({ displayName: 'MAN UNITED' }, premierLeague, legacy), false,
  'do not guess at a synonym for a name-only legacy subscription');
assert.equal(matchesTrackedTeam({ displayName: 'Manchester United F.C.' }, premierLeague, legacy), false,
  'matching must not degrade to substring matching');
assert.equal(matchesTrackedTeam({ displayName: 'Man United' }, premierLeague, [{ name: 'Manchester United', aliases: ['Man United', 'Manchester'] }]), true);
assert.equal(matchesTrackedTeam(city, premierLeague, [{ name: 'Manchester United', aliases: ['Manchester'] }]), false);

const rangers = { id: '123', displayName: 'Rangers', name: 'Rangers' };
const qpr = { id: '124', displayName: 'Queens Park Rangers', name: 'Queens Park Rangers' };
assert.equal(matchesTrackedTeam(rangers, { sport: 'soccer', id: 'sco.1' }, [{ name: 'Rangers' }]), true);
assert.equal(matchesTrackedTeam(qpr, { sport: 'soccer', id: 'sco.1' }, [{ name: 'Rangers' }]), false);
console.log('Sports identity tests passed: strict IDs, league scope, legacy names and Manchester derby regression');
