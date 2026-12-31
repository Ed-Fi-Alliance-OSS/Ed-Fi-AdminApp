import 'reflect-metadata';
import {
  CERT_RUN_EVENT,
  CERT_RUN_EVENT_LABELS,
  CERT_RUN_STATUS,
  CERT_RUN_TRANSITIONS,
  CertRunStatus,
  CertificationRunEventDto,
  certRunEventFor,
  toCertificationRunEventDto,
  toCertificationRunEventPageDto,
} from '../index';

describe('certRunEventFor', () => {
  it('maps every allowed transition to an event', () => {
    for (const [from, targets] of Object.entries(CERT_RUN_TRANSITIONS)) {
      for (const to of targets) {
        expect(() => certRunEventFor(from as CertRunStatus, to)).not.toThrow();
      }
    }
  });

  it('maps the vendor and reviewer transitions', () => {
    const S = CERT_RUN_STATUS;
    expect(certRunEventFor(S.DRAFT, S.READY_FOR_REVIEW)).toBe(CERT_RUN_EVENT.SUBMITTED);
    expect(certRunEventFor(S.CHANGES_REQUESTED, S.READY_FOR_REVIEW_WITH_CHANGES)).toBe(
      CERT_RUN_EVENT.RESUBMITTED,
    );
    expect(certRunEventFor(S.READY_FOR_REVIEW, S.IN_REVIEW)).toBe(CERT_RUN_EVENT.PICKED_UP);
    expect(certRunEventFor(S.READY_FOR_REVIEW_WITH_CHANGES, S.IN_REVIEW)).toBe(
      CERT_RUN_EVENT.PICKED_UP,
    );
    expect(certRunEventFor(S.IN_REVIEW, S.CHANGES_REQUESTED)).toBe(
      CERT_RUN_EVENT.CHANGES_REQUESTED,
    );
    expect(certRunEventFor(S.IN_REVIEW, S.APPROVED)).toBe(CERT_RUN_EVENT.APPROVED);
    expect(certRunEventFor(S.IN_REVIEW, S.REJECTED)).toBe(CERT_RUN_EVENT.REJECTED);
  });

  it.each(['DRAFT', 'CHANGES_REQUESTED'] as const)('records %s to WITHDRAWN as WITHDRAWN', (from) =>
    expect(certRunEventFor(from, 'WITHDRAWN')).toBe('WITHDRAWN'),
  );

  it("throws for a transition that isn't allowed", () => {
    expect(() => certRunEventFor(CERT_RUN_STATUS.DRAFT, CERT_RUN_STATUS.APPROVED)).toThrow();
  });
});

describe('CERT_RUN_EVENT_LABELS', () => {
  it('labels every event', () => {
    expect(Object.values(CERT_RUN_EVENT).every((e) => CERT_RUN_EVENT_LABELS[e])).toBe(true);
    expect(CERT_RUN_EVENT_LABELS[CERT_RUN_EVENT.CREATED]).toBe('Run started');
  });
});

describe('toCertificationRunEventPageDto', () => {
  it('serializes a page with nested items', () => {
    const page = toCertificationRunEventPageDto({
      items: [
        {
          eventId: 1,
          event: CERT_RUN_EVENT.CREATED,
          fromStatus: null,
          toStatus: CERT_RUN_STATUS.DRAFT,
          createdAt: '2026-01-01T00:00:00.000Z',
          actorName: 'Ana',
          comment: null,
          artifactVersion: null,
          detail: null,
        },
      ],
      total: 1,
    });
    expect(page.items[0]).toBeInstanceOf(CertificationRunEventDto);
    expect(page.items[0].comment).toBeNull();
    expect(page.total).toBe(1);
  });
});

describe('VERSION_CHANGED', () => {
  it('is never the event of a status transition', () => {
    for (const [from, targets] of Object.entries(CERT_RUN_TRANSITIONS)) {
      for (const to of targets) {
        expect(certRunEventFor(from as CertRunStatus, to)).not.toBe(CERT_RUN_EVENT.VERSION_CHANGED);
      }
    }
  });

  it('has a fallback label for an unknown version', () => {
    expect(CERT_RUN_EVENT_LABELS[CERT_RUN_EVENT.VERSION_CHANGED]).toBe(
      'Moved to a new certification version',
    );
  });

  it('keeps the artifact version of a version-change entry', () => {
    const page = toCertificationRunEventPageDto({
      items: [
        {
          eventId: 2,
          event: CERT_RUN_EVENT.VERSION_CHANGED,
          fromStatus: CERT_RUN_STATUS.DRAFT,
          toStatus: CERT_RUN_STATUS.DRAFT,
          createdAt: '2026-01-02T00:00:00.000Z',
          actorName: 'System',
          comment: null,
          artifactVersion: 'v2.2.0',
          detail: null,
        },
      ],
      total: 1,
    });
    expect(page.items[0].artifactVersion).toBe('v2.2.0');
  });
});

describe('file events', () => {
  it('labels the three file events', () => {
    expect(CERT_RUN_EVENT_LABELS[CERT_RUN_EVENT.ARTIFACT_UPLOADED]).toBe('File uploaded');
    expect(CERT_RUN_EVENT_LABELS[CERT_RUN_EVENT.ARTIFACT_REPLACED]).toBe('File replaced');
    expect(CERT_RUN_EVENT_LABELS[CERT_RUN_EVENT.ARTIFACT_REMOVED]).toBe('File removed');
  });

  it('keeps the detail of an entry', () => {
    const entry = toCertificationRunEventDto({
      eventId: 3,
      event: CERT_RUN_EVENT.ARTIFACT_UPLOADED,
      fromStatus: CERT_RUN_STATUS.DRAFT,
      toStatus: CERT_RUN_STATUS.DRAFT,
      createdAt: '2026-01-03T00:00:00.000Z',
      actorName: 'Ana',
      comment: null,
      artifactVersion: null,
      detail: 'mapping.xlsx',
    });
    expect(entry.detail).toBe('mapping.xlsx');
  });
});
