import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import { CERT_RUN_STATUS_LABELS, CertRunStatus } from '@edanalytics/models';
import { render, screen } from '@testing-library/react';
import { CertificationRunStatusBadge } from './CertificationRunStatusBadge';
import { CERT_RUN_STATUS_COLOR } from './certificationRunStatus';

const renderBadge = (status: CertRunStatus) =>
  render(
    <ChakraProvider>
      <CertificationRunStatusBadge status={status} />
    </ChakraProvider>,
  );

describe('CertificationRunStatusBadge', () => {
  it.each(Object.keys(CERT_RUN_STATUS_COLOR) as CertRunStatus[])(
    'shows %s with its label and colour',
    (status) => {
      renderBadge(status);
      const badge = screen.getByText(CERT_RUN_STATUS_LABELS[status]);
      expect(badge.classList.contains('chakra-badge')).toBe(true);
      expect(getComputedStyle(badge).getPropertyValue('--badge-bg')).toContain(
        `--chakra-colors-${CERT_RUN_STATUS_COLOR[status]}-100`,
      );
    },
  );

  it('falls back to the raw status on gray for an unknown status', () => {
    renderBadge('ESCALATED' as CertRunStatus);
    const badge = screen.getByText('ESCALATED');
    expect(badge.classList.contains('chakra-badge')).toBe(true);
    expect(getComputedStyle(badge).getPropertyValue('--badge-bg')).toContain(
      '--chakra-colors-gray-100',
    );
  });

  it('uses the Scenarios-page size', () => {
    renderBadge('DRAFT');
    const style = getComputedStyle(screen.getByText('Draft'));
    expect(style.fontSize).toBe('var(--chakra-fontSizes-sm)');
    expect(`${style.paddingInlineStart} ${style.paddingLeft}`).toContain('var(--chakra-space-2)');
  });
});
