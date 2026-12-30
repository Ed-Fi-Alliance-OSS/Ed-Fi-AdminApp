import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Button,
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

export type RequiredArtifact = { name: string; description: string; status: 'MISSING' };

export const MAPPING_WORKBOOK: RequiredArtifact = {
  name: 'Mapping workbook',
  description:
    'Your filled-in Ed-Fi Data Mapping Template (Excel). It names your assessments and says where each field goes in Ed-Fi.',
  status: 'MISSING',
};

const UPLOAD_UNAVAILABLE_TOOLTIP = "Uploading files isn't available yet.";
const SAMPLE_DATA_ALERT =
  'The sample data files you need will appear here after you upload your mapping workbook: one for each assessment it names.';
const VALIDATE_HELP =
  'Files can be validated once the mapping workbook and every sample data file are uploaded.';

const UNSET = '—';

const STATUS_BADGE: Record<RequiredArtifact['status'], { label: string; colorScheme: string }> = {
  MISSING: { label: 'Missing', colorScheme: 'orange' },
};

const ArtifactRow = ({ artifact }: { artifact: RequiredArtifact }) => (
  <Tr>
    <Td>
      <Text fontWeight="semibold">{artifact.name}</Text>
      <Text fontSize="sm" color="gray.600">
        {artifact.description}
      </Text>
    </Td>
    <Td>
      <Badge colorScheme={STATUS_BADGE[artifact.status].colorScheme}>
        {STATUS_BADGE[artifact.status].label}
      </Badge>
    </Td>
    <Td>{UNSET}</Td>
    <Td>{UNSET}</Td>
    <Td>{UNSET}</Td>
    <Td>
      <Tooltip label={UPLOAD_UNAVAILABLE_TOOLTIP}>
        <span tabIndex={0}>
          <Button type="button" size="sm" variant="outline" isDisabled>
            Upload
          </Button>
        </span>
      </Tooltip>
    </Td>
    <Td>
      <IconButton
        type="button"
        size="sm"
        variant="ghost"
        aria-label={`Download ${artifact.name}`}
        icon={<Icons.Download />}
        isDisabled
      />
    </Td>
  </Tr>
);

export const RequiredArtifacts = ({
  artifacts,
  isEditable,
}: {
  artifacts: RequiredArtifact[];
  /** False once the vendor can't change the run, which hides what to do next. */
  isEditable: boolean;
}) => (
  <Box mt={6} p={4} border="1px solid" borderColor="gray.200" borderRadius="md" bg="gray.50">
    <Text mb={3} fontWeight="semibold">
      Required artifacts
    </Text>

    {isEditable && (
      <Alert status="info" mb={3}>
        <AlertIcon />
        <Text flex="1">{SAMPLE_DATA_ALERT}</Text>
      </Alert>
    )}

    <Table size="sm" aria-label="Required artifacts">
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
          <ArtifactRow key={artifact.name} artifact={artifact} />
        ))}
      </Tbody>
    </Table>

    <HStack mt={4} spacing={4}>
      <Button type="button" colorScheme="primary" isDisabled>
        Validate Files
      </Button>
      {isEditable && (
        <Text fontSize="sm" color="gray.600">
          {VALIDATE_HELP}
        </Text>
      )}
    </HStack>
  </Box>
);
