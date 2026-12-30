import 'reflect-metadata';
import { CertificationRunDto } from '@edanalytics/models';
import { useCertificationRun } from './useCertificationRun';
import { CertificationRunBreadcrumb } from './CertificationRunBreadcrumb';

let mockParams: { asId: string; runId: string };
jest.mock('react-router', () => ({ useParams: () => mockParams }));
jest.mock('./useCertificationRun', () => ({
  useCertificationRun: jest.fn(),
  toRunId: (value: string | undefined) => Number(value) || undefined,
}));

const loadRun = (certificationModel: string | undefined) =>
  (useCertificationRun as jest.Mock).mockReturnValue({
    run:
      certificationModel === undefined
        ? undefined
        : ({ runId: 7, certificationModel } as unknown as CertificationRunDto),
    isPending: false,
  });

describe('CertificationRunBreadcrumb', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    mockParams = { asId: '2', runId: '7' };
  });

  it('names an Assessments run Assessments', () => {
    loadRun('ASSESSMENTS');

    expect(CertificationRunBreadcrumb()).toBe('Assessments');
    expect(useCertificationRun).toHaveBeenCalledWith(2, 7);
  });

  it.each(['SIS', 'MTSS'])('names a %s run Scenarios', (certificationModel) => {
    loadRun(certificationModel);

    expect(CertificationRunBreadcrumb()).toBe('Scenarios');
  });

  it('names the run Certification run while it loads', () => {
    (useCertificationRun as jest.Mock).mockReturnValue({ run: undefined, isPending: true });

    expect(CertificationRunBreadcrumb()).toBe('Certification run');
  });

  it('names the run Certification run when there is no run', () => {
    mockParams = { asId: '2', runId: 'abc' };
    loadRun(undefined);

    expect(CertificationRunBreadcrumb()).toBe('Certification run');
  });
});
