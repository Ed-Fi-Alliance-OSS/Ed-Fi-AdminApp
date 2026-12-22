import { Button, Table, Tbody, Td, Text, Th, Thead, Tr } from '@chakra-ui/react';
import { CertificationStatusIndicator } from './CertificationStatusIndicator';
import { CollapsibleSection } from './CollapsibleSection';
import { STEP_STATUS_DISPLAY, toDisplayStatus } from './certificationStepResults';
import { useCertificationStepLog } from './useCertificationStepLog';

const COLUMN_COUNT = 4;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const CertificationStepLog = ({
  teamId,
  edfiTenantId,
  runId,
  scenarioId,
}: {
  teamId: number;
  edfiTenantId: number | undefined;
  runId: number | undefined;
  scenarioId: number | undefined;
}) => {
  const { entries, hasMore, loadMore, isLoadingMore, isLoading, isError } = useCertificationStepLog(
    { teamId, edfiTenantId, runId, scenarioId },
  );

  // Shown in place of the rows while there are none; loaded rows stay if a refresh fails.
  const placeholder =
    entries.length > 0 ? null : isLoading ? (
      <Text color="gray.600">Loading step log…</Text>
    ) : isError ? (
      <Text color="red.600">The step log couldn't be loaded.</Text>
    ) : (
      <Text color="gray.600">No step has run yet.</Text>
    );

  return (
    <CollapsibleSection title="Step log">
      <Table size="sm" mt={0} aria-label="Step log">
        <Thead>
          <Tr>
            <Th>Date</Th>
            <Th>Step</Th>
            <Th>Result</Th>
            <Th>Run by</Th>
          </Tr>
        </Thead>
        <Tbody>
          {entries.map((entry) => (
            <Tr key={entry.entryId}>
              <Td whiteSpace="nowrap">
                <Text as="time" dateTime={entry.ranAt}>
                  {formatDate(entry.ranAt)}
                </Text>
              </Td>
              <Td>{entry.stepName}</Td>
              <Td>
                <CertificationStatusIndicator
                  display={STEP_STATUS_DISPLAY[toDisplayStatus(entry.status, false)]}
                />
              </Td>
              <Td>{entry.ranBy}</Td>
            </Tr>
          ))}
          {placeholder && (
            <Tr>
              <Td colSpan={COLUMN_COUNT}>{placeholder}</Td>
            </Tr>
          )}
        </Tbody>
      </Table>
      {hasMore && (
        <Button size="sm" type="button" mt={3} onClick={loadMore} isLoading={isLoadingMore}>
          Show more
        </Button>
      )}
    </CollapsibleSection>
  );
};
