import { describe, it, expect } from 'vitest';
import { createTRPCContext } from '@/server/trpc';
import { appRouter } from '@/server/root';

// Same caller shapes as admin-template-approval.test.ts.
const createUserCaller = async (userId: string) => {
  const ctx = await createTRPCContext({ userId, req: {} as any, res: {} as any });
  return appRouter.createCaller(ctx);
};

const createAdminCaller = async () => {
  const ctx = await createTRPCContext({
    user: { id: 'admin-1', role: 'admin' },
    req: {} as any,
    res: {} as any,
  });
  return appRouter.createCaller(ctx);
};

describe('admin.getLaunchMetrics (LAUNCH-METRICS.md kill number)', () => {
  it('is admin-only', async () => {
    const user = await createUserCaller('user-1');
    await expect(user.admin.getLaunchMetrics()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('returns counts and a null conversion while there are no media builders', async () => {
    const admin = await createAdminCaller();
    const m = await admin.admin.getLaunchMetrics();
    expect(typeof m.mediaBuilders).toBe('number');
    expect(typeof m.buyers).toBe('number');
    if (m.mediaBuilders === 0) expect(m.conversionPct).toBeNull();
    else expect(m.conversionPct).toBeCloseTo((m.buyers / m.mediaBuilders) * 100, 2);
  });
});
