import {
  type ObservedAllocation,
  observationChanges,
  type ReportedContainer,
  stopReason,
} from './observations';

const NOW = new Date('2026-11-07T12:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const allocation = (observation: ObservedAllocation['observation']): ObservedAllocation => ({
  id: 'a1',
  owner: { applicationId: 'app' },
  environmentId: 'env',
  container: 'sk-web-1',
  observation,
});
const running: ReportedContainer = {
  containerId: 'f'.repeat(64),
  name: 'sk-web-1',
  state: 'running',
  stopReason: null,
};

describe('observationChanges', () => {
  it('records the first sighting and real changes', () => {
    expect(observationChanges([allocation(null)], [running], NOW)).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: running.containerId,
        state: 'running',
        stopReason: null,
        from: null,
        changed: true,
      },
    ]);
    const stopped = { ...running, state: 'exited' as const };
    expect(
      observationChanges(
        [allocation({ state: 'running', stopReason: null, observedAt: ago(1000) })],
        [stopped],
        NOW,
      ),
    ).toMatchObject([{ state: 'exited', from: 'running', changed: true }]);
  });

  it('marks a seen container missing, but not one that was never created', () => {
    expect(observationChanges([allocation(null)], [], NOW)).toEqual([]);
    expect(
      observationChanges(
        [allocation({ state: 'running', stopReason: null, observedAt: ago(1000) })],
        [],
        NOW,
      ),
    ).toMatchObject([{ state: 'missing', from: 'running', containerId: null, changed: true }]);
  });

  it('writes nothing for an unchanged state until the refresh interval', () => {
    const current = allocation({ state: 'running', stopReason: null, observedAt: ago(59_999) });
    expect(observationChanges([current], [running], NOW)).toEqual([]);
    const stale = allocation({ state: 'running', stopReason: null, observedAt: ago(60_000) });
    expect(observationChanges([stale], [running], NOW)).toMatchObject([
      { state: 'running', from: 'running', changed: false },
    ]);
  });

  it('ignores reported containers that match no replica of this node', () => {
    const foreign = { ...running, name: 'sk-other-node' };
    expect(observationChanges([allocation(null)], [foreign], NOW)).toEqual([]);
    expect(observationChanges([], [running], NOW)).toEqual([]);
  });

  it('writes nothing before the refresh interval after a missing replica returns', () => {
    const t0 = NOW;
    const [seen] = observationChanges([allocation(null)], [running], t0);
    expect(seen).toMatchObject({ state: 'running', stopReason: null, from: null, changed: true });

    const tMissing = new Date(t0.getTime() + 10_000);
    const afterSeen = allocation({ state: seen.state, stopReason: seen.stopReason, observedAt: t0 });
    const missingChanges = observationChanges([afterSeen], [], tMissing);
    expect(missingChanges).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: null,
        state: 'missing',
        stopReason: null,
        from: 'running',
        changed: true,
      },
    ]);
    const [missing] = missingChanges;

    const tReturn = new Date(tMissing.getTime() + 10_000);
    const replacement: ReportedContainer = { ...running, containerId: 'e'.repeat(64) };
    const afterMissing = allocation({
      state: missing.state,
      stopReason: missing.stopReason,
      observedAt: tMissing,
    });
    const returnChanges = observationChanges([afterMissing], [replacement], tReturn);
    expect(returnChanges).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: replacement.containerId,
        state: 'running',
        stopReason: null,
        from: 'missing',
        changed: true,
      },
    ]);
    const [returned] = returnChanges;

    // 59,999 ms after the return (79,999 ms after first sighting): still before refresh.
    const afterReturn = allocation({
      state: returned.state,
      stopReason: returned.stopReason,
      observedAt: tReturn,
    });
    expect(
      observationChanges([afterReturn], [replacement], new Date(tReturn.getTime() + 59_999)),
    ).toEqual([]);
  });

  it('refreshes at 60,000 ms from the return rather than from the first sighting', () => {
    const t0 = NOW;
    const [seen] = observationChanges([allocation(null)], [running], t0);

    const tMissing = new Date(t0.getTime() + 10_000);
    const missingChanges = observationChanges(
      [allocation({ state: seen.state, stopReason: seen.stopReason, observedAt: t0 })],
      [],
      tMissing,
    );
    expect(missingChanges).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: null,
        state: 'missing',
        stopReason: null,
        from: 'running',
        changed: true,
      },
    ]);
    const [missing] = missingChanges;

    const tReturn = new Date(tMissing.getTime() + 10_000);
    const replacement: ReportedContainer = { ...running, containerId: 'e'.repeat(64) };
    const returnChanges = observationChanges(
      [allocation({ state: missing.state, stopReason: missing.stopReason, observedAt: tMissing })],
      [replacement],
      tReturn,
    );
    expect(returnChanges).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: replacement.containerId,
        state: 'running',
        stopReason: null,
        from: 'missing',
        changed: true,
      },
    ]);
    const [returned] = returnChanges;

    const afterReturn = allocation({
      state: returned.state,
      stopReason: returned.stopReason,
      observedAt: tReturn,
    });
    expect(
      observationChanges([afterReturn], [replacement], new Date(tReturn.getTime() + 59_999)),
    ).toEqual([]);
    expect(
      observationChanges([afterReturn], [replacement], new Date(tReturn.getTime() + 60_000)),
    ).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: replacement.containerId,
        state: 'running',
        stopReason: null,
        from: 'running',
        changed: false,
      },
    ]);
  });

  it('carries forward state, stopReason, and observedAt across consecutive calls', () => {
    const t0 = NOW;
    const stopped = { ...running, state: 'exited' as const, stopReason: 'disk_limit' as const };
    const [first] = observationChanges([allocation(null)], [stopped], t0);
    expect(first).toEqual({
      allocationId: 'a1',
      owner: { applicationId: 'app' },
      environmentId: 'env',
      container: 'sk-web-1',
      containerId: stopped.containerId,
      state: 'exited',
      stopReason: 'disk_limit',
      from: null,
      changed: true,
    });

    // Stopped replica disappears before the refresh interval, clearing stopReason.
    const tMissing = new Date(t0.getTime() + 15_000);
    const missingChanges = observationChanges(
      [allocation({ state: first.state, stopReason: first.stopReason, observedAt: t0 })],
      [],
      tMissing,
    );
    expect(missingChanges).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: null,
        state: 'missing',
        stopReason: null,
        from: 'exited',
        changed: true,
      },
    ]);
    const [missing] = missingChanges;

    // Replica returns running before the refresh interval; 59,999 ms and 60,000 ms count from tReturn.
    const tReturn = new Date(tMissing.getTime() + 15_000);
    const replacement: ReportedContainer = { ...running, containerId: 'e'.repeat(64) };
    const returnChanges = observationChanges(
      [allocation({ state: missing.state, stopReason: missing.stopReason, observedAt: tMissing })],
      [replacement],
      tReturn,
    );
    expect(returnChanges).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: replacement.containerId,
        state: 'running',
        stopReason: null,
        from: 'missing',
        changed: true,
      },
    ]);
    const [returned] = returnChanges;

    const afterReturn = allocation({
      state: returned.state,
      stopReason: returned.stopReason,
      observedAt: tReturn,
    });
    expect(
      observationChanges([afterReturn], [replacement], new Date(tReturn.getTime() + 59_999)),
    ).toEqual([]);
    expect(
      observationChanges([afterReturn], [replacement], new Date(tReturn.getTime() + 60_000)),
    ).toEqual([
      {
        allocationId: 'a1',
        owner: { applicationId: 'app' },
        environmentId: 'env',
        container: 'sk-web-1',
        containerId: replacement.containerId,
        state: 'running',
        stopReason: null,
        from: 'running',
        changed: false,
      },
    ]);
  });
});

describe('stop reasons (ADR 0022)', () => {
  it('records the reason an agent stopped a replica, and its change alone is a change', () => {
    const full = { ...running, state: 'exited' as const, stopReason: 'disk_limit' as const };
    expect(
      observationChanges(
        [allocation({ state: 'running', stopReason: null, observedAt: ago(1000) })],
        [full],
        NOW,
      ),
    ).toMatchObject([{ state: 'exited', stopReason: 'disk_limit', changed: true }]);
    // Same state, the reason appears: audited as a change.
    expect(
      observationChanges(
        [allocation({ state: 'exited', stopReason: null, observedAt: ago(1000) })],
        [full],
        NOW,
      ),
    ).toMatchObject([{ state: 'exited', stopReason: 'disk_limit', changed: true }]);
    // A container that is gone has no reason any more.
    expect(
      observationChanges(
        [allocation({ state: 'exited', stopReason: 'disk_limit', observedAt: ago(1000) })],
        [],
        NOW,
      ),
    ).toMatchObject([{ state: 'missing', stopReason: null, changed: true }]);
  });

  it('knows only the reasons the agent writes', () => {
    expect(stopReason('disk_limit')).toBe('disk_limit');
    for (const value of ['', 'oom', 'DISK_LIMIT', 'disk_limit ', '<script>'])
      expect(stopReason(value)).toBeNull();
  });
});
