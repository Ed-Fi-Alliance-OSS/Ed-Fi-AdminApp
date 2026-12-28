import { Box, SimpleGrid, Text } from '@chakra-ui/react';
import { CertificationRunDto } from '@edanalytics/models';
import { ReactNode } from 'react';
import { getOdsTerminology } from '../../helpers';
import { CERTIFICATION_TYPE_LABEL } from './certificationCatalog';

const RunFact = ({ label, children }: { label: string; children: ReactNode }) => (
  <Box>
    <Text fontSize="sm" color="gray.600">
      {label}
    </Text>
    <Text fontWeight="semibold">{children}</Text>
  </Box>
);

export const CertificationRunFacts = ({
  run,
  environmentVersion,
}: {
  run: Pick<
    CertificationRunDto,
    'environmentName' | 'tenantName' | 'dataStoreName' | 'certificationModel'
  >;
  /** The environment's Admin API version, which decides between "Data Store" and "ODS". */
  environmentVersion: string | undefined;
}) => (
  <SimpleGrid
    role="group"
    aria-label="Certification run"
    columns={{ base: 2, lg: 4 }}
    spacing={4}
    mb={4}
    p={4}
    border="1px solid"
    borderColor="gray.200"
    borderRadius="md"
  >
    <RunFact label="Environment">{run.environmentName}</RunFact>
    <RunFact label="Tenant">{run.tenantName}</RunFact>
    <RunFact label={getOdsTerminology(environmentVersion).singular}>{run.dataStoreName}</RunFact>
    <RunFact label="Certification Model">
      {CERTIFICATION_TYPE_LABEL[run.certificationModel]}
    </RunFact>
  </SimpleGrid>
);
