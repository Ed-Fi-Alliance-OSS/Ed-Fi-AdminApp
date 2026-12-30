import 'reflect-metadata';
import { ChakraProvider } from '@chakra-ui/react';
import { render, screen, within } from '@testing-library/react';
import { CertificationRunFacts } from './CertificationRunFacts';

jest.mock('../../helpers', () => ({
  getOdsTerminology: (version: string | undefined) => ({
    singular: version === 'v3' ? 'Data Store' : 'ODS',
  }),
}));

const run = {
  environmentName: 'Env One',
  tenantName: 'Tenant One',
  dataStoreName: 'EdFi_Ods_255901',
  certificationModel: 'ASSESSMENTS' as const,
};

const renderFacts = (props: Partial<React.ComponentProps<typeof CertificationRunFacts>> = {}) =>
  render(
    <ChakraProvider>
      <CertificationRunFacts run={run} environmentVersion="v3" {...props} />
    </ChakraProvider>,
  );

describe('CertificationRunFacts', () => {
  it('shows the environment, tenant, data store and Assessments model of the run', () => {
    renderFacts();

    const summary = within(screen.getByRole('group', { name: 'Certification run' }));
    expect(summary.getByText('Environment').nextSibling?.textContent).toBe('Env One');
    expect(summary.getByText('Tenant').nextSibling?.textContent).toBe('Tenant One');
    expect(summary.getByText('Data Store').nextSibling?.textContent).toBe('EdFi_Ods_255901');
    expect(summary.getByText('Certification Model').nextSibling?.textContent).toBe('Assessments');
  });

  it('calls the data store an ODS when the environment version is unknown', () => {
    renderFacts({ environmentVersion: undefined });

    const summary = within(screen.getByRole('group', { name: 'Certification run' }));
    expect(summary.getByText('ODS').nextSibling?.textContent).toBe('EdFi_Ods_255901');
    expect(summary.queryByText('Data Store')).toBeNull();
  });

  it('names the MTSS Certification Model in full', () => {
    renderFacts({ run: { ...run, certificationModel: 'MTSS' } });

    const summary = within(screen.getByRole('group', { name: 'Certification run' }));
    expect(summary.getByText('Certification Model').nextSibling?.textContent).toBe(
      'MTSS / Interventions',
    );
  });
});
