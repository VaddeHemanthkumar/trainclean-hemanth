import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  TransactWriteCommand,
  GetCommand,
} from '@aws-sdk/lib-dynamodb';

const ddbClient = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(ddbClient);

/**
 * Resolves the DynamoDB table name from the Amplify-injected environment
 * variable pattern: AMPLIFY_DATA_<ModelName>_TABLE_NAME.
 */
function tableName(model: string): string {
  const key = `AMPLIFY_DATA_${model}_TABLE_NAME`;
  const name = process.env[key];
  if (!name) throw new Error(`Missing env var ${key}`);
  return name;
}

/**
 * claimOfferAtomically — AppSync custom mutation handler.
 *
 * Performs a DynamoDB TransactWriteItems with three ConditionExpressions:
 *   1. Assignment row:  offerStatus = PENDING  AND  offerExpiresAt > now  AND  staffId = callerSub
 *   2. Complaint row:   #status = OFFERED_TO_STAFF  AND  attribute_not_exists(assignedStaffId)
 *   3. StaffProfile row: currentActiveJobs < maximumActiveJobs
 *
 * On success, all three rows are updated atomically:
 *   - Assignment.offerStatus  → ACCEPTED, acceptedAt = now
 *   - Complaint.status        → ASSIGNED, assignedStaffId = staffId, currentAssignmentId = assignmentId
 *   - StaffProfile.currentActiveJobs incremented by 1
 *
 * Returns { success: true, acceptedAt } or throws with a user-readable message.
 */
export const handler = async (event: {
  arguments?: { assignmentId?: string; complaintId?: string };
  identity?: { sub?: string; username?: string };
}) => {
  const assignmentId = event.arguments?.assignmentId;
  const complaintId = event.arguments?.complaintId;
  const staffSub = event.identity?.sub;

  if (!assignmentId || !complaintId || !staffSub) {
    throw new Error('Missing assignmentId, complaintId, or authenticated staff identity.');
  }

  const now = new Date().toISOString();

  // ── Fetch the assignment first to get staffId for the condition ──────────
  const assignmentRes = await ddb.send(
    new GetCommand({
      TableName: tableName('Assignment'),
      Key: { id: assignmentId },
    })
  );

  const assignment = assignmentRes.Item;
  if (!assignment) {
    throw new Error('Assignment not found.');
  }
  if (assignment.staffId !== staffSub) {
    throw new Error('This offer was not issued to you.');
  }

  // ── Atomic transaction ────────────────────────────────────────────────────
  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          // 1. Claim the assignment offer
          {
            Update: {
              TableName: tableName('Assignment'),
              Key: { id: assignmentId },
              UpdateExpression:
                'SET offerStatus = :accepted, acceptedAt = :now',
              ConditionExpression:
                'offerStatus = :pending AND offerExpiresAt > :now AND staffId = :staffSub',
              ExpressionAttributeValues: {
                ':accepted': 'ACCEPTED',
                ':pending': 'PENDING',
                ':now': now,
                ':staffSub': staffSub,
              },
            },
          },
          // 2. Lock the complaint to this staff member
          {
            Update: {
              TableName: tableName('Complaint'),
              Key: { id: complaintId },
              UpdateExpression:
                'SET #st = :assigned, assignedStaffId = :staffSub, currentAssignmentId = :assignmentId, updatedAt = :now',
              ConditionExpression:
                '#st = :offeredToStaff AND attribute_not_exists(assignedStaffId)',
              ExpressionAttributeNames: {
                '#st': 'status',
              },
              ExpressionAttributeValues: {
                ':assigned': 'ASSIGNED',
                ':offeredToStaff': 'OFFERED_TO_STAFF',
                ':staffSub': staffSub,
                ':assignmentId': assignmentId,
                ':now': now,
              },
            },
          },
          // 3. Increment the staff member's active job counter
          {
            Update: {
              TableName: tableName('StaffProfile'),
              Key: { userId: staffSub },
              UpdateExpression:
                'SET currentActiveJobs = currentActiveJobs + :one',
              ConditionExpression:
                'currentActiveJobs < maximumActiveJobs',
              ExpressionAttributeValues: {
                ':one': 1,
              },
            },
          },
        ],
      })
    );
  } catch (err: unknown) {
    const name = (err as { name?: string }).name ?? '';
    if (name === 'TransactionCanceledException') {
      // Surface a clear reason rather than a raw AWS error
      throw new Error(
        'Offer could not be claimed — it may have expired, already been accepted by another action, or your job queue is full.'
      );
    }
    throw err;
  }

  return { success: true, assignmentId, complaintId, acceptedAt: now };
};
