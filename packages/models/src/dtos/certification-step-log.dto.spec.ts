import 'reflect-metadata';
import {
  CERT_STEP_LOG_DEFAULT_LIMIT,
  CERT_STEP_LOG_MAX_LIMIT,
  toCertificationStepLogPageDto,
} from '../index';

describe('toCertificationStepLogPageDto', () => {
  it('keeps exposed fields and drops unknown ones', () => {
    const page = toCertificationStepLogPageDto({
      total: 1,
      items: [
        {
          entryId: 3,
          stepId: 101,
          stepName: 'Create student',
          status: 'failed',
          responseStatus: 400,
          ranAt: '2026-12-21T15:00:00.000Z',
          ranBy: 'Ann Vendor',
          extra: 'x',
        } as never,
      ],
    });
    expect(page.total).toBe(1);
    expect(page.items[0]).toEqual({
      entryId: 3,
      stepId: 101,
      stepName: 'Create student',
      status: 'failed',
      responseStatus: 400,
      ranAt: '2026-12-21T15:00:00.000Z',
      ranBy: 'Ann Vendor',
    });
  });

  it('exports the paging limits', () => {
    expect(CERT_STEP_LOG_DEFAULT_LIMIT).toBe(50);
    expect(CERT_STEP_LOG_MAX_LIMIT).toBe(200);
  });
});
