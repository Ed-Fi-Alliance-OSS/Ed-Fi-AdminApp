import {
  Alert,
  AlertIcon,
  AlertTitle,
  Box,
  Button,
  Code,
  Flex,
  FormControl,
  FormErrorMessage,
  FormHelperText,
  FormLabel,
  Input,
  ListItem,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  UnorderedList,
} from '@chakra-ui/react';
import {
  ASSESSMENTS_TEMPLATE,
  CERT_ARTIFACT_MESSAGES,
  CERT_RUN_ARTIFACT_KIND,
  CertificationRunArtifactDto,
} from '@edanalytics/models';
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import { artifactName } from './useRunArtifacts';
import { readUploadError, useUploadRunArtifact } from './useUploadRunArtifact';

const BYTES_PER_MB = 1024 * 1024;
const UPLOAD_FAILED = "The file couldn't be uploaded. Try again.";

const fileProblem = (file: File, isWorkbook: boolean, maxFileMb: number) => {
  if (isWorkbook) {
    if (!/\.xlsx$/i.test(file.name)) return CERT_ARTIFACT_MESSAGES.workbookType;
  } else {
    if (/\.xlsx?$/i.test(file.name)) return CERT_ARTIFACT_MESSAGES.sampleIsExcel(file.name);
    if (!/\.csv$/i.test(file.name)) return CERT_ARTIFACT_MESSAGES.sampleType;
  }
  return file.size > Math.floor(maxFileMb * BYTES_PER_MB)
    ? CERT_ARTIFACT_MESSAGES.fileTooBig(file.name, file.size, maxFileMb)
    : undefined;
};

const Names = ({ names }: { names: readonly string[] }) => (
  <>
    {names.map((name, index) => (
      <Fragment key={name}>
        {index === 0 ? '' : index === names.length - 1 ? ' and ' : ', '}
        <Code fontSize="xs">{name}</Code>
      </Fragment>
    ))}
  </>
);

const [ASSESSMENTS_SHEET, DEFINITIONS_SHEET] = Object.keys(
  ASSESSMENTS_TEMPLATE,
) as (keyof typeof ASSESSMENTS_TEMPLATE)[];

const WorkbookNeeds = () => (
  <Box mt={3} p={3} bg="gray.50" border="1px solid" borderColor="gray.200" borderRadius="md">
    <Text fontWeight="semibold">Your workbook needs:</Text>
    <UnorderedList>
      <ListItem>
        an <Code fontSize="xs">{ASSESSMENTS_SHEET}</Code> sheet with an{' '}
        <Names names={ASSESSMENTS_TEMPLATE[ASSESSMENTS_SHEET]} /> column, listing at least one
        assessment;
      </ListItem>
      <ListItem>
        an <Code fontSize="xs">{DEFINITIONS_SHEET}</Code> sheet with the columns{' '}
        <Names names={ASSESSMENTS_TEMPLATE[DEFINITIONS_SHEET]} />.
      </ListItem>
    </UnorderedList>
    <Text mt={1}>
      Other sheets and extra columns are fine. The column names go in the first row of each sheet.
    </Text>
  </Box>
);

type UploadDialogProps = {
  teamId: number;
  edfiTenantId: number;
  runId: number;
  artifact: CertificationRunArtifactDto;
  maxFileMb: number;
  onClose: () => void;
};

const UploadDialog = ({
  teamId,
  edfiTenantId,
  runId,
  artifact,
  maxFileMb,
  onClose,
}: UploadDialogProps) => {
  const upload = useUploadRunArtifact();
  const [file, setFile] = useState<File>();
  const [problems, setProblems] = useState<string[]>();
  const [failure, setFailure] = useState<string>();
  const [sampleDataToDelete, setSampleDataToDelete] = useState<string[]>();
  // The pending state arrives a render late, so a fast second click must not send again.
  const isSending = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const id = useId();
  const fileNameId = `${id}file-name`;
  const problemsId = `${id}problems`;
  const questionId = `${id}question`;
  const removalsId = `${id}removals`;

  const isWorkbook = artifact.kind === CERT_RUN_ARTIFACT_KIND.MAPPING_WORKBOOK;
  const localProblem = file && fileProblem(file, isWorkbook, maxFileMb);
  const isInvalid = Boolean(localProblem || problems);

  useEffect(() => {
    if (upload.isPending) return;
    if (sampleDataToDelete) cancelRef.current?.focus();
    else if (wasConfirming.current) inputRef.current?.focus();
    wasConfirming.current = Boolean(sampleDataToDelete);
  }, [sampleDataToDelete, upload.isPending]);

  const close = () => {
    if (!isSending.current) onClose();
  };

  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setFile(chosen);
    setProblems(undefined);
    setFailure(undefined);
  };

  const send = async (confirmedRemovals?: string[]) => {
    if (isSending.current || !file) return;
    isSending.current = true;
    setProblems(undefined);
    setFailure(undefined);
    try {
      await upload.mutateAsync({
        teamId,
        edfiTenantId,
        runId,
        artifact,
        file,
        confirmedRemovals,
      });
      onClose();
    } catch (e) {
      const error = readUploadError(e);
      setSampleDataToDelete(error.sampleDataToDelete);
      setProblems(error.problems);
      if (!error.problems && !error.sampleDataToDelete) {
        setFailure(error.conflictMessage ?? UPLOAD_FAILED);
      }
    } finally {
      isSending.current = false;
    }
  };

  const title = isWorkbook
    ? 'Upload mapping workbook'
    : `Upload sample data: ${artifact.assessmentName}`;

  return (
    <Modal
      isOpen
      onClose={close}
      size="lg"
      closeOnEsc={!upload.isPending}
      closeOnOverlayClick={!upload.isPending}
    >
      <ModalOverlay />
      <ModalContent>
        <ModalHeader overflowWrap="anywhere">
          <span id={questionId}>{sampleDataToDelete ? 'Delete sample data?' : title}</span>
        </ModalHeader>
        <ModalCloseButton isDisabled={upload.isPending} />
        {sampleDataToDelete ? (
          <ModalBody id={removalsId}>
            <Text mb={2}>
              The new workbook doesn't list these assessments. If you continue, their sample data
              will be deleted:
            </Text>
            <UnorderedList>
              {sampleDataToDelete.map((name) => (
                <ListItem key={name} overflowWrap="anywhere">
                  {name}
                </ListItem>
              ))}
            </UnorderedList>
          </ModalBody>
        ) : (
          <ModalBody>
            {isWorkbook ? (
              <>
                <Text>
                  Your filled-in Ed-Fi Data Mapping Template. Admin App reads which assessments it
                  names, and then asks for the sample data of each one.
                </Text>
                <WorkbookNeeds />
              </>
            ) : (
              <Text overflowWrap="anywhere">
                The values you sent to Ed-Fi for <strong>{artifact.assessmentName}</strong>, with a
                column for each field of your mapping workbook.
              </Text>
            )}
            <FormControl mt={4} isInvalid={isInvalid} isDisabled={upload.isPending}>
              <FormLabel>File</FormLabel>
              <Flex
                position="relative"
                align="center"
                gap={3}
                p={2}
                border="1px solid"
                borderColor={isInvalid ? 'red.500' : 'gray.200'}
                borderRadius="md"
                _focusWithin={{ boxShadow: 'outline' }}
              >
                <Box
                  aria-hidden
                  flexShrink={0}
                  px={3}
                  py={1}
                  border="1px solid"
                  borderColor="gray.200"
                  borderRadius="md"
                  fontWeight="semibold"
                >
                  Choose file
                </Box>
                <Text id={fileNameId} overflowWrap="anywhere">
                  {file?.name ?? 'No file chosen'}
                </Text>
                {/* Invisible over the whole box, so it keeps the native keyboard and label behaviour. */}
                <Input
                  ref={inputRef}
                  type="file"
                  position="absolute"
                  inset={0}
                  height="full"
                  opacity={0}
                  cursor="pointer"
                  aria-describedby={problems ? `${fileNameId} ${problemsId}` : fileNameId}
                  // Without this, choosing a file of the same name again isn't reported.
                  onClick={(e) => {
                    e.currentTarget.value = '';
                  }}
                  onChange={(e) => choose(e.target.files?.[0])}
                />
              </Flex>
              <FormHelperText>
                {isWorkbook
                  ? `Excel only (.xlsx), up to ${maxFileMb} MB.`
                  : `CSV only (.csv), up to ${maxFileMb} MB. The first row has the column names, followed by at least one row of data.`}
              </FormHelperText>
              {localProblem && (
                <FormErrorMessage overflowWrap="anywhere">{localProblem}</FormErrorMessage>
              )}
            </FormControl>
            {!isWorkbook && (
              <Alert status="warning" mt={3} role="note">
                <AlertIcon />
                Upload test data only. Don't upload real student information.
              </Alert>
            )}
            {problems && (
              <Alert id={problemsId} status="error" mt={3} alignItems="flex-start" role="alert">
                <AlertIcon />
                <Box overflowWrap="anywhere">
                  <AlertTitle>{file?.name} wasn't uploaded</AlertTitle>
                  {problems.length > 1 ? (
                    <UnorderedList>
                      {problems.map((problem) => (
                        <ListItem key={problem}>{problem}</ListItem>
                      ))}
                    </UnorderedList>
                  ) : (
                    <Text>{problems[0]}</Text>
                  )}
                  {isWorkbook && (
                    <Text mt={2}>
                      Your workbook must follow the Ed-Fi Data Mapping Template. Check "Your
                      workbook needs" above, correct the file and upload it again.
                    </Text>
                  )}
                </Box>
              </Alert>
            )}
            {failure && (
              <Alert status="error" mt={3} role="alert">
                <AlertIcon />
                {failure}
              </Alert>
            )}
          </ModalBody>
        )}
        <ModalFooter gap={2}>
          {sampleDataToDelete ? (
            <>
              <Button
                key="replace"
                type="button"
                colorScheme="red"
                onClick={() => send(sampleDataToDelete)}
                isLoading={upload.isPending}
              >
                Replace and delete
              </Button>
              <Button
                key="keep"
                ref={cancelRef}
                type="button"
                variant="ghost"
                aria-describedby={`${questionId} ${removalsId}`}
                onClick={close}
                isDisabled={upload.isPending}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Button
                key="cancel"
                type="button"
                variant="ghost"
                onClick={close}
                isDisabled={upload.isPending}
              >
                Cancel
              </Button>
              <Button
                key="upload"
                type="button"
                colorScheme="primary"
                onClick={() => send()}
                isLoading={upload.isPending}
                isDisabled={!file || isInvalid || upload.isPending}
              >
                Upload
              </Button>
            </>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export const UploadArtifactModal = ({
  artifact,
  ...props
}: Omit<UploadDialogProps, 'artifact'> & { artifact: CertificationRunArtifactDto | null }) =>
  artifact && <UploadDialog key={artifactName(artifact)} artifact={artifact} {...props} />;
