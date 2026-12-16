import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { assignmentProcessor } from './functions/assignment-processor/resource';
import { storage } from './storage/resource';

/**
 * SmartRail Clean AWS Amplify Gen 2 Backend Entrypoint
 */
export const backend = defineBackend({
  auth,
  data,
  storage,
  assignmentProcessor,
});
