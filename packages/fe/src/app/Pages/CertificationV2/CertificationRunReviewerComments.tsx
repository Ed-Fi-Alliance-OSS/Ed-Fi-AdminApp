import { Box, Button, Collapse, Heading, List, ListItem, Text } from '@chakra-ui/react';
import { CertReviewDecision } from '@edanalytics/models';
import { useId, useState } from 'react';
import { useCertificationRunComments } from './useCertificationRunComments';

const DECISION_SENTENCE: Record<CertReviewDecision, { verb: string; lead: string }> = {
  APPROVED: { verb: 'approved this run', lead: 'with the following comments:' },
  REJECTED: { verb: 'rejected this run', lead: 'for the following reason:' },
  CHANGES_REQUESTED: {
    verb: 'requested changes to this run',
    lead: 'with the following comments:',
  },
};

const FALLBACK_SENTENCE = { verb: 'reviewed this run', lead: 'with the following comments:' };

const DECISION_COLOR: Record<CertReviewDecision, string> = {
  APPROVED: 'green.500',
  REJECTED: 'red.500',
  CHANGES_REQUESTED: 'orange.500',
};

const FALLBACK_COLOR = 'gray.400';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const CertificationRunReviewerComments = ({
  teamId,
  runId,
}: {
  teamId: number;
  runId: number;
}) => {
  const headingId = useId();
  const listId = useId();
  const [isOpen, setIsOpen] = useState(true);
  const { comments } = useCertificationRunComments(teamId, runId);
  if (comments.length === 0) return null;

  return (
    <Box mb={4} p={4} border="1px solid" borderColor="gray.200" borderRadius="md" bg="gray.50">
      <Heading as="h2" size="sm" id={headingId} mb={isOpen ? 2 : 0}>
        <Button
          variant="unstyled"
          type="button"
          fontSize="inherit"
          fontWeight="inherit"
          height="auto"
          aria-expanded={isOpen}
          aria-controls={listId}
          onClick={() => setIsOpen((open) => !open)}
        >
          <Text as="span" aria-hidden="true">
            {isOpen ? '▾' : '▸'}
          </Text>{' '}
          Reviewer comments
        </Button>
      </Heading>
      <Box id={listId}>
        <Collapse in={isOpen} animateOpacity unmountOnExit>
          <List spacing={3} aria-labelledby={headingId}>
            {comments.map((comment) => {
              const { verb, lead } = DECISION_SENTENCE[comment.decision] ?? FALLBACK_SENTENCE;
              return (
                <ListItem
                  key={comment.commentId}
                  borderInlineStartWidth="4px"
                  borderInlineStartColor={DECISION_COLOR[comment.decision] ?? FALLBACK_COLOR}
                  bg="white"
                  borderRadius="sm"
                  pl={3}
                  py={2}
                >
                  <Text mb={1}>
                    <Text as="span" fontWeight="semibold">
                      {comment.reviewerName}
                    </Text>{' '}
                    {verb} on{' '}
                    <Text as="time" dateTime={comment.createdAt}>
                      {formatDate(comment.createdAt)}
                    </Text>{' '}
                    {lead}
                  </Text>
                  <Text whiteSpace="pre-wrap">{comment.text}</Text>
                </ListItem>
              );
            })}
          </List>
        </Collapse>
      </Box>
    </Box>
  );
};
