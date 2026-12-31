import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
  Divider,
  HStack,
  IconButton,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tooltip,
  Tr,
} from '@chakra-ui/react';
import { Icons } from '@edanalytics/common-ui';
import {
  CERT_ARTIFACT_MESSAGES,
  CERT_RUN_ARTIFACT_KIND,
  CERT_RUN_ARTIFACT_STATUS,
  CertificationRunArtifactDto,
  CertRunArtifactStatus,
} from '@edanalytics/models';
import { ReactNode } from 'react';
import { formatDateTime } from '../CertificationV2/certificationCatalog';
import { ARTIFACT_STATUS_LABELS, artifactName } from './useRunArtifacts';

const DESCRIPTIONS = {
  [CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK]:
    'Your filled-in Ed-Fi Data Mapping Template (Excel). It names your assessments and says where each field goes in Ed-Fi.',
  [CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA]: 'CSV file with the values you sent for this assessment.',
};
const SAMPLE_DATA_ALERT =
  'Upload your mapping workbook first. The sample data files you need will appear here after you upload it: one for each assessment it names.';
const UPLOAD_ALL_HELP = 'Upload the mapping workbook and every sample data file to validate them.';
const VALIDATE_UNAVAILABLE_HELP = "Validating files isn't available yet.";
const NO_UPLOAD_PERMISSION = "You don't have permission to upload files.";

const UNSET = '—';

const STATUS_COLORS: Record<CertRunArtifactStatus, string> = {
  [CERT_RUN_ARTIFACT_STATUS.MISSING]: 'orange',
  [CERT_RUN_ARTIFACT_STATUS.PENDING_VALIDATION]: 'blue',
};

const isMissing = ({ status }: CertificationRunArtifactDto) =>
  status === CERT_RUN_ARTIFACT_STATUS.MISSING;

type RowProps = {
  artifact: CertificationRunArtifactDto;
  isUploadDisabled: boolean;
  uploadDisabledReason: string | undefined;
  onUpload: (artifact: CertificationRunArtifactDto) => void;
  onDownload: (artifact: CertificationRunArtifactDto) => void;
};

const ArtifactRow = ({
  artifact,
  isUploadDisabled,
  uploadDisabledReason,
  onUpload,
  onDownload,
}: RowProps) => {
  const name = artifactName(artifact);
  const action = isMissing(artifact) ? 'Upload' : 'Replace';
  const actionButton = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      colorScheme="primary"
      leftIcon={<Icons.Upload />}
      aria-label={`${action} ${name}`}
      isDisabled={isUploadDisabled}
      onClick={() => onUpload(artifact)}
    >
      {action}
    </Button>
  );

  return (
    <Tr>
      <Td>
        <Box minW="14.5rem">
          <Text fontWeight="semibold">{name}</Text>
          <Text fontSize="sm" color="gray.600">
            {DESCRIPTIONS[artifact.kind]}
          </Text>
          {artifact.fileName && (
            <Text fontFamily="mono" fontSize="sm" overflowWrap="anywhere">
              {artifact.fileName}
            </Text>
          )}
        </Box>
      </Td>
      <Td>
        <Badge colorScheme={STATUS_COLORS[artifact.status]}>
          {ARTIFACT_STATUS_LABELS[artifact.status]}
        </Badge>
      </Td>
      <Td>{artifact.uploadedByName ?? UNSET}</Td>
      <Td>{artifact.uploadedAt ? formatDateTime(artifact.uploadedAt) : UNSET}</Td>
      <Td>
        {artifact.kind === CERT_RUN_ARTIFACT_KIND.SAMPLE_DATA ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={`Open Validations for ${name}`}
            isDisabled
          >
            Open Validations
          </Button>
        ) : (
          UNSET
        )}
      </Td>
      <Td>
        {uploadDisabledReason ? (
          <Tooltip label={uploadDisabledReason}>
            <span tabIndex={0}>{actionButton}</span>
          </Tooltip>
        ) : (
          actionButton
        )}
      </Td>
      <Td>
        <IconButton
          type="button"
          size="sm"
          variant="ghost"
          colorScheme="primary"
          aria-label={`Download ${name}`}
          icon={<Icons.Download />}
          isDisabled={artifact.artifactId === null}
          onClick={() => onDownload(artifact)}
        />
      </Td>
    </Tr>
  );
};

const RequiredArtifactsPanel = ({ children }: { children: ReactNode }) => (
  <Box mt={6} p={4} border="1px solid" borderColor="gray.200" borderRadius="md" bg="gray.50">
    <Text mb={3} fontWeight="semibold">
      Required artifacts
    </Text>
    {children}
  </Box>
);

export const RequiredArtifactsUnavailable = ({
  isError,
  onRetry,
}: {
  isError: boolean;
  onRetry: () => void;
}) => (
  <RequiredArtifactsPanel>
    {isError ? (
      <Alert status="error" role="alert">
        <AlertIcon />
        <Text flex="1">The files couldn't be loaded.</Text>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      </Alert>
    ) : (
      <Text color="gray.600">Loading files…</Text>
    )}
  </RequiredArtifactsPanel>
);

export const RequiredArtifacts = ({
  artifacts,
  isEditable,
  canUpload,
  isPermissionUnknown,
  onUpload,
  onDownload,
}: {
  artifacts: CertificationRunArtifactDto[];
  /** False once the vendor can't change the run, which hides what to do next. */
  isEditable: boolean;
  canUpload: boolean;
  isPermissionUnknown: boolean;
  onUpload: (artifact: CertificationRunArtifactDto) => void;
  onDownload: (artifact: CertificationRunArtifactDto) => void;
}) => {
  const uploadDisabledReason = !isEditable
    ? CERT_ARTIFACT_MESSAGES.notEditable
    : !canUpload && !isPermissionUnknown
      ? NO_UPLOAD_PERMISSION
      : undefined;
  const isWorkbookMissing = artifacts.some(
    (artifact) => artifact.kind === CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK && isMissing(artifact),
  );

  return (
    <RequiredArtifactsPanel>
      {isEditable && isWorkbookMissing && (
        <Alert status="info" mb={3}>
          <AlertIcon />
          <Text flex="1">{SAMPLE_DATA_ALERT}</Text>
        </Alert>
      )}

      <Table
        size="sm"
        aria-label="Required artifacts"
        sx={{ 'th, td': { px: 1 }, 'th:first-of-type, td:first-of-type': { pl: 3 } }}
      >
        <Thead>
          <Tr>
            <Th>Artifact</Th>
            <Th>Status</Th>
            <Th>Uploaded by</Th>
            <Th>Uploaded</Th>
            <Th>Validations</Th>
            <Th>Action</Th>
            <Th>Download</Th>
          </Tr>
        </Thead>
        <Tbody>
          {artifacts.map((artifact) => (
            <ArtifactRow
              key={artifactName(artifact)}
              artifact={artifact}
              isUploadDisabled={!isEditable || !canUpload}
              uploadDisabledReason={uploadDisabledReason}
              onUpload={onUpload}
              onDownload={onDownload}
            />
          ))}
        </Tbody>
      </Table>

      <Divider mt={4} />
      <HStack mt={4} spacing={4}>
        <Button type="button" colorScheme="primary" isDisabled>
          Validate Files
        </Button>
        {isEditable && (
          <Text fontSize="sm" color="gray.600">
            {artifacts.some(isMissing) ? UPLOAD_ALL_HELP : VALIDATE_UNAVAILABLE_HELP}
          </Text>
        )}
      </HStack>
    </RequiredArtifactsPanel>
  );
};
